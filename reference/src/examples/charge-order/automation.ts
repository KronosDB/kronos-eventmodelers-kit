import type { EventContext } from "#kit"
import { eventHandler } from "@kronos-ts/core"
import { ChargeOrder } from "./command"
import { OrderPlaced } from "./events"
import { Charge } from "./state"

export const automation = [
  eventHandler(OrderPlaced, async ({ payload: order }, ctx: EventContext) => {
    if ((await ctx.load(Charge, { orderId: order.orderId })).settled) return
    await ctx.send(ChargeOrder, order)
  }),
]
