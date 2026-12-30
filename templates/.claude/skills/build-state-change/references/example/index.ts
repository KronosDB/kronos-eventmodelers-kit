import { mergeStatuses } from "#kit"
import type { EventProcessor, SequencedDeadLetterQueue } from "@kronos-ts/core"
import { SpanKind } from "@kronos-ts/otlp"
import { addItem, router as addItemRouter, statuses as addItemStatuses } from "./add-item"
import { archiveItem } from "./archive-item"
import { cartItems, router as cartItemsRouter } from "./cart-items"
import { publishCart } from "./publish-cart"
import type { CartPublisher } from "./publish-cart/publisher"
import { submitCart, router as submitCartRouter, statuses as submitCartStatuses } from "./submit-cart"

// A stand-in: the board does not name the system carts are published to. A real client sends `span.traceparent`
// with its request, so the trace goes on in that system.
const publisher: CartPublisher = {
  publish: (cart, ctx) =>
    ctx.trace.run(
      "cart-publisher.publish",
      async (span) => {
        ctx.log.info("cart publishing is a stand-in: nothing was sent", { aggregateId: cart.aggregateId, traced: span.traceparent !== undefined })
      },
      { kind: SpanKind.CLIENT },
    ),
}

export const understandingEventsourcing = (
  eventProcessor: (name: string) => EventProcessor,
  deadLetterQueue: SequencedDeadLetterQueue,
) => {
  const cart = cartItems(eventProcessor)
  const archive = archiveItem(eventProcessor)
  const publish = publishCart(publisher, eventProcessor, deadLetterQueue)
  return {
    commandHandlers: [
      ...addItem().commandHandlers,
      ...archive.commandHandlers,
      ...submitCart().commandHandlers,
      ...publish.commandHandlers,
    ],
    queryHandlers: [...cart.queryHandlers],
    eventHandlers: [...cart.eventHandlers, ...archive.eventHandlers, ...publish.eventHandlers],
  }
}

export const router = { ...addItemRouter, ...cartItemsRouter, ...submitCartRouter }

export const statuses = mergeStatuses(addItemStatuses, submitCartStatuses)
