import type { CommandContext } from "#kit"
import { commandHandler } from "@kronos-ts/core"
import { ChargeOrder } from "./command"
import { ChargeDeclined, OrderCharged } from "./events"
import type { Payments } from "./payments"
import { Charge } from "./state"

export const handle = (payments: Payments) =>
  commandHandler(ChargeOrder, async ({ payload: order }, ctx: CommandContext) => {
    if ((await ctx.load(Charge, { orderId: order.orderId })).settled) return { ok: true }
    // Not caught: a call that fails records nothing, parks the order's lane, and the processor makes it again.
    const answer = await payments.charge(order, ctx)
    if (answer.charged) ctx.append(OrderCharged, { orderId: order.orderId, chargeId: answer.chargeId })
    else ctx.append(ChargeDeclined, { orderId: order.orderId, reason: answer.reason })
    return { ok: true }
  })
