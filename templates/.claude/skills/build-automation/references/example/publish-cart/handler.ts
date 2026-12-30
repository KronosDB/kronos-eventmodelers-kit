import type { CommandContext } from "#kit"
import { commandHandler } from "@kronos-ts/core"
import { CartPublished } from "../events"
import { PublishCart } from "./command"
import type { CartPublisher } from "./publisher"
import { Publication } from "./state"

export const handle = (publisher: CartPublisher) =>
  commandHandler(PublishCart, async ({ payload: cart }, ctx: CommandContext) => {
    if ((await ctx.load(Publication, { aggregateId: cart.aggregateId })).published) return { ok: true }
    // Not caught: a call that fails records nothing, parks the cart's lane, and the processor makes it again.
    await publisher.publish(cart, ctx)
    ctx.append(CartPublished, { aggregateId: cart.aggregateId })
    return { ok: true }
  })
