import { batched, type EventProcessor } from "@kronos-ts/core"
import { automation } from "./automation"
import { handle } from "./handler"

export const archiveItem = (eventProcessor: (name: string) => EventProcessor) => {
  // One segment, in log order, and no dead-letter queue: a price change reads the rows of every cart.
  const processor = batched(eventProcessor("archive-item"), 100)
  return {
    commandHandlers: [handle],
    queryHandlers: [],
    eventHandlers: automation.map((handler) => ({ ...handler, processor })),
  }
}
