import { mergeStatuses } from "#kit"
import type { EventProcessor, SequencedDeadLetterQueue } from "@kronos-ts/core"

export const app = (eventProcessor: (name: string) => EventProcessor, deadLetterQueue: SequencedDeadLetterQueue) => {
  return {
    commandHandlers: [],
    queryHandlers: [],
    eventHandlers: [],
  }
}

/** Keyed by the context's name, so it is in every operation id: two contexts may name a procedure alike. */
export const router = {
}

/** oRPC keys a status by its code alone, so a code is one status everywhere. */
export const statuses = mergeStatuses(
)
