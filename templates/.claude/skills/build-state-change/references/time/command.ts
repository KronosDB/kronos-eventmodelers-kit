import { rejection, result } from "#kit/result"
import { z } from "zod"
import { ns } from "./events"

export const SendReminder = ns.command("SendReminder", {
  payload: z.object({ orderId: z.uuid() }),
  result: result({}, rejection("REMINDED_RECENTLY", { orderId: z.uuid(), nextAt: z.iso.datetime({ offset: true }) })),
})
