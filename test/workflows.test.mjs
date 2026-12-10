import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSessionWorkflows } from '../src/client/selection/workflows.js'

const tick = () => new Promise(resolve => queueMicrotask(resolve))
const slots = [
  { kind: 'turn', turn: 1 }, { kind: 'checkpoint', seq: 10 }, { kind: 'turn', turn: 2 },
]
const span = { start: 10, end: 4, count: 2 } // Surface order need not match numeric order.
const preview = (text, selectionToken) => ({ text, selectionToken, provider: 'local', model: 'fixed' })

function setup() {
  const requests = []
  let nextTimer = 0
  const pending = new Map()
  const rpc = {
    call(channel, method, payload, signal) {
      assert.equal(channel, '/compact-region')
      return new Promise((resolve, reject) => {
        requests.push({
          method, payload, signal, claimed: false,
          ok: value => resolve({ ok: true, value }),
          fail: (message, code) => resolve({ ok: false, error: { message, code } }),
          reject,
        })
      })
    },
  }
  const store = createSessionWorkflows({
    getRpc: () => rpc,
    uiText: (key, args) => args?.message ? `${key}: ${args.message}` : args?.n ? `${key}: ${args.n}` : key,
    timers: {
      setTimeout(fn) { const id = nextTimer++; pending.set(id, fn); return id },
      clearTimeout(id) { pending.delete(id) },
    },
  })
  const select = (method, sessionId) => requests.filter(item => !item.claimed && item.method === method && item.payload.sessionId === sessionId)
  function take(method, sessionId) {
    const next = select(method, sessionId)[0]
    assert.ok(next, `missing ${method} request for ${sessionId}`)
    next.claimed = true
    return next
  }
  function timers() {
    const batch = [...pending.values()]
    pending.clear()
    for (const fn of batch) fn()
  }
  async function load(id, fromTurn) {
    const record = store.open(id, fromTurn)
    take('turns', id).ok({ slots })
    await tick()
    assert.equal(record.state.phase, 'selecting')
    return record
  }
  async function openPreview(record, text = 'summary', token = 'initial') {
    const generation = record.generate()
    take('range', record.sessionId).ok(span)
    await tick()
    take('preview', record.sessionId).ok(preview(text, token))
    assert.equal(await generation, true)
    return record.state.dialog
  }
  return { store, take, select, timers, pending, load, openPreview }
}

test('A ↔ B restores half-selected turns, gap, panel position, and off-view estimates', async () => {
  const { store, take, select, timers, load } = setup()
  const a = await load('A', 1)
  const observed = []
  const stopA = store.subscribe('A', record => observed.push(record?.state.phase ?? null))
  assert.deepEqual(observed, [], 'subscribe has no initial notification')
  a.model.toggleKey('c:10')
  a.state.gapKey = 'c:10'
  a.state.panelPos = { left: 10, top: 20 }
  assert.equal(a.state.note, 'gapNotice: 1')
  assert.deepEqual(observed, ['selecting'])
  stopA()

  const b = await load('B')
  assert.deepEqual(b.state.selected, { 't:2': true })
  timers()
  const measureA = take('measure', 'A')
  assert.deepEqual(measureA.payload.keys, ['t:1', 't:2'])
  measureA.ok({ tokens: 2000, contextWindow: 8000 })
  take('measure', 'B').ok({ tokens: 23 })
  await tick()
  assert.equal(a.state.tokens, '2.0k (25.0%)')
  assert.equal(b.state.tokens, '23')
  assert.equal(measureA.signal.aborted, false)
  assert.equal(store.open('A', 2), a)
  assert.equal(select('turns', 'A').length, 0)
  assert.equal(a.state.gapKey, 'c:10')
  assert.deepEqual(a.state.panelPos, { left: 10, top: 20 })
  assert.deepEqual(a.state.selected, { 't:1': true, 't:2': true })
  assert.deepEqual(observed, ['selecting'], 'unsubscribing must not retain a listener')
  store.dispose()
})

test('range and preview complete while A is detached and B runs independently', async () => {
  const { store, take, load } = setup()
  const a = await load('A')
  const stopA = store.subscribe('A', () => {})
  const generatingA = a.generate()
  assert.equal(await a.generate(), false)
  assert.equal(a.state.phase, 'generating')
  assert.equal(a.state.busy, true)
  stopA()
  const b = await load('B')
  const generatingB = b.generate()
  const rangeA = take('range', 'A')
  rangeA.ok(span)
  take('range', 'B').ok(span)
  await tick()
  const previewA = take('preview', 'A')
  assert.equal(rangeA.signal, previewA.signal)
  assert.deepEqual(previewA.payload, { sessionId: 'A', start: 10, end: 4 })
  previewA.ok(preview('A result', 'a-token'))
  take('preview', 'B').fail('B backend error')
  assert.equal(await generatingA, true)
  assert.equal(await generatingB, false)
  assert.equal(store.open('A', 1).state.dialog.text, 'A result')
  assert.equal(a.state.phase, 'preview')
  assert.equal(a.state.busy, false)
  assert.equal(a.state.previewRevision, 1)
  assert.equal(b.state.phase, 'selecting')
  assert.equal(b.state.note, 'errSummary: B backend error')
  assert.deepEqual(b.state.selected, { 't:2': true })
  assert.equal(previewA.signal.aborted, false)
  store.dispose()
})

test('turns load error and an explicit retry survive a view switch', async () => {
  const { store, take, select, load } = setup()
  const a = store.open('A', 1)
  const first = take('turns', 'A')
  assert.equal(a.state.phase, 'loading')
  assert.equal(a.state.busy, true)
  await load('B')
  first.reject(new Error('A turns failed'))
  await tick()
  assert.equal(store.open('A').state.phase, 'load-error')
  assert.equal(a.state.note, 'A turns failed')
  assert.equal(a.state.busy, false)
  assert.equal(select('turns', 'A').length, 0)
  const retry = a.retryLoad()
  assert.equal(a.state.phase, 'loading')
  assert.equal(await a.retryLoad(), false)
  take('turns', 'A').ok({ slots })
  assert.equal(await retry, true)
  assert.deepEqual(a.state.selected, { 't:1': true, 'c:10': true, 't:2': true })
  store.dispose()
})

test('draft, regeneration state and errors, then applied receipt are session-scoped', async () => {
  const { store, take, load, openPreview } = setup()
  const a = await load('A')
  const originalDialog = await openPreview(a)
  assert.equal(a.setDraft('an edit'), true)
  const b = await load('B')
  await openPreview(b, 'B own preview', 'b-token')
  assert.equal(store.open('A').state.dialog.text, 'an edit')

  const failed = a.retryPreview()
  assert.equal(a.state.dialog.busy, 'retry')
  assert.equal(a.setDraft('busy edit'), false)
  assert.equal(await a.applyPreview(), false)
  take('preview', 'A').fail('generation failed')
  assert.equal(await failed, false)
  assert.equal(a.state.dialog, originalDialog)
  assert.equal(originalDialog.text, 'an edit')
  assert.equal(originalDialog.preview.selectionToken, 'initial')
  assert.equal(originalDialog.note, 'generation failed')
  assert.equal(originalDialog.busy, null)

  const regenerated = a.retryPreview()
  take('preview', 'A').ok(preview('new summary', 'new-token'))
  assert.equal(await regenerated, true)
  assert.notEqual(a.state.dialog, originalDialog)
  assert.equal(a.state.previewRevision, 2)
  assert.equal(a.state.dialog.text, 'new summary')
  assert.equal(a.setDraft('latest edit'), true)
  const stale = a.applyPreview()
  take('apply', 'A').fail('raw stale error', 'compact-region/stale-range')
  assert.equal(await stale, false)
  assert.equal(a.state.dialog.note, 'errSelectionChanged')
  assert.equal(a.state.dialog.text, 'latest edit')
  assert.equal(a.state.dialog.preview.selectionToken, 'new-token')

  const applying = a.applyPreview()
  assert.equal(a.state.dialog.busy, 'apply')
  assert.equal(a.state.busy, false)
  assert.equal(store.cancel('A'), false)
  assert.equal(a.dismissPreview(), false)
  assert.equal(await a.retryPreview(), false)
  const write = take('apply', 'A')
  assert.deepEqual(write.payload, { sessionId: 'A', start: 10, end: 4, text: 'latest edit', selectionToken: 'new-token' })
  write.ok({ seq: 30, shadowed: 2 })
  assert.equal(await applying, true)
  assert.equal(write.signal.aborted, false)
  assert.equal(a.state.phase, 'applied')
  assert.equal(a.state.active, false)
  assert.equal(a.state.dialog, null)
  assert.deepEqual(a.state.slots, [])
  assert.deepEqual(a.state.selected, {})
  assert.deepEqual(a.state.receipt, { seq: 30, start: 10 })
  assert.equal(store.cancel('A'), false)
  assert.equal(store.open('A'), a)
  assert.equal(b.state.dialog.text, 'B own preview')
  const notices = []
  store.subscribe('A', record => notices.push(record))
  assert.deepEqual(a.consumeReceipt(), { seq: 30, start: 10 })
  assert.equal(a.consumeReceipt(), null)
  assert.equal(store.get('A'), null)
  assert.deepEqual(notices, [null])
  store.dispose()
})

test('explicit cancellation prevents stale results and requests from affecting a reopened session', async () => {
  const { store, take, select, timers, load } = setup()
  const abandoned = store.open('A')
  const oldLoad = take('turns', 'A')
  assert.equal(store.cancel('A'), true)
  assert.equal(oldLoad.signal.aborted, true)
  const latest = await load('A', 1)
  oldLoad.ok({ slots: [{ kind: 'turn', turn: 99 }] })
  await tick()
  assert.notEqual(latest, abandoned)
  assert.equal(latest.state.slots[0].turn, 1)
  timers()
  const oldMeasure = take('measure', 'A')
  const oldAction = latest.generate()
  const oldRange = take('range', 'A')
  assert.equal(store.cancel('A'), true)
  assert.equal(oldRange.signal.aborted, true)
  assert.equal(oldMeasure.signal.aborted, true)
  const current = await load('A', 2)
  oldRange.ok(span)
  oldMeasure.ok({ tokens: 99 })
  assert.equal(await oldAction, false)
  assert.equal(select('preview', 'A').length, 0)
  assert.equal(current.state.tokens, '')
  assert.deepEqual(current.state.selected, { 't:2': true })
  store.dispose()
})

test('explicit preview dismissal aborts its regeneration without resetting the selection', async () => {
  const { store, take, load, openPreview } = setup()
  const a = await load('A', 1)
  await openPreview(a)
  const pendingRetry = a.retryPreview()
  const regenerated = take('preview', 'A')
  assert.equal(a.dismissPreview(), true)
  assert.equal(regenerated.signal.aborted, true)
  assert.equal(a.state.phase, 'selecting')
  assert.deepEqual(a.state.selected, { 't:1': true, 'c:10': true, 't:2': true })
  await openPreview(a, 'new operation', 'new-token')
  regenerated.ok(preview('late ignored', 'stale-token'))
  assert.equal(await pendingRetry, false)
  assert.equal(a.state.dialog.text, 'new operation')
  assert.equal(a.state.dialog.preview.selectionToken, 'new-token')
  store.dispose()
})

test('consuming a successful receipt does not abort an outstanding estimate; disposal still does', async () => {
  const { store, take, timers, load, openPreview } = setup()
  const a = await load('A')
  timers()
  const estimate = take('measure', 'A')
  await openPreview(a)
  const applying = a.applyPreview()
  take('apply', 'A').ok({ seq: 30 })
  assert.equal(await applying, true)
  assert.deepEqual(a.consumeReceipt(), { seq: 30, start: 10 })
  assert.equal(estimate.signal.aborted, false)
  store.dispose()
  assert.equal(estimate.signal.aborted, true)
  estimate.ok({ tokens: 99 })
  await tick()
  assert.equal(store.get('A'), null)
})

test('changed picks coalesce estimates and plugin disposal invalidates every in-flight request', async () => {
  const { store, take, select, timers, pending, load, openPreview } = setup()
  const a = await load('A', 1)
  timers()
  const firstMeasure = take('measure', 'A')
  a.model.toggleKey('t:1')
  timers()
  assert.equal(firstMeasure.signal.aborted, false)
  assert.equal(select('measure', 'A').length, 0)
  firstMeasure.ok({ tokens: 99 })
  await tick()
  assert.equal(a.state.tokens, '')
  const newest = take('measure', 'A')
  assert.deepEqual(newest.payload.keys, ['c:10', 't:2'])

  await openPreview(a)
  const applyA = a.applyPreview()
  const writeA = take('apply', 'A')
  const b = await load('B')
  assert.equal(pending.size, 1)
  const seen = []
  store.subscribe('A', result => seen.push(result))
  store.dispose()
  assert.equal(newest.signal.aborted, true)
  assert.equal(writeA.signal.aborted, true)
  assert.equal(b.state.active, false)
  assert.equal(pending.size, 0)
  assert.deepEqual(seen, [null])
  writeA.ok({ seq: 99 })
  newest.ok({ tokens: 36 })
  assert.equal(await applyA, false)
  assert.equal(store.get('A'), null)
  assert.equal(store.get('B'), null)
  assert.equal(store.open('A'), null)
  assert.equal(a.consumeReceipt(), null)
})
