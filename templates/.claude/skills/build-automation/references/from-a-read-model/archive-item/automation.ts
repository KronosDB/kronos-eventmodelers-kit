import type { EventContext } from "#kit"
import { eventHandler } from "@kronos-ts/core"
import { asc, eq } from "drizzle-orm"
import { PriceChanged } from "../events"
import { ArchiveItem } from "./command"
import { projection } from "./projection"
import { archiveItemCarts } from "./schema"

// A read model, not a fold: folding every add and removal of a popular product on each price change would read
// without bound. Its handlers come first, so the rows are current up to the very PriceChanged being handled.
export const automation = [
  ...projection,
  eventHandler(PriceChanged, async ({ payload: p }, ctx: EventContext) => {
    const carts = await ctx.db
      .selectDistinct({ aggregateId: archiveItemCarts.aggregateId })
      .from(archiveItemCarts)
      .where(eq(archiveItemCarts.productId, p.productId))
      .orderBy(asc(archiveItemCarts.aggregateId))
    for (const cart of carts) await ctx.send(ArchiveItem, { aggregateId: cart.aggregateId, productId: p.productId })
  }),
]
