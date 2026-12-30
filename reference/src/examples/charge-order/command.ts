import { result } from "#kit/result"
import { z } from "zod"
import { ns } from "./events"

export const ChargeOrder = ns.command("ChargeOrder", {
  payload: z.object({ orderId: z.uuid(), amount: z.number() }),
  result: result({}),
})
