import { CHECKPOINT_PREAMBLE } from '../stats.js'
import { readConfig, resolvePack } from './config-i18n.js'
import { messageText } from './session-read.js'

/** 填 `{name}` 占位符，跟客户端用的是同一套写法。 */
function fill(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (whole, name) => {
    const value = values?.[name]
    return value === undefined ? whole : String(value)
  })
}

/** Capture a detached observation before awaiting any configuration or model I/O. */
export function summaryInputOf(session, selection) {
  const nodes = session.surface.nodes
  const messages = []
  for (let i = 0; i < selection.startIdx; i += 1) {
    const event = session.eventAt(nodes[i])
    if (event === undefined) continue
    const message = session.deriveEventMessage(event)
    if (message !== null) messages.push(message)
  }
  for (const message of selection.messages) {
    if (message !== null) messages.push(message)
  }

  // A checkpoint begins with a fixed preamble, which isn't part of the anchor.
  let anchorText = ''
  for (const message of selection.messages) {
    if (message === null) continue
    const text = messageText(message).replace(/\s+/g, ' ').trim()
    if (text.length === 0) continue
    anchorText = text.startsWith(CHECKPOINT_PREAMBLE) ? text.slice(CHECKPOINT_PREAMBLE.length).trim() : text
    if (anchorText.length !== 0) break
  }
  return structuredClone({
    sessionId: session.id,
    header: session.requestHeader(),
    messages,
    anchorText,
    failures: selection.failures,
    toolHistory: typeof session.toolHistory === 'function' ? session.toolHistory() : undefined,
  })
}

/** Summarize the captured prefix; no live Session survives across an await. */
export async function summarize(llm, input, signal) {
  const pack = await resolvePack((await readConfig()).value.language)
  const ui = pack.ui ?? {}
  const prompt = pack.prompt ?? {}
  const { sessionId, header, anchorText, failures, toolHistory } = input
  const messages = [...input.messages]
  const config = header?.config
  const provider = config?.provider
  const model = config?.model
  if (typeof provider !== 'string' || typeof model !== 'string' || provider.length === 0 || model.length === 0) {
    throw new Error(ui.errNoModel ?? 'This session has not been routed to a model yet.')
  }
  if (messages.length === 0) throw new Error(ui.errEmptyHistory ?? 'This history is empty as far as the model is concerned.')
  const tools = Array.isArray(header?.tools) ? header.tools : undefined

  const clip = (text) => (text.length > 128 ? text.slice(0, 128) + '…' : text)
  const anchorStart = clip(anchorText.length > 0 ? anchorText : (prompt.anchorStart ?? '(start of the span)'))
  const instruction = fill(typeof prompt.template === 'string' ? prompt.template : '', { start: anchorStart })
  const failureNote = failures.length === 0
    ? ''
    : '\n\n' + (prompt.failures ?? 'Some turns in this span did not complete:') + '\n' +
      failures.map((f) => '- ' + f.text).join('\n')
  messages.push({
    role: 'user',
    content: [{
      type: 'text',
      // 整段指令就是一个模板：{start} 填进区间起点，其余原样送给模型。
      text: instruction + failureNote,
    }],
  })

  const request = {
    provider,
    model,
    messages,
    sessionId,
    purpose: 'compaction',
    ...(tools === undefined ? {} : { tools }),
    ...(signal === undefined ? {} : { signal }),
    ...(toolHistory === undefined ? {} : { toolHistory }),
  }
  const stream = llm.stream(request)
  let text = ''
  let finish
  for await (const chunk of stream) {
    if (chunk.type === 'text-delta') text += chunk.text
    else if (chunk.type === 'finish') finish = chunk.reason
  }
  if (finish !== undefined) {
    if (finish.kind === 'error' || finish.kind === 'aborted') {
      throw new Error(`摘要请求失败：${finish.failure?.message ?? finish.kind}`)
    }
    if (finish.kind === 'max-tokens') throw new Error('摘要被输出上限截断，没有写入。')
  }
  const trimmed = text.trim()
  if (trimmed.length === 0) throw new Error('摘要模型没有返回正文。')
  return { text: trimmed, provider, model, messageCount: messages.length }
}
