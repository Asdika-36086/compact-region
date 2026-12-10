/**
 * 快速选择：收在面板底部的一行，点开展成可选格子图。
 * DOM 可解绑；展开、滚动和选区草稿随会话保留。
 */
export function createMapView({ state, uiText, selectedKeys, getPanel, review, renderPanel, schedule }) {
  var SIZE = 28
  var GAP = 6
  var ROW_GAP = 12
  var ROWS = 3
  var wrap = null
  var view = null
  var grid = null
  var bar = null
  var thumb = null
  var tip = null
  var tipText = ''
  var painted = {}
  var tiles = []
  var signature = null
  var offset = 0
  var cols = 4
  var hovered = null
  var dragFrom = 0
  var barPointer = null
  var listenerController = null
  var moved = false
  var draft = null
  var snapshot = null
  var tapInfo = null
  var longTimer = 0
  var lastPointerType = 'mouse'
  var suppressHover = false
  var viewDrag = null
  var open = window.innerWidth >= 720

  function snippetOf(slot) {
    // 预览文字由宿主按会话数据算好随格子送来，所以滚出视野的轮次也有内容。
    if (slot.kind === 'checkpoint') {
      // 卡片的摘要是多行的，挤成一行再切会只剩标题。取第一行正文，最多 30 字。
      var raw = String(slot.summary ?? slot.preview ?? '')
      var lines = raw.split('\n')
      for (var i = 0; i < lines.length; i += 1) {
        var line = lines[i].replace(/\s+/g, ' ').trim()
        if (line.length === 0) continue
        if (line.charAt(0) === '#') continue
        return line.length > 30 ? line.slice(0, 30) + '…' : line
      }
      var flat = raw.replace(/\s+/g, ' ').trim()
      if (flat.length > 0) return flat.length > 30 ? flat.slice(0, 30) + '…' : flat
      return uiText('mapUnloaded')
    }
    var text = String(slot.preview ?? '').replace(/\s+/g, ' ').trim()
    if (text.length > 0) return text.length > 22 ? text.slice(0, 22) + '…' : text
    return uiText('mapUnloaded')
  }

  function describe(tile) {
    var slot = tile.__slot
    var lines = []
    if (slot.kind === 'checkpoint') {
      lines.push(uiText('cardSlot') + ' ' + slot.seq)
      lines.push(snippetOf(slot))
      lines.push(uiText('mapCardMeta', { n: Number(slot.shadowed) || 0 }))
    } else {
      lines.push(uiText('turnSlot') + slot.turn)
      lines.push(snippetOf(slot))
      lines.push(slot.goal ? uiText('mapGoalMeta') : (slot.fragment ? uiText('fragmentBadge') : uiText('mapTurnMeta')))
    }
    if (tile.getAttribute('data-warn') !== null) lines.push(uiText('mapSingleCard'))
    return lines.join('\n')
  }

  function showTip(tile) {
    if (tip === null) {
      tip = document.createElement('div')
      tip.setAttribute('data-compact-region-tip', '')
      wrap.appendChild(tip)
      tipText = ''
    }
    var text = describe(tile)
    if (text !== tipText) {
      tip.textContent = text
      tipText = text
    }
    // 气泡放到浮窗外面：优先正上方，上方放不下就放正下方，别压在格子上。
    var panel = getPanel()
    var box = panel !== null ? panel.getBoundingClientRect() : wrap.getBoundingClientRect()
    var width = Math.max(120, Math.min(220, window.innerWidth - 16))
    tip.style.maxWidth = width + 'px'
    var tw = tip.offsetWidth || width
    var th = tip.offsetHeight || 44
    var left = Math.min(Math.max(8, box.left), Math.max(8, window.innerWidth - tw - 8))
    var top = box.top - th - 8
    if (top < 8) top = box.bottom + 8
    if (top + th > window.innerHeight - 8) top = Math.max(8, box.top - th - 8)
    tip.style.left = Math.round(left) + 'px'
    tip.style.top = Math.round(top) + 'px'
  }

  function hideTip() {
    if (tip !== null) {
      try { tip.remove() } catch (error) {}
      tip = null
      tipText = ''
    }
  }

  function paint() {
    var picked = selectedKeys()
    var single = picked.length === 1 && picked[0].key.slice(0, 1) === 'c'
    // 草稿的活动端：起点钉住，另一端跟着指针走。哪怕起点终点是同一格也要套圈，
    // 否则刚落下锚点时看不出自己已经在拖选状态里。
    var headKey = draft?.head ?? null
    for (var i = 0; i < tiles.length; i += 1) {
      var tile = tiles[i]
      var on = state.selected[tile.__key] === true
      var warn = single && on
      var isHead = tile.__key === headKey
      // 只改动真的变了的格子：悬停时每移动一格都要重画，全量改属性会拖慢。
      var want = (on ? '1' : '0') + (warn ? '1' : '0') + (isHead ? '1' : '0')
      if (painted[i] === want) continue
      painted[i] = want
      if (on) tile.setAttribute('data-on', '')
      else tile.removeAttribute('data-on')
      if (warn) tile.setAttribute('data-warn', '')
      else tile.removeAttribute('data-warn')
      if (isHead) tile.setAttribute('data-head', '')
      else tile.removeAttribute('data-head')
    }
    if (hovered !== null) showTip(hovered)
  }

  /** 草稿：第一次点击落锚，之后指到哪儿，范围就跟到哪儿。 */
  function selectRange(from, to) {
    var lo = Math.min(from, to)
    var hi = Math.max(from, to)
    state.selected = {}
    for (var i = lo; i <= hi; i += 1) {
      if (tiles[i] !== undefined) state.selected[tiles[i].__key] = true
    }
    state.gapKey = null
    review()
    // 面板上的计数与按钮是同步更新的，不能等下一帧。
    renderPanel()
    paint()
    schedule()
  }

  function indexOfTile(tile) {
    if (tile === null || tile === undefined) return -1
    if (tile.parentElement !== grid) return -1
    return typeof tile.__index === 'number' ? tile.__index : -1
  }

  function onlyOneCard() {
    var picked = selectedKeys()
    return picked.length === 1 && picked[0].key.slice(0, 1) === 'c'
  }

  function canPick() {
    return (state.phase ?? 'selecting') === 'selecting'
  }

  function applyPick(index) {
    if (!canPick()) return
    var tile = tiles[index]
    if (!tile) return
    var anchor = draft === null ? -1 : tiles.findIndex(entry => entry.__key === draft.anchor)
    if (anchor === -1) {
      snapshot = {}
      for (var k in state.selected) if (state.selected[k] === true) snapshot[k] = true
      draft = { anchor: tile.__key, head: tile.__key }
      selectRange(index, index)
      return
    }
    draft.head = tile.__key
    selectRange(anchor, index)
    // 只圈一张卡片是压缩不了的，保持草稿并标红，不结束。
    if (onlyOneCard()) return
    draft = null
    snapshot = null
    // 范围已定，活动端那圈要立刻消失，不能等下一次重画。
    paint()
    schedule()
  }

  function clearLong() {
    if (longTimer !== 0) {
      window.clearTimeout(longTimer)
      longTimer = 0
    }
  }

  /**
   * 触摸：长按落锚，第二次长按提交；单击只弹气泡，什么都不改。
   * 鼠标保持原样（点击落锚或提交，悬停扩展范围）。
   */
  function onTileDown(event) {
    var tile = tileFrom(event)
    clearLong()
    tapInfo = null
    if (tile === null) return
    var index = indexOfTile(tile)
    if (index === -1) return
    lastPointerType = event.pointerType || 'mouse'
    tapInfo = { id: event.pointerId, at: Date.now(), x: event.clientX, y: event.clientY, index: index, fired: false }
    if (lastPointerType === 'mouse' || !canPick()) return
    longTimer = window.setTimeout(function () {
      longTimer = 0
      if (!canPick() || tapInfo === null || tapInfo.id !== event.pointerId || tapInfo.fired) return
      tapInfo.fired = true
      applyPick(tapInfo.index)
    }, 500)
  }

  function onTileUp(event) {
    var info = tapInfo
    if (info === null || info.id !== event.pointerId) return
    clearLong()
    tapInfo = null
    var moved = Math.max(Math.abs(event.clientX - info.x), Math.abs(event.clientY - info.y))
    if (moved > 8) return          // 位移长：想滑动
    if (info.fired) return         // 长按已经落锚/提交
    if (lastPointerType === 'mouse') { applyPick(info.index); return }
    // 触摸单击：只把气灯泡出来，不碰选区。
    if (tiles[info.index] !== undefined) showTip(tiles[info.index])
  }
  function cancelDraft() {
    if (draft === null) return
    draft = null
    state.selected = snapshot === null ? {} : snapshot
    snapshot = null
    state.gapKey = null
    review()
    renderPanel()
    paint()
    schedule()
  }

  function onContextMenu(event) {
    // 手机长按也会触发 contextmenu：这里不能顺手取消草稿，否则刚落的锚点会被自己撤掉。
    if (lastPointerType !== 'mouse') {
      event.preventDefault()
      return
    }
    if (draft === null || !canPick()) return
    event.preventDefault()
    cancelDraft()
  }

  function rowStep() { return SIZE + ROW_GAP }
  function rowsTotal() { return Math.max(1, Math.ceil(tiles.length / cols)) }
  function maxOffset() { return Math.max(0, (rowsTotal() - ROWS) * rowStep()) }

  function applyOffset() {
    offset = Math.max(0, Math.min(maxOffset(), offset))
    if (grid !== null) grid.style.transform = 'translateY(' + (-offset) + 'px)'
    if (wrap === null) return
    if (maxOffset() > 0) wrap.setAttribute('data-scrollable', '')
    else wrap.removeAttribute('data-scrollable')
    if (thumb !== null && view !== null) {
      var track = view.clientHeight
      var height = Math.max(18, Math.round(track * Math.min(1, ROWS / rowsTotal())))
      var range = Math.max(0, track - height)
      var ratio = maxOffset() === 0 ? 0 : offset / maxOffset()
      thumb.style.height = height + 'px'
      thumb.style.top = Math.round(range * ratio) + 'px'
    }
  }

  function layout() {
    if (wrap === null) return
    // 地图横向占满面板，列数由可用宽度决定，行内两端对齐。
    wrap.style.width = '100%'
    var panel = getPanel()
    var room = (panel !== null ? panel.clientWidth : wrap.clientWidth) - 24
    if (room < 60) room = wrap.clientWidth - 24
    if (room < 60) return
    cols = Math.max(2, Math.min(10, Math.floor((room + GAP) / (SIZE + GAP))))
    if (grid !== null) grid.style.gridTemplateColumns = 'repeat(' + cols + ', ' + SIZE + 'px)'
    if (view !== null) {
      // 比三行格子高 8px：上下各 4px 的 padding，留给活动端的外圈。
      view.style.height = (ROWS * SIZE + (ROWS - 1) * ROW_GAP + 8) + 'px'
      view.style.overflowX = 'hidden'
    }
    if (bar !== null) bar.style.height = (ROWS * SIZE + (ROWS - 1) * ROW_GAP + 8) + 'px'
    applyOffset()
  }

  function build() {
    var slots = Array.isArray(state.slots) ? state.slots : []
    var sig = ''
    for (var s = 0; s < slots.length; s += 1) {
      sig += (slots[s].kind === 'checkpoint' ? 'c' + slots[s].seq : 't' + slots[s].turn) + ','
    }
    if (sig === signature) return
    signature = sig
    hideTip()
    hovered = null
    grid.innerHTML = ''
    tiles = []
    painted = {}
    for (var i = 0; i < slots.length; i += 1) {
      var slot = slots[i]
      var tile = document.createElement('div')
      tile.setAttribute('data-map-tile', '')
      tile.setAttribute('data-kind', slot.kind === 'checkpoint' ? 'card' : 'turn')
      if (slot.kind === 'checkpoint') {
        tile.setAttribute('data-seq', String(slot.seq))
      } else {
        tile.setAttribute('data-turn', String(slot.turn))
        if (slot.fragment) tile.setAttribute('data-fragment', '')
      }
      tile.__slot = slot
      tile.__index = i
      tile.__key = slot.kind === 'checkpoint' ? 'c:' + slot.seq : 't:' + slot.turn
      grid.appendChild(tile)
      tiles.push(tile)
    }
    if (draft !== null) {
      if (!tiles.some(tile => tile.__key === draft.anchor)) {
        draft = null
        snapshot = null
      } else if (!tiles.some(tile => tile.__key === draft.head)) {
        draft.head = draft.anchor
      }
    }
  }

  function setOpen(next) {
    open = next
    if (wrap === null) return
    if (open) wrap.setAttribute('data-open', '')
    else {
      wrap.removeAttribute('data-open')
      hideTip()
      hovered = null
    }
    var caret = wrap.querySelector('[data-map-caret]')
    if (caret !== null) caret.textContent = open ? '\u25be' : '\u25b8'
    if (open && wrap.parentElement !== null) layout()
  }

  function onWheel(event) {
    if (maxOffset() === 0) return
    event.preventDefault()
    event.stopPropagation()
    offset += event.deltaY > 0 ? rowStep() : -rowStep()
    applyOffset()
  }

  function scrollToPointer(clientY) {
    if (thumb === null || bar === null || view === null) return
    var track = view.clientHeight
    var range = Math.max(1, track - thumb.offsetHeight)
    var box = bar.getBoundingClientRect()
    var y = Math.min(range, Math.max(0, clientY - box.top - dragFrom))
    offset = maxOffset() === 0 ? 0 : (y / range) * maxOffset()
    applyOffset()
  }

  function onViewDown(event) {
    suppressHover = false
    if (event.target !== null && typeof event.target.closest === 'function' && event.target.closest('[data-map-bar]') !== null) return
    moved = false
    viewDrag = { id: event.pointerId, y: event.clientY, offset: offset }
    try { view.setPointerCapture(event.pointerId) } catch (error) {}
  }

  function onViewMove(event) {
    if (viewDrag === null || viewDrag.id !== event.pointerId) return
    var delta = viewDrag.y - event.clientY
    if (Math.abs(delta) < 2) return
    if (Math.abs(delta) > 6) {
      moved = true
      clearLong()          // 手指在拖动翻页，不是长按
    }
    event.preventDefault()
    offset = viewDrag.offset + delta
    applyOffset()
  }

  function onViewUp(event) {
    if (viewDrag?.id !== event.pointerId) return
    viewDrag = null
    // 刚滑过一次，接下来的指针飘移不算选择，等下一次按下再恢复。
    if (moved) suppressHover = true
  }

  function onBarDown(event) {
    if (thumb === null) return
    event.preventDefault()
    var rect = thumb.getBoundingClientRect()
    dragFrom = event.target === thumb ? event.clientY - rect.top : Math.round(thumb.offsetHeight / 2)
    barPointer = event.pointerId
    try { bar.setPointerCapture(event.pointerId) } catch (error) {}
    scrollToPointer(event.clientY)
  }

  function onBarMove(event) {
    if (barPointer !== event.pointerId || bar === null) return
    event.preventDefault()
    scrollToPointer(event.clientY)
  }

  function onPointerUp(event) {
    onViewUp(event)
    onTileUp(event)
    if (barPointer === event.pointerId) barPointer = null
  }

  function onPointerCancel(event) {
    onViewUp(event)
    if (tapInfo?.id === event.pointerId) {
      clearLong()
      tapInfo = null
    }
    if (barPointer === event.pointerId) barPointer = null
  }

  function tileFrom(event) {
    var el = event.target
    if (el === null || el === undefined || typeof el.closest !== 'function') return null
    return el.closest('[data-map-tile]')
  }

  function onOver(event) {
    var tile = tileFrom(event)
    if (tile === null) return
    hovered = tile
    // 正在拖动翻页时，格子从指针底下划过不算选择。
    if (viewDrag !== null || suppressHover) { showTip(tile); return }
    var index = indexOfTile(tile)
    if (canPick() && draft !== null && index !== -1 && tile.__key !== draft.head) {
      var anchor = tiles.findIndex(entry => entry.__key === draft.anchor)
      if (anchor !== -1) {
        draft.head = tile.__key
        selectRange(anchor, index)
      }
    }
    showTip(tile)
  }

  function onOut(event) {
    // 触摸抬起时也会发 pointerout；气泡要留在屏幕上，只让鼠标移出时收起。
    if (lastPointerType !== 'mouse' || (event && event.pointerType && event.pointerType !== 'mouse')) return
    var tile = tileFrom(event)
    if (tile === null) return
    if (hovered === tile) hovered = null
    hideTip()
  }

  function buildDom() {
    if (wrap !== null) return
    wrap = document.createElement('div')
    listenerController = new AbortController()
    var signal = listenerController.signal
    wrap.setAttribute('data-compact-region-map', '')
    var head = document.createElement('div')
    head.setAttribute('data-map-toggle', '')
    var label = document.createElement('span')
    label.textContent = uiText('quickSelect')
    var caret = document.createElement('span')
    caret.setAttribute('data-map-caret', '')
    head.appendChild(label)
    head.appendChild(caret)
    head.addEventListener('click', function () { setOpen(!open) }, { signal })
    var body = document.createElement('div')
    body.setAttribute('data-map-body', '')
    view = document.createElement('div')
    view.setAttribute('data-map-view', '')
    grid = document.createElement('div')
    grid.setAttribute('data-map-grid', '')
    bar = document.createElement('div')
    bar.setAttribute('data-map-bar', '')
    thumb = document.createElement('div')
    thumb.setAttribute('data-map-thumb', '')
    view.appendChild(grid)
    bar.appendChild(thumb)
    body.appendChild(view)
    body.appendChild(bar)
    wrap.appendChild(head)
    wrap.appendChild(body)
    view.addEventListener('wheel', onWheel, { passive: false, signal })
    view.addEventListener('pointerdown', onViewDown, { signal })
    view.addEventListener('pointermove', onViewMove, { signal })
    window.addEventListener('pointerup', onPointerUp, { signal })
    window.addEventListener('pointercancel', onPointerCancel, { signal })
    bar.addEventListener('pointerdown', onBarDown, { signal })
    bar.addEventListener('pointermove', onBarMove, { signal })
    grid.addEventListener('pointerover', onOver, { signal })
    grid.addEventListener('pointerout', onOut, { signal })
    grid.addEventListener('pointerdown', onTileDown, { signal })
    wrap.addEventListener('contextmenu', onContextMenu, { signal })
    setOpen(open)
  }

  function attach(parent) {
    if (!parent) return
    buildDom()
    if (wrap.parentElement !== parent) parent.appendChild(wrap)
    refresh()
  }

  function refresh() {
    if (wrap === null) return
    build()
    if (open) layout()
    paint()
  }

  function detach() {
    listenerController?.abort() // Only this mount's pointer/DOM listeners.
    listenerController = null
    clearLong()
    tapInfo = null
    viewDrag = null
    barPointer = null
    dragFrom = 0
    suppressHover = false
    moved = false
    lastPointerType = 'mouse'
    hideTip()
    hovered = null
    tiles = []
    painted = {}
    signature = null
    wrap?.remove()
    wrap = null
    view = null
    grid = null
    bar = null
    thumb = null
  }

  function destroy() {
    detach()
    draft = null
    snapshot = null
    offset = 0
    cols = 4
    open = window.innerWidth >= 720
  }

  return { attach, refresh, detach, destroy }
}
