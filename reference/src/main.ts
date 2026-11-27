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
import { app, router, statuses } from "./slices"

// The final wiring: the app's handlers (src/slices/index.ts) wired to the infrastructure (src/config.ts) and run.
const handlers = app(eventProcessor, deadLettering)

// Each kind's wrappers, innermost first: `ctx.db` and its transaction (queries and events), validation, correlation
// and actor, `ctx.log`, and a span as `ctx.trace` (inert without an exporter). A kind gets its list with its first
// slice: an empty list has nothing to infer a type from, so an app with no slice runs `kronos({})`.
const running = kronos({
  commandHandlers: handlers.commandHandlers.map((handler) => ({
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
  queryHandlers: handlers.queryHandlers.map((handler) => ({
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
  eventHandlers: handlers.eventHandlers.map((handler) => ({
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
