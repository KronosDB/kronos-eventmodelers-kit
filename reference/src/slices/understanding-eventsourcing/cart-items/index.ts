import { startingSegments } from "#kit"
import { batched, type EventProcessor, is, segmented, type Sequence } from "@kronos-ts/core"
import { CartCleared, ItemAdded, ItemArchived, ItemRemoved } from "../events"
import { handle } from "./handler"
import { projection } from "./projection"

const perCart: Sequence = (e) =>
  is(e, ItemAdded) || is(e, ItemRemoved) || is(e, ItemArchived) || is(e, CartCleared) ? e.payload.aggregateId : e.identifier

export const cartItems = (eventProcessor: (name: string) => EventProcessor) => {
  const processor = segmented(batched(eventProcessor("cart-items"), 100), startingSegments, perCart)
  return {
    commandHandlers: [],
    queryHandlers: [handle],
    eventHandlers: projection.map((handler) => ({ ...handler, processor })),
  }
}
export { router } from "./controller"
