const L = require('./lib.js')
const assert = require('assert')
const c = L.toExportConversation({ uuid: 'a', name: 'n', chat_messages: [
  { uuid: 'm1', sender: 'human', text: '', content: [{ type: 'text', text: 'hi' }, { type: 'tool_use' }] },
  { uuid: 'm2', sender: 'assistant', text: 'hello', content: [] } ] })
assert.strictEqual(c.chat_messages[0].text, 'hi')
assert.strictEqual(c.chat_messages[1].sender, 'assistant')
assert.strictEqual(L.pickOrg([{ uuid: 'x', capabilities: ['api'] }, { uuid: 'y', capabilities: ['chat'] }]), 'y')
assert.strictEqual(L.pickOrg([]), null)
const p = L.toExportProject({ uuid: 'p', name: 'P' }, [{ file_name: 'f.md', content: 'x' }])
assert.deepStrictEqual(p.docs, [{ filename: 'f.md', content: 'x' }])
;(async () => {
  const all = await L.listAll(async () => [{ uuid: '1' }, { uuid: '2' }], 2) // an ignored offset must not loop
  assert.strictEqual(all.length, 2)
  const paged = await L.listAll(async (o) => (o === 0 ? [{ uuid: '1' }, { uuid: '2' }] : o === 2 ? [{ uuid: '3' }] : []), 2)
  assert.strictEqual(paged.length, 3)
  console.log('ok')
})()
