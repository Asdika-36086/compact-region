import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply as install } from '../lib/index.js'
import { computeSlotRange, computeSlots } from '../lib/stats.js'
import { serveRpc } from '../lib/host/rpc.js'

function fakeSession(id) {
  const events = []
  const projected = new Map()
  let reads = 0
  const surface = { nodes: [], replaceGeneration: 0, contentGeneration: 0 }
  const session = {
    id, surface, events,
    get seq() { return events.length },
    get reads() { return reads },
    eventAt(seq) { reads += 1; return events[seq] },
    deriveEventMessage(event) {
      if (projected.has(event.seq)) return projected.get(event.seq)
      if (event.type === 'user/message') return event.data
      return event.data.message ?? null
    },
    requestHeader() { return { config: { provider: 'local-test', model: 'fixed' } } },
    append(type, data, { surfaceOp, sourceEventSeqs } = {}) {
      const seq = events.length
      const event = { seq, type, data, surfaceOp, sourceEventSeqs }
      if (surfaceOp === 'append') surface.nodes.push(seq)
      if (surfaceOp?.op === 'replace') {
        const from = surface.nodes.indexOf(surfaceOp.startSeq)
        const to = surface.nodes.indexOf(surfaceOp.endSeq)
        assert.ok(from >= 0 && from <= to)
        surface.nodes.splice(from, to - from + 1, seq)
        surface.replaceGeneration += 1
        surface.contentGeneration += 1
      }
      events.push(event)
      return event
    },
    project(seq, content) {
      projected.set(seq, { ...events[seq].data, content: [{ type: 'text', text: content }] })
      surface.contentGeneration += 1
      session.append('test/projection', {})
    },
  }
  return session
}

function user(session, text, kind = 'user', options = { surfaceOp: 'append' }) {
  return session.append('user/message', { id: `m${session.seq}`, role: 'user', content: [{ type: 'text', text }], source: { kind } }, options).seq
}

function turn(session, number, texts, failure) {
  session.append('turn/start', { turn: number })
  const seqs = texts.map((text) => user(session, text))
  session.append('turn/end', {
    turn: number, reason: failure ? { kind: 'error', error: { message: failure } } : { kind: 'completed' },
  })
  return seqs
}

function replace(session, ids, text = 'earlier checkpoint') {
  return user(session, text, 'compact-region', {
    surfaceOp: { op: 'replace', startSeq: ids[0], endSeq: ids.at(-1) }, sourceEventSeqs: ids,
  })
}

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

function controller({ sessions = new Map(), query, stream } = {}) {
  const requests = []
  const llm = { async *stream(request) {
    requests.push(request)
    await stream?.(request)
    yield { type: 'text-delta', text: 'fixed summary' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  } }
  let rpc
  const connection = { rpc: { handle(_channel, callback) { rpc = callback } } }
  const services = { connection, sessions, sessionQuery: query, llm }
  install({ inject(_services, work) { work({ get: (name) => services[name] }) }, effect(work) { work() } }, {})
  assert.equal(typeof rpc, 'function')
  return { rpc, requests }
}

function succeeded(result) {
  assert.equal(result.ok, true, JSON.stringify(result))
  return result.value
}

function failureCode(result, code) {
  assert.equal(result.ok, false, JSON.stringify(result))
  assert.equal(result.error.code, `compact-region/${code}`)
}

async function testRpcAdmission(connection, expectedStatus, expectedCalls, peer) {
  let route
  let calls = 0
  serveRpc({ register(value) { route = value } }, connection, async () => {
    calls += 1
    return { ok: true, value: 'allowed' }
  })
  assert.equal(route.auth, 'required')
  const req = {
    method: 'POST', url: '/compact-region/turns', headers: { 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() { yield JSON.stringify({ type: 'client-request', rpcId: 'test', method: 'turns', payload: {} }) },
  }
  const res = {
    writeHead(status) { this.status = status },
    end(body) { this.body = body },
  }
  await route.handler(req, res, peer)
  assert.equal(res.status, expectedStatus)
  assert.equal(calls, expectedCalls)
  if (expectedStatus !== 200) assert.equal(res.body, expectedStatus === 401 ? 'unauthorized' : 'forbidden')
}

{
  const peer = { id: 'owner', principal: { kind: 'owner' } }
  // DSH 0.3+ WebServer 已认证时直接给出 peer，不再重复调用 admit。
  await testRpcAdmission({ admit() { throw new Error('must not be called') } }, 200, 1, peer)
  await testRpcAdmission({ admit() { throw new Error('must not be called') } }, 403, 0, { id: 'guest', principal: { kind: 'shared' } })
  await testRpcAdmission({ admit: () => ({ rejection: 401 }) }, 401, 0)
  for (const badPeer of [null, 'owner', 1, [], {}, { id: 'owner' }, { principal: null }]) {
    await testRpcAdmission({ admit() { throw new Error('must not be called') } }, 403, 0, badPeer)
  }
  await testRpcAdmission({ admit: () => ({ peer }) }, 200, 1)
  for (const status of [401, 403]) await testRpcAdmission({ admit: () => ({ rejection: status }) }, status, 0)
  const badResults = [undefined, null, false, 1, 'peer', [], {}, { peer: undefined }, { peer: null },
    { peer: 'owner' }, { peer: [] }, { peer: { id: 'guest', principal: { kind: 'shared' } } },
    { rejection: 200 }, { rejection: 500 }, { peer, rejection: 401 },
    Promise.resolve({ peer }), Promise.reject(new Error('async admission failed')),
    { peer, then(resolve) { resolve({ peer }) } }]
  await testRpcAdmission({}, 403, 0)
  await testRpcAdmission({ admit() { throw new Error('admission failed') } }, 403, 0)
  for (const result of badResults) {
    await testRpcAdmission({ admit: () => result }, result?.rejection === 401 ? 401 : 403, 0)
  }
}

const oldHome = process.env.DSH_HOME
const home = await mkdtemp(join(tmpdir(), 'compact-region-host-fixes-'))
process.env.DSH_HOME = home
try {
  {
    const session = fakeSession('failure-notes')
    turn(session, 1, ['outside before'], 'FAIL_OUTSIDE_BEFORE')
    const hidden = turn(session, 2, ['inside old summary'], 'FAIL_HIDDEN')
    const [first, last] = turn(session, 3, ['included first', 'included last'], 'FAIL_INCLUDED')
    turn(session, 4, ['outside after'], 'FAIL_OUTSIDE_AFTER')
    const checkpoint = replace(session, hidden)
    const { rpc, requests } = controller({ sessions: new Map([[session.id, session]]) })
    const selection = { sessionId: session.id, start: checkpoint, end: last }
    const preview = succeeded(await rpc('preview', selection))
    assert.match(preview.selectionToken, /^[\w-]{43}$/)
    assert.equal(preview.count, 3)
    const instruction = requests[0].messages.at(-1).content[0].text
    assert.match(instruction, /FAIL_INCLUDED/)
    assert.equal(instruction.match(/FAIL_INCLUDED/g)?.length, 1)
    assert.doesNotMatch(instruction, /FAIL_HIDDEN|FAIL_OUTSIDE_BEFORE|FAIL_OUTSIDE_AFTER/)
    assert.ok(requests[0].messages.some((item) => item.content[0].text === 'included first'))
    const sibling = fakeSession('other-session')
    // Same ids and payloads as the selected session; only the identity differs.
    turn(sibling, 1, ['outside before'], 'FAIL_OUTSIDE_BEFORE')
    const siblingHidden = turn(sibling, 2, ['inside old summary'], 'FAIL_HIDDEN')
    turn(sibling, 3, ['included first', 'included last'], 'FAIL_INCLUDED')
    turn(sibling, 4, ['outside after'], 'FAIL_OUTSIDE_AFTER')
    replace(sibling, siblingHidden)
    const scoped = controller({ sessions: new Map([[session.id, session], [sibling.id, sibling]]) })
    const baseline = succeeded(await scoped.rpc('preview', selection))
    failureCode(await scoped.rpc('apply', { ...selection, sessionId: sibling.id, selectionToken: baseline.selectionToken, text: baseline.text }), 'stale-range')
    failureCode(await rpc('apply', { ...selection, selectionToken: preview.selectionToken, start: first, text: preview.text }), 'stale-range')
  }

  {
    const session = fakeSession('after-preview')
    const ids = turn(session, 1, ['first', 'middle', 'last'])
    const { rpc } = controller({ sessions: new Map([[session.id, session]]) })
    const selection = { sessionId: session.id, start: ids[0], end: ids[2] }
    const first = succeeded(await rpc('preview', selection))
    failureCode(await rpc('apply', { ...selection, text: first.text }), 'bad-request')
    replace(session, [ids[1]])
    failureCode(await rpc('apply', { ...selection, selectionToken: first.selectionToken, text: first.text }), 'stale-range')
    const second = succeeded(await rpc('preview', selection))
    session.project(ids[0], 'same id, newly projected text')
    failureCode(await rpc('apply', { ...selection, selectionToken: second.selectionToken, text: second.text }), 'stale-range')
    const third = succeeded(await rpc('preview', selection))
    // Even an open new turn after the selection should not invalidate it.
    session.append('turn/start', { turn: 2 })
    user(session, 'new tail')
    const applied = succeeded(await rpc('apply', { ...selection, selectionToken: third.selectionToken, text: 'edited' }))
    assert.equal(applied.shadowed, 3)
    assert.equal(session.events[applied.seq].data.content[0].text.endsWith('\n\nedited'), true)
    failureCode(await rpc('apply', { ...selection, selectionToken: third.selectionToken, text: 'replay' }), 'stale-range')
  }

  for (const mutation of ['middle-replace', 'projection', 'tail-append']) {
    const session = fakeSession(mutation)
    const ids = turn(session, 1, ['head', 'middle', 'last'])
    const started = deferred()
    const resume = deferred()
    const { rpc, requests } = controller({ sessions: new Map([[session.id, session]]), stream() {
      started.resolve()
      return resume.promise
    } })
    const selection = { sessionId: session.id, start: ids[0], end: ids[2] }
    const pending = rpc('preview', selection)
    await Promise.race([started.promise, pending.then((result) => assert.fail(`preview did not reach the fake model: ${JSON.stringify(result)}`))])
    if (mutation === 'middle-replace') replace(session, [ids[1]], 'new middle')
    if (mutation === 'projection') session.project(ids[1], 'new middle')
    if (mutation === 'tail-append') turn(session, 2, ['new tail'])
    assert.equal(requests[0].messages[1].content[0].text, 'middle')
    resume.resolve()
    const result = await pending
    if (mutation === 'tail-append') assert.match(succeeded(result).selectionToken, /^[\w-]{43}$/)
    else failureCode(result, 'stale-range')
  }

  {
    const session = fakeSession('linear-range')
    const keys = []
    for (let n = 1; n <= 1000; n += 1) {
      turn(session, n, [`turn ${n}`])
      keys.push(`t:${n}`)
    }
    assert.equal(computeSlotRange(session, keys).count, 1000)
    assert.equal(session.reads, session.seq + session.surface.nodes.length)
    assert.equal(computeSlots(session).totalTurns, 1000)
    const fragment = fakeSession('unchanged-fragment-behavior')
    const ids = turn(fragment, 1, ['left', 'shadowed', 'right'])
    replace(fragment, [ids[1]])
    assert.deepEqual(computeSlotRange(fragment, ['t:1']), { start: ids[0], end: ids[2], count: 3 })
  }

  {
    const id = 'switching-cold-live'
    const sessions = new Map()
    let cold = fakeSession(id)
    turn(cold, 1, ['cold original'])
    let observations = 0
    const query = {
      async inspectSession(sessionId, read) {
        assert.equal(sessionId, id)
        observations += 1
        const view = read(cold)
        assert.notEqual(typeof view?.then, 'function', 'inspectSession getter must be synchronous')
        return view
      },
      readSession() { assert.fail('modern path must not clone the raw session log') },
      readSurface() { assert.fail('modern path must not read a second cut') },
    }
    const { rpc } = controller({ sessions, query })
    assert.equal(succeeded(await rpc('turns', { sessionId: id })).slots[0].preview, 'cold original')
    const reads = cold.reads
    assert.equal(succeeded(await rpc('turns', { sessionId: id })).slots[0].preview, 'cold original')
    assert.equal(cold.reads, reads, 'derived slots should reuse the same prepared session')
    cold = fakeSession(id)
    const [start] = turn(cold, 1, ['cold updated at same length'])
    assert.equal(succeeded(await rpc('turns', { sessionId: id })).slots[0].preview, 'cold updated at same length')
    const selection = { sessionId: id, start, end: start }
    const preview = succeeded(await rpc('preview', selection))
    const save = { ...selection, selectionToken: preview.selectionToken, text: preview.text }
    failureCode(await rpc('apply', save), 'not-live')
    assert.equal(observations, 6)
    const attached = fakeSession(id)
    turn(attached, 1, ['cold updated at same length'])
    turn(attached, 2, ['new live tail'])
    sessions.set(id, attached)
    assert.equal(succeeded(await rpc('turns', { sessionId: id })).visible.length, 2)
    assert.equal(succeeded(await rpc('apply', save)).shadowed, 1)
    assert.equal(observations, 6, 'live observations bypass cold query completely')
  }

  {
    const past = fakeSession('legacy-cold-read')
    turn(past, 1, ['observed before update'])
    const current = fakeSession(past.id)
    turn(current, 1, ['observed before update'])
    turn(current, 2, ['new durable turn'])
    let rawReads = 0
    let surfaceReads = 0
    const query = {
      async readSession() {
        rawReads += 1
        return { events: rawReads === 1 ? past.events : current.events }
      },
      async readSurface() {
        surfaceReads += 1
        return { capturedThroughSeq: current.seq - 1, events: current.surface.nodes.map((seq) => current.events[seq]) }
      },
    }
    const { rpc } = controller({ query })
    const scope = { sessionId: current.id }
    assert.deepEqual(succeeded(await rpc('turns', scope)).visible, [1, 2])
    assert.equal(rawReads, 2, 'retry rather than merge mismatched cuts')
    assert.equal(surfaceReads, 2)
    turn(current, 3, ['another durable turn'])
    assert.deepEqual(succeeded(await rpc('turns', scope)).visible, [1, 2, 3])
    assert.equal(rawReads, 3, 'legacy reads cannot keep an unversioned cached snapshot')
  }

  {
    const session = fakeSession('archive-endpoint')
    const ids = turn(session, 1, ['archive me'])
    const checkpointSeq = replace(session, ids)
    const { rpc } = controller({ sessions: new Map([[session.id, session]]) })
    const base = { sessionId: session.id }
    assert.equal(succeeded(await rpc('archive', { ...base, checkpointSeq })).items[0].text, 'archive me')
    assert.equal(succeeded(await rpc('archive', { ...base, start: ids[0], end: ids[0] })).items[0].text, 'archive me')
    failureCode(await rpc('archive', { ...base, checkpointSeq: ids[0] }), 'checkpoint-not-found')
    failureCode(await rpc('archive', { ...base, checkpointSeq: 0 }), 'checkpoint-not-found')
    for (const invalid of [null, -0, -1, 0.5, '4', Number.MAX_SAFE_INTEGER + 1]) {
      failureCode(await rpc('archive', { ...base, checkpointSeq: invalid }), 'bad-request')
    }
  }
  {
    const session = fakeSession('failure-ownership')
    const [left, right] = turn(session, 1, ['left', 'right'], 'PARTIAL_FAILURE')
    turn(session, 2, [], 'EMPTY_FAILURE_1')
    turn(session, 3, [], 'EMPTY_FAILURE_2')
    const [next] = turn(session, 4, ['next'])
    const { rpc, requests } = controller({ sessions: new Map([[session.id, session]]) })
    const base = { sessionId: session.id }
    const leftPreview = succeeded(await rpc('preview', { ...base, start: left, end: left }))
    assert.doesNotMatch(requests.at(-1).messages.at(-1).content[0].text, /PARTIAL_FAILURE|EMPTY_FAILURE/)
    const rightPreview = succeeded(await rpc('preview', { ...base, start: right, end: right }))
    assert.match(requests.at(-1).messages.at(-1).content[0].text, /PARTIAL_FAILURE[\s\S]*EMPTY_FAILURE_1[\s\S]*EMPTY_FAILURE_2/)
    const leftCard = succeeded(await rpc('apply', { ...base, start: left, end: left, text: leftPreview.text, selectionToken: leftPreview.selectionToken })).seq
    assert.deepEqual(succeeded(await rpc('turns', base)).hiddenFailures, [])
    assert.deepEqual(succeeded(await rpc('archive', { ...base, checkpointSeq: leftCard })).items.map((item) => item.kind), ['user'])
    const rightCard = succeeded(await rpc('apply', { ...base, start: right, end: right, text: rightPreview.text, selectionToken: rightPreview.selectionToken })).seq
    assert.deepEqual(succeeded(await rpc('turns', base)).hiddenFailures, [1, 2, 3])
    assert.deepEqual(succeeded(await rpc('archive', { ...base, checkpointSeq: rightCard })).items.map((item) => item.kind), ['user', 'turn-error', 'turn-error', 'turn-error'])
    turn(session, 5, [], 'AFTER_CARD')
    assert.deepEqual(succeeded(await rpc('turns', base)).hiddenFailures, [1, 2, 3])
    const outer = replace(session, [leftCard, rightCard, next])
    assert.deepEqual(succeeded(await rpc('turns', base)).hiddenFailures, [1, 2, 3, 5])
    assert.deepEqual(succeeded(await rpc('archive', { ...base, checkpointSeq: outer })).items.map((item) => item.kind), ['checkpoint', 'checkpoint', 'user', 'turn-error'])
    assert.deepEqual(succeeded(await rpc('archive', { ...base, checkpointSeq: rightCard })).items.map((item) => item.kind), ['user', 'turn-error', 'turn-error', 'turn-error'])
  }

  console.log('Host fixes passed: selection tokens, failures, linear ranges, cold freshness, archive RPC')
} finally {
  if (oldHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = oldHome
  await rm(home, { recursive: true, force: true })
}
