// How a service uses a schema in its own tests. This one plays pricing; copy the pattern, not the file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

// In a service: test/contracts/..., copied from a tag of this repo (README.md, "Use a schema in a service").
const schema = JSON.parse(readFileSync('events/pricing/pricing.dev.pinged.schema.json', 'utf8'));
const ajv = addFormats(new Ajv());

// In a service: call the API, then read the payload from the outbox table.
const payload = { id: crypto.randomUUID(), version: 1 };

test('the publisher sends what the contract says, and nothing that is not in it', () => {
  // Consumers accept unknown fields. The publisher must not have any: it is a typo or data that nobody approved.
  const validate = ajv.compile({ ...schema, additionalProperties: false });
  assert.ok(validate(payload), ajv.errorsText(validate.errors));
  assert.equal(validate({ ...payload, email: 'a@example.com' }), false);
});

test('a consumer handles every example of the contract', () => {
  const handle = ({ id, version }) => `${id} ${version}`; // in a service: the real event handler
  for (const example of schema.examples) assert.ok(handle(example));
});
