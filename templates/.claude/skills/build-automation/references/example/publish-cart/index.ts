import { batched, concurrent, deadLettering, type EventProcessor, type SequencedDeadLetterQueue, type Sequence } from "@kronos-ts/core"
import { automation } from "./automation"
import { handle } from "./handler"
import type { CartPublisher } from "./publisher"

/** One lane per cart: events about the same cart are handled in order, one after another. */
const perCart: Sequence = (e) => e.tags.find((t) => t.key === "aggregateId")?.value ?? e.identifier

/**
 * An automation and the command only it sends: no contract. The command's handler calls the external system; the
 * client comes in as a parameter, from the context's index.ts (the real one) or a spec (a stand-in).
 *
 * The processor: carts run side by side, and a persistently failing event is parked and blocks only its own cart;
 * `concurrent` and `deadLettering` are given the same sequence, as core requires.
 */
export const publishCart = (
  publisher: CartPublisher,
  eventProcessor: (name: string) => EventProcessor,
  deadLetterQueue: SequencedDeadLetterQueue,
) => {
  const processor = deadLettering(concurrent(batched(eventProcessor("publish-cart"), 100), perCart), deadLetterQueue, perCart)
  return {
    commandHandlers: [handle(publisher)],
    queryHandlers: [],
    eventHandlers: automation.map((handler) => ({ ...handler, processor })),
  }
}
