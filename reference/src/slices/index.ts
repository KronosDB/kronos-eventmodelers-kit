import { mergeStatuses } from "#kit"
import type { AnyRouter } from "@orpc/server"
import { router as understandingEventsourcingRouter, statuses as understandingEventsourcingStatuses } from "./understanding-eventsourcing"

// HTTP only: every context's procedures and statuses, a line in each of the two below. `main.ts` calls the contexts
// and runs their handlers; `kronos()` never sees these, and a test of a handler does not need them.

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
