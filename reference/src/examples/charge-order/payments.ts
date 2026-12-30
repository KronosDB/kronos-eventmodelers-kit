import type { ClientContext } from "#kit"
import type { z } from "zod"
import type { ChargeOrder } from "./command"

/**
 * Answers what the payment system decided. A call it could not finish (the system unreachable, a timeout, an answer
 * it does not understand) it throws. The order's id is the idempotency key: a second call for the same order
 * answers as the first did and charges nothing more.
 */
export type Payments = {
  charge(
    order: z.output<typeof ChargeOrder.payload>,
    ctx: ClientContext,
  ): Promise<{ charged: true; chargeId: string } | { charged: false; reason: string }>
}
