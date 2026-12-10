import { escapeHtml, renderMarkup } from './markup.js'

export const CARD_KIND = 'compact-region-card'
var CHECKPOINT_KINDS = { 'compact-last': true, 'compact-checkpoint': true, 'compact-region': true }
var PREAMBLE = 'This is an automatically generated checkpoint condensing an earlier span of the conversation to free up context. Treat the captured context as established background and build on it without restating it. Continue the task directly from the messages that follow, without acknowledging this checkpoint.'

function isCheckpoint(event) {
  if (event === null || event === undefined || event.type !== 'user/message') return null
  var op = event.surfaceOp
  if (op === undefined || op === null || typeof op !== 'object' || op.op !== 'replace') return null
  var kind = event.data && event.data.source && event.data.source.kind
  if (typeof kind !== 'string' || CHECKPOINT_KINDS[kind] !== true) return null
  return { kind: kind, start: op.startSeq, end: op.endSeq }
}

function summaryOf(event) {
  var content = event && event.data && Array.isArray(event.data.content) ? event.data.content : []
  var text = ''
  for (var i = 0; i < content.length; i += 1) {
    var block = content[i]
    if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      text += block.text
    }
  }
  text = text.trim()
  if (text.indexOf(PREAMBLE) === 0) text = text.slice(PREAMBLE.length).trim()
  return text
}

/** One checkpoint event -> one card node. Each checkpoint is its own Context. */
export function cardDefinition() {
  return {
    kind: CARD_KIND,
    target: 'chat',
    match: function (event) {
      if (isCheckpoint(event) === null) return null
      return { id: String(event.seq), role: 'start' }
    },
    start: function (context, match) {
      return { seq: match.event.seq }
    },
    update: function (context) {
      return context.state
    },
    buildViewNode: function (context) {
      var anchor = context.matches && context.matches[0]
      if (anchor === undefined || anchor.event === undefined) return null
      var event = anchor.event
      var info = isCheckpoint(event)
      if (info === null) return null
      var shadowed = Array.isArray(event.sourceEventSeqs) ? event.sourceEventSeqs.length : 0
      var location = context.start && context.start.location ? context.start.location : { kind: 'unresolved' }
      return {
        key: context.key,
        kind: CARD_KIND,
        id: context.id,
        target: 'chat',
        anchorSeq: info.start,
        location: location,
        visibility: 'visible',
        data: {
          checkpointSeq: event.seq,
          source: info.kind,
          start: info.start,
          end: info.end,
          shadowed: shadowed,
          summary: summaryOf(event)
        }
      }
    }
  }
}

export function createCardView({ React, h, uiText, useUiRevision }) {
  function CardView(props) {
    useUiRevision()
    var node = props && props.node && typeof props.node === 'object' ? props.node : null
    var data = node && node.data && typeof node.data === 'object' ? node.data : {}
    var openState = React.useState(false)
    var open = openState[0]
    var setOpen = openState[1]
    var summary = typeof data.summary === 'string' ? data.summary : ''
    var count = typeof data.shadowed === 'number' ? data.shadowed : 0
    var html = summary.length > 0 ? renderMarkup(summary) : escapeHtml(uiText('summaryEmpty'))
    // The whole card toggles; the action row keeps its own button so opening
    // the archive never doubles as a collapse.
    function toggle(event) {
      var target = event && event.target
      if (target !== null && target !== undefined && typeof target.closest === 'function' && target.closest('button') !== null) return
      setOpen(!open)
    }
    return h(
      'div',
      {
        className: 'cl-card',
        onClick: toggle,
        title: open ? uiText('collapse') : uiText('expand')
      },
      h(
        'div',
        { className: 'cl-card-head' },
        h('span', { className: 'cl-card-count' }, String(count)),
        h('span', null, uiText('compressedSuffix'))
      ),
      h('div', {
        className: 'cl-card-body cl-md' + (open ? '' : ' cl-clamp'),
        dangerouslySetInnerHTML: { __html: html }
      }),
      typeof props.onArchive === 'function'
        ? h(
            'div',
            { className: 'cl-card-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'cl-btn primary',
                onClick: function (event) {
                  event.preventDefault()
                  event.stopPropagation()
                  props.onArchive(data)
                }
              },
              uiText('viewLog')
            )
          )
        : null
    )
  }

  return CardView
}
