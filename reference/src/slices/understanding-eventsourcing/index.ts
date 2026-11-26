import { mergeStatuses } from "#kit"
import type { EventProcessor, Sequence } from "@kronos-ts/core"
import { SpanKind } from "@kronos-ts/otlp"
import { addItem, router as addItemRouter, statuses as addItemStatuses } from "./add-item"
import { archiveItem } from "./archive-item"
import { cartItems, router as cartItemsRouter } from "./cart-items"
import { publishCart } from "./publish-cart"
import type { CartPublisher } from "./publish-cart/publisher"
import { submitCart, router as submitCartRouter, statuses as submitCartStatuses } from "./submit-cart"

// What only this context's slices use is built here, once, and handed to the slices that need it: an external
// client, a function, a setting. The board leaves the system carts are published to open, so this stands in for it
// until one is chosen; replace it here and every slice that publishes uses the real one. It already has a real
// client's shape: the call runs in a child span of the handling, and the request would carry that span's traceparent.
const publisher: CartPublisher = {
  publish: (cart, ctx) =>
    ctx.trace.run(
      "cart-publisher.publish",
      async (span) => {
        // await fetch(`${env.CART_PUBLISHER_URL}/carts`, {
        //   method: "POST",
        //   headers: { "content-type": "application/json", "idempotency-key": cart.aggregateId, ...(span.traceparent ? { traceparent: span.traceparent } : {}) },
        //   body: JSON.stringify(cart),
        // })
        ctx.log.info("cart publishing is a stand-in: nothing was sent", { aggregateId: cart.aggregateId, traced: span.traceparent !== undefined })
      },
      { kind: SpanKind.CLIENT },
    ),
}

/**
 * The context's handlers: the sum of its slices' three lists. A slice runs only if its lists are spread here, each one
 * it has, so a slice with query and event handlers appears in both. Each slice is handed exactly what it uses: core's
 * `eventProcessor` with the log, tokens and unit of work already applied, core's `deadLettering` with the dead-letter
 * queue applied, a client built above. A slice that builds a processor is called once, into a const, so its lists
 * share that processor; one that takes nothing is called where its list is spread. `main.ts` wraps and runs them.
 */
export const understandingEventsourcing = (
  eventProcessor: (name: string) => EventProcessor,
  deadLettering: (processor: EventProcessor, sequence: Sequence) => EventProcessor,
) => {
  const cart = cartItems(eventProcessor)
  const archive = archiveItem(eventProcessor)
  const publish = publishCart(publisher, eventProcessor, deadLettering)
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

// HTTP only: the context's procedures and what each rejection answers. They need nothing from outside (a controller
// reaches the buses through its request's Edge), so they are plain values.

/** Every slice's procedures, merged: the context's router. */
export const router = { ...addItemRouter, ...cartItemsRouter, ...submitCartRouter }

/** Every slice's HTTP statuses, merged; a code two slices answer differently stops the boot. */
export const statuses = mergeStatuses(addItemStatuses, submitCartStatuses)
