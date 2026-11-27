import { drizzleHandler, origin, pipe, untraced } from "#kit"
import { correlatingHandler, kronos, loggingHandler, messageOrigin, validatingHandler } from "@kronos-ts/core"
import { otlpHandler } from "@kronos-ts/otlp"
import { postgresHandler } from "@kronos-ts/postgres"
import { identify } from "./app/auth"
import { serve } from "./app/http"
import {
  close,
  commandBus,
  context,
  deadLettering,
  eventProcessor,
  eventStore,
  exporter,
  kdb,
  log,
  pg,
  queryBus,
} from "./config"
import { env } from "./env"
import { handlers, router, statuses } from "./slices"

// The final wiring: the app's handlers, from src/slices/index.ts, wired to the infrastructure from src/config.ts and
// run. This file names no context and no slice, and builds no infrastructure.
const app = handlers(eventProcessor, deadLettering)

// Every handler, piped through its kind's wrappers and handed the log and the buses. The wrappers are listed innermost
// first (a slice's own wrappers sit inside them all):
//   drizzleHandler       the read-model database as `ctx.db`, over the handling's transaction (queries and events)
//   postgresHandler      that transaction, as `ctx.sql()` (queries and events)
//   validatingHandler    what goes in and comes out is checked against the descriptor
//   correlatingHandler   what the handling births carries its correlation, causation, trace and actor (`origin`); for
//                        an event handler, the actor is its processor: an automation acts as itself (a projection
//                        births nothing, so only an automation's commands show it)
//   loggingHandler       `ctx.log`, bound to the message's identity and correlation
//   otlpHandler          a span per handling, joined to the trace the message carries, as `ctx.trace`; with no
//                        exporter, a `ctx.trace` that records nothing (`untraced`), so code never asks if it is there
// `otlpHandler` stamps the message, so it sits outside `correlatingHandler` and `loggingHandler`, which read it; and it
// supplies `ctx.trace`, so it sits outside `postgresHandler`, which spans every statement on it.
// A kind's list is written once a slice of that kind exists: an empty list has no type to infer, so a kind with no
// slice is left out (an app with no slice yet runs `kronos({})`).
const running = kronos({
  commandHandlers: app.commandHandlers.map((handler) => ({
    ...handler,
    handler: pipe(
      handler.handler,
      (next) => validatingHandler(next, handler.descriptor),
      (next) => correlatingHandler(next, origin),
      (next) => loggingHandler(next, log),
      (next) => (exporter ? otlpHandler(next, exporter) : untraced(next)),
    ),
    eventStore,
    commandBus,
    queryBus,
  })),
  queryHandlers: app.queryHandlers.map((handler) => ({
    ...handler,
    handler: pipe(
      handler.handler,
      (next) => drizzleHandler(next),
      (next) => postgresHandler(next, pg),
      (next) => validatingHandler(next, handler.descriptor),
      (next) => correlatingHandler(next, origin),
      (next) => loggingHandler(next, log),
      (next) => (exporter ? otlpHandler(next, exporter) : untraced(next)),
    ),
    eventStore,
    queryBus,
  })),
  eventHandlers: app.eventHandlers.map((handler) => ({
    ...handler,
    handler: pipe(
      handler.handler,
      (next) => drizzleHandler(next),
      (next) => postgresHandler(next, pg),
      (next) => validatingHandler(next, handler.descriptor),
      (next) =>
        correlatingHandler(next, (m) => ({ ...messageOrigin(m), actor: handler.processor.name, actorType: "automation" })),
      (next) => loggingHandler(next, log),
      (next) => (exporter ? otlpHandler(next, exporter) : untraced(next)),
    ),
    eventStore,
    commandBus,
    queryBus,
  })),
})
// Every handler is subscribed now; wait until KronosDB routes to them before taking requests.
await kdb.start()
const server = await serve(running, { router, statuses }, {
  log,
  exporter,
  port: env.PORT,
  // The API reference at /docs: in development, unless API_DOCS says otherwise.
  docs: env.API_DOCS ?? env.NODE_ENV === "development",
  // Who is asking, and who may call what: src/app/auth.ts, the one place the app decides it.
  identify,
})
log.info("listening", { url: String(server.url), events: `KronosDB ${context}`, tracing: exporter ? env.OTEL_EXPORTER_OTLP_ENDPOINT : "off" })

const shutdown = async () => {
  await server.stop()
  await running.stop()
  await close()
  process.exit(0)
}
process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)
