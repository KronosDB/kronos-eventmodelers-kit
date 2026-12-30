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
import { automation } from "./automation"
import { OrderPlaced } from "./events"
import { handle } from "./handler"
import type { Payments } from "./payments"

const perOrder: Sequence = (e) => (is(e, OrderPlaced) ? e.payload.orderId : e.identifier)

export const chargeOrder = (
  payments: Payments,
  eventProcessor: (name: string) => EventProcessor,
  deadLetterQueue: SequencedDeadLetterQueue,
) => {
  const processor = retrying(
    deadLettering(
      segmented(concurrent(batched(eventProcessor("charge-order"), 100), perOrder), startingSegments, perOrder),
      deadLetterQueue,
      perOrder,
    ),
    automationRetryDelay,
  )
  return {
    commandHandlers: [handle(payments)],
    queryHandlers: [],
    eventHandlers: automation.map((handler) => ({ ...handler, processor })),
  }
}
