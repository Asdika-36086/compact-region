// Isolated DSH Web smoke fixture. Load only as an extra Host row in the test profile.
import { setTimeout as delay } from 'node:timers/promises'

export const name = 'compact-region-web-fixture'
export const inject = ['llm', 'sessions', 'sessionPersistence', 'workspaceRegistry']

export const SESSION_ID = '00000000-0000-4000-8000-000000000001'
export const COLD_SESSION_ID = '00000000-0000-4000-8000-000000000002'
export const WORKFLOW_SESSION_ID = '00000000-0000-4000-8000-000000000003'
export const PROVIDER = 'compact-region-fixture'
export const MODEL = 'fixed-summary'
export const SUMMARY = 'CR_FIXTURE_SUMMARY'
export const TURN_FAILURE = 'CR_FIXTURE_TURN_FAILURE'
export const WORKSPACE_TITLE = 'Compact Region Fixture'
export const TURNS = Object.freeze([
  Object.freeze({ user: 'CR_FIXTURE_FIRST_USER', assistant: 'CR_FIXTURE_FIRST_ASSISTANT' }),
  Object.freeze({ user: 'CR_FIXTURE_SECOND_USER', assistant: 'CR_FIXTURE_SECOND_ASSISTANT' }),
  Object.freeze({ user: 'CR_FIXTURE_THIRD_USER', assistant: 'CR_FIXTURE_THIRD_ASSISTANT' }),
])

const CONTEXT_WINDOW = 8192
const textBlock = (text) => ({ type: 'text', text })
const modelInfo = { provider: PROVIDER, id: MODEL, name: 'Fixed summary', inputModalities: ['text'] }
const startText = { type: 'block-start', index: 0, blockType: 'text' }
const endText = (text) => ({ type: 'block-end', index: 0, block: textBlock(text) })
const finish = { type: 'finish', reason: { kind: 'stop' } }

// LlmAdapter's structural contract. No provider SDK, credentials, or network I/O.
const adapter = {
  providerInfo: () => ({ id: PROVIDER, name: WORKSPACE_TITLE }),
  providerRetryPolicy: () => undefined,
  listModels: async () => [modelInfo],
  async resolveModel(provider, model, signal) {
    signal?.throwIfAborted()
    if (provider !== PROVIDER || model !== MODEL) throw new Error('Unexpected fixture model')
    return { ...modelInfo, context: { contextWindow: CONTEXT_WINDOW } }
  },
  async prepareCall(provider, model, signal) {
    return { model: await this.resolveModel(provider, model, signal), stream: this.stream }
  },
  async *stream({ provider, model, purpose, sessionId, signal, messages }) {
    signal?.throwIfAborted()
    if (provider !== PROVIDER || model !== MODEL || purpose !== 'compaction' ||
        (sessionId !== SESSION_ID && sessionId !== WORKFLOW_SESSION_ID)) {
      throw new Error('The fixture adapter only serves compaction for synthetic sessions')
    }
    if (sessionId === WORKFLOW_SESSION_ID) await delay(400, undefined, { signal })
    const instruction = messages.at(-1)?.content[0]?.text ?? ''
    const text = instruction.includes(TURN_FAILURE) ? `${SUMMARY}: ${TURN_FAILURE}` : SUMMARY
    yield startText
    yield { type: 'text-delta', index: 0, text }
    yield endText(text)
    yield finish
  },
}

function seedTurn(session, turn, { user, assistant }) {
  const step = 1
  const time = Date.now()
  const items = [
    ['turn/start', { turn }],
    ['step/start', { turn, step }],
  ]
  if (turn === 1) {
    items.push(['system/message', {
      turn, step, message: { id: 'compact-region-fixture-system', role: 'system', content: [], source: { kind: 'system-prompt' } },
    }, { surfaceOp: 'append' }])
  }
  items.push(['user/message', {
    id: `compact-region-fixture-user-${turn}`, role: 'user', content: [textBlock(user)], source: { kind: 'user' },
  }, { surfaceOp: 'append' }])
  if (turn === 1) {
    items.push(
      ['request/header', { header: { config: { provider: PROVIDER, model: MODEL } }, reason: 'initial' }],
      ['request/context', { provider: PROVIDER, model: MODEL, contextWindow: CONTEXT_WINDOW }],
    )
  }
  items.push(
    ['assistant/message', {
      turn, step,
      message: {
        id: `compact-region-fixture-assistant-${turn}`, role: 'assistant', content: [textBlock(assistant)],
        source: { kind: 'model', provider: PROVIDER, model: MODEL },
      },
      stream: [
        { type: 'chunk', time, chunk: startText },
        { type: 'text-chunks', time0: time, index: 0, dt: [], texts: [assistant] },
        { type: 'chunk', time, chunk: endText(assistant) },
        { type: 'chunk', time, chunk: finish },
      ],
    }, { surfaceOp: 'append' }],
    ['step/end', { turn, step }],
    ['turn/end', { turn, reason: turn === 2
      ? { kind: 'error', error: { code: 'FIXTURE_ERROR', message: TURN_FAILURE } }
      : { kind: 'completed' } }],
  )
  session.append(items)
}

export async function apply(ctx) {
  const profile = ctx.get('profileContext')?.name
  if (process.env.DSH_COMPACT_REGION_FIXTURE !== '1' || typeof profile !== 'string' || profile.toLowerCase() === 'desktop') {
    throw new Error('Load this fixture only in an isolated CLI profile with DSH_COMPACT_REGION_FIXTURE=1')
  }

  ctx.effect(() => ctx.llm.registerAdapter([PROVIDER], adapter), 'fixture model adapter')
  const cwd = process.cwd()
  const workspace = await ctx.workspaceRegistry.create(cwd, WORKSPACE_TITLE)
  const session = ctx.sessions.create(SESSION_ID, { meta: { cwd } })
  for (const [index, turn] of TURNS.entries()) seedTurn(session, index + 1, turn)
  await ctx.sessions.flush(session)
  await workspace.attachSession(SESSION_ID)

  const workflow = ctx.sessions.create(WORKFLOW_SESSION_ID, { meta: { cwd } })
  seedTurn(workflow, 1, TURNS[0])
  await ctx.sessions.flush(workflow)
  await workspace.attachSession(WORKFLOW_SESSION_ID)

  const cold = ctx.sessions.prepare(COLD_SESSION_ID, { meta: { cwd } })
  const detach = ctx.sessions.enter(cold)
  try {
    ctx.sessions.announce(cold)
    seedTurn(cold, 1, TURNS[0])
    const [from, to] = cold.surface.nodes.slice(1)
    cold.append('user/message', {
      id: 'compact-region-cold-checkpoint', role: 'user', content: [textBlock('cold checkpoint')], source: { kind: 'compact-region' },
    }, { surfaceOp: { op: 'replace', startSeq: from, endSeq: to }, sourceEventSeqs: [from, to] })
  } finally {
    detach()
  }
  const handle = await ctx.sessionPersistence.create(cold.header)
  try {
    await handle.append(cold.snapshotEvents())
    await handle.flush()
  } finally {
    await handle.close()
  }
  await workspace.attachSession(COLD_SESSION_ID)
}
