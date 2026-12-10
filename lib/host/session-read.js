import { replaySelection, replaySurface } from './replay.js'

/** 从一条消息里取出可读文本（工具调用渲染成一行摘要），同 compact-last。 */
export function messageText(message) {
  if (!Array.isArray(message?.content)) return ''
  const parts = []
  for (const part of message.content) {
    if (part?.type === 'text' && typeof part.text === 'string') parts.push(part.text)
    else if (part?.type === 'tool-call') parts.push(`[调用工具 ${part.name}]`)
  }
  return parts.join('\n').trim()
}

/**
 * A turn's failure, in the same shape DSH's own `turn-error` node uses: a
 * recorded error, a sign-out cancellation, or a turn that restart recovery
 * closed when the process exited. Returns null for a turn that ended normally.
 */
export function turnFailureOf(event) {
  if (event?.type !== 'turn/end') return null
  const reason = event.data?.reason
  const kind = reason?.kind
  let message = ''
  let code = ''
  if (kind === 'error') {
    const error = reason.error ?? {}
    message = typeof error.message === 'string' && error.message.length > 0 ? error.message : 'error'
    code = typeof error.code === 'string' ? error.code : ''
  } else if (kind === 'aborted') {
    const inner = reason.reason
    if (!(inner?.kind === 'hook' && inner.reason === 'deepseek-account/signed-out')) return null
    message = 'Stopped because you signed out of DeepSeek.'
    code = 'ACCOUNT_SIGNED_OUT'
  } else if (kind === 'interrupted') {
    message = 'The DSH process exited before this turn finished.'
    code = 'INTERRUPTED'
  } else {
    return null
  }
  const turn = event.data?.turn
  const label = Number.isInteger(turn) ? `turn ${turn}` : 'turn'
  return {
    turn: Number.isInteger(turn) ? turn : null,
    message,
    code,
    text: code.length > 0 ? `${label}: ${message} (${code})` : `${label}: ${message}`,
  }
}

/** Failures attached to selected current surface positions, excluding failures
 * already captured inside a selected checkpoint. */
export function selectedTurnFailures(session, nodes) {
  if (nodes.length === 0) return []
  const selected = replaySelection(replaySurface(session), nodes[0], nodes[nodes.length - 1])
  if (selected === null) return []
  return selected.flatMap((node) => node.failures.map(turnFailureOf).filter(Boolean))
}
/**
 * A read-only Session-shaped view over a persisted log. It supports the same
 * queries stats.js and summarize() use, without creating a live Agent.
 */
export function coldSession(sessionId, events, surfaceEvents) {
  const bySeq = new Map()
  for (const event of events) bySeq.set(event.seq, event)
  const nodes = []
  for (const event of surfaceEvents) nodes.push(event.seq)
  let header
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i].type === 'request/header') {
      header = events[i].data.header
      break
    }
  }
  return {
    id: sessionId,
    seq: events.length,
    eventAt: (seq) => bySeq.get(seq),
    surface: { nodes, replaceGeneration: 0, contentGeneration: 0 },
    deriveEventMessage: (event) => {
      if (event === undefined || event === null) return null
      if (event.type === 'user/message') return event.data
      if (event.type === 'tool/result') return event.data.message
      if (
        event.type === 'system/message' ||
        event.type === 'developer/message' ||
        event.type === 'assistant/message'
      ) {
        const message = event.data.message
        return message !== undefined && Array.isArray(message.content) && message.content.length > 0 ? message : null
      }
      return null
    },
    requestHeader: () => header,
  }
}

/**
 * The turn that has not ended yet, as its `turn/start` event. A range that
 * reaches into it is unsafe: the replacement would cut a live turn in half.
 */
export function openTurn(session) {
  for (let seq = session.seq - 1; seq >= 0; seq -= 1) {
    const event = session.eventAt(seq)
    if (event?.type === 'turn/start') return event
    if (event?.type === 'turn/end') return null
  }
  return null
}
