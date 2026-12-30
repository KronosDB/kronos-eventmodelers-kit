import type { EventContext } from "#kit"
import { eventHandler } from "@kronos-ts/core"
import { CartSubmitted } from "../events"
import { PublishCart } from "./command"
import { Publication } from "./state"

export const automation = [
  eventHandler(CartSubmitted, async ({ payload: cart }, ctx: EventContext) => {
    if ((await ctx.load(Publication, { aggregateId: cart.aggregateId })).published) return
    await ctx.send(PublishCart, cart)
  }),
]
