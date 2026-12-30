import type { ClientContext } from "#kit"
import type { z } from "zod"
import type { PublishCart } from "./command"

/** Resolves once the system has the cart, and is harmless twice for the same cart. Anything else it throws. */
export type CartPublisher = { publish(cart: z.output<typeof PublishCart.payload>, ctx: ClientContext): Promise<void> }
