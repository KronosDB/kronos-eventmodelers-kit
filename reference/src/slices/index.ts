import { mergeStatuses } from "#kit"
import type { EventProcessor, Sequence } from "@kronos-ts/core"
import type { AnyRouter } from "@orpc/server"
import {
  understandingEventsourcing,
  router as understandingEventsourcingRouter,
  statuses as understandingEventsourcingStatuses,
} from "./understanding-eventsourcing"

// Every context the app runs, in the three places below: its handlers, its procedures and its statuses. A new context
// adds a line to each; `main.ts` never names one.

/**
 * The app's handlers: the sum of every context's three lists. Each context is called once, with core's
 * `eventProcessor` (the log, tokens and unit of work applied) and core's `deadLettering` (the dead-letter queue
 * applied), and its lists are spread into the app's. `main.ts` builds those two and wraps what comes back.
 */
export const handlers = (
  eventProcessor: (name: string) => EventProcessor,
  deadLettering: (processor: EventProcessor, sequence: Sequence) => EventProcessor,
) => {
  const understandingEventsourcingHandlers = understandingEventsourcing(eventProcessor, deadLettering)
  return {
    commandHandlers: [...understandingEventsourcingHandlers.commandHandlers],
    queryHandlers: [...understandingEventsourcingHandlers.queryHandlers],
    eventHandlers: [...understandingEventsourcingHandlers.eventHandlers],
  }
}

// HTTP only: `kronos()` never sees these, and a test of a handler does not need them.

/**
 * Every context's procedures, one router per context, under the context's name (so it is in every operation id: two
 * contexts may name a procedure alike). `serve` hands them to oRPC's REST handler; an oRPC plugin (MCP, pub/sub)
 * would serve the same router and contract next to it.
 */
export const router: Record<string, AnyRouter> = {
  understandingEventsourcing: understandingEventsourcingRouter,
}

/** Every context's HTTP statuses in one map, as oRPC keys them: by code alone, so a code is one status everywhere. */
export const statuses: Readonly<Record<string, number>> = mergeStatuses(
  understandingEventsourcingStatuses,
)
