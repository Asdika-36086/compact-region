import { createHmac } from 'node:crypto'
import { turnAtSeq } from '../stats.js'
import { messageText, selectedTurnFailures } from './session-read.js'

/** Canonical JSON for detached session values, including nested tool arguments. */
function orderedFields(_key, value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
}

/**
 * Bind a preview to this session's exact ordered selected nodes, projected
 * messages and failure notes. Deliberately ignore the log revision and nodes
 * outside the selection: a tail append (or unrelated replacement) is safe.
 */
export function captureSelection(session, start, end, tokenKey) {
  const nodes = session.surface.nodes
  const startIdx = nodes.indexOf(start)
  const endIdx = nodes.indexOf(end)
  if (startIdx === -1 || endIdx === -1 || startIdx > endIdx) return null

  const ids = nodes.slice(startIdx, endIdx + 1)
  const messages = ids.map((seq) => {
    const event = session.eventAt(seq)
    return event === undefined ? null : session.deriveEventMessage(event)
  })
  const failures = selectedTurnFailures(session, ids)
  const hash = createHmac('sha256', tokenKey)
  hash.update(JSON.stringify(['compact-region/selection/v1', session.id]))
  for (let i = 0; i < ids.length; i += 1) {
    hash.update(JSON.stringify([ids[i], messages[i]], orderedFields))
  }
  hash.update(JSON.stringify(failures))
  return { ids, messages, failures, startIdx, token: hash.digest('base64url') }
}

/** 一条事件对模型而言的正文；取不到就返回空串。 */
function eventText(event) {
  if (event === undefined || event === null) return ''
  if (event.type === 'user/message') return messageText({ content: event.data?.content })
  if (event.type === 'assistant/message') return messageText(event.data?.message)
  if (event.type === 'tool/result') return messageText(event.data?.message ?? event.data)
  return ''
}

/**
 * 每一轮最早的一句可读文字，给快速选择的悬停提示用。
 * 读的是会话日志而不是屏幕：正文可能早被压缩替换掉，屏幕上只剩"开始/结束"这类框架行，
 * 那种轮次按屏幕去找永远只能得到空。
 */
export function slotPreviews(session) {
  const best = new Map()
  const turnAt = turnAtSeq(session)
  for (let seq = 0; seq < session.seq; seq += 1) {
    const event = session.eventAt(seq)
    if (event === undefined) continue
    const listed = event.data?.turn
    const turn = typeof listed === 'number' ? listed : turnAt.get(seq)
    if (turn === undefined || turn === null) continue
    const rank = previewRank(event)
    if (rank === null) continue
    const seen = best.get(turn)
    if (seen !== undefined && seen.rank <= rank) continue
    const text = eventText(event)
    if (text.length === 0) continue
    const goal = event.type === 'user/message' && event.data?.source?.kind === 'goal'
    best.set(turn, { rank, goal, text: stripWrapper(text.replace(/\s+/g, ' ').trim()) })
  }
  const previews = new Map()
  for (const [turn, entry] of best) previews.set(turn, { text: entry.text.slice(0, 60), goal: entry.goal })
  return previews
}

/**
 * 一轮的预览应当取"这段从哪开始"，所以优先级按"谁更像开场白"排：
 * 人打的字最好，其次是目标轮次的指令、主动插话、命令，最后才轮到模型自己的输出。
 * 噪声（时间戳、运行时上下文、技能目录）一律不参与。
 */
function previewRank(event) {
  if (event.type === 'user/message') {
    const kind = event.data?.source?.kind
    if (kind === 'user' || kind === 'user-approval') return 0
    if (kind === 'goal') return 1
    if (kind === 'steering' || kind === 'command') return 2
    if (kind === 'tool-goal') return 5
    if (kind === 'runtime-context' || kind === 'time-context' || kind === 'skill-catalog') return null
    if (kind === 'compact-last' || kind === 'compact-region' || kind === 'compact-checkpoint') return null
    return 3
  }
  if (event.type === 'developer/message') return 3
  if (event.type === 'assistant/message') return 6
  if (event.type === 'tool/result') return 7
  return null
}

/** 去掉行首的 <goal_round> 这类包装标签，省下几个字给正文。 */
function stripWrapper(text) {
  return text.replace(/^<[a-z][a-z0-9_-]*>\s*/i, '')
}

/** 给轮次格子挂上预览文字；卡片本来就有摘要，不用动。 */
export function withPreviews(session, turns) {
  const previews = slotPreviews(session)
  if (previews.size === 0) return turns
  return {
    ...turns,
    slots: turns.slots.map((slot) => {
      if (slot.kind !== 'turn') return slot
      const entry = previews.get(slot.turn)
      if (entry === undefined) return slot
      return entry.goal ? { ...slot, preview: entry.text, goal: true } : { ...slot, preview: entry.text }
    }),
  }
}

/** 一个内容块折算成多少字符：文本按长度，图片按面积粗估，其余按 JSON 长度。 */
function blockChars(block) {
  if (block === null || typeof block !== 'object') return 0
  if (block.type === 'text' && typeof block.text === 'string') return block.text.length
  if (block.type === 'image') {
    const w = Number(block.attachment?.width)
    const h = Number(block.attachment?.height)
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return Math.ceil((w * h) / 750) * 4
    return 4000
  }
  try {
    const json = JSON.stringify(block)
    return typeof json === 'string' ? json.length : 0
  } catch (error) {
    return 0
  }
}

/**
 * 一条事件正文的字符数与 token 估算。
 * 口径跟 dsh-context 一致：字符 ÷ 4 + 4。比"中日韩字符各算 1 个"更接近 DSH 自己报的数，
 * 而且工具参数、思考块都按 JSON 长度计入——这两块以前被我漏掉了，导致总量只有真实值的三分之一。
 */
function eventTokens(event) {
  let content = null
  if (event.type === 'user/message' || event.type === 'developer/message') content = event.data?.content
  else if (event.type === 'assistant/message') content = event.data?.message?.content
  else if (event.type === 'tool/result') content = event.data?.message?.content ?? event.data?.content
  if (!Array.isArray(content)) return { chars: 0, tokens: 0 }
  let chars = 0
  for (const block of content) chars += blockChars(block)
  return { chars, tokens: chars === 0 ? 0 : Math.ceil(chars / 4) + 4 }
}

/** 当前模型给这次请求留的上下文窗口；从最近一条带窗口信息的事件里取。 */
function contextWindowOf(session) {
  for (let seq = session.seq - 1; seq >= 0; seq -= 1) {
    const event = session.eventAt(seq)
    if (event === undefined) continue
    const direct = Number(event.data?.contextWindow)
    if (Number.isFinite(direct) && direct > 0) return direct
    // 有的版本把窗口放在请求头的 context 里，一并认。
    const nested = Number(event.data?.header?.context?.contextWindow)
    if (Number.isFinite(nested) && nested > 0) return nested
  }
  return 0
}

/** 一段可见区间里有多少正文、大概多少 token、占多大窗口。 */
export function spanStats(session, start, end) {
  const nodes = session.surface.nodes
  const from = nodes.indexOf(start)
  const to = nodes.indexOf(end)
  if (from === -1 || to === -1 || to < from) return { chars: 0, tokens: 0, messages: 0, contextWindow: 0 }
  let chars = 0
  let tokens = 0
  let messages = 0
  for (let i = from; i <= to; i += 1) {
    const counted = eventTokens(session.eventAt(nodes[i]))
    if (counted.tokens === 0) continue
    messages += 1
    chars += counted.chars
    tokens += counted.tokens
  }
  return { chars, tokens, messages, contextWindow: contextWindowOf(session) }
}

/**
 * 被卡片替换区间吞掉的命令行 id。
 *
 * `/goal` 这类命令行在日志里是 `command/run` + `command/done`，它们不带轮次，
 * 所以"按轮次隐藏"够不着它们；而聊天会一直把它们画在卡片下面。只有卡片自己
 * 知道替换了哪个 seq 区间，所以由宿主把落进区间的 commandId 挑出来。
 */
export function hiddenCommandIds(session) {
  const ranges = []
  for (let seq = 0; seq < session.seq; seq += 1) {
    const event = session.eventAt(seq)
    if (event === undefined) continue
    const op = event.surfaceOp
    if (op === null || typeof op !== 'object' || op.op !== 'replace') continue
    const kind = event.data?.source?.kind
    if (kind !== 'compact-last' && kind !== 'compact-region' && kind !== 'compact-checkpoint') continue
    ranges.push([op.startSeq, op.endSeq])
  }
  if (ranges.length === 0) return []
  const ids = new Set()
  for (let seq = 0; seq < session.seq; seq += 1) {
    const event = session.eventAt(seq)
    if (event === undefined) continue
    if (event.type !== 'command/run' && event.type !== 'command/done') continue
    const id = event.data?.commandId
    if (typeof id !== 'string' || id.length === 0) continue
    for (const range of ranges) {
      if (seq >= range[0] && seq <= range[1]) { ids.add(id); break }
    }
  }
  return [...ids]
}
