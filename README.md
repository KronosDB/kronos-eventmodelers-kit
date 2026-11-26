# Kronos build kit for Eventmodelers

A stack for [`@eventmodelers/cli`](https://www.npmjs.com/package/@eventmodelers/cli): the build agent turns the
slices of an Eventmodelers board into a kronos-ts service on Bun, with oRPC for HTTP, Drizzle read models, KronosDB
for events and Postgres for read models, tokens and dead letters.

## Using it

You need Bun 1.4+, Docker (for KronosDB and Postgres), and the Eventmodelers CLI with a board.

```bash
npx @eventmodelers/cli init --stack kronos --git https://github.com/KronosDB/kronos-eventmodelers-kit
npx @eventmodelers/cli run --model sonnet
```

Once the stack ships with the CLI, `--git` is no longer needed: `init --stack kronos`.

- **The model:** build with Sonnet. kronos-ts is newer than what models were trained on, so the agent leans on the
  worked examples in the skills and on kronos-ts's own source in `node_modules`. Sonnet builds an 18-slice
  accounts and login model unattended, with every spec passing; Haiku leaves slices unfinished.
- **Rebuilding a slice:** a slice set back to Planned whose model has not changed is found `UNCHANGED` by the
  baseline gate: its specs run and it is done again, with no rebuild. To rebuild it anyway, delete its folder under
  `src/slices/` first.
- **Sessions are the app's:** the kit builds no authentication. The app decides it in `src/app/auth.ts`: who is
  asking (`identify`, anonymous until filled in) and a `signedIn` middleware for procedures that need a signed-in
  caller. See "Who is asking" in the starter's README.
- **Deploying:** the starter has a `Dockerfile` for the app; KronosDB and Postgres are yours to run.

## What is in this repo

```
reference/      the reference app: Nebulit's demo model ("Understanding Eventsourcing") built by hand, with specs.
                The single source of truth for what a slice should look like. src/examples/ holds worked examples
                the model has no slice for (time, with Temporal), tested with the rest but not part of the app.
templates/      what the CLI installs (the layout every stack uses)
  root/           the starter app, GENERATED from reference/ without its slices
  build-kit/      CLAUDE.md (conventions and the decisions the kit makes), lib/ prompts
  .claude/skills/ build-state-change, build-state-view, build-automation; each skill's references/ is
                  GENERATED from the matching reference slice (and build-state-change's references/time/ from
                  reference/src/examples/send-reminder)
scripts/sync.sh regenerates templates/root and the skill examples from reference/
stack.json      for `init --stack kronos --git <this repo>`: label, kit folder
```

## Working on it

```bash
cd reference
bun install
bun run infra:up        # Postgres + KronosDB
bun run typecheck && bun test src
cd .. && ./scripts/sync.sh
```

Change a convention in `reference/` first, prove it with its specs, then sync. Never edit `templates/root` or a
skill's `references/` by hand.

The kit (`reference/src/kit/`) holds conventions only: the result and rejection shape, the protocol-neutral
contract errors and the HTTP statuses beside them, the handler contexts, `drizzleHandler`, `untraced` and `pipe`. The
wrappers every handler shares are not in it: `main.ts` writes them out. kronos-ts, oRPC
and Drizzle are used directly, with their own types. A command whose append lost a race is answered 409 at the HTTP
edge, and the caller sends it again (it carries its own id and lands once); an automation's processor retries it. A
store or bus that cannot be reached is answered 503.

## Versions

kronos-ts from npm: core 0.13.0 (`isConflict`, `isNoHandler`, `isUnavailable`, the typed `App`, every query declares its result, and `validatingHandler` checks every answer against it),
kronosdb 0.14.0 (appends retried through a failover), postgres 0.22.0 (postgres.js `^3.4.9 || ^4.1.1`), otlp 0.7.8 and `@kronos-ts/test` 0.10.0 (`fixture(app)`, `given` handled live). KronosDB 0.17+; 0.17.0 in
docker-compose, beside Postgres 18.
oRPC 2.0.0-beta.53, Drizzle 0.45, Bun 1.4.5 (the Dockerfile's image). The reference and the starter name the same versions.

## The app

`src/main.ts` is the production composition, top to bottom: KronosDB for the events and the buses, Postgres for the read
models, tokens and dead letters, and OTLP when `OTEL_EXPORTER_OTLP_ENDPOINT` is set. There is no local or in-memory
mode and no fallback: locally it is the same file over `bun run infra:up` (the dev values are in `.env.example`), and a
dependency that cannot be reached stops the boot. `DATABASE_URL` and `KRONOSDB_HOST` are required in `src/env.ts`.
Commands go through KronosDB, queries are answered locally first (see the comments in `main.ts`).

Slices are functions, and the composition is written out. A slice's `index.ts` exports a function of exactly what it
uses (an outside client, the `eventProcessor` its processor is built with, the `deadLettering` that parks its failures) returning its
handlers in three lists, `{ commandHandlers, queryHandlers, eventHandlers }`, an empty one for each kind it has none
of. A context's `index.ts` exports a function returning the sum of its slices' lists: each of its three lists spreads
the lists of that kind of every slice that has one (`commandHandlers: [...addItem().commandHandlers, ...publish.commandHandlers]`),
and a slice that builds a processor is called once, into a const, so its lists share it. No function collects the
contexts: `main.ts` builds the infrastructure, calls each context once into a const
(`const understandingEventsourcingHandlers = understandingEventsourcing((name) => eventProcessor(name, eventStore, …), (processor, sequence) => deadLettering(processor, postgresDeadLetterQueue(pg), sequence))`,
core's `eventProcessor` applied to the log, tokens and unit of work, and core's `deadLettering` to the dead-letter
queue, in place), and hands `kronos({ commandHandlers, queryHandlers, eventHandlers })` each kind as every context's
list of that kind spread into one (`[...understandingEventsourcingHandlers.commandHandlers]`), mapped over in place:
every `handler` piped through its kind's wrappers, innermost first (the read-model database as `ctx.db` for queries
and event handlers, validation, correlation, logging, tracing), and handed the log and the buses. Nothing is grouped
to be taken apart again: a slice, a context and the app each expose the same three lists. `main.ts` has no type
annotations: TypeScript infers everything from the handlers that exist. An empty list has no type to infer, so a kind
with no slice has no list there, and the starter, with no context, runs `kronos({})`; the first slice of a kind adds
its list. The infrastructure exists only there. No slice takes
the database or puts a wrapper over its handlers for it. A slice may still put a wrapper of its own over its handlers,
which sits inside those. HTTP needs nothing from outside, so `router` and `statuses` are
plain values beside each function, merged per context and per app; they never enter `kronos()`. `src/app/http.ts`
serves the router and takes its buses off the app, with the OpenAPI document at `/openapi.json` and its reference
(Scalar) at `/docs`: in development, or with `API_DOCS=true`. Every refusal is an RFC 9457 problem document whose
`type` belongs to the message that refuses (`/problems/add-item/cart-full`), and opens its row in the reference. Who
is asking comes from `identify(request)` in `src/app/auth.ts`, which the app fills in (anonymous until then): `actor`
and `actorType` go on the request's message, and `main.ts`'s `correlatingHandler` carries them with the correlation onto the events it
causes. An automation acts as itself (`actorType: "automation"`, its processor's name), with the user one correlation
away. A command whose append lost a race is answered 409 there, recognised with core's `isConflict` also when the
command ran on another instance; a store or bus that cannot be reached is answered 503 (`isUnavailable`).

Logging and tracing are on in the starter: `main.ts` pipes every handler through its wrappers (validation, correlation, `ctx.log`, OTLP span)
and `main.ts` builds the console logger and, from `OTEL_EXPORTER_OTLP_ENDPOINT`, the exporter. `bun run telemetry:up`
starts a local Grafana LGTM stack (Grafana on :3001, OTLP on :4318); see the starter's own README.

## Specs

A slice's spec file is the slice's scenarios on the board, one test each, named with the scenario's title, and
nothing else. What the kit itself guarantees (the HTTP edge and its problems, a live view's stream, an automation
acting as itself, an outside call traced with the handling, every slice's handlers reaching `kronos()`) is tested by the kit's own specs, in `src/app.spec.ts`
and `src/app/`, so the starter carries them with no slices.

A spec file builds ONE fixture and runs every scenario on it:
`const { app, eventProcessor } = await testInfrastructure({ db: true })`, then
`fixture(app(cartItems(eventProcessor)))`. `testInfrastructure`
(`test/index.ts`) is the infrastructure in test form: an in-memory log recorded with a clock, a recorded command bus
over a local one, a local query bus, and in-memory or Postgres tokens, dead letters and unit of work;
`app(handlers)` takes a slice's three lists and writes `main.ts`'s composition out again over them: the same wrappers in the same order, and
`kronos()`. It stops the app, and drops its database, after the
file's last test. Scenarios share the app and nothing is reset between them, so each one mints its ids with
`Bun.randomUUIDv7()`. A slice with tables needs `{ db: true }`, which gives a fresh Postgres database
(`bun run infra:up`), copied from a template named for the migrations it holds, so it is built once and reused
across runs. Without it, the wrappers are handed a database that is never connected to, so a slice without tables runs
in memory with no Docker.

## License

Apache-2.0, like kronos-ts and KronosDB.
