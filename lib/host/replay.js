import { turnFailureOf } from './session-read.js'

const SURFACE_TYPES = new Set(['system/message', 'developer/message', 'user/message', 'assistant/message', 'tool/result'])

/** Replay the surface and attach each log-only failure to the surface position
 * immediately above it at the time it happened. Replacement nodes retain the
 * failures they covered, while subsequent failures remain outside the card. */
export function replaySurface(session, until = session.seq) {
  const positions = new Map()
  let head = null
  let tail = null
  for (let seq = 0; seq < until; seq += 1) {
    const event = session.eventAt(seq)
    if (event?.type === 'turn/end') {
      if (tail !== null && turnFailureOf(event) !== null) tail.failures.push(event)
      continue
    }
    if (!SURFACE_TYPES.has(event?.type)) continue
    const op = event.surfaceOp
    const node = { event, prev: null, next: null, failures: [], covered: [] }
    if (op === 'append' || op === undefined) {
      node.prev = tail
      if (tail !== null) tail.next = node
      else head = node
      tail = node
    } else if (op?.op === 'replace') {
      const from = positions.get(op.startSeq)
      const to = positions.get(op.endSeq)
      if (from === undefined || to === undefined) return null
      let cursor = from
      while (cursor !== null) {
        positions.delete(cursor.event.seq)
        node.covered.push(cursor)
        if (cursor === to) break
        cursor = cursor.next
      }
      if (cursor === null) return null
      node.prev = from.prev
      node.next = to.next
      if (node.prev !== null) node.prev.next = node
      else head = node
      if (node.next !== null) node.next.prev = node
      else tail = node
    } else continue
    positions.set(seq, node)
  }
  return { head, positions }
}

export function replaySelection(projection, start, end) {
  if (projection === null) return null
  let node = projection.positions.get(start)
  const last = projection.positions.get(end)
  if (node === undefined || last === undefined) return null
  const selected = []
  while (node !== null) {
    selected.push(node)
    if (node === last) return selected
    node = node.next
  }
  return null
}

/** Failures already captured by a checkpoint currently on the surface. */
export function hiddenFailures(session) {
  const projection = replaySurface(session)
  if (projection === null) return []
  const turns = new Set()
  for (let node = projection.head; node !== null; node = node.next) {
    const kind = node.event.data?.source?.kind
    if (node.event.type !== 'user/message' || !['compact-last', 'compact-region', 'compact-checkpoint'].includes(kind) || node.event.surfaceOp?.op !== 'replace') continue
    const stack = [...node.covered].reverse()
    while (stack.length > 0) {
      const child = stack.pop()
      for (const nested of child.covered.slice().reverse()) stack.push(nested)
      for (const event of child.failures) {
        const turn = turnFailureOf(event)?.turn
        if (turn !== null && turn !== undefined) turns.add(turn)
      }
    }
  }
  return [...turns]
}
