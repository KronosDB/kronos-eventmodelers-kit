import { expect, it } from "bun:test"
import { testInfrastructure } from "#test"
import { app } from "../slices"

// Every handler a slice declares runs: its context spreads it into the context's list of its kind, src/slices/index.ts
// spreads the context's lists into the app's, and `main.ts` hands each of the app's lists to `kronos()`. A slice's own
// spec composes the slice alone, so a list left out on the way passes every slice spec and fails only when a request
// reaches it. This spec checks the composition itself.

const slices = new URL("../slices/", import.meta.url).pathname
const main = await Bun.file(new URL("../main.ts", import.meta.url).pathname).text()
const { eventProcessor, deadLettering } = await testInfrastructure()
const handlers = app(eventProcessor, deadLettering)

const kinds = ["commandHandlers", "queryHandlers", "eventHandlers"] as const
type Entry = { readonly descriptor: { readonly name: unknown }; readonly handler: unknown }
const lists = handlers as Record<(typeof kinds)[number], ReadonlyArray<Entry>>

const nameOf = (descriptor: { readonly name?: unknown }) => JSON.stringify(descriptor.name)
const isKind = (value: unknown, kind: string): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === kind

// What the slices declare: every command and query (each needs its handler), and every event handler.
const declared = { commands: new Set<string>(), queries: new Set<string>(), eventHandlers: [] as { file: string; handler: unknown }[] }
for (const file of new Bun.Glob("*/*/*.ts").scanSync({ cwd: slices })) {
  if (file.endsWith(".spec.ts")) continue
  for (const value of Object.values((await import(`${slices}${file}`)) as Record<string, unknown>)) {
    if (isKind(value, "command")) declared.commands.add(nameOf(value))
    if (isKind(value, "query")) declared.queries.add(nameOf(value))
    for (const item of Array.isArray(value) ? value : [value]) {
      if (isKind(item, "event-handler")) declared.eventHandlers.push({ file, handler: item.handler })
    }
  }
}

it("every slice's handlers reach kronos()", () => {
  const handled = (kind: (typeof kinds)[number]) => new Set(lists[kind].map((entry) => nameOf(entry.descriptor)))
  for (const command of declared.commands) {
    expect(handled("commandHandlers").has(command), `${command} has no handler in the app's commandHandlers: spread its slice's commandHandlers into its context's, and the context's into src/slices/index.ts`).toBe(true)
  }
  for (const query of declared.queries) {
    expect(handled("queryHandlers").has(query), `${query} has no handler in the app's queryHandlers: spread its slice's queryHandlers into its context's, and the context's into src/slices/index.ts`).toBe(true)
  }
  const running = new Set(lists.eventHandlers.map((entry) => entry.handler))
  for (const { file, handler } of declared.eventHandlers) {
    expect(running.has(handler), `an event handler in src/slices/${file} is not in the app's eventHandlers: spread its slice's eventHandlers into its context's, and the context's into src/slices/index.ts`).toBe(true)
  }
  // And main.ts hands kronos() every list the app has.
  for (const kind of kinds) {
    if (lists[kind].length === 0) continue
    expect(main.includes(`${kind}: handlers.${kind}.map(`), `src/main.ts does not give kronos() the app's ${kind}: add its list, \`${kind}: handlers.${kind}.map(…)\`, as .build-kit/CLAUDE.md shows`).toBe(true)
  }
})
