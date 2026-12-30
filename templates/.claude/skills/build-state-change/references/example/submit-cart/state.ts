import { state } from "@kronos-ts/core"
import { z } from "zod"
import { CartSubmitted } from "../events"

export const Submission = state({
  id: { aggregateId: z.uuid() },
  tags: (id) => ({ aggregateId: id.aggregateId }),
  evolve: [
    (): { submitted: boolean } => ({ submitted: false }),
    [CartSubmitted, (): { submitted: boolean } => ({ submitted: true })],
  ],
})
