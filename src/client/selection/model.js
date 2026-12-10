export function createSelectionModel(state, uiText, review) {
  /** Ordered selectable entries: turns and checkpoint cards alike. */
  function slotKeys() {
    var list = []
    if (!Array.isArray(state.slots)) return list
    for (var i = 0; i < state.slots.length; i += 1) {
      var slot = state.slots[i]
      if (slot.kind === 'turn') list.push({ key: 't:' + slot.turn, label: 't' + slot.turn, turn: slot.turn })
      else if (slot.kind === 'checkpoint') list.push({ key: 'c:' + slot.seq, label: uiText('cardSlot') + String(slot.seq).slice(-4), seq: slot.seq })
    }
    return list
  }

  function selectedKeys() {
    var out = []
    var entries = slotKeys()
    for (var i = 0; i < entries.length; i += 1) if (state.selected[entries[i].key] === true) out.push(entries[i])
    return out
  }

  function contiguous() {
    var entries = slotKeys()
    var picked = []
    for (var i = 0; i < entries.length; i += 1) if (state.selected[entries[i].key] === true) picked.push(i)
    if (picked.length === 0) return false
    for (var k = 1; k < picked.length; k += 1) if (picked[k] !== picked[k - 1] + 1) return false
    return true
  }

  /** 选区内部的空档：首尾之间没被选中的位置。没有空档时返回 null。 */
  function gapOf() {
    var entries = slotKeys()
    var first = -1
    var last = -1
    for (var i = 0; i < entries.length; i += 1) {
      if (state.selected[entries[i].key] !== true) continue
      if (first === -1) first = i
      last = i
    }
    if (first === -1 || last === first) return null
    var missing = []
    for (var j = first; j <= last; j += 1) {
      if (state.selected[entries[j].key] !== true) missing.push(j)
    }
    if (missing.length === 0) return null
    return { entries: entries, missing: missing }
  }

  /** Auto-fill per 概述.md: a click outside the range extends it to the new edge. */
  function toggleKey(key) {
    var entries = slotKeys()
    var index = -1
    for (var i = 0; i < entries.length; i += 1) if (entries[i].key === key) { index = i; break }
    if (index === -1) return
    var picked = []
    for (var j = 0; j < entries.length; j += 1) if (state.selected[entries[j].key] === true) picked.push(j)
    if (state.selected[key] === true) {
      delete state.selected[key]
    } else if (picked.length === 0) {
      state.selected[key] = true
    } else {
      var min = picked[0]
      var max = picked[picked.length - 1]
      if (index < min) {
        for (var a = index; a <= min; a += 1) state.selected[entries[a].key] = true
      } else if (index > max) {
        for (var b = max; b <= index; b += 1) state.selected[entries[b].key] = true
      } else {
        state.selected[key] = true
      }
    }
    state.gapKey = null
    review()
  }

  return { slotKeys, selectedKeys, contiguous, gapOf, toggleKey }
}
