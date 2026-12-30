import { state } from "@kronos-ts/core"
import { z } from "zod"
import { CartPublished } from "../events"

export const Publication = state({
  id: { aggregateId: z.uuid() },
  tags: (id) => ({ aggregateId: id.aggregateId }),
  evolve: [
    (): { published: boolean } => ({ published: false }),
    [CartPublished, () => ({ published: true })],
  ],
})
