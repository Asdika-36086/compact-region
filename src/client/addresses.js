export const ARCHIVE_KIND = 'compact-region-archive'

export function archiveAddress(sessionId, start, end, checkpointSeq) {
  const legacy = 'dsh-resource://' + ARCHIVE_KIND + '/session/' + encodeURIComponent(sessionId) + '/' + start + '/' + end
  return Number.isSafeInteger(checkpointSeq) && checkpointSeq >= 0 ? legacy + '/checkpoint/' + checkpointSeq : legacy
}

export function parseArchiveAddress(address) {
  const match = /^dsh-resource:\/\/compact-region-archive\/session\/([^/]+)\/(\d+)\/(\d+)(?:\/checkpoint\/(\d+))?$/.exec(address)
  if (match === null) return null
  const start = Number(match[2])
  const end = Number(match[3])
  const checkpointSeq = match[4] === undefined ? undefined : Number(match[4])
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      (checkpointSeq !== undefined && !Number.isSafeInteger(checkpointSeq))) return null
  let sessionId = match[1]
  try { sessionId = decodeURIComponent(sessionId) } catch (error) {}
  return checkpointSeq === undefined ? { sessionId, start, end } : { sessionId, start, end, checkpointSeq }
}

/** dsh-resource://file/session/<id>/<path> —— DSH 打开文件侧栏用的地址。 */
export function fileAddress(sessionId, path) {
  var normalized = String(path).replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
  var encoded = normalized.split('/').map(function (segment) {
    return encodeURIComponent(segment).replace(/%3A/gi, ':')
  }).join('/')
  return 'dsh-resource://file/session/' + encodeURIComponent(sessionId) + '/' + encoded
}
