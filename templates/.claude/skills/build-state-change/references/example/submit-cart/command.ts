import { rejection, result } from "#kit/result"
import { z } from "zod"
import { OrderedProduct, ns } from "../events"

export const SubmitCart = ns.command("SubmitCart", {
  payload: z.object({
    aggregateId: z.uuid(),
    orderedProducts: z.array(OrderedProduct),
    submittedAt: z.iso.datetime({ offset: true }),
  }),
  result: result({}, rejection("CART_EMPTY", { aggregateId: z.uuid() })),
})
