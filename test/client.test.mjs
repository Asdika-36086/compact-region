// Test the generated DSH loader boundary and browser-independent client logic.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { archiveAddress, parseArchiveAddress } from '../src/client/addresses.js'
import { cardDefinition } from '../src/client/card.js'
import { renderMarkup } from '../src/client/markup.js'
import { createSelectionModel } from '../src/client/selection/model.js'

const bundle = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
const registrations = []
runInNewContext(bundle, { window: { __ModuleLoader__: { load: (module) => registrations.push(module) } } })
assert.deepEqual(registrations.map((module) => module.id), ['compact-region'])
const requested = []
const client = registrations[0].factory((name) => {
  requested.push(name)
  // Returning the module table is enough to test the factory: it must not read
  // the DOM or render anything before the host calls apply().
  return name === 'react' ? { createElement() { assert.fail('factory rendered eagerly') } } : {}
})
assert.deepEqual(requested, ['react', 'react-dom'])
assert.equal(client.name, 'compact-region')
assert.deepEqual(Array.from(client.inject), ['uiConversation', 'slots', 'connection', 'sessions'])
assert.equal(typeof client.apply, 'function')

const state = {
  slots: [{ kind: 'turn', turn: 1 }, { kind: 'checkpoint', seq: 20 }, { kind: 'turn', turn: 3 }],
  selected: { 't:3': true }, gapKey: 't:1',
}
let reviewed = 0
const model = createSelectionModel(state, () => 'Card', () => { reviewed += 1 })
model.toggleKey('t:1')
assert.deepEqual(model.selectedKeys().map((slot) => slot.key), ['t:1', 'c:20', 't:3'])
assert.equal(state.gapKey, null)
assert.equal(model.contiguous(), true)
model.toggleKey('c:20')
assert.equal(model.contiguous(), false)
assert.deepEqual(model.gapOf().missing, [1])
assert.equal(reviewed, 2)

const event = { seq: 20, type: 'user/message', surfaceOp: { op: 'replace', startSeq: 4, endSeq: 9 }, sourceEventSeqs: [4, 9], data: { source: { kind: 'compact-region' }, content: [{ type: 'text', text: '## Checkpoint' }] } }
const definition = cardDefinition()
assert.deepEqual(definition.match(event), { id: '20', role: 'start' })
const card = definition.buildViewNode({ key: 'card20', id: '20', matches: [{ event }] })
assert.deepEqual(card.data, { checkpointSeq: 20, source: 'compact-region', start: 4, end: 9, shadowed: 2, summary: '## Checkpoint' })
const legacyAddress = archiveAddress('synthetic session', card.data.start, card.data.end)
assert.equal(legacyAddress, 'dsh-resource://compact-region-archive/session/synthetic%20session/4/9')
assert.deepEqual(parseArchiveAddress(legacyAddress), { sessionId: 'synthetic session', start: 4, end: 9 })
const nestedAddress = archiveAddress('synthetic session', 20, 9, 21)
assert.equal(nestedAddress, 'dsh-resource://compact-region-archive/session/synthetic%20session/20/9/checkpoint/21')
assert.deepEqual(parseArchiveAddress(nestedAddress), { sessionId: 'synthetic session', start: 20, end: 9, checkpointSeq: 21 })
assert.equal(parseArchiveAddress(nestedAddress + '000000000000000000'), null)
assert.equal(renderMarkup(card.data.summary), '<h3 class="cl-md-h">Checkpoint</h3>')
console.log('ok   Client loader, selection transitions, checkpoint metadata and archive address')
