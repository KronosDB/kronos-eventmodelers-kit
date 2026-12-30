import { pipe } from "#kit"
import {
  correlation,
  eventProcessor as coreEventProcessor,
  interceptingCommandBus,
  interceptingQueryBus,
  jsonSerializer,
  localCommandBus,
  localFirstQueryBus,
  localQueryBus,
  unitOfWork,
} from "@kronos-ts/core"
import {
  kronosDbCommandBus,
  kronosDbConnection,
  kronosDbEventStore,
  kronosDbQueryBus,
  kronosDbSchedulingEventStore,
} from "@kronos-ts/kronosdb"
import { otlpCommandBus, otlpQueryBus } from "@kronos-ts/otlp"
import { postgresDeadLetterQueue, postgresPool, postgresTokenStore, postgresUnitOfWork } from "@kronos-ts/postgres"
import { postgresAdapter } from "@kronos-ts/postgres/adapters/postgres"
import { env } from "./env"
import { migrate } from "./migrate"
import { exporter } from "./telemetry"

export const eventProcessor = (name: string) =>
  coreEventProcessor(name, eventStore, postgresTokenStore(pg), postgresUnitOfWork(unitOfWork, pg))

export const pg = postgresPool(
  postgresAdapter({ connectionString: env.DATABASE_URL, clientOptions: { max: env.DATABASE_POOL_SIZE, onnotice: () => {} } }),
)
await pg.start()
await migrate(env.DATABASE_URL)

export const deadLetterQueue = postgresDeadLetterQueue(pg)

// Not started here: `main.ts` starts the connection once every handler is subscribed.
export const context = env.KRONOSDB_CONTEXT
export const kdb = await kronosDbConnection({
  componentName: "app",
  host: env.KRONOSDB_HOST,
  port: env.KRONOSDB_PORT,
  token: env.KRONOSDB_TOKEN,
  serializer: jsonSerializer(),
})

export const eventStore = pipe(
  kronosDbEventStore(kdb, context),
  (s) => kronosDbSchedulingEventStore(s, kdb, context),
)

// Commands always go through KronosDB; queries are answered locally first, as every instance reads the same Postgres.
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

/** Closes it all once the app has stopped: KronosDB after draining both buses' in-flight work. */
export const close = async () => {
  await kdb.close()
  await pg.close()
  await exporter?.close()
}

export { exporter, log } from "./telemetry"
