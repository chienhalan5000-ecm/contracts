// Compares the contracts with an older commit and exits 1 when a change can break a service that is not updated yet.
//   node compat.mjs origin/main
// Changes the owner has accepted are listed in accepted-breaks.txt.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const oasdiff = fileURLToPath(new URL('node_modules/.bin/oasdiff', import.meta.url));
const accepted = fileURLToPath(new URL('accepted-breaks.txt', import.meta.url));

// oasdiff compares APIs, so each event becomes the request and the response of an invented endpoint:
//   response: consumers with the old schema can read new events
//   request:  consumers with the new schema can read old events, which stay in Kafka and in dead-letter topics
const asApi = (schemas) => ({
  openapi: '3.1.0',
  info: { title: 'events', version: '0' },
  paths: Object.fromEntries(
    Object.entries(schemas).map(([name, schema]) => {
      const content = { 'application/json': { schema } };
      const responses = { 200: { description: 'new events', content } };
      return [`/${name}`, { post: { requestBody: { required: true, content }, responses } }];
    }),
  ),
});

function oasdiffBreaking(before, after) {
  const args = ['breaking', '--fail-on', 'WARN', '--err-ignore', accepted, '--warn-ignore', accepted, before, after];
  const { status, stdout, stderr } = spawnSync(oasdiff, args, { encoding: 'utf8' });
  if (status !== 0 && status !== 1) throw new Error(`oasdiff ended with ${status}: ${stderr}`);
  return status === 1 ? stdout : '';
}

/** Returns what breaks between two sets of event schemas ({name: schema}), or an empty text. */
export function eventBreaks(before, after) {
  const folder = mkdtempSync(join(tmpdir(), 'contracts-'));
  try {
    const paths = [before, after].map((schemas, i) => {
      const path = join(folder, `${i}.json`);
      writeFileSync(path, JSON.stringify(asApi(schemas)));
      return path;
    });
    return oasdiffBreaking(...paths);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = process.argv[2] ?? 'origin/main';
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  const files = (list) => list.split('\n').filter((f) => /^events\/.*\.json$|^openapi\/.*\.yaml$/.test(f));
  const before = files(git('ls-tree', '-r', '--name-only', base));
  const events = before.filter((f) => f.startsWith('events/'));
  const read = (list, get) => Object.fromEntries(list.map((f) => [f, JSON.parse(get(f))]));
  let breaks = eventBreaks(
    read(events, (f) => git('show', `${base}:${f}`)),
    read(events.filter(existsSync), (f) => readFileSync(f, 'utf8')),
  );
  for (const file of before.filter((f) => f.startsWith('openapi/')))
    breaks += existsSync(file) ? oasdiffBreaking(`${base}:${file}`, file) : `${file} was removed\n`;
  console.log(breaks || `No change since ${base} breaks a service.`);
  if (breaks) console.log('A new event type next to the old one avoids this. See "Change an event" in README.md.');
  process.exitCode = breaks ? 1 : 0;
}
