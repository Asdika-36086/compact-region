// Every layer contains only the checkpoint immediately inside it and its own
// extra messages. Each replacement refers to positions on a valid DSH surface.
import { strict as assert } from 'node:assert'
import { archiveOf, archiveOfCheckpoint } from '../lib/host/archive.js'
import { CHECKPOINT_PREAMBLE } from '../lib/stats.js'

function buildSession(depth) {
  const events = []
  const checkpoints = []
  function message(text, surfaceOp = 'append', sources) {
    const seq = events.length
    events.push({
      seq, type: 'user/message', surfaceOp,
      ...(sources === undefined ? {} : { sourceEventSeqs: sources }),
      data: { role: 'user', content: [{ type: 'text', text }], source: { kind: sources === undefined ? 'user' : 'compact-region' } },
    })
    return seq
  }
  for (let k = 1; k <= depth; k += 1) {
    const sources = k === 1
      ? ['base-1', 'base-2', 'base-3', 'base-4'].map((text) => message(text))
      : [checkpoints.at(-1).seq, message(`extra-${k}`)]
    const [startSeq, endSeq] = [sources[0], sources.at(-1)]
    const seq = message(`${CHECKPOINT_PREAMBLE}\n\nL${k} 摘要`, { op: 'replace', startSeq, endSeq }, sources)
    checkpoints.push({ seq, startSeq, endSeq })
  }
  return { session: { seq: events.length, eventAt: (seq) => events[seq] }, checkpoints }
}

for (let depth = 2; depth <= 6; depth += 1) {
  const { session, checkpoints } = buildSession(depth)
  for (let k = depth; k >= 1; k -= 1) {
    const { seq, startSeq, endSeq } = checkpoints[k - 1]
    const archive = archiveOfCheckpoint(session, seq)
    assert.deepEqual(archiveOf(session, startSeq, endSeq), archive, 'old link resolves to the same checkpoint')
    if (k === 1) {
      assert.deepEqual(archive.items.map(({ text }) => text), ['base-1', 'base-2', 'base-3', 'base-4'])
    } else {
      assert.deepEqual(archive.items.map(({ kind }) => kind), ['checkpoint', 'user'])
      assert.equal(archive.items[0].seq, checkpoints[k - 2].seq)
      assert.equal(archive.items[0].summary, `L${k - 1} 摘要`)
      assert.equal(archive.items[1].text, `extra-${k}`)
    }
  }
}
console.log('ok   2–6 层合法嵌套：每层保留直接内层卡片，不展示更深的原文')
