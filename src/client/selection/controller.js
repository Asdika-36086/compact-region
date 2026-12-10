import { CHAT_FLOW, CHAT_ROW, chatFlow, chatRows, findCheckpointRow, isChatViewCurrent, rowKey } from '../chat-dom.js'
import { createSelectionPanel } from './panel.js'
import { createSelectionOverlay } from './overlay.js'
import { createPreviewDialog } from './preview-dialog.js'
import { createMapView } from './quick-map.js'
import { createSessionWorkflows } from './workflows.js'
import { createWorkflowViews } from './view-lifecycle.js'

/** Reveal only the newly applied checkpoint in its still-visible session view. */
export function revealCheckpoint(view, seq, start, session, signal, onSettled = () => {}) {
  if (!Number.isSafeInteger(seq) || !isChatViewCurrent(view) || signal.aborted) return
  let timer = 0
  let stopped = false
  const unsubscribe = view.subscribe(showWhenRendered)
  function stop() {
    if (stopped) return
    stopped = true
    unsubscribe()
    if (timer) window.clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
  function showWhenRendered() {
    if (stopped) return
    if (signal.aborted || !isChatViewCurrent(view)) { stop(); return }
    const row = findCheckpointRow(view, seq)
    if (!row || row.hasAttribute('data-compact-region-hidden')) return
    stop()
    row.scrollIntoView({ block: 'center', inline: 'nearest' })
    onSettled()
  }
  signal.addEventListener('abort', stop, { once: true })
  timer = window.setTimeout(() => {
    stop()
    // If this view is still visible, a card that didn't render must not lock
    // the workflow indefinitely. Leaving the view instead aborts the reveal
    // and preserves the receipt for the next occurrence.
    if (!signal.aborted && isChatViewCurrent(view)) onSettled()
  }, 10000)
  showWhenRendered()
  if (stopped) return
  try {
    if (typeof session?.loadThrough === 'function') {
      Promise.resolve(session.loadThrough(start)).then(showWhenRendered, () => {})
    }
  } catch { /* The scoped DOM subscription can still observe the live replacement. */ }
}

/** All async work is owned by the session record, not the mounted occurrence. */
export function createSelection(ctx, { uiText, refreshHiding }) {
  const workflows = createSessionWorkflows({ getRpc: () => ctx.get('connection')?.rpc, uiText })
  const views = createWorkflowViews({
    workflows,
    isEligible: view => chatFlow(view) !== null,
    makePresentation: record => createPresentation(record, uiText, () => workflows.cancel(record.sessionId)),
    reveal(view, receipt, signal, onShown) {
      refreshHiding(view)
      const session = ctx.get('sessions')?.binding?.(view.sessionId)?.session
      revealCheckpoint(view, receipt.seq, receipt.start, session, signal, onShown)
    },
  })
  return {
    bindView: views.bind,
    enter: views.enter,
    disposeView: views.disposeView,
    dispose() { views.dispose(); workflows.dispose() },
  }
}

/** Transient DOM for one compression workflow; all durable UI data sits in record. */
function createPresentation(record, uiText, cancel) {
  const { state, model } = record
  let view = null
  let panel = null
  let panelRow = null
  let unmount = null
  let frame = 0
  const getView = () => view
  const { selectedKeys, gapOf, toggleKey } = model
  const { placePanel, renderPanel, onPanelDown, onPanelMove, onPanelUp, resetDrag } = createSelectionPanel({
    state, uiText, selectedKeys, gapOf, getView,
    getPanel: () => panel, getPanelRow: () => panelRow, refreshMap: () => map.refresh(),
  })
  const map = createMapView({ state, uiText, selectedKeys, getPanel: () => panel, review: record.review, renderPanel, schedule })
  const dialog = createPreviewDialog({ uiText })
  const overlay = createSelectionOverlay({ state, uiText, getView, schedule, renderPanel, afterDraw() {
    placePanel()
    renderPanel()
  } })

  function onFlowClick(event) {
    if (state.phase !== 'selecting' || !isChatViewCurrent(view)) return
    const target = event.target
    if (typeof target?.closest !== 'function') return
    // Leave the row's ordinary controls (copy, like, branch, links, inputs) usable.
    if (target.closest('button, a, input, textarea, select, [role="button"], [contenteditable="true"]')) return
    const row = target.closest(CHAT_ROW)
    if (!row || row.closest(CHAT_FLOW) !== chatFlow(view)) return
    const key = rowKey(row)
    if (key === null || state.selectable[key] !== true) return
    event.preventDefault()
    event.stopPropagation()
    toggleKey(key)
    schedule()
  }

  function schedule() {
    if (!panel || frame || !isChatViewCurrent(view)) return
    frame = window.requestAnimationFrame(() => {
      frame = 0
      if (!isChatViewCurrent(view)) return
      try { overlay.draw() } catch (error) { console.warn('[compact-region] draw failed', error) }
    })
  }

  function onGeometry() {
    overlay.invalidateDraw()
    schedule()
  }

  function onLayerClick(event) {
    if (!isChatViewCurrent(view)) return
    const action = event.target?.closest?.('[data-act]')?.getAttribute('data-act')
    if (action === 'cancel') cancel()
    else if (action === 'go') void record.generate()
    else if (action === 'jump') jumpToGap()
    else if (action === 'retry-load') void record.retryLoad()
  }

  function jumpToGap() {
    if (state.phase !== 'selecting') return
    const gap = gapOf()
    if (!gap || !isChatViewCurrent(view)) return
    const target = gap.entries[gap.missing[0]]
    state.gapKey = target.key
    const found = chatRows(chatFlow(view)).find(row => rowKey(row) === target.key)
    if (found) found.scrollIntoView({ block: 'center' })
    else state.note = uiText('gapNotLoaded')
    schedule()
  }

  function onKey(event) {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !isChatViewCurrent(view)) return
    if (event.currentTarget === view.root && event.target?.closest?.('[data-conversation-content]') !== view.root) return
    // Escape is local: the other conversation's composer is not a cancel button.
    event.preventDefault()
    event.stopPropagation()
    if (state.dialog) record.dismissPreview()
    else cancel()
  }

  function attach(next) {
    if (view === next && panel !== null) return
    detach()
    view = next
    const { scroller, root } = view
    scroller.setAttribute('data-cr-selecting', '')
    panel = document.createElement('div')
    panel.setAttribute('data-compact-region-panel', '')
    panelRow = document.createElement('div')
    panelRow.setAttribute('data-cr-row', '')
    panel.appendChild(panelRow)
    document.body.appendChild(panel)
    panel.addEventListener('click', onLayerClick, true)
    panel.addEventListener('keydown', onKey, true)
    panel.addEventListener('pointerdown', onPanelDown)
    panel.addEventListener('pointermove', onPanelMove)
    panel.addEventListener('pointerup', onPanelUp)
    panel.addEventListener('pointercancel', onPanelUp)
    const visualViewport = window.visualViewport
    scroller.addEventListener('click', onFlowClick, true)
    scroller.addEventListener('scroll', schedule, true)
    scroller.addEventListener('scrollend', onGeometry, true)
    root.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onGeometry)
    visualViewport?.addEventListener('resize', onGeometry)
    visualViewport?.addEventListener('scroll', onGeometry)
    unmount = () => {
      scroller.removeAttribute('data-cr-selecting')
      scroller.removeEventListener('click', onFlowClick, true)
      scroller.removeEventListener('scroll', schedule, true)
      scroller.removeEventListener('scrollend', onGeometry, true)
      root.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onGeometry)
      visualViewport?.removeEventListener('resize', onGeometry)
      visualViewport?.removeEventListener('scroll', onGeometry)
      panel.remove()
      panel = null
      panelRow = null
    }
    placePanel()
    renderPanel()
    map.attach(panel)
    schedule()
  }

  function render() {
    if (!panel || !isChatViewCurrent(view)) return
    const active = document.activeElement
    const focus = view.root.contains(active) || panel.contains(active)
    panel.style.display = state.dialog ? 'none' : ''
    if (!state.dialog) {
      renderPanel()
      map.refresh()
      schedule()
    }
    dialog.render(view, record, { focus })
  }

  function structureChanged() {
    overlay.markRowsDirty()
    schedule()
  }

  function detach() {
    dialog.detach()
    if (frame) window.cancelAnimationFrame(frame)
    frame = 0
    overlay.dispose()
    map.detach()
    resetDrag()
    unmount?.()
    unmount = null
    view = null
  }

  return { attach, render, structureChanged, detach, dispose() { detach(); map.destroy() } }
}
