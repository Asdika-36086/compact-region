const CONTENT = '[data-conversation-content]'
const SCROLLER = '[data-conversation-scroll]'
export const CHAT_FLOW = '[data-slot="conversation.chat.flow"]'
export const CHAT_ROW = '[data-chat-flow-key]'
export const USER_ROW = '[data-chat-flow-kind="user"][data-chat-anchor-key], [data-chat-flow-kind="steering"][data-chat-anchor-key]'

/** A dock anchor and its session-scoped props identify one occurrence, not the sidebar's selected session. */
export function bindChatView(anchor, sessionId) {
  if (typeof sessionId !== 'string' || sessionId.length === 0) return null
  const root = anchor?.closest(CONTENT)
  const scroller = anchor?.closest(SCROLLER)
  if (!root || !scroller || !root.contains(scroller) || root.getAttribute('data-conversation-session') !== sessionId) return null
  return { anchor, root, scroller, sessionId, disposed: false }
}

export function isChatViewCurrent(view) {
  return !!view && !view.disposed && view.anchor.isConnected && view.scroller.contains(view.anchor) &&
    view.root.getAttribute('data-conversation-session') === view.sessionId &&
    !view.root.closest('[inert], [hidden], [aria-hidden="true"]')
}

export function chatFlow(view) {
  if (!isChatViewCurrent(view)) return null
  for (const flow of view.scroller.querySelectorAll(CHAT_FLOW)) {
    if (flow.closest(SCROLLER) === view.scroller && flow.closest(CONTENT) === view.root) return flow
  }
  return null
}

export function chatRows(flow, selector = CHAT_ROW) {
  if (!flow) return []
  return Array.from(flow.querySelectorAll(selector)).filter(row => row.closest(CHAT_FLOW) === flow)
}

export function checkpointSeq(row) {
  const kind = row.getAttribute('data-chat-flow-kind')
  if (kind !== 'compact-region-card' && kind !== 'compact-last-card') return null
  const match = /card[:：]?(\d+)$/.exec(row.getAttribute('data-chat-node-key') || '')
  return match === null ? null : Number(match[1])
}

export function rowKey(row) {
  const kind = row.getAttribute('data-chat-flow-kind')
  if (kind === 'compact-region-card' || kind === 'compact-last-card') {
    const seq = checkpointSeq(row)
    return seq === null ? null : 'c:' + seq
  }
  const turn = row.getAttribute('data-chat-turn')
  return turn === null ? null : 't:' + turn
}

/** Query only the originating flow, and never choose the first card as a fallback. */
export function findCheckpointRow(view, seq) {
  if (!Number.isSafeInteger(seq)) return null
  return chatRows(chatFlow(view), '[data-chat-flow-kind="compact-region-card"]').find(row => checkpointSeq(row) === seq) ?? null
}

function hasTranscriptNode(node) {
  return node.nodeType === 1 && (node.matches(CHAT_FLOW + ', ' + CHAT_ROW) || node.querySelector(CHAT_FLOW + ', ' + CHAT_ROW) !== null)
}

/** Only structural mutations of this scroller can change its row/portal roster. */
export function observeChat(view, onChange) {
  if (typeof MutationObserver !== 'function') return () => {}
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') {
        const target = record.target
        if (target.contains(view.root) || target.closest(SCROLLER) === view.scroller) {
          onChange()
          return
        }
        continue
      }
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement
      if (target?.closest(SCROLLER) !== view.scroller) continue
      const user = target.closest(USER_ROW)
      for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (hasTranscriptNode(node) || (user && node.nodeType === 1 && (
          node.matches('button:not([data-compact-region-entry])') || node.querySelector('button:not([data-compact-region-entry])') !== null
        ))) {
          onChange()
          return
        }
      }
    }
  })
  observer.observe(view.scroller, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-chat-flow-key', 'data-chat-node-key', 'data-chat-flow-kind', 'data-chat-turn', 'data-turn-process-hidden', 'data-compact-region-hidden'],
  })
  // Sidebar collapse can keep a tab mounted, marking only an ancestor hidden.
  // Watch those ancestors' visibility attributes, not their descendants.
  const visibility = ['hidden', 'inert', 'aria-hidden']
  observer.observe(view.root, { attributes: true, attributeFilter: ['data-conversation-session', 'data-content-phase', ...visibility] })
  for (let ancestor = view.root.parentElement; ancestor; ancestor = ancestor.parentElement) {
    observer.observe(ancestor, { attributes: true, attributeFilter: visibility })
    if (ancestor === document.body) break
  }
  return () => observer.disconnect()
}

/** Replace/open window reconciliation and durable turn/replacement deltas, not live text or pagination. */
export function changesHiddenTurns(change) {
  if (!change) return false
  if (change.kind === 'replace') return true
  if (change.kind !== 'append') return false
  return change.entries.some(entry => entry.type === 'event' && (
    entry.event.type === 'turn/end' || entry.event.surfaceOp?.op === 'replace'
  ))
}

/** Unique, abortable operation ownership even when A → B → A reuses the same keys. */
export function createOperationGate(isLive = () => true) {
  let active = null
  function cancel() {
    const previous = active
    active = null
    previous?.controller.abort()
  }
  function begin(value) {
    cancel()
    const controller = new AbortController()
    active = { value, controller, signal: controller.signal }
    return active
  }
  function owns(operation) {
    return operation !== null && operation === active && !operation.signal.aborted && isLive(operation.value)
  }
  return { begin, cancel, owns }
}
