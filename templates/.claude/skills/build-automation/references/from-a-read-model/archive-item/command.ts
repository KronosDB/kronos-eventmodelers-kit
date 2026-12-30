import { result } from "#kit/result"
import { z } from "zod"
import { ns } from "../events"

export const ArchiveItem = ns.command("ArchiveItem", {
  payload: z.object({ aggregateId: z.uuid(), productId: z.uuid() }),
  result: result({}),
})
