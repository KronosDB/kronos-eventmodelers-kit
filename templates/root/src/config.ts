import { both, pipe } from "#kit"
import {
  consoleLogger,
  correlation,
  deadLettering as coreDeadLettering,
  eventProcessor as coreEventProcessor,
  type EventProcessor,
  interceptingCommandBus,
  interceptingQueryBus,
  jsonSerializer,
  localCommandBus,
  localFirstQueryBus,
  localQueryBus,
  type Sequence,
  unitOfWork,
} from "@kronos-ts/core"
import {
  kronosDbCommandBus,
  kronosDbConnection,
  kronosDbEventStore,
  kronosDbQueryBus,
  kronosDbSchedulingEventStore,
} from "@kronos-ts/kronosdb"
import { otlpCommandBus, otlpExporter, otlpLogger, otlpQueryBus } from "@kronos-ts/otlp"
import { postgresDeadLetterQueue, postgresPool, postgresTokenStore, postgresUnitOfWork } from "@kronos-ts/postgres"
import { postgresAdapter } from "@kronos-ts/postgres/adapters/postgres"
import { drizzle } from "drizzle-orm/postgres-js"
import { migrate } from "drizzle-orm/postgres-js/migrator"
import postgres from "postgres"
import { env } from "./env"

// The infrastructure as it runs in production, every piece built and configured here and nowhere else: KronosDB,
// Postgres and, when asked for, OTLP. `main.ts` wires the app's handlers to it. Locally it is the same file over
// `bun run infra:up`. A dependency that cannot be reached stops the boot.

// Telemetry is the one optional part: JSON log lines always; spans and log records over OTLP when
// OTEL_EXPORTER_OTLP_ENDPOINT is set.
const level = env.LOG_LEVEL
export const exporter = env.OTEL_EXPORTER_OTLP_ENDPOINT
  ? otlpExporter({
      endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
      serviceName: env.OTEL_SERVICE_NAME,
      resource: { "deployment.environment.name": env.NODE_ENV },
    })
  : undefined
export const log = exporter ? both(consoleLogger({ level }), otlpLogger(exporter, { level })) : consoleLogger({ level })

// Postgres: read models (migrated here), tokens and dead letters (bootstrapped by the pool).
export const pg = postgresPool(postgresAdapter({ connectionString: env.DATABASE_URL, clientOptions: { onnotice: () => {} } }))
await pg.start()
const migrationsFolder = new URL("../migrations", import.meta.url).pathname
// No journal until the first slice with a schema.ts runs `bun run db:generate`. Instances starting together take
// turns: one connection, an advisory lock held on it while it migrates; the next finds nothing left to do.
if (await Bun.file(`${migrationsFolder}/meta/_journal.json`).exists()) {
  const session = postgres(env.DATABASE_URL, { max: 1, onnotice: () => {} })
  try {
    await session`select pg_advisory_lock(hashtext('migrations'))`
    await migrate(drizzle(session), { migrationsFolder })
  } finally {
    await session.end()
  }
}

// KronosDB: ONE connection for the event log and both buses, the bus named after the context. `main.ts` starts it
// once every handler is subscribed.
export const context = env.KRONOSDB_CONTEXT
export const kdb = await kronosDbConnection({
  componentName: "app",
  host: env.KRONOSDB_HOST,
  port: env.KRONOSDB_PORT,
  token: env.KRONOSDB_TOKEN,
  serializer: jsonSerializer(),
})

// The buses, innermost first: the handlers of this instance, KronosDB between instances, a span per dispatch, and
// correlation outermost so it stamps every branch. A read needs no transaction, so neither bus takes one.
//
// Commands always go through KronosDB: it spreads unkeyed commands over every instance by weighted round-robin, held
// back by flow control, and routes a command with a routing key to one instance by a consistent-hash ring. Every
// instance hosts every handler, so local-first would hand each command to the instance that took the request, and
// KronosDB would never route one.
// Queries are answered locally first: every instance reads the same Postgres, so another instance would answer the
// same rows a round trip later (KronosDB itself prefers a handler on its own node for a point-to-point query). A
// subscription query still goes through KronosDB, which carries its updates.
export const eventStore = pipe(
  kronosDbEventStore(kdb, context),
  (s) => kronosDbSchedulingEventStore(s, kdb, context),
)
export const commandBus = pipe(
  localCommandBus(unitOfWork),
  (b) => kronosDbCommandBus(b, kdb, context),
  (b) => (exporter ? otlpCommandBus(b, exporter) : b),
  (b) => interceptingCommandBus(b, correlation),
)
export const queryBus = pipe(
  localQueryBus(unitOfWork),
  (b) => localFirstQueryBus(kronosDbQueryBus(b, kdb, context), b),
  (b) => (exporter ? otlpQueryBus(b, exporter) : b),
  (b) => interceptingQueryBus(b, correlation),
)

/**
 * Kronos's `eventProcessor` with this process's stores applied: the log, tokens in Postgres, and a batch's read-model
 * writes and its token commit in one transaction. A slice gives it only a name, and shapes its processor itself.
 */
export const eventProcessor = (name: string): EventProcessor =>
  coreEventProcessor(name, eventStore, postgresTokenStore(pg), postgresUnitOfWork(unitOfWork, pg))

/** Kronos's `deadLettering` with this process's dead-letter queue applied (in Postgres): a slice gives it only its
 * processor and its lanes. */
export const deadLettering = (processor: EventProcessor, sequence: Sequence): EventProcessor =>
  coreDeadLettering(processor, postgresDeadLetterQueue(pg), sequence)

/** Closes everything above, once the app has stopped: KronosDB after draining both buses' in-flight work. */
export const close = async () => {
  await kdb.close()
  await pg.close()
  await exporter?.close()
}
