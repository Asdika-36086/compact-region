import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changesHiddenTurns, createOperationGate, findCheckpointRow } from '../src/client/chat-dom.js'
import { createHiding, shouldHideRow } from '../src/client/hiding.js'
import { revealCheckpoint } from '../src/client/selection/controller.js'
import { canReuseDraw } from '../src/client/selection/overlay.js'
import { createWorkflowViews } from '../src/client/selection/view-lifecycle.js'
import { createSessionWorkflows } from '../src/client/selection/workflows.js'

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

// Small structural doubles for the ownership boundary; no browser rendering or production bootstrap.
function makeView(sessionId) {
  const rows = []
  const listeners = new Set()
  let hidden = false
  const root = { getAttribute: () => sessionId, closest: () => hidden ? root : null }
  const scroller = { contains: () => true, querySelectorAll: () => [flow] }
  const flow = { querySelectorAll: () => rows, closest: selector => selector.includes('scroll') ? scroller : root }
  return {
    view: { sessionId, disposed: false, root, scroller, anchor: { isConnected: true }, subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    } },
    addCard(seq, scrollIntoView) {
      let hidden = false
      rows.push({ closest: () => flow, hasAttribute: () => hidden, scrollIntoView, getAttribute: name => name === 'data-chat-flow-kind' ? 'compact-region-card' : '19:compact-region-card' + seq })
      return value => { hidden = value }
    },
    setHidden: value => { hidden = value },
    emit: () => { for (const listener of listeners) listener() },
    count: () => listeners.size,
  }
}

test('only archived failure rows are hidden, including failures without ordinary messages', () => {
  const base = { isCard: false, seq: null, hidden: new Set(['7', '8']), liveCards: new Set(), commands: new Set(), command: null, hiddenFailures: new Set(['7']) }
  assert.equal(shouldHideRow({ ...base, kind: 'turn-error', turn: '7' }), true)
  assert.equal(shouldHideRow({ ...base, kind: 'turn-error', turn: '8' }), false)
  assert.equal(shouldHideRow({ ...base, kind: 'turn-max-tokens', turn: '7' }), false)
  assert.equal(shouldHideRow({ ...base, kind: 'assistant', turn: '7' }), true)
})

test('old operation is not current after a same-key re-entry or view disposal', () => {
  const view = { alive: true }
  const gate = createOperationGate(owner => owner.alive)
  const first = gate.begin(view)
  const latest = gate.begin(view)
  assert.equal(first.signal.aborted, true)
  assert.equal(gate.owns(first), false)
  assert.equal(gate.owns(latest), true)
  view.alive = false
  assert.equal(gate.owns(latest), false)
  gate.cancel()
  assert.equal(latest.signal.aborted, true)
})

test('navigation unmounts only the view, then restores the same in-flight record automatically', async () => {
  const main = makeView('main')
  const other = makeView('other')
  const returned = makeView('main')
  const calls = []
  const updates = []
  const windows = new Map()
  const timers = new Map()
  let serial = 0
  const store = createSessionWorkflows({ uiText: key => key, timers: {
    setTimeout(fn) { timers.set(++serial, fn); return serial }, clearTimeout(id) { timers.delete(id) },
  }, getRpc: () => ({ call(channel, method, payload, signal) {
    const answer = deferred()
    calls.push({ method, payload, signal, ...answer })
    return answer.promise
  } }) })
  let shown = null
  const lifecycle = createWorkflowViews({
    workflows: store,
    isEligible: view => view.anchor.isConnected,
    makePresentation(record) {
      return {
        attach(view) { windows.set(record.sessionId, view) },
        detach() { windows.delete(record.sessionId) },
        dispose() { windows.delete(record.sessionId) },
        structureChanged() {},
        render() {
          assert.ok(windows.has(record.sessionId))
          updates.push([record.sessionId, record.state.phase, record.state.dialog?.text])
        },
      }
    },
    reveal(view, receipt, signal, done) { shown = { view, receipt, signal, done } },
  })
  const last = (method, id) => calls.findLast(call => call.method === method && call.payload.sessionId === id)
  const settle = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() }
  try {
    lifecycle.enter(main.view, 1)
    lifecycle.disposeView(main.view)
    lifecycle.enter(other.view, 2)
    await settle()
    const loading = last('turns', 'main')
    assert.equal(loading.signal.aborted, false)
    loading.resolve({ ok: true, value: { slots: [{ kind: 'turn', turn: 1 }, { kind: 'turn', turn: 2 }] } })
    await settle()
    const original = store.get('main')
    assert.equal(original.state.phase, 'selecting')
    assert.equal(updates.some(([id, phase]) => id === 'main' && phase === 'selecting'), false)
    const stop = lifecycle.bind(returned.view)
    assert.deepEqual(updates.at(-1), ['main', 'selecting', undefined])
    assert.equal(windows.get('main'), returned.view)
    assert.equal(windows.get('other'), other.view, 'restoring one presentation must not replace the other')
    original.model.toggleKey('t:2')
    assert.deepEqual(original.model.selectedKeys().map(entry => entry.key), ['t:1'])
    const generation = original.generate()
    await settle()
    last('range', 'main').resolve({ ok: true, value: { start: 5, end: 5, count: 1 } })
    await settle()
    const request = last('preview', 'main')
    stop()
    assert.equal(request.signal.aborted, false)
    request.resolve({ ok: true, value: { text: 'generated offline', selectionToken: 'fixture-token' } })
    assert.equal(await generation, true)
    assert.equal(last('turns', 'other').signal.aborted, false)
    assert.equal(updates.some(([id, phase]) => id === 'main' && phase === 'preview'), false)
    const returnedAgain = makeView('main')
    const stopAgain = lifecycle.bind(returnedAgain.view)
    assert.deepEqual(updates.at(-1), ['main', 'preview', 'generated offline'])
    assert.equal(store.get('main'), original)
    original.setDraft('edited before switching')
    const applying = original.applyPreview()
    await settle()
    stopAgain()
    const write = last('apply', 'main')
    assert.equal(write.signal.aborted, false)
    assert.equal(write.payload.text, 'edited before switching')
    write.resolve({ ok: true, value: { seq: 10 } })
    assert.equal(await applying, true)
    assert.equal(shown, null, 'an off-screen apply may not scroll the other session')
    const lastView = makeView('main')
    lifecycle.bind(lastView.view)
    assert.equal(shown.view, lastView.view)
    assert.deepEqual(shown.receipt, { seq: 10, start: 5 })
    shown.done()
    assert.equal(store.get('main'), null)
    assert.equal(store.get('other').state.phase, 'loading')
    assert.deepEqual([...windows.keys()], ['other'])
    assert.equal(main.count(), 0)
    assert.equal(returnedAgain.count(), 0)
  } finally {
    lifecycle.dispose()
    store.dispose()
  }
  assert.equal(other.count(), 0)
  assert.equal(timers.size, 0)
})

test('reveal waits for the exact checkpoint in the owned view and aborts its observer', () => {
  const previousWindow = globalThis.window
  globalThis.window = { setTimeout, clearTimeout }
  try {
    const main = makeView('main')
    const child = makeView('child')
    const scrolled = []
    main.addCard(7, () => scrolled.push('main 7'))
    child.addCard(1, () => scrolled.push('child 1'))
    assert.equal(findCheckpointRow(child.view, 7), null)
    const first = new AbortController()
    revealCheckpoint(child.view, 7, 1, {}, first.signal)
    assert.equal(child.count(), 1)
    const hideCard = child.addCard(7, () => scrolled.push('child 7'))
    hideCard(true)
    child.emit()
    assert.deepEqual(scrolled, [])
    assert.equal(child.count(), 1)
    hideCard(false)
    child.emit()
    assert.deepEqual(scrolled, ['child 7'])
    assert.equal(child.count(), 0)

    const pending = new AbortController()
    revealCheckpoint(main.view, 8, 7, {}, pending.signal)
    pending.abort()
    assert.equal(main.count(), 0)
    main.addCard(8, () => scrolled.push('main 8'))
    main.emit()
    assert.deepEqual(scrolled, ['child 7'])
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

test('a retained hidden sidebar view aborts its old fetch and refreshes on reveal', async () => {
  const previousWindow = globalThis.window
  const timers = new Map()
  let timerId = 0
  globalThis.window = {
    setTimeout(fn) { timers.set(++timerId, fn); return timerId },
    clearTimeout(id) { timers.delete(id) },
    requestAnimationFrame(fn) { timers.set(++timerId, fn); return timerId },
    cancelAnimationFrame(id) { timers.delete(id) },
  }
  try {
    const child = makeView('child')
    const calls = []
    const hiding = createHiding({ get: name => name === 'connection' ? { rpc: { call(channel, method, payload, signal) {
      const pending = deferred()
      calls.push({ method, payload, signal, ...pending })
      return pending.promise
    } } } : undefined })
    const unmount = hiding.install(child.view)
    assert.equal(calls.length, 1)
    child.setHidden(true)
    child.emit()
    assert.equal(calls[0].signal.aborted, true)
    calls[0].resolve({ ok: true, value: { slots: [], hidden: [1] } })
    await Promise.resolve()
    assert.equal(timers.size, 0)

    child.setHidden(false)
    child.emit()
    const batch = [...timers.values()]
    timers.clear()
    for (const callback of batch) callback()
    assert.equal(calls.length, 2)
    assert.equal(calls[1].payload.sessionId, 'child')
    unmount()
    assert.equal(calls[1].signal.aborted, true)
    assert.equal(child.count(), 0)
    assert.equal(timers.size, 0)
    calls[1].resolve({ ok: true, value: { slots: [], hidden: [] } })
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

test('unchanged drawing signature does not skip dirty rows; transient chunks do not refetch hidden turns', () => {
  assert.equal(canReuseDraw('same', 'same', true), false)
  assert.equal(canReuseDraw('same', 'same', false), true)
  assert.equal(canReuseDraw('', 'same', false), false)
  const append = (type, event) => ({ kind: 'append', entries: [{ type, event }] })
  assert.equal(changesHiddenTurns(append('transient', { type: 'assistant/live-chunk' })), false)
  assert.equal(changesHiddenTurns(append('event', { type: 'turn/end' })), true)
  assert.equal(changesHiddenTurns(append('event', { type: 'user/message', surfaceOp: { op: 'replace' } })), true)
  assert.equal(changesHiddenTurns({ kind: 'prepend', entries: [] }), false)
  assert.equal(changesHiddenTurns({ kind: 'replace', entries: [] }), true)
})
