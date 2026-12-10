import { chatFlow, chatRows } from '../chat-dom.js'

const MARGIN = 8
const MAX_WIDTH = 480

export function createSelectionPanel({ state, uiText, selectedKeys, gapOf, getView, getPanel, getPanelRow, refreshMap }) {
  let panelDrag = null

  /** Coordinates are fixed but never allowed to extend beyond the owning Conversation. */
  function visibleBounds(owner) {
    const rect = owner?.root.getBoundingClientRect()
    if (!rect) return null
    const viewport = window.visualViewport
    const viewportLeft = viewport?.offsetLeft ?? 0
    const viewportTop = viewport?.offsetTop ?? 0
    const viewportRight = Math.min(window.innerWidth, viewportLeft + (viewport?.width || window.innerWidth))
    const viewportBottom = Math.min(window.innerHeight, viewportTop + (viewport?.height || window.innerHeight))
    const left = Math.max(rect.left, viewportLeft) + MARGIN
    const top = Math.max(rect.top, viewportTop) + MARGIN
    const right = Math.min(rect.right, viewportRight) - MARGIN
    const bottom = Math.min(rect.bottom, viewportBottom) - MARGIN
    return right > left && bottom > top ? { left, top, right, bottom } : null
  }

  function composerTop(scroller, bounds) {
    if (!scroller) return bounds.bottom
    const seat = scroller.querySelector('[data-composer-seat]')?.getBoundingClientRect()
    if (seat && seat.height > 0) return seat.top
    const cssHeight = parseFloat(window.getComputedStyle(scroller).getPropertyValue('--dsh-composer-height'))
    return bounds.bottom - (Number.isFinite(cssHeight) && cssHeight > 0 ? cssHeight : 88)
  }

  function applyPanelPos(pos, bounds = visibleBounds(getView())) {
    const panel = getPanel()
    if (!panel || !bounds) return
    const width = Math.min(pos.width, bounds.right - bounds.left)
    panel.style.width = `${width}px`
    panel.style.maxHeight = `${bounds.bottom - bounds.top}px`
    const height = Math.min(panel.offsetHeight, bounds.bottom - bounds.top)
    const top = Math.round(Math.min(bounds.bottom - height, Math.max(bounds.top, pos.top)))
    const left = Math.round(Math.min(bounds.right - width, Math.max(bounds.left, pos.left)))
    panel.style.left = `${left}px`
    panel.style.top = `${top}px`
    panel.style.right = 'auto'
    panel.style.bottom = 'auto'
    // If the map opens after drag positioning, let the panel scroll before it
    // spills into a neighbouring Conversation or below the visible viewport.
    panel.style.maxHeight = `${Math.max(0, bounds.bottom - top)}px`
  }

  function placePanel() {
    const panel = getPanel()
    if (!panel) return
    const owner = getView()
    const bounds = visibleBounds(owner)
    panel.style.visibility = bounds ? 'visible' : 'hidden'
    if (!bounds) return
    if (state.panelPos != null) {
      applyPanelPos(state.panelPos, bounds)
      refreshMap()
      return
    }
    const scroller = owner.scroller
    const rect = scroller?.getBoundingClientRect()
    const embedded = !!owner.root.closest('[data-sidebar-chat]')
    const first = !rect || rect.width <= 200 ? chatRows(chatFlow(owner))[0] : null
    const transcriptEdge = first?.getBoundingClientRect().right ?? rect?.right ?? bounds.right
    // The side layout is useful only in a gutter *inside* this Conversation.
    if (!embedded && bounds.right - transcriptEdge >= 198 && transcriptEdge >= bounds.left) {
      panel.setAttribute('data-side', '')
      applyPanelPos({ left: transcriptEdge + MARGIN, top: bounds.top + 16, width: 190 }, bounds)
    } else {
      panel.removeAttribute('data-side')
      const width = Math.min(MAX_WIDTH, bounds.right - bounds.left)
      const aboveComposer = Math.min(bounds.bottom, composerTop(scroller, bounds) - MARGIN)
      const floor = aboveComposer - bounds.top >= 82 ? aboveComposer : bounds.bottom
      panel.style.width = `${width}px`
      panel.style.maxHeight = `${floor - bounds.top}px`
      panel.style.left = `${Math.round(bounds.left + (bounds.right - bounds.left - width) / 2)}px`
      panel.style.right = 'auto'
      panel.style.top = 'auto'
      panel.style.bottom = `${Math.round(window.innerHeight - floor)}px`
    }
    refreshMap()
  }

  function renderPanel() {
    const panel = getPanel()
    const row = getPanelRow()
    if (!panel || !row) return
    const phase = state.phase ?? 'selecting'
    const picked = selectedKeys()
    const gap = gapOf()
    const side = panel.hasAttribute('data-side')
    const first = picked[0]?.label
    const last = picked.at(-1)?.label
    const estimate = state.tokens ? ` · ${state.tokens}` : ''
    const details = phase === 'selecting' ? (!picked.length ? uiText('noneTurns') : uiText('rangeTurns', { n: picked.length, from: first, to: last })) + estimate
      : phase === 'loading' ? uiText('loadingTurns')
        : phase === 'generating' ? uiText('generating') : ''
    const sideDetails = phase === 'selecting' && side ? [uiText('countTurns', { n: picked.length }), (first === undefined ? uiText('none') : `${first}…${last}`) + estimate] : null
    const note = phase === 'loading' || phase === 'generating' || phase === 'preview' ? '' : state.note || ''
    const primary = phase === 'load-error' ? ['retry-load', uiText('retryLoad')]
      : phase !== 'selecting' ? null : gap ? ['jump', uiText('jumpToGap')] : ['go', uiText('compress')]
    const cancel = phase !== 'preview' && phase !== 'applied' ? uiText('cancel') : null
    const signature = JSON.stringify([phase, details, sideDetails, note, primary, cancel])
    if (panel.getAttribute('data-sig') === signature) return
    panel.setAttribute('data-sig', signature)
    panel.setAttribute('data-cr-phase', phase)

    const doc = panel.ownerDocument
    function part(tag, attr, value) {
      const node = doc.createElement(tag)
      node.setAttribute(attr, '')
      if (value !== undefined) node.textContent = value
      return node
    }
    function button(action, label, isPrimary, node = doc.createElement('button')) {
      node.type = 'button'
      node.setAttribute('data-act', action)
      node.toggleAttribute('data-primary', isPrimary)
      node.textContent = label
      return node
    }
    const children = []
    if (sideDetails) {
      children.push(part('div', 'data-cr-count', sideDetails[0]), part('div', 'data-cr-range', sideDetails[1]))
    } else if (details) {
      const status = part('span', 'data-cr-text', details)
      if (phase !== 'selecting') status.setAttribute('role', 'status')
      children.push(status)
    }
    if (note) {
      const status = part('span', 'data-compact-region-note', note)
      status.setAttribute('role', 'status')
      children.push(status)
    }
    // Refresh the text without replacing an unchanged focused action, such as
    // when an estimate arrives. Only transfer focus if it was inside this row.
    let actions = row.querySelector(':scope > [data-cr-actions]')
    const focusWasHere = actions?.contains(doc.activeElement)
    for (const child of [...row.children]) if (child !== actions) child.remove()
    for (const child of children) row.insertBefore(child, actions)
    if (primary || cancel) {
      if (!actions) {
        actions = part('div', 'data-cr-actions')
        row.appendChild(actions)
      }
      const specs = [primary && [primary[0], primary[1], true], cancel && ['cancel', cancel, false]].filter(Boolean)
      const old = new Map(Array.from(actions.children, node => [node.getAttribute('data-act'), node]))
      for (const [action, node] of old) if (!specs.some(spec => spec[0] === action)) node.remove()
      for (const [index, [action, label, isPrimary]] of specs.entries()) {
        const node = button(action, label, isPrimary, old.get(action))
        if (actions.children[index] !== node) actions.insertBefore(node, actions.children[index] ?? null)
      }
      if (focusWasHere && !actions.contains(doc.activeElement)) actions.querySelector('button')?.focus({ preventScroll: true })
    } else {
      actions?.remove()
    }
    if (state.panelPos != null) applyPanelPos(state.panelPos)
  }

  /** Only drag with the mouse, never steal a button, map or touch scrolling gesture. */
  function onPanelDown(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    if (event.target?.closest?.('button, input, [data-map-tile], [data-map-bar], [data-map-toggle]')) return
    const panel = getPanel()
    const box = panel.getBoundingClientRect()
    panelDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: box.left, top: box.top, width: box.width, moved: false }
    try { panel.setPointerCapture(event.pointerId) } catch (error) {}
  }

  function onPanelMove(event) {
    if (panelDrag === null || panelDrag.id !== event.pointerId) return
    const panel = getPanel()
    const dx = event.clientX - panelDrag.x
    const dy = event.clientY - panelDrag.y
    if (!panelDrag.moved) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return
      panelDrag.moved = true
      panel.setAttribute('data-dragging', '')
    }
    event.preventDefault()
    state.panelPos = { left: panelDrag.left + dx, top: panelDrag.top + dy, width: panelDrag.width }
    applyPanelPos(state.panelPos)
  }

  function onPanelUp(event) {
    if (panelDrag === null || panelDrag.id !== event.pointerId) return
    const panel = getPanel()
    const moved = panelDrag.moved
    panelDrag = null
    panel.removeAttribute('data-dragging')
    if (moved && state.panelPos != null) {
      state.panelPos = {
        left: parseFloat(panel.style.left) || 0,
        top: parseFloat(panel.style.top) || 0,
        width: state.panelPos.width,
      }
    }
  }

  return { placePanel, renderPanel, onPanelDown, onPanelMove, onPanelUp, resetDrag: () => { panelDrag = null } }
}
