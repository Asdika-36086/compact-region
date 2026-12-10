import { createSelectionModel } from './model.js'

const CHANNEL = '/compact-region'
const MEASURE_DEBOUNCE_MS = 140

/** Own compression drafts and RPCs by session, independently of views/subscriptions. */
export function createSessionWorkflows({ getRpc, uiText, timers = globalThis }) {
  const records = new Map()
  const subscribers = new Map()
  const pendingMeasures = new Set()
  let disposed = false

  const get = sessionId => records.get(sessionId)?.record ?? null

  function notify(sessionId) {
    const listeners = subscribers.get(sessionId)
    if (!listeners) return
    // Subscribers may unsubscribe or reenter the store during this notification.
    for (const listener of [...listeners]) {
      if (!listeners.has(listener)) continue
      try { listener(get(sessionId)) } catch (error) { console.warn('[compact-region] workflow subscriber failed', error) }
    }
  }

  function subscribe(sessionId, onChange) {
    if (disposed) return () => {}
    let listeners = subscribers.get(sessionId)
    if (!listeners) subscribers.set(sessionId, listeners = new Set())
    // Give even two subscriptions of the same callback independent lifetimes.
    const listener = value => onChange(value)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (!listeners.size && subscribers.get(sessionId) === listeners) subscribers.delete(sessionId)
    }
  }

  function remove(sessionId, entry, abort) {
    if (records.get(sessionId) !== entry) return false
    records.delete(sessionId)
    entry.stop(abort)
    notify(sessionId)
    return true
  }

  function cancel(sessionId) {
    const entry = records.get(sessionId)
    if (!entry || entry.record.state.dialog?.busy === 'apply' || entry.record.state.phase === 'applied') return false
    return remove(sessionId, entry, true)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    const entries = [...records]
    records.clear()
    for (const [, entry] of entries) entry.stop(true)
    for (const controller of pendingMeasures) controller.abort()
    pendingMeasures.clear()
    for (const [sessionId] of entries) notify(sessionId)
    subscribers.clear()
  }

  function open(sessionId, fromTurn) {
    if (disposed || typeof sessionId !== 'string' || sessionId.length === 0) return null
    const existing = get(sessionId)
    if (existing) return existing
    const entry = createRecord(sessionId, fromTurn)
    records.set(sessionId, entry)
    void entry.load()
    return entry.record
  }

  function createRecord(sessionId, fromTurn) {
    const state = {
      active: true, selected: {}, slots: [], selectable: {}, note: '', busy: false,
      gapKey: null, tokens: '', panelPos: null, phase: 'loading', dialog: null,
      receipt: null, previewRevision: 0,
    }
    let main = null
    let measureTimer = null
    let wantedMeasure = null
    let measuring = null
    const current = () => !disposed && get(sessionId) === record
    const owns = operation => current() && main === operation && !operation.controller.signal.aborted
    const record = {
      sessionId, state, model: createSelectionModel(state, uiText, review), review,
      retryLoad, generate, retryPreview, applyPreview, dismissPreview, setDraft, consumeReceipt,
    }
    const entry = { record, load, stop }

    function begin() {
      const operation = { controller: new AbortController() }
      main = operation
      return operation
    }

    function stop(abort) {
      state.active = false
      const abandoned = main
      main = null
      if (abort) abandoned?.controller.abort()
      if (measureTimer !== null) timers.clearTimeout(measureTimer)
      measureTimer = null
      wantedMeasure = null
      if (abort && measuring) {
        measuring.controller.abort()
        pendingMeasures.delete(measuring.controller)
      }
      measuring = null
    }

    function request(method, payload, operation) {
      const rpc = getRpc()
      if (!rpc || typeof rpc.call !== 'function') throw new Error(uiText('errConnection'))
      return rpc.call(CHANNEL, method, { ...payload, sessionId }, operation.controller.signal)
    }

    function message(error, fallback) {
      if (error?.code === 'compact-region/stale-range') return uiText('errSelectionChanged')
      return error?.message || fallback
    }

    function caught(error) {
      return message(error, String(error))
    }

    async function load() {
      if (!current() || main || (state.phase !== 'loading' && state.phase !== 'load-error')) return false
      const operation = begin()
      state.phase = 'loading'
      state.busy = true
      state.note = uiText('loading')
      notify(sessionId)
      if (!owns(operation)) return false
      let result
      try {
        result = await request('turns', {}, operation)
      } catch (error) {
        result = { ok: false, error: { message: caught(error) } }
      }
      if (!owns(operation)) return false
      main = null
      state.busy = false
      if (!result?.ok || !Array.isArray(result.value?.slots)) {
        state.phase = 'load-error'
        state.note = message(result?.error, uiText('errRead'))
        notify(sessionId)
        return false
      }
      state.slots = result.value.slots
      const entries = record.model.slotKeys()
      let started = false
      for (const [index, slot] of entries.entries()) {
        state.selectable[slot.key] = true
        if (slot.key === `t:${fromTurn}`) started = true
        if (typeof fromTurn === 'number' ? started : index === entries.length - 1) state.selected[slot.key] = true
      }
      state.phase = 'selecting'
      review()
      return true
    }

    function retryLoad() {
      return state.phase === 'load-error' ? load() : Promise.resolve(false)
    }

    function review() {
      if (!current() || state.phase !== 'selecting') return
      const gap = record.model.gapOf()
      state.note = gap ? uiText('gapNotice', { n: gap.missing.length }) : ''
      queueMeasure(record.model.selectedKeys().map(slot => slot.key))
      notify(sessionId)
    }

    function queueMeasure(keys) {
      const signature = keys.join(',')
      if (wantedMeasure?.signature === signature) return
      if (measureTimer !== null) timers.clearTimeout(measureTimer)
      measureTimer = null
      wantedMeasure = { keys, signature }
      state.tokens = ''
      if (keys.length) {
        measureTimer = timers.setTimeout(() => {
          measureTimer = null
          void measure()
        }, MEASURE_DEBOUNCE_MS)
      }
    }

    // At most one estimate is in flight; changed picks supersede it without
    // aborting it. Only the latest wanted estimate may update the record.
    async function measure() {
      const intent = wantedMeasure
      if (!current() || measuring || measureTimer !== null || !intent?.keys.length) return
      const operation = { controller: new AbortController() }
      measuring = operation
      pendingMeasures.add(operation.controller)
      try {
        const result = await request('measure', { keys: intent.keys }, operation)
        if (!current() || measuring !== operation || wantedMeasure !== intent || !result?.ok || !result.value) return
        const tokens = Number(result.value.tokens)
        const windowSize = Number(result.value.contextWindow)
        if (tokens > 0 && Number.isFinite(tokens)) {
          state.tokens = tokens >= 1000 ? (tokens / 1000).toFixed(1) + 'k' : String(tokens)
          if (windowSize > 0 && Number.isFinite(windowSize)) state.tokens += ` (${((tokens / windowSize) * 100).toFixed(1)}%)`
          notify(sessionId)
        }
      } catch { /* An estimate is best-effort, not a workflow failure. */ }
      finally {
        pendingMeasures.delete(operation.controller)
        if (measuring === operation) {
          measuring = null
          if (wantedMeasure !== intent) void measure()
        }
      }
    }

    function initialFailure(operation, note) {
      if (!owns(operation)) return false
      main = null
      state.phase = 'selecting'
      state.busy = false
      state.note = note
      notify(sessionId)
      return false
    }

    function validRange(range) {
      // A replacement seq can precede a numerically smaller node on the surface.
      return Number.isSafeInteger(range?.start) && range.start >= 0 && Number.isSafeInteger(range?.end) && range.end >= 0
    }

    function validPreview(preview) {
      return typeof preview?.text === 'string' && typeof preview.selectionToken === 'string' && preview.selectionToken.length > 0
    }

    function showPreview(range, preview) {
      state.phase = 'preview'
      state.busy = false
      state.note = ''
      state.previewRevision += 1
      state.dialog = { range, preview, text: preview.text, busy: null, note: '' }
      notify(sessionId)
    }

    async function generate() {
      if (!current() || main || state.phase !== 'selecting') return false
      if (!record.model.contiguous()) {
        state.note = uiText('errNotContiguous')
        notify(sessionId)
        return false
      }
      const keys = record.model.selectedKeys().map(slot => slot.key)
      const operation = begin()
      state.phase = 'generating'
      state.busy = true
      state.note = uiText('generating')
      notify(sessionId)
      if (!owns(operation)) return false
      try {
        const range = await request('range', { keys }, operation)
        if (!owns(operation)) return false
        if (!range?.ok || !validRange(range.value)) {
          return initialFailure(operation, range?.error?.code === 'compact-region/stale-range' ? uiText('errSelectionChanged') :
            uiText('errRange', { message: message(range?.error, uiText('errInvalidRange')) }))
        }
        const { start, end } = range.value
        const preview = await request('preview', { start, end }, operation)
        if (!owns(operation)) return false
        if (!preview?.ok || !validPreview(preview.value)) {
          return initialFailure(operation, preview?.error?.code === 'compact-region/stale-range' ? uiText('errSelectionChanged') :
            uiText('errSummary', { message: message(preview?.error, uiText('errGenerate')) }))
        }
        main = null
        showPreview(range.value, preview.value)
        return true
      } catch (error) {
        return initialFailure(operation, uiText('errRequest', { message: caught(error) }))
      }
    }

    async function runDialog(action) {
      const dialog = state.dialog
      if (!current() || main || !dialog || state.phase !== 'preview') return false
      const operation = begin()
      const { start, end } = dialog.range
      const payload = action === 'apply' ? { start, end, text: dialog.text, selectionToken: dialog.preview.selectionToken } : { start, end }
      dialog.busy = action
      dialog.note = uiText(action === 'apply' ? 'applying' : 'regenerating')
      notify(sessionId)
      if (!owns(operation) || state.dialog !== dialog) return false
      let result
      try {
        result = await request(action === 'apply' ? 'apply' : 'preview', payload, operation)
      } catch (error) {
        result = { ok: false, error: { message: caught(error) } }
      }
      if (!owns(operation) || state.dialog !== dialog) return false
      main = null
      const goodValue = action === 'apply' ? Number.isSafeInteger(result?.value?.seq) && result.value.seq >= 0 : validPreview(result?.value)
      if (!result?.ok || !goodValue) {
        dialog.busy = null
        dialog.note = message(result?.error, uiText(action === 'apply' ? 'errApply' : 'errGenerate'))
        notify(sessionId)
        return false
      }
      if (action === 'retry') {
        showPreview(dialog.range, result.value)
      } else {
        // Keep only the reveal receipt. Stale estimates may settle, but cannot
        // write back into an applied record or resurrect it after consumption.
        if (measureTimer !== null) timers.clearTimeout(measureTimer)
        measureTimer = null
        wantedMeasure = null
        Object.assign(state, {
          active: false, selected: {}, slots: [], selectable: {}, note: '', busy: false,
          gapKey: null, tokens: '', panelPos: null, phase: 'applied', dialog: null,
          receipt: { seq: result.value.seq, start }, previewRevision: 0,
        })
        notify(sessionId)
      }
      return true
    }

    function retryPreview() { return runDialog('retry') }
    function applyPreview() { return runDialog('apply') }

    function dismissPreview() {
      if (!current() || state.phase !== 'preview' || !state.dialog || state.dialog.busy === 'apply') return false
      // This is an explicit dismissal, unlike unmounting/switching a view.
      const abandoned = main
      main = null
      abandoned?.controller.abort()
      state.dialog = null
      state.phase = 'selecting'
      review()
      return true
    }

    function setDraft(text) {
      if (!current() || state.phase !== 'preview' || !state.dialog || state.dialog.busy !== null || typeof text !== 'string') return false
      if (state.dialog.text !== text) {
        state.dialog.text = text
        notify(sessionId)
      }
      return true
    }

    function consumeReceipt() {
      const receipt = current() && state.phase === 'applied' ? state.receipt : null
      if (!receipt) return null
      state.receipt = null
      return remove(sessionId, entry, false) ? receipt : null
    }

    return entry
  }

  return { get, open, subscribe, cancel, dispose }
}
