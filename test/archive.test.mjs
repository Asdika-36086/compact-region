// archiveOf: the sidebar pane renders the log originals the way the chat does,
// so it keeps roles, tool calls, and their outputs — not one flat transcript.
import { strict as assert } from 'node:assert'
import { archiveOf } from '../lib/index.js'
import { archiveOfCheckpoint } from '../lib/host/archive.js'

const events = [
  { seq: 0, type: 'turn/start', data: { turn: 1 } },
  { seq: 1, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: 'hello' }], source: { kind: 'user' } } },
  {
    seq: 2,
    type: 'assistant/message',
    data: {
      message: {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'thinking' },
          { type: 'text', text: 'hi' },
          { type: 'tool-call', id: 'call_1', name: 'fs.read', arguments: { path: 'a.txt' } },
        ],
      },
    },
  },
  { seq: 3, type: 'tool/result', data: { callId: 'call_1', message: { role: 'tool', content: [{ type: 'text', text: 'file body' }] } } },
  { seq: 4, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: 'context' }], source: { kind: 'runtime-context' } } },
  { seq: 5, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: 'checkpoint' }], source: { kind: 'compact-last' } } },
  { seq: 6, type: 'turn/end', data: { turn: 1 } },
]

const session = {
  seq: events.length,
  eventAt(seq) {
    return events[seq]
  },
}

const archive = archiveOf(session, 1, 6)
assert.equal(archive.start, 1)
assert.equal(archive.end, 6)
assert.deepEqual(
  archive.items.map((item) => item.kind),
  ['user', 'reasoning', 'assistant', 'tool', 'note'],
  'checkpoints are skipped; runtime context stays a note',
)
assert.equal(archive.items[0].text, 'hello')
assert.equal(archive.items[2].text, 'hi')
assert.equal(archive.items[3].name, 'fs.read')
assert.equal(archive.items[3].args, JSON.stringify({ path: 'a.txt' }, null, 2), 'tool args keep their JSON shape')
assert.equal(archive.items[3].output, 'file body', 'the tool result attaches to its call')
assert.equal(archive.items[4].source, 'runtime-context')
assert.ok(archive.items.every((item) => typeof item.seq === 'number'))

// A result with no call to attach to still shows up.
const loose = archiveOf({ seq: 3, eventAt: (seq) => [null, null, { seq: 2, type: 'tool/result', data: { message: { content: [{ type: 'text', text: 'orphan' }] } } }][seq] }, 2, 2)
assert.deepEqual(loose.items.map((item) => item.kind), ['tool-output'])
assert.equal(loose.items[0].text, 'orphan')

// A checkpoint that lived inside the span stays a card, with its own range.
const nested = archiveOf(
  {
    seq: 3,
    eventAt: (seq) =>
      [
        null,
        { seq: 1, type: 'user/message', data: { content: [{ type: 'text', text: 'inner summary' }], source: { kind: 'compact-region' } }, surfaceOp: { op: 'replace', startSeq: 40, endSeq: 48 }, sourceEventSeqs: [40, 41, 42] },
        { seq: 2, type: 'turn/end', data: {} },
      ][seq],
  },
  1,
  2,
)
assert.equal(nested.items.length, 1)
assert.equal(nested.items[0].kind, 'checkpoint')
assert.equal(nested.items[0].start, 40)
assert.equal(nested.items[0].end, 48)
assert.equal(nested.items[0].shadowed, 3)
assert.equal(nested.items[0].summary, 'inner summary')

// Whatever that inner card replaced must not be listed again beside it.
const nestedHides = archiveOf(
  {
    seq: 6,
    eventAt: (seq) =>
      [
        null,
        { seq: 1, type: 'user/message', data: { content: [{ type: 'text', text: 'keep' }], source: { kind: 'user' } } },
        { seq: 2, type: 'user/message', data: { content: [{ type: 'text', text: 'hidden-a' }], source: { kind: 'user' } } },
        { seq: 3, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'hidden-b' }] } } },
        { seq: 4, type: 'user/message', data: { content: [{ type: 'text', text: 'inner' }], source: { kind: 'compact-region' } }, surfaceOp: { op: 'replace', startSeq: 2, endSeq: 3 }, sourceEventSeqs: [2] },
        { seq: 5, type: 'turn/end', data: {} },
      ][seq],
  },
  1,
  5,
)
assert.deepEqual(nestedHides.items.map((item) => item.kind), ['user', 'checkpoint'], 'only the outer survivor and the inner card')
assert.equal(nestedHides.items[0].text, 'keep')

const outOfRange = archiveOf(session, 20, 30)
assert.equal(outOfRange.items.length, 0)

// 失败轮次在日志里只有一条带 reason 的 turn/end，没有任何正文。
// 不把它记进存档，卡片就等于把这次失败吞掉了。
const failed = archiveOf(
  {
    seq: 4,
    eventAt: (seq) =>
      [
        null,
        { seq: 1, type: 'user/message', data: { content: [{ type: 'text', text: 'do the thing' }], source: { kind: 'user' } } },
        { seq: 2, type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { message: 'API key invalid', code: 'AUTH' } } } },
        null,
      ][seq],
  },
  1,
  2,
)
assert.deepEqual(failed.items.map((item) => item.kind), ['user', 'turn-error'])
assert.equal(failed.items[1].text, 'turn 1: API key invalid (AUTH)')

const signOut = archiveOf(
  {
    seq: 2,
    eventAt: (seq) =>
      [
        null,
        { seq: 1, type: 'turn/end', data: { turn: 4, reason: { kind: 'aborted', reason: { kind: 'hook', reason: 'deepseek-account/signed-out' } } } },
      ][seq],
  },
  1,
  1,
)
assert.equal(signOut.items[0].kind, 'turn-error')
assert.match(signOut.items[0].text, /signed out/)

// 正常结束（没有 reason，或 reason 是普通的 stop）不该产生失败条目。
const clean = archiveOf(
  {
    seq: 2,
    eventAt: (seq) =>
      [
        null,
        { seq: 1, type: 'turn/end', data: { turn: 9, reason: { kind: 'stop' } } },
      ][seq],
  },
  1,
  1,
)
assert.equal(clean.items.length, 0)

// DSH assigns seq in log order, but a replacement takes the position of what
// it removed. These fixtures keep the actual surface markers on each message.
const user = (seq, text) => ({ seq, type: 'user/message', surfaceOp: 'append', data: { source: { kind: 'user' }, content: [{ type: 'text', text }] } })
const checkpoint = (seq, startSeq, endSeq, sourceEventSeqs, kind = 'compact-region') => ({
  ...user(seq, `card-${seq}`),
  surfaceOp: { op: 'replace', startSeq, endSeq },
  sourceEventSeqs,
  data: { source: { kind }, content: [{ type: 'text', text: `card-${seq}` }] },
})
const logOf = (events) => ({ seq: events.length, eventAt: (seq) => events[seq] })
const first = user(0, 'first original')
const middle = user(1, 'middle original')
const last = user(2, 'last original')

const reversed = logOf([first, middle, last, checkpoint(3, 0, 1, [0, 1]), checkpoint(4, 3, 2, [3, 2])])
assert.deepEqual(archiveOfCheckpoint(reversed, 4).items.map(({ seq }) => seq), [3, 2])
assert.deepEqual(archiveOf(reversed, 3, 2), archiveOfCheckpoint(reversed, 4), 'old links find the exact owning checkpoint')
assert.deepEqual(archiveOfCheckpoint(reversed, 3).items.map(({ text }) => text), ['first original', 'middle original'])
assert.equal(archiveOfCheckpoint(reversed, 1), null, 'a regular event is not an archive identifier')

const increasing = logOf([first, middle, last, checkpoint(3, 1, 1, [1]), checkpoint(4, 0, 2, [0, 3, 2])])
assert.deepEqual(archiveOfCheckpoint(increasing, 4).items.map(({ seq }) => seq), [0, 3, 2], 'a nested card can lie numerically outside both endpoints')

// A foreign writer may cite extra sources and choose their order. Replaying
// the prefix must still find the immediate children in surface order.
const foreign = logOf([first, middle, last, checkpoint(3, 0, 1, [1, 0], 'compact-last'), checkpoint(4, 3, 2, [2, 0, 3], 'compact-last')])
assert.deepEqual(archiveOfCheckpoint(foreign, 4).items.map(({ seq }) => seq), [3, 2])
assert.deepEqual(archiveOfCheckpoint(foreign, 3).items.map(({ seq }) => seq), [0, 1])

const archivedFailure = logOf([
  { seq: 0, type: 'turn/start', data: { turn: 1 } },
  user(1, 'failed request'),
  { seq: 2, type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { message: 'fixture failed' } } } },
  checkpoint(3, 1, 1, [1]),
  user(4, 'more context'),
  checkpoint(5, 3, 4, [3, 4]),
])
assert.deepEqual(archiveOfCheckpoint(archivedFailure, 5).items.map(({ kind }) => kind), ['checkpoint', 'user'])
assert.deepEqual(archiveOfCheckpoint(archivedFailure, 3).items.map(({ kind }) => kind), ['user', 'turn-error'])

const archivedImage = archiveOf(
  {
    seq: 2,
    eventAt: (seq) =>
      [
        null,
        {
          seq: 1,
          type: 'user/message',
          data: {
            source: { kind: 'user' },
            content: [{
              type: 'image',
              attachment: {
                attachmentId: 'img-1', mediaType: 'image/png', bytes: 321, width: 640, height: 480,
                name: 'screen.png', originalDimensions: { width: 1280, height: 960 },
              },
            }],
          },
        },
      ][seq],
  },
  1,
  1,
)
assert.deepEqual(archivedImage.items[0], {
  kind: 'image', seq: 1, attachmentId: 'img-1', mediaType: 'image/png', bytes: 321,
  width: 640, height: 480, name: 'screen.png', originalDimensions: { width: 1280, height: 960 },
})

console.log('ok   archiveOf keeps roles, tool calls and outputs, skips checkpoints')
console.log('ok   archiveOf tolerates an out-of-range span')
console.log('ok   archiveOf records turn failures that carry no message of their own')
