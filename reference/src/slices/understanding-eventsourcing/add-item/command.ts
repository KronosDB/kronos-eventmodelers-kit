import { rejection, result } from "#kit/result"
import { z } from "zod"
import { ns } from "../events"

export const AddItem = ns.command("AddItem", {
  payload: z.object({
    aggregateId: z.uuid(),
    description: z.string().min(1),
    image: z.string().min(1),
    price: z.number(),
    itemId: z.uuid(),
    productId: z.uuid(),
  }),
  result: result({}, rejection("CART_FULL", { aggregateId: z.uuid(), items: z.number().int() })),
})
