# contracts

What the services of ECM promise each other: the Kafka messages (`events/`) and the shared parts of the HTTP APIs
(`openapi/`). Machines read these files in tests; no service loads them at run time.

| File                                  | What it is                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------- |
| `events/message.schema.json`          | Key, headers and value of every message, as the outbox relay sends it      |
| `events/<service>/<type>.schema.json` | The payload of one event type. The folder is the service that publishes it |
| `openapi/common.yaml`                 | `Problem` (every error answer), `/healthz`, `/readyz`                      |
| `accepted-breaks.txt`                 | Breaking changes the owner has accepted                                    |
| `example/publisher.test.mjs`          | How a service uses a schema in its tests                                   |

Schemas are JSON Schema 2020-12, APIs are OpenAPI 3.1. Needs Node.js 26:

    npm ci
    npm run check                    # rules, examples, tests
    npm run compat -- origin/main    # does the change break a service?

## Add an event

1. Its spec is approved and names the event. No spec, no event.
2. Add `events/<service>/<service>.<what>.<happened>.schema.json`, for example
   `events/pricing/pricing.price.changed.schema.json`. Start from `pricing.dev.pinged`.
3. Say in `description` when it is sent and which field is the Kafka key. Describe every field: unit, time zone.
4. Give at least one example with invented data.
5. **The owner approves every new event and every change on the ticket, before the work starts**, because other services will
   depend on it: the ticket description names the event, its fields and its key. Then open a pull request; it merges on green CI.

Rules, checked by `npm run check` where a machine can:

- Carry what consumers need, so that they do not have to call back, and nothing else.
- **Personal data is forbidden:** no name, phone number, email, address or bank account of a user, in no field and no header. Send the id. A service
  that needs the data reads it with this id from the API of the service that owns it. Reason: an event that fails goes unchanged to a dead-letter
  topic, which has no time limit, so the data of a person would stay there for ever.
- Money is an integer in the smallest unit of the marketplace's one currency: 150000 is 150.000đ. No currency, language or country code: another
  country gets a marketplace of its own (ADR 0029 in `infra`). Times are RFC 3339 in UTC.
- Require only what will always be there. A required field can never be removed.
- Never forbid unknown fields. Consumers ignore them, and this is what makes new fields possible.
- Use an enum only when a new value should be a breaking change.

## Change an event

Services are updated one after the other, and old messages stay in Kafka. So a change must work in both directions: old
consumers read new events, new consumers read old events.

| Change                                                         | Allowed                       |
| -------------------------------------------------------------- | ----------------------------- |
| Add an optional field, change a description, add an event type | Yes                           |
| Add a required field, or make a field required                 | No: old events do not have it |
| Remove a field, or make it optional                            | No: a consumer may need it    |
| Change a type, format, limit, or the values of an enum         | No                            |

For everything else, publish a new event type next to the old one, for example `pricing.price.changed_v2`:

1. contracts: add the new type.
2. Publisher: send both.
3. Consumers: move to the new one.
4. Publisher: stop sending the old one.
5. contracts: remove it. This is a breaking change; the owner accepts it with a line in `accepted-breaks.txt`:

       POST /events/pricing/pricing.dev.pinged.schema.json API path removed without deprecation (ECM-7)

The order of an ordinary change is contracts, consumers, publisher (ADR 0003).

## Use a schema in a service

Copy the files you publish or consume from a tag, and write the tag down:

    tag=v0.1.0
    mkdir -p test/contracts
    git -C ../contracts show $tag:events/pricing/pricing.dev.pinged.schema.json > test/contracts/pricing.dev.pinged.schema.json
    echo $tag > test/contracts/VERSION

A copy, because the CI of one private repo cannot read another one without a secret, and because a service should move to
a new version when it is ready. Never edit the copy.

- Publisher: check the payload in the outbox table against the schema, with unknown fields forbidden.
- Consumer: feed the examples of the schema to the event handler.

`example/publisher.test.mjs` shows both in 30 lines. In Go, `github.com/santhosh-tekuri/jsonschema/v6` reads the same
files (not tried here yet).

## Release

After a merge that changes `events/` or `openapi/`: tag `main` with the next version, `git tag v0.2.0 && git push origin
v0.2.0`. New things raise the middle number, texts the last one.

## CI

`ci.yml` runs the two commands above; a pull request is compared with `main`, a push with the commit before it.
`security.yml` is the scan every repo has (RESULTS.md of the repo `ci`).

The comparison uses [oasdiff](https://github.com/oasdiff/oasdiff) (Apache 2.0). It compares APIs, so `compat.mjs` presents
each event as an endpoint that receives and returns it. `test/compat.test.mjs` lists what must count as breaking.
