/** Coordinates view occurrences without making their lifetime own a compression workflow. */
export function createWorkflowViews({ workflows, isEligible, makePresentation, reveal }) {
  const sessions = new Map()
  let disposed = false

  function stopReveal(binding) {
    binding.delivery?.controller.abort()
    binding.delivery = null
  }

  function reconcile(binding, changedView) {
    if (disposed) return
    const record = workflows.get(binding.id)
    if (binding.record !== record) {
      stopReveal(binding)
      binding.presentation?.dispose()
      binding.presentation = null
      binding.record = record
    }

    if (!record) {
      binding.view = null
      if (binding.views.size === 0) {
        binding.unsubscribe()
        sessions.delete(binding.id)
      }
      return
    }

    const preferred = binding.preferred
    const view = preferred && binding.views.has(preferred) && isEligible(preferred) ? preferred :
      [...binding.views.keys()].find(isEligible) ?? null

    if (binding.view !== view) {
      binding.presentation?.detach()
      stopReveal(binding)
      binding.view = view
    }

    if (record?.state.receipt) {
      binding.presentation?.dispose()
      binding.presentation = null
      if (view && !binding.delivery) {
        const delivery = { controller: new AbortController() }
        binding.delivery = delivery
        reveal(view, record.state.receipt, delivery.controller.signal, () => {
          if (binding.delivery === delivery && !delivery.controller.signal.aborted) record.consumeReceipt()
        })
      }
    } else if (view) {
      binding.presentation ??= makePresentation(record)
      binding.presentation.attach(view)
      if (view === changedView) binding.presentation.structureChanged()
      binding.presentation.render()
    }
  }

  function bind(view) {
    if (disposed) return () => {}
    const id = view.sessionId
    let binding = sessions.get(id)
    if (!binding) {
      binding = { id, views: new Map(), preferred: null, view: null, record: null, presentation: null, delivery: null }
      sessions.set(id, binding)
      binding.unsubscribe = workflows.subscribe(id, () => reconcile(binding))
    }
    if (binding.views.has(view)) return binding.views.get(view)
    const stop = view.subscribe(() => reconcile(binding, view))
    const detach = () => {
      if (!binding.views.delete(view)) return
      stop()
      if (binding.preferred === view) binding.preferred = null
      reconcile(binding)
    }
    binding.views.set(view, detach)
    reconcile(binding)
    return detach
  }

  function enter(view, fromTurn) {
    if (disposed || !isEligible(view)) return
    bind(view)
    const binding = sessions.get(view.sessionId)
    binding.preferred = view
    workflows.open(view.sessionId, fromTurn)
    reconcile(binding)
  }

  function disposeView(view) {
    sessions.get(view.sessionId)?.views.get(view)?.()
  }

  function dispose() {
    disposed = true
    for (const binding of sessions.values()) {
      binding.unsubscribe()
      stopReveal(binding)
      binding.presentation?.dispose()
      for (const detach of binding.views.values()) detach()
    }
    sessions.clear()
  }

  return { bind, enter, disposeView, dispose }
}
