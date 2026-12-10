/**
 * compact-region — Host half.
 *
 * Facts and one write, all over one Session:
 *
 *   turns        which turns are still visible, in surface order, and which
 *                ones survive only in the log;
 *   checkpoints  every replacement user message already on the surface;
 *   range        the contiguous surface span covered by a run of slots;
 *   preview      summarize the visible history up to the range end;
 *   apply        append the checkpoint that replaces that span;
 *   archive      the original messages that span replaced, for the sidebar.
 *
 * "preview" is the only place that talks to a model; "apply" is the only place
 * that writes. Everything else is read-only, and works on a cold session too.
 */

import { randomBytes, randomUUID } from 'node:crypto'
import { computeCheckpoints, computeRange, computeSlotRange, computeTurns, CHECKPOINT_PREAMBLE } from './stats.js'
import { archiveOf, archiveOfCheckpoint } from './host/archive.js'
import { DEFAULT_CONFIG, listLanguagePacks, readConfig, resolvePack, writeConfig } from './host/config-i18n.js'
import { CHANNEL, serveRpc } from './host/rpc.js'
import { captureSelection, hiddenCommandIds, slotPreviews, spanStats, withPreviews } from './host/selection-read.js'
import { coldSession, openTurn } from './host/session-read.js'
import { hiddenFailures } from './host/replay.js'
import { summarize, summaryInputOf } from './host/summary.js'

export const name = 'compact-region'

// Settings 是宿主提供的服务：声明 Config 之后，配置项才会被登记成一个
// 可服务的 namespace，插件页那张卡片才有内容可读写。
export const inject = ['settings']

export { archiveOf, computeCheckpoints, computeRange, computeSlotRange, computeTurns, listLanguagePacks, readConfig, resolvePack, slotPreviews, spanStats, writeConfig }
export { Config } from './host/config-i18n.js'

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

function runningTurnFailure(session, endSeq) {
  const running = openTurn(session)
  if (running === null || endSeq < running.seq) return null
  return failure('compact-region/turn-running', '最后一个轮次还在运行，等它结束后再压缩。')
}

function staleRange() {
  return failure('compact-region/stale-range', 'the selected range changed; generate a new preview')
}

export function apply(ctx, config) {
  ctx.inject(['connection', 'webServer'], (scope) => {
    const connection = scope.connection ?? scope.root?.connection ?? scope.get('connection')
    const webServer = scope.webServer
    if (connection === undefined) return

    const tokenKey = randomBytes(32)
    // A weak key avoids retaining sessions after unload. On current DSH the
    // query service uses a bounded revision-keyed cache of prepared sessions.
    const views = new WeakMap()
    const liveSession = (id) => scope.get('sessions')?.get?.(id)

    function viewOf(session) {
      const surface = session.surface
      const stamp = `${session.seq}:${surface.replaceGeneration}:${surface.contentGeneration}`
      let entry = views.get(session)
      if (entry === undefined || entry.stamp !== stamp) {
        entry = { stamp }
        views.set(session, entry)
      }
      return entry
    }

    async function withSession(sessionId, read) {
      const live = liveSession(sessionId)
      if (live !== undefined) return read(live, true)
      const query = scope.get('sessionQuery')
      if (query === undefined) {
        return failure('compact-region/no-session', 'session is not live and sessionQuery is unavailable')
      }
      if (typeof query.inspectSession === 'function') {
        // This work runs at one fresh cut. Do not retain the prepared Session
        // or return a Promise from the getter; only the derived value escapes.
        return query.inspectSession(sessionId, (session) => {
          const attached = liveSession(sessionId)
          return attached === undefined ? read(session, false) : read(attached, true)
        })
      }

      // Compatibility with older query providers. Never reuse an assembled
      // cold log merely because its length matches an earlier read.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const raw = await query.readSession(sessionId)
        const surface = await query.readSurface(sessionId)
        const attached = liveSession(sessionId)
        if (attached !== undefined) return read(attached, true)
        const endSeq = raw.events.at(-1)?.seq ?? null
        if (surface.capturedThroughSeq !== undefined && surface.capturedThroughSeq !== endSeq) continue
        if (surface.events.some((event) => endSeq === null || event.seq > endSeq)) continue
        return read(coldSession(sessionId, raw.events, surface.events), false)
      }
      return failure('compact-region/stale-session', 'session changed while history was being read; try again')
    }

    const handler = async (endpoint, payload) => {
      try {
        // 语言包跟会话无关，先答，免得被下面的 sessionId 校验挡掉。
        if (endpoint === 'languages') return { ok: true, value: await listLanguagePacks() }
        // 只要界面文案和当前语言：客户端启动时先问一次，不写任何文件。
        if (endpoint === 'ui') {
          const config = await readConfig()
          const pack = await resolvePack(config.value.language)
          return { ok: true, value: { language: config.value.language, ui: pack.ui } }
        }
        // 面板要用的全量状态：目录 + 语言包 + 当前配置，一次取齐。
        if (endpoint === 'state') {
          const packs = await listLanguagePacks()
          let config = await readConfig()
          if (config.source === 'default' && config.problem === undefined) {
            // 第一次打开面板：把默认值和当前值各落一份，之后目录里就有两个
            // 文件可看可改；写失败也不影响这次读取。
            try {
              config = await writeConfig({})
            } catch (error) {}
          }
          return { ok: true, value: { dir: packs.dir, packs: packs.packs, config, ui: (await resolvePack(config.value.language)).ui } }
        }
        if (endpoint === 'config/reset') {
          // 重置：把当前值改回代码里的默认值，config.default.json 保持不动。
          const config = await writeConfig({ ...DEFAULT_CONFIG })
          const packs = await listLanguagePacks()
          return { ok: true, value: { dir: packs.dir, packs: packs.packs, config, ui: (await resolvePack(config.value.language)).ui } }
        }
        if (endpoint === 'config/set') {
          const language = payload?.language
          if (typeof language !== 'string' || language.length === 0) {
            return failure('compact-region/bad-request', 'language must be a non-empty string')
          }
          const config = await writeConfig({ language })
          const packs = await listLanguagePacks()
          return { ok: true, value: { dir: packs.dir, packs: packs.packs, config, ui: (await resolvePack(config.value.language)).ui } }
        }
        const sessionId = payload?.sessionId
        if (typeof sessionId !== 'string' || sessionId.length === 0) {
          return failure('compact-region/bad-request', 'sessionId must be a non-empty string')
        }
        if (endpoint === 'preview') {
          const start = payload?.start
          const end = payload?.end
          if (!Number.isInteger(start) || !Number.isInteger(end)) {
            return failure('compact-region/bad-request', 'start and end must be integers')
          }
          const llm = scope.get('llm')
          const prepared = await withSession(sessionId, (session) => {
            const selection = captureSelection(session, start, end, tokenKey)
            if (selection === null) return staleRange()
            const running = runningTurnFailure(session, end)
            if (running !== null) return running
            if (llm === undefined || typeof llm.stream !== 'function') {
              return failure('compact-region/no-llm', 'the llm service is not available here')
            }
            return {
              ok: true,
              value: { input: summaryInputOf(session, selection), count: selection.ids.length, token: selection.token },
            }
          })
          if (!prepared.ok) return prepared
          const { input, count, token } = prepared.value
          const summary = await summarize(llm, input, payload?.signal)
          // A later projection can edit a selected message without changing its
          // seq. Recompute against the latest source, but never sign that newer
          // selection on behalf of a summary generated for the old snapshot.
          return await withSession(sessionId, (session) => {
            if (captureSelection(session, start, end, tokenKey)?.token !== token) return staleRange()
            const running = runningTurnFailure(session, end)
            if (running !== null) return running
            return { ok: true, value: { ...summary, start, end, count, selectionToken: token } }
          })
        }
        return await withSession(sessionId, (session, live) => {
          if (endpoint === 'turns') {
            const entry = viewOf(session)
            entry.turns ??= withPreviews(session, computeTurns(session))
            entry.hiddenCommands ??= hiddenCommandIds(session)
            entry.hiddenFailures ??= hiddenFailures(session)
            return { ok: true, value: { ...entry.turns, hiddenCommands: entry.hiddenCommands, hiddenFailures: entry.hiddenFailures, source: 'compact-region' } }
          }
          if (endpoint === 'measure') {
            const keys = Array.isArray(payload?.keys) ? payload.keys : []
            if (keys.length === 0) return { ok: true, value: { chars: 0, tokens: 0, messages: 0 } }
            const span = computeSlotRange(session, keys)
            if (span === null) return { ok: true, value: { chars: 0, tokens: 0, messages: 0 } }
            return { ok: true, value: spanStats(session, span.start, span.end) }
          }
          if (endpoint === 'checkpoints') {
            const entry = viewOf(session)
            entry.checkpoints ??= computeCheckpoints(session)
            return { ok: true, value: { ...entry.checkpoints, source: 'compact-region' } }
          }
          if (endpoint === 'range') {
            const keys = payload?.keys
            if (!Array.isArray(keys) || keys.length === 0) {
              return failure('compact-region/bad-request', 'keys must be a non-empty array')
            }
            const range = computeSlotRange(session, keys)
            if (range === null) return failure('compact-region/no-range', 'the selected slots are not on the surface')
            // A lone checkpoint cannot be compressed by itself.
            if (keys.length === 1 && String(keys[0]).charAt(0) === 'c') {
              return failure('compact-region/single-checkpoint', '单个压缩轮次不能再压缩，请连同前后轮次一起选')
            }
            const running = runningTurnFailure(session, range.end)
            if (running !== null) return running
            return { ok: true, value: { ...range, source: 'compact-region' } }
          }
          if (endpoint === 'archive') {
            const checkpointSeq = payload?.checkpointSeq
            if (checkpointSeq !== undefined) {
              if (!Number.isSafeInteger(checkpointSeq) || checkpointSeq < 0 || Object.is(checkpointSeq, -0)) {
                return failure('compact-region/bad-request', 'checkpointSeq must be a non-negative safe integer')
              }
              const archive = archiveOfCheckpoint(session, checkpointSeq)
              if (archive === null) return failure('compact-region/checkpoint-not-found', 'checkpoint was not found in the session history')
              return { ok: true, value: archive }
            }
            const start = payload?.start
            const end = payload?.end
            if (!Number.isInteger(start) || !Number.isInteger(end)) {
              return failure('compact-region/bad-request', 'start and end must be integers')
            }
            return { ok: true, value: archiveOf(session, start, end) }
          }
          if (endpoint === 'apply') {
            if (!live) {
              return failure('compact-region/not-live', '这个会话没有激活，先在这里发一条消息，再回来压缩。')
            }
            const start = payload?.start
            const end = payload?.end
            const text = typeof payload?.text === 'string' ? payload.text.trim() : ''
            const selectionToken = payload?.selectionToken
            if (!Number.isInteger(start) || !Number.isInteger(end) || text.length === 0 || typeof selectionToken !== 'string' || !/^[\w-]{43}$/.test(selectionToken)) {
              return failure('compact-region/bad-request', 'start, end, a non-empty text and selectionToken are required')
            }
            const selection = captureSelection(session, start, end, tokenKey)
            if (selection === null || selection.token !== selectionToken) return staleRange()
            const running = runningTurnFailure(session, end)
            if (running !== null) return running

            // Validate and append in the same synchronous Session observation.
            const message = {
              id: `compact-region-${randomUUID()}`,
              role: 'user',
              content: [{ type: 'text', text: `${CHECKPOINT_PREAMBLE}\n\n${text}` }],
              source: { kind: 'compact-region' },
            }
            const event = session.append('user/message', message, {
              surfaceOp: { op: 'replace', startSeq: start, endSeq: end },
              sourceEventSeqs: selection.ids,
            })
            views.delete(session)
            return { ok: true, value: { seq: event.seq, shadowed: selection.ids.length } }
          }
          return failure('compact-region/unknown-endpoint', String(endpoint))
        })
      } catch (error) {
        return failure('compact-region/failed', String(error?.message ?? error))
      }
    }
    if (webServer !== undefined && typeof webServer.register === 'function') {
      // Primary transport: our own prefix route on the live host web server.
      ctx.effect(() => serveRpc(webServer, connection, handler), 'compact-region rpc')
    } else if (connection.rpc !== undefined) {
      // Fallback for builds where the Connection service still mounts channels.
      ctx.effect(() => connection.rpc.handle(CHANNEL, handler), 'compact-region rpc')
    }
  })
}
