// Checks every schema against the rules in README.md. Prints all problems and exits 1 if there are any.
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const problems = [];
const files = globSync('events/**/*.json').toSorted();
for (const file of files) {
  const wrong = (text) => problems.push(`${file}: ${text}`);
  let schema, validate;
  try {
    schema = JSON.parse(readFileSync(file, 'utf8'));
    // Strict: a misspelled keyword is an error, not a rule that is silently ignored.
    validate = addFormats(new Ajv({ strict: true, allErrors: true })).compile(schema);
  } catch (error) {
    wrong(error.message);
    continue;
  }
  if (file !== 'events/message.schema.json') {
    const type = basename(file, '.schema.json');
    if (!/^[a-z]+(\.[a-z][a-z0-9_]*)+$/.test(type) || !type.startsWith(`${basename(dirname(file))}.`))
      wrong('the path must be events/<service>/<service>.<what>.<happened>.schema.json, in lower case');
    if (schema.title !== type) wrong(`title must be ${type}`);
  }
  if (schema.type !== 'object') wrong('type must be object, because nothing can be added to other types later');
  if (!schema.description) wrong('description is missing');
  // A consumer with a closed schema would refuse the next field that the publisher adds.
  if (/"(additional|unevaluated)Properties":false/.test(JSON.stringify(schema)))
    wrong('must not forbid unknown fields');
  if (!schema.examples?.length) wrong('needs at least one example');
  for (const [i, example] of (schema.examples ?? []).entries())
    if (!validate(example)) for (const e of validate.errors) wrong(`example ${i}: ${e.instancePath} ${e.message}`);
}
const oasdiff = (...args) => execFileSync('node_modules/.bin/oasdiff', args, { encoding: 'utf8', stdio: 'pipe' });
const apis = globSync('openapi/*.yaml').toSorted();
for (const file of apis) {
  try {
    oasdiff('validate', '--fail-on', 'INFO', file);
    // `validate` does not look at the examples of a schema. `flatten` is the way to read YAML without another library.
    const api = JSON.parse(oasdiff('flatten', '--format', 'json', file));
    const ajv = addFormats(new Ajv({ strict: true, allErrors: true }));
    ajv.addVocabulary(Object.keys(api)).addSchema(api, 'api');
    for (const [name, schema] of Object.entries(api.components?.schemas ?? {})) {
      const validate = ajv.compile({ $ref: `api#/components/schemas/${name}` });
      for (const [i, example] of (schema.examples ?? []).entries())
        if (!validate(example)) problems.push(`${file}: ${name}, example ${i}: ${ajv.errorsText(validate.errors)}`);
    }
  } catch (error) {
    problems.push(`${file}: ${error.stdout || error.stderr || error.message}`);
  }
}
if (problems.length) console.error(problems.join('\n'));
console.log(`${files.length} event files, ${apis.length} OpenAPI files, ${problems.length} problems`);
process.exitCode = problems.length ? 1 : 0;
