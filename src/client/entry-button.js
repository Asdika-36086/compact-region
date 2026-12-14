import { bindChatView, chatFlow, chatRows, isChatViewCurrent, observeChat, USER_ROW } from './chat-dom.js'

/** The shipped user row has an action bar; newer DSH wraps list-slot actions in item roots. */
function findButtonContainer(row) {
  const buttons = row.querySelectorAll('button:not([data-compact-region-entry])')
  let container = buttons[buttons.length - 1]?.parentElement ?? null
  while (container && container.hasAttribute('data-slot-item')) container = container.parentElement
  return container
}

function samePortals(before, after) {
  return before.length === after.length && before.every((record, i) => {
    const other = after[i]
    return record.view === other.view && record.container === other.container && record.turn === other.turn && record.key === other.key
  })
}

/** One owner per main or embedded Conversation; never borrow another view's rows. */
export function createBridge(selection, hiding, { React, ReactDOM, h, uiText, useUiRevision }) {
  return function Bridge({ sessionId }) {
    useUiRevision()
    const anchor = React.useRef(null)
    const [targets, setTargets] = React.useState([])
    React.useLayoutEffect(() => {
      const view = bindChatView(anchor.current, sessionId)
      if (!view) {
        setTargets([])
        return undefined
      }
      const listeners = new Set()
      view.subscribe = listener => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
      function refreshButtons() {
        const next = []
        for (const row of chatRows(chatFlow(view), USER_ROW)) {
          const turn = Number(row.getAttribute('data-chat-turn'))
          const container = findButtonContainer(row)
          const key = row.getAttribute('data-chat-anchor-key')
          if (Number.isSafeInteger(turn) && turn > 0 && container && key) next.push({ view, container, turn, key })
        }
        setTargets(previous => samePortals(previous, next) ? previous : next)
      }
      const stopObserver = observeChat(view, () => {
        refreshButtons()
        for (const listener of listeners) listener()
      })
      const stopHiding = hiding.install(view)
      const stopSelection = selection.bindView(view)
      refreshButtons()
      return () => {
        view.disposed = true
        stopSelection()
        stopHiding()
        stopObserver()
        listeners.clear()
      }
    }, [sessionId])

    return h(React.Fragment, null,
      h('span', { ref: anchor, hidden: true, 'data-compact-region-view-anchor': '' }),
      ...targets.filter(({ view }) => view.sessionId === sessionId && !view.disposed).map(({ view, turn, container, key }) =>
        ReactDOM.createPortal(
          h('button', {
            type: 'button',
            className: 'compact-region-entry',
            'data-compact-region-entry': '',
            title: uiText('startHere'),
            style: {
              fontFamily: 'inherit', fontSize: 12, lineHeight: '18px', padding: '0 4px', marginLeft: 2,
              border: 'none', background: 'transparent', color: 'inherit', opacity: 0.75, cursor: 'pointer',
            },
            onClick(event) {
              if (!isChatViewCurrent(view)) return
              event.preventDefault()
              event.stopPropagation()
              selection.enter(view, turn)
            },
          }, uiText('compressArrow')),
          container,
          'cr-' + key,
        )),
    )
  }
}
