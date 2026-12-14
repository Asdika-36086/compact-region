import { CHECKPOINT_PREAMBLE } from '../stats.js'
import { turnFailureOf } from './session-read.js'
import { replaySelection, replaySurface } from './replay.js'

const CHECKPOINT_KINDS = new Set(['compact-last', 'compact-region', 'compact-checkpoint'])

function textOf(content) {
  const parts = []
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block?.type === 'text' && typeof block.text === 'string') parts.push(block.text)
    }
  }
  return parts.join('\n').trim()
}

function checkpointOp(event) {
  if (event?.type !== 'user/message' || !CHECKPOINT_KINDS.has(event.data?.source?.kind)) return null
  const op = event.surfaceOp
  if (op?.op !== 'replace' || !Number.isSafeInteger(op.startSeq) || !Number.isSafeInteger(op.endSeq) ||
      op.startSeq < 0 || op.endSeq < 0) return null
  return op
}

function checkpointOf(event) {
  const op = checkpointOp(event)
  if (op === null) return null
  let summary = textOf(event.data?.content)
  if (summary.startsWith(CHECKPOINT_PREAMBLE)) summary = summary.slice(CHECKPOINT_PREAMBLE.length).trim()
  return {
    kind: 'checkpoint',
    seq: event.seq,
    source: event.data.source.kind,
    start: op.startSeq,
    end: op.endSeq,
    shadowed: Array.isArray(event.sourceEventSeqs) ? event.sourceEventSeqs.length : 0,
    shadowedSeqs: Array.isArray(event.sourceEventSeqs) ? event.sourceEventSeqs.slice() : null,
    summary,
  }
}

function* checkpointEvents(selected) {
  for (const node of selected) {
    yield node.event
    for (const failure of node.failures) yield failure
  }
}
export function archiveOfCheckpoint(session, checkpointSeq) {
  if (!Number.isSafeInteger(checkpointSeq) || checkpointSeq < 0 || checkpointSeq >= session.seq) return null
  const checkpoint = session.eventAt(checkpointSeq)
  const op = checkpointOp(checkpoint)
  if (op === null) return null
  const nodes = replaySelection(replaySurface(session, checkpoint.seq), op.startSeq, op.endSeq)
  if (nodes === null) return null
  return renderArchive(checkpointEvents(nodes), op.startSeq, op.endSeq)
}

/** Compatibility for old sidebar links and callers with a raw log range. */
export function archiveOf(session, start, end) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < 0) {
    return renderArchive([], start, end)
  }
  for (let seq = session.seq - 1; seq > Math.max(start, end); seq -= 1) {
    const op = checkpointOp(session.eventAt(seq))
    if (op?.startSeq === start && op.endSeq === end) {
      // A known but unreadable checkpoint must not fall back to exposing an
      // approximate raw range as if it were this archive.
      return archiveOfCheckpoint(session, seq) ?? renderArchive([], start, end)
    }
  }
  return renderArchive(legacyRangeEvents(session, start, end), start, end)
}

/** Only used for a historical numeric range that does not identify a checkpoint. */
function* legacyRangeEvents(session, start, end) {
  const covered = new Set()
  const replacements = []
  for (let seq = start; seq <= end && seq < session.seq; seq += 1) {
    const op = session.eventAt(seq)?.surfaceOp
    if (op?.op === 'replace') replacements.push(op)
  }
  // Merge overlapping ranges before expanding them so legacy links with deep
  // compaction chains don't visit the same covered event repeatedly.
  const intervals = replacements.map((op) => [Math.max(start, op.startSeq), Math.min(end, op.endSeq, session.seq - 1)])
    .filter(([from, to]) => from <= to).sort((a, b) => a[0] - b[0])
  let previousEnd = start - 1
  for (const [from, to] of intervals) {
    for (let seq = Math.max(from, previousEnd + 1); seq <= to; seq += 1) covered.add(seq)
    previousEnd = Math.max(previousEnd, to)
  }
  for (let seq = start; seq <= end && seq < session.seq; seq += 1) {
    const event = session.eventAt(seq)
    if (event && !covered.has(seq)) yield event
  }
}

function renderArchive(events, start, end) {
  const items = []
  const byCallId = new Map()
  /** 内容块里的图片引用。存档面板把完整引用交给 session.readAttachment 画缩略图。 */
  const imagesOf = (content) => {
    const out = []
    if (!Array.isArray(content)) return out
    for (const block of content) {
      if (block?.type !== 'image') continue
      const attachment = block.attachment
      if (attachment === null || typeof attachment !== 'object') continue
      const id = attachment.attachmentId
      if (typeof id !== 'string' || id.length === 0) continue
      const image = {
        attachmentId: id,
        mediaType: typeof attachment.mediaType === 'string' ? attachment.mediaType : '',
        bytes: Number.isFinite(attachment.bytes) ? attachment.bytes : 0,
        width: Number.isFinite(attachment.width) ? attachment.width : 0,
        height: Number.isFinite(attachment.height) ? attachment.height : 0,
      }
      if (typeof attachment.name === 'string' && attachment.name.length > 0) image.name = attachment.name
      if (attachment.originalDimensions !== null && typeof attachment.originalDimensions === 'object') {
        image.originalDimensions = {
          width: Number.isFinite(attachment.originalDimensions.width) ? attachment.originalDimensions.width : 0,
          height: Number.isFinite(attachment.originalDimensions.height) ? attachment.originalDimensions.height : 0,
        }
      }
      out.push(image)
    }
    return out
  }
  const argTextOf = (raw) => {
    if (typeof raw === 'string') return raw
    if (raw === undefined || raw === null) return ''
    try {
      return JSON.stringify(raw, null, 2)
    } catch {
      return String(raw)
    }
  }

  for (const event of events) {
    const { seq, type } = event
    if (type === 'user/message') {
      const source = event.data?.source?.kind
      const nested = checkpointOf(event)
      if (nested !== null) {
        items.push(nested)
        continue
      }
      if (source === 'compact-last' || source === 'compact-region' || source === 'compact-checkpoint') continue
      // 图片块没有文字，textOf 会把整条消息当成空。先按块单独记下来。
      for (const image of imagesOf(event.data?.content)) items.push({ kind: 'image', seq, ...image })
      const text = textOf(event.data?.content)
      if (text.length === 0) continue
      // 只有真正的用户输入画成气泡；运行时上下文/时间/技能目录是系统注入。
      if (source === 'user' || source === 'user-approval') items.push({ kind: 'user', seq, text })
      else items.push({ kind: 'note', seq, source: typeof source === 'string' ? source : 'system', text })
      continue
    }
    if (type === 'assistant/message') {
      const blocks = event.data?.message?.content
      if (!Array.isArray(blocks)) continue
      for (const block of blocks) {
        if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim().length > 0) {
          items.push({ kind: 'assistant', seq, text: block.text.trim() })
        } else if (block?.type === 'reasoning' && typeof block.text === 'string' && block.text.trim().length > 0) {
          items.push({ kind: 'reasoning', seq, text: block.text.trim() })
        } else if (block?.type === 'tool-call') {
          const item = {
            kind: 'tool',
            seq,
            name: typeof block.name === 'string' ? block.name : 'tool',
            args: argTextOf(block.arguments),
            callId: typeof block.id === 'string' ? block.id : typeof block.callId === 'string' ? block.callId : ''
          }
          items.push(item)
          if (item.callId.length > 0) byCallId.set(item.callId, item)
        }
      }
      continue
    }
    if (type === 'turn/end') {
      // 失败轮次没有任何正文，只有这一条 turn/end。不记下来，存档里就看不到它失败过。
      const failure = turnFailureOf(event)
      if (failure !== null) items.push({ kind: 'turn-error', seq, text: failure.text })
      continue
    }
    if (type === 'tool/result') {
      const data = event.data ?? {}
      const callId =
        typeof data.callId === 'string'
          ? data.callId
          : typeof data.message?.toolCallId === 'string'
            ? data.message.toolCallId
            : ''
      const output = textOf(data.message?.content)
      // 工具结果里的截图也要进存档，否则图片类工具在存档里只剩一句空输出。
      const resultImages = imagesOf(data.message?.content)
      const target = callId.length > 0 ? byCallId.get(callId) : undefined
      if (target !== undefined) {
        target.output = output
        if (data.message?.isError === true) target.isError = true
        if (resultImages.length > 0) {
          if (typeof target.images !== 'object' || target.images === null) target.images = []
          for (const image of resultImages) target.images.push(image)
        }
      } else if (output.length > 0) {
        items.push({ kind: 'tool-output', seq, text: output })
      }
      for (const image of resultImages) items.push({ kind: 'image', seq, ...image })
    }
  }

  const messages = items
    .filter((item) => item.kind === 'user' || item.kind === 'assistant' || item.kind === 'tool-output')
    .map((item) => ({ role: item.kind === 'assistant' ? 'assistant' : 'user', seq: item.seq, text: item.text ?? item.args ?? '' }))
  return { start, end, items, messages, count: items.length }
}
