import { archiveAddress, fileAddress, parseArchiveAddress } from './addresses.js'
import { renderMarkup } from './markup.js'

export function createArchivePane({ React, h, uiText, CardView }) {
  /** Sprite glyph from the page's own icon sheet, so the rows match the chat. */
  function icon(id, size) {
    return h('svg', {
      width: size ?? 14,
      height: size ?? 14,
      'data-icon': id,
      'aria-hidden': 'true',
      style: { flex: 'none' }
    }, h('use', { href: '#' + id }))
  }

  /** A collapsible row shaped like the chat's tool / reasoning cards. */
  function Disclosure(props) {
    var openState = React.useState(props.defaultOpen === true)
    var open = openState[0]
    var setOpen = openState[1]
    var body =
      open === false
        ? null
        : h('div', { className: 'crx-dc-body' },
            props.caption ? h('p', { className: 'crx-dc-cap' }, props.caption) : null,
            props.children)
    return h('div', { className: 'crx-dc', 'data-open': open ? '' : undefined },
      h('button', {
        type: 'button',
        className: 'crx-dc-head',
        'aria-expanded': open,
        onClick: function () { setOpen(!open) }
      },
        props.icon ? icon(props.icon, 14) : null,
        h('span', { className: 'crx-dc-chev' }, icon('dsw-icon-chevron-down-outline-regular', 14)),
        h('span', { className: 'crx-dc-title' }, props.title),
        props.link
          ? h('span', { className: 'crx-dc-sep' }, '·')
          : null,
        props.link
          ? h('span', {
            className: 'crx-dc-link',
            role: 'link',
            tabIndex: 0,
            onClick: function (event) {
              event.preventDefault()
              event.stopPropagation()
              props.link.onClick()
            },
            onKeyDown: function (event) {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              event.stopPropagation()
              props.link.onClick()
            }
          }, props.link.label)
          : null,
        props.link && props.name ? h('span', { className: 'crx-dc-sep' }, '·') : null,
        props.name ? h('span', { className: 'crx-dc-name' }, props.name) : null,
        props.summary ? h('span', { className: 'crx-dc-name', style: { opacity: 0.65 } }, props.summary) : null
      ),
      body)
  }

  /** 存档里的一张图：把完整附件引用交给会话读字节，再转成 blob URL 显示。 */
  function ArchiveImage(props) {
    var srcState = React.useState('')
    var src = srcState[0]
    var setSrc = srcState[1]
    var failState = React.useState('')
    var fail = failState[0]
    var setFail = failState[1]
    React.useEffect(function () {
      var url = ''
      var cancelled = false
      var sessions = props.ctx.get('sessions')
      var binding = sessions !== undefined && typeof sessions.binding === 'function' ? sessions.binding(props.sessionId) : undefined
      var session = binding !== undefined && binding !== null ? binding.session : undefined
      if (session === undefined || session === null || typeof session.readAttachment !== 'function') {
        setFail(uiText('errRead'))
        return undefined
      }
      // DSH 0.2.1+ 要求完整 ImageAttachmentRef（含 bytes），不能只传 attachmentId。
      var ref = {
        attachmentId: props.attachmentId,
        mediaType: props.mediaType || '',
        bytes: Number.isFinite(props.bytes) ? props.bytes : 0,
        width: Number.isFinite(props.width) ? props.width : 0,
        height: Number.isFinite(props.height) ? props.height : 0
      }
      if (typeof props.name === 'string' && props.name.length > 0) ref.name = props.name
      if (props.originalDimensions !== null && typeof props.originalDimensions === 'object') {
        ref.originalDimensions = props.originalDimensions
      }
      session.readAttachment(ref).then(function (result) {
        if (cancelled) return
        var raw = result && result.ok === true && result.value ? result.value.data : undefined
        if (raw === undefined || raw === null) {
          setFail(uiText('errRead'))
          return
        }
        // DSH 给的是 Uint8Array 或普通数组，Array.isArray 对前者是 false。
        var bytes = raw instanceof Uint8Array ? raw : Uint8Array.from(raw)
        var mediaType = result.value.attachment && result.value.attachment.mediaType
        try {
          url = URL.createObjectURL(new Blob([bytes], { type: mediaType || 'image/png' }))
          setSrc(url)
        } catch (error) {
          setFail(uiText('errRead'))
        }
      }).catch(function () {
        if (!cancelled) setFail(uiText('errRead'))
      })
      return function () {
        cancelled = true
        if (url !== '') {
          try { URL.revokeObjectURL(url) } catch (error) {}
        }
      }
    }, [props.attachmentId, props.mediaType, props.bytes, props.width, props.height, props.name, props.originalDimensions])

    if (fail !== '') return h('div', { className: 'crx-img-fail' }, fail)
    if (src === '') return h('div', { className: 'crx-img-fail' }, uiText('loading'))
    var ratio = props.width > 0 && props.height > 0 ? props.width / props.height : 0
    return h('div', { className: 'crx-img' },
      h('img', {
        src: src,
        alt: '',
        style: ratio > 0 ? { aspectRatio: String(ratio), width: 'auto', height: '160px' } : { height: '160px' },
        onClick: function () { try { window.open(src, '_blank') } catch (error) {} }
      }),
      h('span', { className: 'crx-img-cap' }, props.mediaType || ''))
  }

  /** 从工具参数里认出"动词 + 对象"，让存档行读起来像聊天里的过程行。 */
  function toolHead(item) {
    var name = typeof item.name === 'string' ? item.name : 'tool'
    var args = null
    if (typeof item.args === 'string' && item.args.length > 0) {
      try { args = JSON.parse(item.args) } catch (error) { args = null }
    }
    var pick = function (keys) {
      if (args === null || typeof args !== 'object') return ''
      for (var i = 0; i < keys.length; i += 1) {
        var value = args[keys[i]]
        if (typeof value === 'string' && value.length > 0) return value
      }
      return ''
    }
    var path = pick(['path', 'file_path', 'filePath', 'filename', 'target', 'file'])
    var command = pick(['command', 'cmd', 'script', 'shell'])
    var pattern = pick(['pattern', 'query', 'regex', 'glob'])
    var lower = name.toLowerCase()
    var tail = function (text) {
      var bits = String(text).split(/[\\/]/)
      return bits.length > 0 ? bits[bits.length - 1] : String(text)
    }
    // file 标记决定这一行能不能点开侧栏：只有真正指向文件的工具才给链接，
    // 命令和搜索里也有反斜杠，按"带不带斜杠"判断会把命令也变成链接。
    if (/read/.test(lower)) return { verb: uiText('toolRead'), subject: tail(path) || path, full: path, file: path.length > 0 }
    if (/write/.test(lower)) return { verb: uiText('toolWrite'), subject: tail(path) || path, full: path, file: path.length > 0 }
    if (/edit|patch|replace/.test(lower)) return { verb: uiText('toolEdit'), subject: tail(path) || path, full: path, file: path.length > 0 }
    if (/pwsh|bash|shell|exec|terminal|run/.test(lower)) {
      return { verb: uiText('toolRun'), subject: String(command).split('\n')[0].slice(0, 60), full: command, file: false }
    }
    if (/grep|glob|search|find/.test(lower)) return { verb: uiText('toolSearch'), subject: pattern.slice(0, 60), full: pattern, file: false }
    return { verb: name, subject: typeof item.args === 'string' ? item.args.replace(/\s+/g, ' ').slice(0, 60) : '', full: '', file: false }
  }

  /** One archived event rendered the way the chat renders it. */
  function archiveItem(item, key, host) {
    if (item.kind === 'image') {
      return h(ArchiveImage, {
        key: key,
        ctx: host.ctx,
        sessionId: host.sessionId,
        attachmentId: item.attachmentId,
        mediaType: item.mediaType,
        bytes: item.bytes,
        width: item.width,
        height: item.height,
        name: item.name,
        originalDimensions: item.originalDimensions
      })
    }
    if (item.kind === 'checkpoint') {
      // A checkpoint that lived inside this span was a card on screen when the
      // span was compressed; keep it a card, and let it open its own tab.
      return h(CardView, {
        key: key,
        node: {
          data: {
            checkpointSeq: item.seq,
            shadowed: typeof item.shadowed === 'number' ? item.shadowed : 0,
            summary: typeof item.summary === 'string' ? item.summary : '',
            start: item.start,
            end: item.end
          }
        },
        onArchive: function (data) {
          if (host && typeof host.openArchive === 'function') host.openArchive(data)
        }
      })
    }
    if (item.kind === 'user') {
      return h('div', { className: 'crx-user', key: key }, h('div', { className: 'crx-bubble' }, item.text))
    }
    if (item.kind === 'assistant') {
      return h('div', {
        className: 'crx-ai cl-md',
        key: key,
        dangerouslySetInnerHTML: { __html: renderMarkup(item.text, host) }
      })
    }
    if (item.kind === 'reasoning') {
      // 思考正文也是 markdown（模型常写 **小标题**、列表），塞进 <pre> 会把标记原样漏出来。
      return h(Disclosure, { key: key, title: uiText('thinking'), icon: 'dsw-icon-think-outline-regular', defaultOpen: false },
        h('div', {
          className: 'crx-ai cl-md crx-think',
          dangerouslySetInnerHTML: { __html: renderMarkup(item.text, host) }
        }))
    }
    if (item.kind === 'tool') {
      var hasResult = typeof item.output === 'string' && item.output.length > 0
      var head = toolHead(item)
      // 带路径的读取/写入/编辑，跟聊天里一样是可点的：点了在右侧栏打开文件。
      var canOpen = typeof host.sessionId === 'string' && host.sessionId.length > 0 &&
        head.file === true && typeof head.full === 'string' && /[\\/]/.test(head.full)
      var link = canOpen
        ? {
          label: head.subject,
          onClick: function () {
            try {
              var sidebar = host.ctx.get('sidebarRight')
              if (sidebar !== undefined && typeof sidebar.openResource === 'function') {
                sidebar.openResource(fileAddress(host.sessionId, head.full))
              }
            } catch (error) {}
          }
        }
        : null
      return h(Disclosure, {
        key: key,
        title: head.verb,
        icon: 'dsw-icon-sparkle-regular',
        link: link,
        name: link === null ? head.subject : '',
        summary: hasResult ? '' : uiText('noResult'),
        defaultOpen: false
      },
        head.full && head.full !== head.subject ? h('pre', { className: 'crx-pre' }, head.full) : null,
        item.args ? h('pre', { className: 'crx-pre' }, item.args) : null,
        hasResult ? h('p', { className: 'crx-dc-cap' }, uiText('output')) : null,
        hasResult ? h('pre', { className: 'crx-pre' }, item.output) : null)
    }
    if (item.kind === 'tool-output') {
      return h(Disclosure, { key: key, title: uiText('toolOutput'), icon: 'dsw-icon-sparkle-regular', defaultOpen: false },
        h('pre', { className: 'crx-pre' }, item.text))
    }
    if (item.kind === 'turn-error') {
      return h('div', { className: 'crx-fail', key: key },
        h('div', { className: 'crx-fail-cap' }, uiText('turnError')),
        h('div', null, item.text))
    }
    // note: runtime context / time / skill catalog — the chat keeps these out of sight.
    return h('details', { className: 'crx-note', key: key },
      h('summary', null, uiText('archiveContext') + ' · ' + (item.source || 'system') + ' · seq ' + item.seq),
      h('div', { className: 'crx-note-body' }, item.text))
  }

  /** Sidebar pane listing the messages a checkpoint replaced, from the log. */
  function ArchivePane(props) {
    var info = props && props.useTabInfo ? props.useTabInfo() : null
    var tab = info && info.tab ? info.tab : null
    var contentId = tab && typeof tab.contentId === 'string' ? tab.contentId : ''
    var reference = parseArchiveAddress(contentId)
    var initial = { ref: contentId, phase: 'loading', items: [], err: '', start: 0, end: 0 }
    var snapState = React.useState(initial)
    var snap = snapState[0].ref === contentId ? snapState[0] : initial
    var setSnap = snapState[1]
    React.useEffect(function () {
      function show(next) { setSnap(Object.assign({}, initial, next)) }
      if (reference === null) {
        show({ phase: 'error', err: uiText('errBadArchiveRef', { ref: contentId }) })
        return undefined
      }
      var cancelled = false
      var abort = new AbortController()
      var connection = props.ctx.get('connection')
      if (connection === undefined || connection.rpc === undefined) {
        show({ phase: 'error', err: uiText('errConnection') })
        return undefined
      }
      connection.rpc
        .call('/compact-region', 'archive', reference, abort.signal)
        .then(function (result) {
          if (cancelled) return
          if (result && result.ok === true && result.value) {
            var value = result.value
            var items = Array.isArray(value.items) ? value.items : []
            // 旧的 host 只返回 messages：降级成同样的气泡，别让面板空掉。
            if (items.length === 0 && Array.isArray(value.messages)) {
              items = value.messages.map(function (m) {
                return { kind: m.role === 'assistant' ? 'assistant' : 'user', seq: m.seq, text: m.text }
              })
            }
            show({ phase: 'ready', items: items, start: value.start ?? 0, end: value.end ?? 0 })
          } else {
            show({ phase: 'error', err: (result && result.error && result.error.message) || uiText('errRead') })
          }
        })
        .catch(function (error) {
          if (!cancelled) show({ phase: 'error', err: String(error && error.message ? error.message : error) })
        })
      return function () {
        cancelled = true
        abort.abort()
      }
    }, [contentId, props.ctx])

    var body = []
    if (snap.phase === 'loading') body.push(h('div', { className: 'cl-hint', key: 'l' }, uiText('loading')))
    if (snap.err !== '') body.push(h('div', { className: 'cl-err', key: 'e' }, snap.err))
    if (snap.phase === 'ready' && snap.items.length === 0) {
      body.push(h('div', { className: 'cl-hint', key: 'z' }, uiText('archiveEmpty')))
    }
    var host = {
      ctx: props.ctx,
      sessionId: reference?.sessionId ?? '',
      openArchive: function (data) {
        if (reference === null || typeof data.start !== 'number' || typeof data.end !== 'number') return
        try {
          var sidebar = props.ctx.get('sidebarRight')
          if (sidebar !== undefined && typeof sidebar.openResource === 'function') {
            sidebar.openResource(archiveAddress(reference.sessionId, data.start, data.end, data.checkpointSeq))
          }
        } catch (error) {}
      }
    }
    for (var i = 0; i < snap.items.length; i += 1) {
      body.push(archiveItem(snap.items[i], 'm' + i, host))
    }
    return h('div', { className: 'crx', 'data-compact-region-archive': '', style: { padding: '0 16px', overflowY: 'auto' } },
      h('div', { className: 'crx-head' },
        h('b', null, uiText('archiveTitle')),
        snap.phase === 'ready' ? ' · ' + uiText('archiveItems', { n: snap.items.length }) + ' · seq ' + snap.start + '–' + snap.end : ''),
      body)
  }

  return ArchivePane
}
