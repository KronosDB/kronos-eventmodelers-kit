import { withNamespace } from "@kronos-ts/core"
import { z } from "zod"

export const ns = withNamespace("examples")

export const ReminderSent = ns.event("ReminderSent", {
  payload: z.object({ orderId: z.uuid(), sentAt: z.iso.datetime({ offset: true }) }),
  tags: { orderId: (p) => p.orderId },
})
