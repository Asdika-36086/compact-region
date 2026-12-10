import { chatFlow, chatRows, rowKey } from '../chat-dom.js'

export function canReuseDraw(last, next, rowsDirty) {
  return !rowsDirty && last === next
}

export function createSelectionOverlay({ state, uiText, getView, schedule, renderPanel, afterDraw }) {
  var boxHost = null
  var markHost = null
  var boxHostScroller = null
  var boxHostRestore = ''
  var rowsCache = null
  var rowsDirty = true
  var lastDrawSig = ''
  var lastFlow = null
  var resizeTargets = new Set()
  var resize = typeof ResizeObserver === 'function' ? new ResizeObserver(function () {
    lastDrawSig = ''
    schedule()
  }) : null

  /**
   * Boxes are absolutely positioned inside the scroll container, in content
   * coordinates, so they scroll with the rows and are clipped by the same
   * overflow the conversation is. The composer is a later sibling with its
   * own background, so it covers the box instead of the box dodging it.
   */
  function ensureBoxHost(scroller) {
    if (boxHost !== null && boxHost.parentElement === scroller && markHost !== null && markHost.parentElement === scroller) return boxHost
    if (boxHost !== null) {
      try { boxHost.remove() } catch (error) {}
    }
    if (markHost !== null) {
      try { markHost.remove() } catch (error) {}
    }
    if (window.getComputedStyle(scroller).position === 'static') {
      boxHostRestore = scroller.style.position
      scroller.style.position = 'relative'
      boxHostScroller = scroller
    }
    boxHost = document.createElement('div')
    boxHost.setAttribute('data-cr-box-host', '')
    boxHost.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:0;pointer-events:none;overflow:visible;z-index:5'
    scroller.appendChild(boxHost)
    markHost = document.createElement('div')
    markHost.setAttribute('data-cr-mark-host', '')
    scroller.appendChild(markHost)
    return boxHost
  }

  function draw() {
    if (!state.active) return
    var view = getView()
    var flow = chatFlow(view)
    if (flow === null) return
    var scroller = view.scroller
    var host = ensureBoxHost(scroller)
    var srect = scroller.getBoundingClientRect()
    var contentTop = scroller.scrollTop - srect.top
    var contentLeft = scroller.scrollLeft - srect.left
    // 可见范围全部换成"内容坐标"：标牌和选框都住在这套坐标里，不跟视口打交道。
    var bandTop = Math.round(scroller.scrollTop)
    var bandBottom = Math.round(scroller.scrollTop + scroller.clientHeight)
    var bandLeft = Math.round(contentLeft)
    var bandRight = Math.round(contentLeft + scroller.clientWidth)
    var clipTop = Math.max(0, Math.round(srect.top))
    var clipBottom = Math.round(srect.bottom)
    // 选区、滚动位置、宽度都没变就不必重建整批框。
    var selKeys = []
    for (var sk in state.selected) if (state.selected[sk] === true) selKeys.push(sk)
    selKeys.sort()
    var drawSig = selKeys.join(',') + '|' + (state.gapKey ?? '') + '|' + scroller.scrollTop + '|' + scroller.scrollLeft +
      '|' + scroller.clientWidth + '|' + scroller.clientHeight +
      '|' + Math.round(srect.left) + ':' + Math.round(srect.top) + ':' + Math.round(srect.right) + ':' + Math.round(srect.bottom)
    var dirty = rowsDirty || rowsCache === null || flow !== lastFlow
    if (canReuseDraw(lastDrawSig, drawSig, dirty)) {
      renderPanel()
      return
    }
    lastDrawSig = drawSig
    if (dirty) {
      rowsCache = chatRows(flow)
      rowsDirty = false
      lastFlow = flow
      if (resize) {
        const composer = scroller.querySelector('[data-composer-seat]')
        const targets = new Set([scroller, ...rowsCache])
        if (composer) targets.add(composer)
        for (const target of resizeTargets) if (!targets.has(target)) resize.unobserve(target)
        for (const target of targets) if (!resizeTargets.has(target)) resize.observe(target)
        resizeTargets = targets
      }
    }
    var rows = rowsCache
    var groups = {}
    var order = []
    // 用户消息这类行没有轮次标记；它们属于紧随其后的那一轮，先攒着。
    var pending = []
    var lastKey = null
    var mergeInto = function (key, rect) {
      var g = groups[key]
      if (g === undefined) {
        groups[key] = { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }
        order.push(key)
        return
      }
      if (rect.top < g.top) g.top = rect.top
      if (rect.bottom > g.bottom) g.bottom = rect.bottom
      if (rect.left < g.left) g.left = rect.left
      if (rect.right > g.right) g.right = rect.right
    }
    var visibleRect = function (rect) {
      return rect.height >= 8 && rect.bottom >= clipTop + 2 && rect.top <= clipBottom - 2
    }
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i]
      var key = rowKey(row)
      if (key === null) {
        // 全空的行不参与归属，否则会把下一格的顶边往下推。
        if (String(row.innerText || '').trim().length === 0) continue
        var loose = row.getBoundingClientRect()
        if (visibleRect(loose)) pending.push(loose)
        continue
      }
      // 不可选的行（比如已隐藏的轮次）不能当成下一格，攒着的行继续等。
      if (state.selectable[key] !== true) continue
      var rect = row.getBoundingClientRect()
      if (!visibleRect(rect)) continue
      for (var p = 0; p < pending.length; p += 1) mergeInto(key, pending[p])
      pending = []
      mergeInto(key, rect)
      lastKey = key
    }
    if (lastKey !== null) {
      for (var q = 0; q < pending.length; q += 1) mergeInto(lastKey, pending[q])
    }
    // 一轮的内容可能被下一轮的第一行劈开（上一轮还在跑的时候又发了一条消息），
    // 取并集时底边会伸进下一格。所以每一格的范围都夹在上下两格之间。
    var ranked = order.slice().sort(function (a, b) { return groups[a].top - groups[b].top })
    var limits = {}
    for (var n = 0; n < ranked.length; n += 1) {
      limits[ranked[n]] = {
        above: n > 0 ? groups[ranked[n - 1]].bottom + 3 : null,
        below: n < ranked.length - 1 ? groups[ranked[n + 1]].top - 3 : null,
      }
    }
    var boxes = ''
    var marks = ''
    for (var k = 0; k < order.length; k += 1) {
      var key2 = order[k]
      var box = groups[key2]
      var limit = limits[key2]
      if (limit !== undefined) {
        if (limit.below !== null && limit.below > box.top && box.bottom > limit.below) box.bottom = limit.below
        if (limit.above !== null && limit.above < box.bottom && box.top < limit.above) box.top = limit.above
      }
      if (box.bottom - box.top < 6) continue
      var on = state.selected[key2] === true
      // A little wider than the row so the outline never sits on top of the
      // text edge; the label rides inside the box, at its top-left corner.
      var pad = 6
      boxes += '<div data-cr-hit' + (on ? ' data-on' : '') + (key2 === state.gapKey ? ' data-gap' : '') + ' data-key="' + key2 +
        '" style="left:' + Math.round(box.left + contentLeft - pad) + 'px;top:' + Math.round(box.top + contentTop) +
        'px;width:' + Math.round(box.right - box.left + pad * 2) + 'px;height:' + Math.round(box.bottom - box.top) + 'px"></div>'
      var label = key2.slice(0, 1) === 'c' ? uiText('cardSlot') : uiText('turnSlot')
      // 标牌的位置同样算在内容坐标里；夹紧也在内容坐标里做，这样滚动时它会贴着
      // 可见范围的上下边站住，效果与 position:fixed 一样，但不依赖视口换算。
      var markTop = Math.min(Math.max(Math.round(box.top + contentTop) + 4, bandTop + 4), bandBottom - 24)
      var markLeft = Math.min(Math.max(Math.round(box.left + contentLeft) + 8, bandLeft + 4), bandRight - 64)
      marks += '<div data-cr-mark style="left:' + markLeft +
        'px;top:' + markTop + 'px">' + (on ? '☑' : '☐') + ' ' + label + key2.slice(2) + '</div>'
    }
    host.innerHTML = boxes
    if (markHost !== null) markHost.innerHTML = marks
    afterDraw()
  }

  function dispose() {
    resize?.disconnect()
    resizeTargets.clear()
    try { if (boxHost !== null) boxHost.remove() } catch (error) {}
    try { if (markHost !== null) markHost.remove() } catch (error) {}
    if (boxHostScroller !== null) {
      try { boxHostScroller.style.position = boxHostRestore } catch (error) {}
    }
    boxHost = null
    markHost = null
    boxHostScroller = null
    boxHostRestore = ''
    rowsCache = null
    rowsDirty = true
    lastFlow = null
    lastDrawSig = ''
  }

  return {
    draw, dispose,
    markRowsDirty: () => { rowsDirty = true },
    invalidateDraw: () => { lastDrawSig = '' },
  }
}
