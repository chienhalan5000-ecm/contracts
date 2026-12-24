// Which changes count as breaking. This is the promise of README.md, so it must survive an update of oasdiff.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventBreaks } from '../compat.mjs';

const old = () => ({
  type: 'object',
  required: ['id', 'state'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    state: { type: 'string', enum: ['new', 'done'] },
    note: { type: 'string', maxLength: 10 },
    price: { type: 'object', required: ['amount'], properties: { amount: { type: 'integer' } } },
  },
});

const changes = {
  nothing: [false, () => {}],
  'a description': [false, (s) => (s.properties.id.description = 'The id.')],
  'a new optional field': [false, (s) => (s.properties.colour = { type: 'string' })],
  'a new optional field inside an object': [false, (s) => (s.properties.price.properties.tax = { type: 'integer' })],
  'a new required field': [true, (s) => ((s.properties.colour = { type: 'string' }), s.required.push('colour'))],
  'a removed field': [true, (s) => delete s.properties.note],
  'a required field that becomes optional': [true, (s) => (s.required = ['id'])],
  'an optional field that becomes required': [true, (s) => s.required.push('note')],
  'another type': [true, (s) => (s.properties.price.properties.amount.type = 'string')],
  null: [true, (s) => (s.properties.note.type = ['string', 'null'])],
  'another format': [true, (s) => delete s.properties.id.format],
  'a new enum value': [true, (s) => s.properties.state.enum.push('lost')],
  'a removed enum value': [true, (s) => s.properties.state.enum.pop()],
  'a longer text': [true, (s) => (s.properties.note.maxLength = 20)],
};
for (const [name, [breaks, change]] of Object.entries(changes)) {
  test(`${name}: ${breaks ? 'breaks' : 'is compatible'}`, () => {
    const changed = old();
    change(changed);
    const text = eventBreaks({ event: old() }, { event: changed });
    assert.equal(text !== '', breaks, text);
  });
}

test('a removed event breaks, a new event does not', () => {
  assert.match(eventBreaks({ a: old(), b: old() }, { a: old() }), /\/b/);
  assert.equal(eventBreaks({ a: old() }, { a: old(), b: old() }), '');
});
