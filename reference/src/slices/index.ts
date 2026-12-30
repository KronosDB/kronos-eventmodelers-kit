import { mergeStatuses } from "#kit"
import type { EventProcessor, SequencedDeadLetterQueue } from "@kronos-ts/core"
import {
  understandingEventsourcing,
  router as understandingEventsourcingRouter,
  statuses as understandingEventsourcingStatuses,
} from "./understanding-eventsourcing"

export const app = (eventProcessor: (name: string) => EventProcessor, deadLetterQueue: SequencedDeadLetterQueue) => {
  const understandingEventsourcingHandlers = understandingEventsourcing(eventProcessor, deadLetterQueue)
  return {
    commandHandlers: [...understandingEventsourcingHandlers.commandHandlers],
    queryHandlers: [...understandingEventsourcingHandlers.queryHandlers],
    eventHandlers: [...understandingEventsourcingHandlers.eventHandlers],
  }
}

/** Keyed by the context's name, so it is in every operation id: two contexts may name a procedure alike. */
export const router = {
  understandingEventsourcing: understandingEventsourcingRouter,
}

/** oRPC keys a status by its code alone, so a code is one status everywhere. */
export const statuses = mergeStatuses(
  understandingEventsourcingStatuses,
)
