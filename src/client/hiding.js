import { changesHiddenTurns, chatFlow, chatRows, checkpointSeq, createOperationGate, isChatViewCurrent } from './chat-dom.js'

const HIDDEN = 'data-compact-region-hidden'
const FRAGMENT = 'data-compact-region-fragment'
const FIRST = 'data-compact-region-fragment-first'
const STICKY = new Set(['turn-error', 'turn-max-tokens'])

export function shouldHideRow({ kind, turn, isCard, seq, hidden, liveCards, commands, command, hiddenFailures }) {
  return (kind === 'command' && commands.has(command)) ||
    (kind === 'turn-error' && hiddenFailures.has(turn)) ||
    (!isCard && hidden.has(turn) && !STICKY.has(kind)) ||
    (seq !== null && liveCards.size > 0 && !liveCards.has(seq))
}

export function hidingCss(uiText) {
  return '[data-compact-region-hidden]{display:none!important}' +
    '[data-compact-region-fragment]{position:relative;outline:1px dashed rgba(170,170,170,.55);outline-offset:0}' +
    '[data-compact-region-fragment-first]::before{content:' + JSON.stringify(uiText('fragmentBadge')) + ';position:absolute;top:-10px;left:6px;font-size:10px;line-height:14px;color:#b9b9b9;background:var(--dsw-alias-bg-l1,#151515);padding:0 4px;border-radius:3px;z-index:3}' +
    '[data-cr-selecting] [data-compact-region-fragment]{outline:none!important}' +
    '[data-cr-selecting] [data-compact-region-fragment-first]::before{display:none!important}'
}

function setFlag(row, attr, on) {
  if (on) {
    if (!row.hasAttribute(attr)) row.setAttribute(attr, '')
  } else if (row.hasAttribute(attr)) row.removeAttribute(attr)
}

function commandId(row) {
  const key = row.getAttribute('data-chat-node-key') || ''
  // Conversation context key = `${kind.length}:${kind}${id}`. Don't use a
  // substring CSS match, which could accidentally match another command ID.
  const match = /^(\d+):/.exec(key)
  return match ? key.slice(match[0].length + Number(match[1])) : null
}

export function createHiding(ctx) {
  const active = new Map()

  function install(view) {
    const gate = createOperationGate(() => isChatViewCurrent(view))
    let hidden = new Set()
    let fragments = new Set()
    let liveCards = new Set()
    let commands = new Set()
    let hiddenFailures = new Set()
    let touched = new Set()
    let frame = 0
    let timer = 0
    let disposed = false
    let visible = isChatViewCurrent(view)
    let observedFlow = null
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedulePaint) : null

    function paint() {
      frame = 0
      if (disposed || !isChatViewCurrent(view)) return
      const flow = chatFlow(view)
      if (resize && flow !== observedFlow) {
        resize.disconnect()
        if (flow !== null && fragments.size > 0) resize.observe(flow)
        observedFlow = flow
      }
      const next = new Set()
      if (flow && (hidden.size || fragments.size || liveCards.size || commands.size || hiddenFailures.size)) {
        const fragmentSeen = new Set()
        for (const row of chatRows(flow)) {
          const turn = row.getAttribute('data-chat-turn')
          const kind = row.getAttribute('data-chat-flow-kind')
          const isCard = kind === 'compact-region-card' || kind === 'compact-last-card'
          const seq = isCard ? checkpointSeq(row) : null
          const hide = shouldHideRow({ kind, turn, isCard, seq, hidden, liveCards, commands, command: commandId(row), hiddenFailures })
          setFlag(row, HIDDEN, hide)
          const fragment = !hide && fragments.has(turn) && row.getBoundingClientRect().height >= 16
          const first = fragment && !fragmentSeen.has(turn)
          if (first) fragmentSeen.add(turn)
          setFlag(row, FRAGMENT, fragment)
          setFlag(row, FIRST, first)
          if (hide || fragment) next.add(row)
        }
      }
      for (const row of touched) if (!next.has(row)) clearRow(row)
      touched = next
    }

    function schedulePaint() {
      if (!disposed && !frame) frame = window.requestAnimationFrame(paint)
    }

    async function refresh() {
      if (disposed || !isChatViewCurrent(view)) return
      if (timer) window.clearTimeout(timer)
      timer = 0
      const rpc = ctx.get('connection')?.rpc
      if (!rpc) return
      const request = gate.begin(null)
      try {
        const result = await rpc.call('/compact-region', 'turns', { sessionId: view.sessionId }, request.signal)
        if (!gate.owns(request) || !result?.ok || !result.value) return
        hidden = new Set((result.value.hidden ?? []).map(String))
        hiddenFailures = new Set((result.value.hiddenFailures ?? []).map(String))
        fragments = new Set()
        liveCards = new Set()
        commands = new Set(result.value.hiddenCommands ?? [])
        for (const slot of result.value.slots ?? []) {
          if (slot.kind === 'checkpoint') liveCards.add(slot.seq)
          if (slot.kind === 'turn' && slot.fragment === true) fragments.add(String(slot.turn))
        }
        // Reconnect the per-view resize observer when the rule roster changes.
        resize?.disconnect()
        observedFlow = null
        schedulePaint()
      } catch { /* Unloaded/temporarily disconnected views do not change another view. */ }
    }

    function scheduleRefresh() {
      if (disposed || timer || !isChatViewCurrent(view)) return
      timer = window.setTimeout(refresh, 60)
    }

    const stopDom = view.subscribe(() => {
      const nowVisible = isChatViewCurrent(view)
      if (nowVisible !== visible) {
        visible = nowVisible
        if (visible) scheduleRefresh()
        else {
          gate.cancel()
          if (timer) window.clearTimeout(timer)
          timer = 0
        }
      }
      if (visible) schedulePaint()
    })
    const events = ctx.get('sessions')?.binding?.(view.sessionId)?.eventSource
    const stopEvents = events?.subscribe(() => {
      if (changesHiddenTurns(events.getSnapshot().change)) scheduleRefresh()
    })
    active.set(view, { refresh, dispose })
    refresh()

    function dispose() {
      if (disposed) return
      disposed = true
      active.delete(view)
      gate.cancel()
      stopDom()
      stopEvents?.()
      resize?.disconnect()
      if (timer) window.clearTimeout(timer)
      if (frame) window.cancelAnimationFrame(frame)
      for (const row of touched) clearRow(row)
      touched.clear()
    }
    return dispose
  }

  function clearRow(row) {
    row.removeAttribute(HIDDEN)
    row.removeAttribute(FRAGMENT)
    row.removeAttribute(FIRST)
  }

  return {
    install,
    refresh: view => active.get(view)?.refresh(),
    dispose: () => { for (const entry of active.values()) entry.dispose() },
  }
}
