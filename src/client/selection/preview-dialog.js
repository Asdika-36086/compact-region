let nextPreviewTitle = 0

/** A Conversation-local projection of a workflow record; requests and drafts belong to the record. */
export function createPreviewDialog({ uiText }) {
  let mounted = null
  const editorPositions = new WeakMap()

  function remember(ui) {
    if (ui.textarea.isConnected !== true) return
    const editor = ui.textarea
    editorPositions.set(ui.record, {
      revision: ui.revision, start: editor.selectionStart, end: editor.selectionEnd,
      direction: editor.selectionDirection, top: editor.scrollTop, left: editor.scrollLeft,
    })
  }

  function detach() {
    const previous = mounted
    mounted = null
    if (previous) {
      remember(previous)
      previous.node.remove()
    }
  }

  function mount(root, view, record) {
    const node = root.ownerDocument.createElement('div')
    node.setAttribute('data-compact-region-dialog', '')
    node.innerHTML =
      '<section data-crd-surface role="dialog">' +
      '<header data-crd-head><div data-crd-title></div><div data-crd-meta></div></header>' +
      '<div data-crd-body><textarea data-crd-text spellcheck="false"></textarea>' +
      '<div data-crd-note role="status" aria-live="polite"></div></div>' +
      '<div data-crd-actions>' +
      '<button type="button" data-crd-act="retry"></button>' +
      '<button type="button" data-crd-act="cancel"></button>' +
      '<button type="button" data-crd-act="apply" data-primary></button>' +
      '</div></section>'
    const find = selector => node.querySelector(selector)
    const ui = { root, view, record, node,
      surface: find('[data-crd-surface]'), title: find('[data-crd-title]'), meta: find('[data-crd-meta]'),
      textarea: find('[data-crd-text]'), note: find('[data-crd-note]'),
      retry: find('[data-crd-act="retry"]'), cancel: find('[data-crd-act="cancel"]'), apply: find('[data-crd-act="apply"]'),
    }
    ui.title.id = `compact-region-preview-title-${++nextPreviewTitle}`
    ui.meta.id = `${ui.title.id}-meta`
    ui.surface.setAttribute('aria-labelledby', ui.title.id)
    ui.surface.setAttribute('aria-describedby', ui.meta.id)

    function current() {
      return mounted === ui && node.parentElement === root ? record.state.dialog : null
    }

    ui.textarea.addEventListener('input', () => {
      const state = current()
      if (state && state.busy == null) {
        remember(ui)
        record.setDraft(ui.textarea.value)
      }
    })
    for (const event of ['selectionchange', 'select', 'scroll', 'blur']) {
      ui.textarea.addEventListener(event, () => {
        if (current()) remember(ui)
      })
    }
    ui.retry.addEventListener('click', () => {
      const state = current()
      if (state && state.busy == null) record.retryPreview()
    })
    ui.apply.addEventListener('click', () => {
      const state = current()
      if (state && state.busy == null && state.text?.trim()) record.applyPreview()
    })
    ui.cancel.addEventListener('click', () => {
      const state = current()
      if (state && state.busy !== 'apply') record.dismissPreview()
    })
    root.appendChild(node)
    return ui
  }

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value
  }

  function render(view, record, options) {
    const root = view?.root
    const state = record?.state?.dialog
    if (!root?.isConnected || !state) {
      detach()
      return
    }
    const fresh = mounted?.view !== view || mounted?.record !== record || mounted?.node.parentElement !== root
    if (fresh) {
      detach()
      mounted = mount(root, view, record)
    }
    const { surface, title, meta, textarea, note, retry, cancel, apply } = mounted
    const { range, preview, busy } = state
    const revision = record.state.previewRevision ?? preview
    const changedPreview = mounted.revision !== revision
    mounted.revision = revision
    const saved = editorPositions.get(record)
    const restore = fresh && saved?.revision === revision ? saved : null
    const titleText = uiText('previewTitle')
    const route = [preview?.provider, preview?.model].filter(Boolean).join('/')
    text(title, titleText)
    text(meta, uiText('previewMeta', { from: range.start, to: range.end, n: range.count }) + (route ? ` · ${route}` : ''))
    text(retry, uiText('regenerate'))
    text(cancel, uiText('cancel'))
    text(apply, uiText('apply'))
    textarea.setAttribute('aria-label', titleText)
    const draft = state.text ?? ''
    // Writing the same value back during input would reset the caret, selection or IME.
    if (textarea.value !== draft) textarea.value = draft
    textarea.readOnly = busy != null
    retry.disabled = busy != null
    apply.disabled = busy != null || !draft.trim()
    cancel.disabled = busy === 'apply'
    surface.setAttribute('aria-busy', String(busy != null))
    note.toggleAttribute('data-crd-error', Boolean(state.note) && busy == null)
    text(note, state.note || (busy === 'apply' ? uiText('applying') : busy === 'retry' ? uiText('regenerating') : ''))

    // Only a new foreground dialog may autofocus. Reappearing background
    // results and subsequent renders must never steal another view's focus.
    const doc = root.ownerDocument
    const active = doc.activeElement
    const activeConversation = active?.closest('[data-conversation-content]')
    const focusInside = activeConversation === root || (!activeConversation && (
      active === doc.body || active?.closest('[data-compact-region-panel]')
    ))
    if (fresh && options?.focus === true && busy == null && focusInside) {
      textarea.focus({ preventScroll: true })
    }
    if (fresh || changedPreview) {
      textarea.setSelectionRange(restore?.start ?? 0, restore?.end ?? 0, restore?.direction ?? 'none')
      textarea.scrollTop = restore?.top ?? 0
      textarea.scrollLeft = restore?.left ?? 0
    }
  }

  return { render, detach }
}
