import { documented } from "#kit/documented"
import { eventIterator, oc } from "@orpc/contract"
import { openapi } from "@orpc/openapi"
import { z } from "zod"
import { CartItem, GetCartItems } from "./query"

const item = {
  itemId: { description: "The item in the cart.", examples: ["0192f3a0-0000-7000-8000-000000000101"] },
  productId: { description: "The product the item is.", examples: ["0192f3a0-0000-7000-8000-000000000201"] },
  description: { description: "The product's name.", examples: ["Running shoes"] },
  image: { description: "The product's picture.", examples: ["shoes.png"] },
  price: { description: "The price the item was added at.", examples: [49.9] },
}

export const Request = documented(GetCartItems.payload, {
  aggregateId: { description: "The cart.", examples: ["0192f3a0-0000-7000-8000-000000000001"] },
})
export const Response = documented(GetCartItems.result.success, {
  aggregateId: { description: "The cart.", examples: ["0192f3a0-0000-7000-8000-000000000001"] },
  items: { description: "The items in the cart, oldest first.", fields: item },
  totalPrice: { description: "What the items cost together.", examples: [99.8] },
})

export const StreamEvent = z.union([
  z.object({ type: z.literal("initial"), cart: Response }),
  z.object({ type: z.literal("update"), change: z.literal("added"), item: documented(CartItem, item) }),
  z.object({ type: z.literal("update"), change: z.literal("removed"), itemId: z.uuid().meta(item.itemId) }),
])

const cartItems = oc
  .meta(
    openapi({
      method: "GET",
      path: "/understanding-eventsourcing/cart-items",
      tags: ["Cart Items"],
      summary: "A cart's items and their total",
      description: "The items in a customer's cart and what they cost together. An unknown cart answers an empty one.",
    }),
  )
  .input(Request)
  .output(Response)

const cartItemsStream = oc
  .meta(
    openapi({
      method: "GET",
      path: "/understanding-eventsourcing/cart-items/stream",
      tags: ["Cart Items"],
      summary: "A cart's items, live",
      description:
        "The same view as a stream (Server-Sent Events): first `initial`, the cart as the plain query answers it, then an `update` for each item that comes (`change: added`) or goes (`change: removed`), until the client goes away. An automation archives items while the cart is open.",
    }),
  )
  .input(Request)
  .output(eventIterator(StreamEvent))

export const contract = { cartItems, cartItemsStream }
