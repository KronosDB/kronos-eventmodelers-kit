import { result } from "#kit/result"
import { z } from "zod"
import { ns } from "../events"

export const CartItem = z.object({ itemId: z.uuid(), productId: z.uuid(), description: z.string(), image: z.string(), price: z.number() })
export type CartItem = z.infer<typeof CartItem>

export const GetCartItems = ns.query("GetCartItems", {
  payload: z.object({ aggregateId: z.uuid() }),
  result: result({ aggregateId: z.uuid(), items: z.array(CartItem), totalPrice: z.number() }),
})

// A list streams the change to one row, never the whole list again: the subscriber keeps the list and its total.
export const CartItemsUpdate = z.discriminatedUnion("change", [
  z.object({ change: z.literal("added"), item: CartItem }),
  z.object({ change: z.literal("removed"), itemId: z.uuid() }),
])
export type CartItemsUpdate = z.infer<typeof CartItemsUpdate>
