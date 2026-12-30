import { expect, it, jest } from "bun:test"
import { testInfrastructure } from "#test"
import { command, commands, event, events, fixture, result } from "@kronos-ts/test"
import { ChargeOrder } from "./command"
import { ChargeDeclined, OrderCharged, OrderPlaced } from "./events"
import { chargeOrder } from "."
import { handle } from "./handler"
import type { Payments } from "./payments"

const declines = new Set<string>()
const unreachableOnce = new Set<string>()
const calls: string[] = []
const stub: Payments = {
  charge: (order, ctx) =>
    ctx.trace.run("payments.charge", async (): ReturnType<Payments["charge"]> => {
      calls.push(order.orderId)
      if (unreachableOnce.delete(order.orderId)) throw new Error("the payment system could not be reached")
      if (declines.has(order.orderId)) return { charged: false, reason: "insufficient-funds" }
      return { charged: true, chargeId: `charge-${order.orderId}` }
    }),
}
// On the handler alone: with the automation running too, it would act on a given OrderPlaced before the decision.
const decisions = fixture((await testInfrastructure()).app({ commandHandlers: [handle(stub)], queryHandlers: [], eventHandlers: [] }))
const { app, eventProcessor, deadLetterQueue } = await testInfrastructure()
const running = app(chargeOrder(stub, eventProcessor, deadLetterQueue))
const scenarios = fixture(running)

it("charges an order", async () => {
  const orderId = Bun.randomUUIDv7()
  await decisions
    .when(command(ChargeOrder, { orderId, amount: 49.9 }))
    .then(result({ ok: true }), events(event(OrderCharged, { orderId, chargeId: `charge-${orderId}` })))
})

it("records a charge the payment system declined", async () => {
  const orderId = Bun.randomUUIDv7()
  declines.add(orderId)
  await decisions
    .when(command(ChargeOrder, { orderId, amount: 49.9 }))
    .then(result({ ok: true }), events(event(ChargeDeclined, { orderId, reason: "insufficient-funds" })))
})

it("charges the order when it is placed", async () => {
  const orderId = Bun.randomUUIDv7()
  const placed = event(OrderPlaced, { orderId, amount: 49.9 })
  await scenarios
    .when(placed)
    .then(
      commands(command(ChargeOrder, { orderId, amount: 49.9 })),
      events(placed, event(OrderCharged, { orderId, chargeId: `charge-${orderId}` })),
    )
})

// kronos-ts times a retry on the wall clock (`Date.now`, `setTimeout`), which the fixture's clock does not move: Bun's
// fake timers do. They leave `setImmediate` real, so a turn of the event loop still lets the handling run.
const turn = () => new Promise<void>((resolve) => setImmediate(resolve))
const meanwhile = async (work: Promise<unknown>) => {
  let settled = false
  const mark = () => {
    settled = true
  }
  work.then(mark, mark)
  while (!settled) {
    jest.advanceTimersByTime(1)
    await turn()
  }
  await work
}
// A second at a time: a pass that finds a lane not yet due sets its next timer only once it has finished.
const later = async (seconds: number) => {
  for (let second = 0; second < seconds; second++) {
    jest.advanceTimersByTime(1000)
    await turn()
  }
}

it("a charge that could not be made stays waiting and is made on a later attempt", async () => {
  const orderId = Bun.randomUUIDv7()
  const placed = event(OrderPlaced, { orderId, amount: 49.9 })
  const made = () => calls.filter((id) => id === orderId).length
  unreachableOnce.add(orderId)
  jest.useFakeTimers()
  try {
    await meanwhile(scenarios.when(placed).then(commands(command(ChargeOrder, { orderId, amount: 49.9 })), events(placed)))
    expect(made()).toBe(1)
    // The first retry is due 30 seconds after the failure, give or take a quarter.
    await later(20)
    expect(made()).toBe(1)
    await later(20)
    expect(made()).toBe(2)
    expect(await running.processors.get("charge-order")?.reprocessDeadLetters((lane) => lane === orderId)).toBe(false)
  } finally {
    jest.useRealTimers()
  }
})
