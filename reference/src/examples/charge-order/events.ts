import { withNamespace } from "@kronos-ts/core"
import { z } from "zod"

export const ns = withNamespace("examples")

export const OrderPlaced = ns.event("OrderPlaced", {
  payload: z.object({ orderId: z.uuid(), amount: z.number() }),
  tags: { orderId: (p) => p.orderId },
})

export const OrderCharged = ns.event("OrderCharged", {
  payload: z.object({ orderId: z.uuid(), chargeId: z.string() }),
  tags: { orderId: (p) => p.orderId },
})

export const ChargeDeclined = ns.event("ChargeDeclined", {
  payload: z.object({ orderId: z.uuid(), reason: z.string() }),
  tags: { orderId: (p) => p.orderId },
})
