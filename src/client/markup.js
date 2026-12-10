import { fileAddress } from './addresses.js'

export function escapeHtml(source) {
  return String(source).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  })
}

function inlineMarkup(source) {
  return source
    // KaTeX 的 \( \) \[ \] 这里没有公式渲染器，去掉壳保留内容，别让它漏成反斜杠噪音。
    .replace(/\\%/g, '%')
    .replace(/\\[()[\]]/g, '')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/!\[([^\]]*)\]\(<?([^)>]+)>?\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
}

/** 表格里的一行拆成单元格：去掉首尾竖线，再按竖线切。 */
function tableCells(line) {
  var text = line.trim()
  if (text.charAt(0) === '|') text = text.slice(1)
  if (text.charAt(text.length - 1) === '|') text = text.slice(0, -1)
  return text.split('|')
}

function tableHtml(header, rows) {
  var html = '<table class="cl-md-table"><thead><tr>'
  for (var i = 0; i < header.length; i += 1) html += '<th>' + inlineMarkup(header[i].trim()) + '</th>'
  html += '</tr></thead><tbody>'
  for (var r = 0; r < rows.length; r += 1) {
    html += '<tr>'
    for (var c = 0; c < rows[r].length; c += 1) html += '<td>' + inlineMarkup(rows[r][c].trim()) + '</td>'
    html += '</tr>'
  }
  return html + '</tbody></table>'
}

/** 独立成行的图片：解析成会话内可读的地址，交给 <img>。 */
function imageHtml(alt, src, host) {
  var absolute = /^(?:https?|data|blob|dsh-resource):/i.test(src)
  var hasHost = host && typeof host.sessionId === 'string' && host.sessionId.length > 0
  // 没有会话上下文时不要画一个必然裂掉的 <img>，退成一行文字。
  if (!absolute && !hasHost) {
    return '<p class="cl-md-p cl-md-fig-alt">' + alt + (alt.length > 0 && src.length > 0 ? ' · ' : '') + src + '</p>'
  }
  var url = absolute ? src : fileAddress(host.sessionId, src)
  return '<figure class="cl-md-fig"><img class="cl-md-img" src="' + url + '" alt="' + alt + '" loading="lazy" />' +
    (alt.length > 0 ? '<figcaption>' + alt + '</figcaption>' : '') + '</figure>'
}

/** Minimal markdown: headings, lists, fences, tables, images, paragraphs. */
export function renderMarkup(source, host) {
  if (typeof source !== 'string' || source.length === 0) return ''
  var lines = escapeHtml(source).split('\n')
  var out = []
  var inCode = false
  var codeBuf = []
  var listType = null
  var closeList = function () {
    if (listType !== null) {
      out.push('</' + listType + '>')
      listType = null
    }
  }
  for (var i = 0; i < lines.length; i += 1) {
    var line = lines[i]
    if (line.trim().indexOf('```') === 0) {
      if (inCode) {
        out.push('<pre class="cl-md-pre"><code>' + codeBuf.join('\n') + '</code></pre>')
        codeBuf = []
        inCode = false
      } else {
        closeList()
        inCode = true
        codeBuf = []
      }
      continue
    }
    if (inCode) {
      codeBuf.push(line)
      continue
    }
    var heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading !== null) {
      closeList()
      var level = heading[1].length + 1
      out.push('<h' + level + ' class="cl-md-h">' + inlineMarkup(heading[2]) + '</h' + level + '>')
      continue
    }
    // 表格：本行以 | 开头、下一行是 |---| 分隔条，就一路吃到表格结束。
    var trimmedLine = line.trim()
    if (trimmedLine.charAt(0) === '|' && i + 1 < lines.length) {
      var divider = lines[i + 1].trim()
      if (divider.indexOf('-') !== -1 && /^\|?[\s:|-]+\|?$/.test(divider)) {
        closeList()
        var headerCells = tableCells(trimmedLine)
        var bodyRows = []
        var next = i + 2
        while (next < lines.length && lines[next].trim().charAt(0) === '|') {
          bodyRows.push(tableCells(lines[next]))
          next += 1
        }
        out.push(tableHtml(headerCells, bodyRows))
        i = next - 1
        continue
      }
    }
    // 独立成行的图片
    var imageLine = /^!\[([^\]]*)\]\(<?([^)>]+)>?\)$/.exec(trimmedLine)
    if (imageLine !== null) {
      closeList()
      out.push(imageHtml(imageLine[1], imageLine[2], host))
      continue
    }
    var item = /^\s*[-*]\s+(.*)$/.exec(line)
    if (item !== null) {
      if (listType !== 'ul') {
        closeList()
        out.push('<ul class="cl-md-ul">')
        listType = 'ul'
      }
      out.push('<li class="cl-md-li">' + inlineMarkup(item[1]) + '</li>')
      continue
    }
    var ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (ordered !== null) {
      if (listType !== 'ol') {
        closeList()
        out.push('<ol class="cl-md-ol">')
        listType = 'ol'
      }
      out.push('<li class="cl-md-li">' + inlineMarkup(ordered[1]) + '</li>')
      continue
    }
    closeList()
    if (line.trim().length === 0) continue
    out.push('<p class="cl-md-p">' + inlineMarkup(line) + '</p>')
  }
  closeList()
  if (inCode) out.push('<pre class="cl-md-pre"><code>' + codeBuf.join('\n') + '</code></pre>')
  return out.join('')
}
