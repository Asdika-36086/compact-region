// Opt-in integration test: start the installed Desktop CLI as an isolated DSH Web.
// Run with npm run test:web. It does not open a browser or contact a model provider.
import { strict as assert } from 'node:assert'
import { spawn, spawnSync } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { COLD_SESSION_ID, PROVIDER, SESSION_ID, SUMMARY, TURNS, TURN_FAILURE, WORKFLOW_SESSION_ID } from './dsh-web-fixture.mjs'
import { createSessionWorkflows } from '../src/client/selection/workflows.js'

const repo = fileURLToPath(new URL('../', import.meta.url))
const fixture = fileURLToPath(new URL('./dsh-web-fixture.mjs', import.meta.url))
const desktop = process.env.DSH_NODE_EXECUTABLE || join(process.env.LOCALAPPDATA || '', 'Programs', 'DeepSeek Harness', 'DeepSeek Harness.exe')
const cli = join(dirname(desktop), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
assert.equal(process.platform, 'win32', 'This smoke test currently expects the Windows Desktop installation.')
assert.ok(process.env.npm_execpath, 'Run through npm run test:web.')
await access(desktop)
const root = await mkdtemp(join(tmpdir(), 'compact-region-web-'))
const home = join(root, 'home')
const workspace = join(root, 'workspace')
const profileName = 'compact-test'
const profile = join(home, 'profiles', profileName)
const installed = join(profile, 'node_modules', 'compact-region')
const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|pathext|systemroot|windir|comspec|systemdrive|programdata|programfiles(?:\(x86\))?|programw6432|number_of_processors|processor_architecture)$/i.test(key)))
Object.assign(safeEnv, {
  DSH_HOME: home,
  DSH_AGENTS_HOME: join(root, 'agents'),
  USERPROFILE: root, HOME: root,
  APPDATA: join(root, 'appdata'), LOCALAPPDATA: join(root, 'localappdata'),
  TEMP: join(root, 'tmp'), TMP: join(root, 'tmp'),
  ELECTRON_RUN_AS_NODE: '1',
  DSH_COMPACT_REGION_FIXTURE: '1',
})
let child
let closed
let log = ''
let childError

function run(file, args, options = {}) {
  const proc = spawnSync(file, args, { encoding: 'utf8', timeout: 25_000, windowsHide: true, ...options })
  if (proc.error || proc.status !== 0) {
    throw new Error(`${basename(file)} failed: ${proc.error?.message ?? proc.stderr ?? proc.status}`)
  }
  return proc.stdout
}

try {
  await Promise.all([installed, workspace, safeEnv.APPDATA, safeEnv.LOCALAPPDATA, safeEnv.TEMP, safeEnv.DSH_AGENTS_HOME].map((path) => mkdir(path, { recursive: true })))
  // Mount an actual pack result, not a repo symlink. Runtime peers come from the
  // installation, so a missing file in package.json's whitelist fails here.
  const [pack] = JSON.parse(run(process.execPath, [process.env.npm_execpath, 'pack', '--json', '--ignore-scripts', '--offline', '--pack-destination', root], { cwd: repo }))
  assert.equal(basename(pack.filename), pack.filename)
  run('tar.exe', ['-xf', join(root, pack.filename), '--strip-components', '1', '-C', installed])
  await writeFile(join(profile, 'package.json'), JSON.stringify({
    name: 'dsh-profile-compact-test', private: true, type: 'module',
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'compact-region'] } },
  }))
  const disabled = ['llm-pi-ai', 'llm-deepseek', 'llm-deepseek-account', 'session-title-llm']
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    ...disabled.map((id) => ({ id, disabled: true })),
    { insert: [{ id: 'compact-region-web-fixture', name: fixture }] },
  ]))
  child = spawn(desktop, ['--expose-internals', cli, '--profile', profileName, '--port', '0', '--host', '127.0.0.1', '--no-open'], {
    env: safeEnv, cwd: workspace, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  })
  child.on('error', (error) => { childError = error })
  closed = new Promise((resolve) => child.once('close', resolve))
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8')
    stream.on('data', (text) => { log = (log + text).slice(-40_000) })
  }
  let login
  const deadline = Date.now() + 45_000
  while (Date.now() < deadline && !login) {
    if (childError) throw childError
    if (child.exitCode !== null) throw new Error(`DSH exited during startup (${child.exitCode}).`)
    login = /http:\/\/127\.0\.0\.1:\d+\/?\?token=[A-Za-z0-9_-]+/.exec(log)?.[0]
    if (!login) await delay(100)
  }
  assert.ok(login, 'DSH did not publish a loopback startup URL.')
  const base = new URL(login).origin
  const authenticated = await fetch(login, { redirect: 'manual', signal: AbortSignal.timeout(8000) })
  assert.ok([302, 303, 307, 308].includes(authenticated.status), 'Expected token-to-cookie redirect.')
  const cookie = authenticated.headers.getSetCookie().map((item) => item.split(';', 1)[0]).join('; ')
  assert.ok(cookie, 'DSH did not issue a cookie for the isolated test.')
  const get = (url, accept = '*/*') => fetch(url, { headers: { cookie, accept }, signal: AbortSignal.timeout(8000) })
  const response = await get(new URL('/', base), 'text/html')
  assert.equal(response.status, 200)
  const page = await response.text()
  const title = /<title[^>]*>([^<]*)/i.exec(page)?.[1]
  assert.ok(page.includes('__DSH_BOOT__'), `Missing actual DSH Web bootstrap (${response.headers.get('content-type')}; title=${title ?? 'none'}).`)
  const paths = [...new Set(Array.from(page.matchAll(/["'](\/?plugins\/\?\?[^"']*compact-region[^"']*)["']/g), ([, src]) => src.replaceAll('&amp;', '&')))];
  assert.ok(paths.length > 0, 'The Web boot graph did not include compact-region in a client combo.')
  const built = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  let served = false
  for (const path of paths) {
    const url = new URL(path, base)
    assert.equal(url.origin, base)
    const script = await get(url)
    if (script.ok && (await script.text()).includes(built.trim())) { served = true; break }
  }
  assert.ok(served, 'Actual DSH did not serve the packaged compact-region Client bundle.')
  console.log('ok   Isolated DSH Web bootstrap and packed Client bundle')

  let rpcId = 0
  async function rawRpc(method, payload, signal) {
    const id = `compact-smoke-${++rpcId}`
    const timeout = AbortSignal.timeout(8000)
    const result = await fetch(`${base}/compact-region/${method}`, {
      method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: id, method, payload }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (result.status !== 200) {
      throw new Error(`${method}: HTTP ${result.status}: ${await result.text()}`)
    }
    const body = await result.json()
    assert.equal(body.rpcId, id)
    return body
  }
  async function rpc(method, payload = {}, errorCode) {
    const body = await rawRpc(method, payload)
    if (errorCode !== undefined) {
      assert.equal(body.result?.ok, false, `${method}: expected rejection`)
      assert.equal(body.result.error?.code, errorCode)
      return body.result.error
    }
    assert.equal(body.result?.ok, true, `${method}: ${JSON.stringify(body.result?.error)}`)
    return body.result.value
  }
  assert.equal((await rpc('state')).config.value.language, 'en')
  assert.equal((await rpc('config/set', { language: 'zh' })).config.value.language, 'zh')
  assert.equal((await rpc('ui')).language, 'zh')
  assert.equal((await rpc('config/reset')).config.value.language, 'en')
  console.log('ok   Host configuration, language switch and reset over HTTP')

  const started = Promise.withResolvers()
  const workflows = createSessionWorkflows({ uiText: key => key, getRpc: () => ({
    async call(_channel, endpoint, payload, signal) {
      const response = rawRpc(endpoint, payload, signal)
      if (endpoint === 'preview' && payload.sessionId === WORKFLOW_SESSION_ID) started.resolve(signal)
      return (await response).result
    },
  }) })
  function openWorkflow(id, turn) {
    return new Promise((resolve, reject) => {
      const deadline = setTimeout(() => finish(new Error('Unable to load workflow: ' + id)), 7000)
      const stop = workflows.subscribe(id, record => {
        if (record?.state.phase === 'selecting') finish(null, record)
        else if (record?.state.phase === 'load-error') finish(new Error(record.state.note))
      })
      function finish(error, record) {
        clearTimeout(deadline)
        stop()
        if (error) reject(error)
        else resolve(record)
      }
      workflows.open(id, turn)
    })
  }
  try {
    const a = await openWorkflow(WORKFLOW_SESSION_ID, 1)
    const observed = []
    const stop = workflows.subscribe(a.sessionId, current => observed.push(current?.state.phase))
    const pending = a.generate()
    const signal = await Promise.race([started.promise, pending.then(() => assert.fail('slow preview never started'))])
    stop()
    const b = await openWorkflow(SESSION_ID, 3)
    assert.equal(await b.generate(), true)
    b.setDraft('B has its own edited preview')
    assert.equal(signal.aborted, false)
    assert.equal(await pending, true)
    assert.ok(observed.length > 0 && observed.every(phase => phase === 'generating'))
    const restored = workflows.get(WORKFLOW_SESSION_ID)
    assert.equal(restored, a)
    assert.equal(restored.state.dialog.text, SUMMARY)
    assert.equal(b.state.dialog.text, 'B has its own edited preview')
  } finally {
    workflows.dispose()
  }
  console.log('ok   Slow preview completed with no subscriber while another real DSH session used its own workflow')

  const scope = { sessionId: SESSION_ID }
  const turns = await rpc('turns', scope)
  assert.deepEqual(turns.visible, [1, 2, 3])
  const keys = { ...scope, keys: ['t:1'] }
  const range = await rpc('range', keys)
  const measure = await rpc('measure', keys)
  assert.ok(measure.tokens > 0)
  const selection = { ...scope, start: range.start, end: range.end }
  const preview = await rpc('preview', selection)
  assert.equal(preview.provider, PROVIDER)
  assert.equal(preview.text, SUMMARY)
  const edited = `${preview.text} edited by smoke test`
  await rpc('apply', { ...selection, text: edited }, 'compact-region/bad-request')
  const applied = await rpc('apply', { ...selection, text: edited, selectionToken: preview.selectionToken })
  assert.ok(applied.shadowed > 0)
  const updated = await rpc('turns', scope)
  assert.deepEqual(updated.visible, [2, 3])
  assert.equal(updated.slots.find((slot) => slot.kind === 'checkpoint' && slot.seq === applied.seq)?.summary, edited)
  const archive = await rpc('archive', { ...scope, checkpointSeq: applied.seq })
  assert.ok(archive.items.some((item) => item.kind === 'user' && item.text === TURNS[0].user))
  assert.ok(archive.items.some((item) => item.kind === 'assistant' && item.text === TURNS[0].assistant))
  assert.ok(!archive.items.some((item) => item.text === TURNS[1].user))
  assert.deepEqual((await rpc('archive', selection)).items, archive.items)
  console.log('ok   Live fixture: turns → range/measure → deterministic preview → edited checkpoint → original archive')

  const wide = await rpc('range', { ...scope, keys: [`c:${applied.seq}`, 't:2', 't:3'] })
  const wideSelection = { ...scope, start: wide.start, end: wide.end }
  assert.ok(wide.start > wide.end, 'fixture must exercise inverted event ids in current surface order')
  const stale = await rpc('preview', wideSelection)
  const middle = await rpc('range', { ...scope, keys: ['t:2'] })
  const middleSelection = { ...scope, start: middle.start, end: middle.end }
  const middlePreview = await rpc('preview', middleSelection)
  assert.ok(middlePreview.text.includes(TURN_FAILURE), 'selected turn failure must reach the fake model')
  const middleCard = await rpc('apply', { ...middleSelection, text: 'middle checkpoint', selectionToken: middlePreview.selectionToken })
  await rpc('apply', { ...wideSelection, text: 'stale', selectionToken: stale.selectionToken }, 'compact-region/stale-range')
  const fresh = await rpc('preview', wideSelection)
  assert.equal(fresh.text, SUMMARY, 'failures inside existing checkpoints must not be added again')
  const outer = await rpc('apply', { ...wideSelection, text: 'outer checkpoint', selectionToken: fresh.selectionToken })
  const nested = await rpc('archive', { ...scope, checkpointSeq: outer.seq })
  assert.deepEqual(nested.items.map((item) => item.kind), ['checkpoint', 'checkpoint', 'user', 'assistant'])
  assert.deepEqual(nested.items.slice(0, 2).map((item) => item.seq), [applied.seq, middleCard.seq])
  assert.equal(nested.items[2].text, TURNS[2].user)
  assert.deepEqual((await rpc('archive', wideSelection)).items, nested.items)
  console.log('ok   Nested archive preserves surface order and stale preview is rejected with unchanged endpoints')

  const coldScope = { sessionId: COLD_SESSION_ID }
  const cold = await rpc('turns', coldScope)
  assert.deepEqual(cold.visible, [])
  assert.deepEqual(await rpc('turns', coldScope), cold)
  const coldCard = cold.slots.find((slot) => slot.kind === 'checkpoint')
  assert.ok(coldCard)
  assert.equal(coldCard.summary, 'cold checkpoint')
  const coldArchive = await rpc('archive', { ...coldScope, checkpointSeq: coldCard.seq })
  assert.deepEqual(coldArchive.items.map(({ text }) => text), [TURNS[0].user, TURNS[0].assistant])
  await rpc('apply', { ...coldScope, start: coldCard.seq, end: coldCard.seq, text: 'must not write' }, 'compact-region/not-live')
  console.log('ok   Cold archive and slots read through the installed DSH query service')
} catch (error) {
  const safeLog = (log + '\n' + (error?.stack ?? String(error))).replace(/([?&]token=)[^\s"'&<>]+/g, '$1[redacted]')
  console.error(safeLog.slice(-6500))
  process.exitCode = 1
} finally {
  if (child && child.pid && child.exitCode === null && child.signalCode === null) {
    spawnSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, timeout: 5000, stdio: 'ignore' })
  }
  if (closed) {
    const stopped = await Promise.race([closed.then(() => true), delay(5000, false, { ref: false })])
    assert.ok(stopped, 'Isolated DSH process did not stop.')
  }
  assert.ok(basename(root).startsWith('compact-region-web-') && dirname(root) === tmpdir(), 'Unexpected smoke cleanup directory')
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
