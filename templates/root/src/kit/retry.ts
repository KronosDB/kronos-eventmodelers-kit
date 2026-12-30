import { exponentialBackoff } from "@kronos-ts/core"

export const automationRetryDelay = exponentialBackoff(30_000, 3_600_000)
