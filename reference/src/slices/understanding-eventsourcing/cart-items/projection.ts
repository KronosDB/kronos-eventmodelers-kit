import type { EventContext } from "#kit"
import { eventHandler } from "@kronos-ts/core"
import { eq } from "drizzle-orm"
import { CartCleared, ItemAdded, ItemArchived, ItemRemoved } from "../events"
import { GetCartItems, type CartItemsUpdate } from "./query"
import { cartItems } from "./schema"

const item = {
  itemId: cartItems.itemId,
  productId: cartItems.productId,
  description: cartItems.description,
  image: cartItems.image,
  price: cartItems.price,
}

// Each write emits only what it returns: a replayed event changes nothing, so it emits nothing.
export const projection = [
  eventHandler(ItemAdded, async ({ payload: p }, ctx: EventContext) => {
    const added = await ctx.db
      .insert(cartItems)
      .values({ itemId: p.itemId, aggregateId: p.aggregateId, productId: p.productId, description: p.description, image: p.image, price: p.price })
      .onConflictDoNothing()
      .returning(item)
    for (const row of added) {
      ctx.emitUpdate(GetCartItems, (q) => q.aggregateId === p.aggregateId, { change: "added", item: row } satisfies CartItemsUpdate)
    }
  }),
  eventHandler(ItemRemoved, async ({ payload: p }, ctx: EventContext) => {
    const removed = await ctx.db.delete(cartItems).where(eq(cartItems.itemId, p.itemId)).returning({ itemId: cartItems.itemId })
    for (const row of removed) {
      ctx.emitUpdate(GetCartItems, (q) => q.aggregateId === p.aggregateId, { change: "removed", itemId: row.itemId } satisfies CartItemsUpdate)
    }
  }),
  eventHandler(ItemArchived, async ({ payload: p }, ctx: EventContext) => {
    const removed = await ctx.db.delete(cartItems).where(eq(cartItems.itemId, p.itemId)).returning({ itemId: cartItems.itemId })
    for (const row of removed) {
      ctx.emitUpdate(GetCartItems, (q) => q.aggregateId === p.aggregateId, { change: "removed", itemId: row.itemId } satisfies CartItemsUpdate)
    }
  }),
  eventHandler(CartCleared, async ({ payload: p }, ctx: EventContext) => {
    const removed = await ctx.db.delete(cartItems).where(eq(cartItems.aggregateId, p.aggregateId)).returning({ itemId: cartItems.itemId })
    for (const row of removed) {
      ctx.emitUpdate(GetCartItems, (q) => q.aggregateId === p.aggregateId, { change: "removed", itemId: row.itemId } satisfies CartItemsUpdate)
    }
  }),
]
