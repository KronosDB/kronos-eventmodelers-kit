import { expect, it } from "bun:test"
import { testInfrastructure } from "#test"

// Every handler a slice declares runs: its context spreads it into the context's list of its kind, and `main.ts`
// spreads that list into `kronos()`. A slice's own spec composes the slice alone, so a list left out of its context,
// or a context's list left out of `main.ts`, passes every slice spec and fails only when a request reaches it. This
// spec checks the composition itself, for every context under `src/slices/`.

const slices = new URL("../slices/", import.meta.url).pathname
const main = await Bun.file(new URL("../main.ts", import.meta.url).pathname).text()
const { eventProcessor, deadLettering } = await testInfrastructure()

const kinds = ["commandHandlers", "queryHandlers", "eventHandlers"] as const
type Entry = { readonly kind: string; readonly descriptor: { readonly kind: string; readonly name: unknown }; readonly handler: unknown }
type Lists = Record<(typeof kinds)[number], ReadonlyArray<Entry>>

const nameOf = (descriptor: { readonly name?: unknown }) => JSON.stringify(descriptor.name)
const isKind = (value: unknown, kind: string): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === kind
const contexts = [...new Bun.Glob("*/index.ts").scanSync({ cwd: slices })].map((file) => file.split("/")[0]!)

it.each(contexts)("%s: every slice's handlers reach kronos()", async (context) => {
  const module: Record<string, unknown> = await import(`${slices}${context}/index.ts`)
  const [name, build] = Object.entries(module).find(([, value]) => typeof value === "function") ?? []
  if (!name || typeof build !== "function") throw new Error(`src/slices/${context}/index.ts exports no context function`)
  const lists = build(eventProcessor, deadLettering) as Lists

  // What the context's slices declare: every command and query (each needs its handler), and every event handler.
  const commands: string[] = []
  const queries: string[] = []
  const eventHandlers: { file: string; handler: unknown }[] = []
  for (const file of new Bun.Glob(`${context}/*/*.ts`).scanSync({ cwd: slices })) {
    if (file.endsWith(".spec.ts")) continue
    for (const value of Object.values((await import(`${slices}${file}`)) as Record<string, unknown>)) {
      if (isKind(value, "command")) commands.push(nameOf(value))
      if (isKind(value, "query")) queries.push(nameOf(value))
      for (const item of Array.isArray(value) ? value : [value]) {
        if (isKind(item, "event-handler")) eventHandlers.push({ file, handler: item.handler })
      }
    }
  }

  const handled = (kind: (typeof kinds)[number]) => new Set(lists[kind].map((entry) => nameOf(entry.descriptor)))
  for (const command of new Set(commands)) {
    expect(handled("commandHandlers").has(command), `${command} has no handler in ${name}'s commandHandlers: spread its slice's commandHandlers there`).toBe(true)
  }
  for (const query of new Set(queries)) {
    expect(handled("queryHandlers").has(query), `${query} has no handler in ${name}'s queryHandlers: spread its slice's queryHandlers there`).toBe(true)
  }
  const running = new Set(lists.eventHandlers.map((entry) => entry.handler))
  for (const { file, handler } of eventHandlers) {
    expect(running.has(handler), `an event handler in src/slices/${file} is not in ${name}'s eventHandlers: spread its slice's eventHandlers there`).toBe(true)
  }

  // And main.ts hands kronos() every list the context has.
  expect(main.includes(`const ${name}Handlers = ${name}(`), `src/main.ts does not call ${name}: add \`const ${name}Handlers = ${name}(…)\``).toBe(true)
  for (const kind of kinds) {
    if (lists[kind].length === 0) continue
    expect(main.includes(`...${name}Handlers.${kind}`), `src/main.ts does not give kronos() ${name}'s ${kind}: spread \`...${name}Handlers.${kind}\` into its ${kind}`).toBe(true)
  }
})
