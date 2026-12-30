import { automationRetryDelay, startingSegments } from "#kit"
import {
  batched,
  concurrent,
  deadLettering,
  type EventProcessor,
  is,
  retrying,
  segmented,
  type Sequence,
  type SequencedDeadLetterQueue,
} from "@kronos-ts/core"
import { CartSubmitted } from "../events"
import { automation } from "./automation"
import { handle } from "./handler"
import type { CartPublisher } from "./publisher"

const perCart: Sequence = (e) => (is(e, CartSubmitted) ? e.payload.aggregateId : e.identifier)

export const publishCart = (
  publisher: CartPublisher,
  eventProcessor: (name: string) => EventProcessor,
  deadLetterQueue: SequencedDeadLetterQueue,
) => {
  const processor = retrying(
    deadLettering(
      segmented(concurrent(batched(eventProcessor("publish-cart"), 100), perCart), startingSegments, perCart),
      deadLetterQueue,
      perCart,
    ),
    automationRetryDelay,
  )
  return {
    commandHandlers: [handle(publisher)],
    queryHandlers: [],
    eventHandlers: automation.map((handler) => ({ ...handler, processor })),
  }
}
