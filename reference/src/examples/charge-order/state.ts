import { state } from "@kronos-ts/core"
import { z } from "zod"
import { ChargeDeclined, OrderCharged } from "./events"

export const Charge = state({
  id: { orderId: z.uuid() },
  tags: (id) => ({ orderId: id.orderId }),
  evolve: [
    (): { settled: boolean } => ({ settled: false }),
    [OrderCharged, () => ({ settled: true })],
    [ChargeDeclined, () => ({ settled: true })],
  ],
})
