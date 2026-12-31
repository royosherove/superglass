import { didYouMean, LONGEST_SHOWN, show } from '../../src/api/fields'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import type { DiagramSummary } from '../../src/samples/browser/summary'
import type { Example } from '../../src/samples/list'
import { asTyped } from '../args'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { plural } from '../format'
import { commandName } from '../host/installed'
import { placeTyped } from '../many'
import { keepNew } from '../newDiagram'

/**
 * `superglass example`: the examples that come with the app, at a terminal. `list` names them, `show` says what
 * one holds and `copy` puts a copy of one into the workspace as a new diagram. The list is the app's own
 * (src/samples/list.ts): this file only prints it, and the workspace alone writes the copy.
 */

const NAME = 'example'

/** The list of examples, loaded when this command runs. */
const theList = () => import('../../src/samples/list')

const LISTS_THEM = (): string => `"${commandName()} ${NAME} list" names every example.`

/** An example on a line: the word to type first, then its name and its kind. */
const headOf = ({ id, name, category }: Example): string => `${id}: ${name} (${category})`

/** What an example holds: its phases and the diagrams inside its shapes only where it has some. */
function holdsSaid({ phases, layers, shapes, connectors, diagrams }: DiagramSummary): string {
  return [...(phases > 0 ? [plural(phases, 'phase')] : []), plural(layers, 'layer'), plural(shapes, 'shape'), plural(connectors, 'connector'), ...(diagrams > 0 ? [`${plural(diagrams, 'diagram')} inside`] : [])].join(', ')
}

async function listExamples(name: string | undefined): Promise<Outcome> {
  if (name !== undefined) throw new UsageError(`"${NAME} list" takes no name: it lists every example.`, NAME)
  const rows = (await theList()).examples()
  return { json: { rows }, text: rows.flatMap((example) => [headOf(example), `  ${example.description}`]).join('\n') }
}

/** The example that a typed text names: its id, to the letter. The text is only held against the list and said back. */
async function exampleTyped(verb: string, name: string | undefined): Promise<Example> {
  if (name === undefined) throw new UsageError(`Say which example: ${commandName()} ${NAME} ${verb} <name>. ${LISTS_THEM()}`, NAME)
  const { exampleCalled, examples } = await theList()
  const example = exampleCalled(name)
  if (!example) throw new CliError(`There is no example called ${show(name)}.${didYouMean(name.slice(0, LONGEST_SHOWN + 1), examples().map(({ id }) => id))} ${LISTS_THEM()}`, EXIT.notFound)
  return example
}

async function showExample(ctx: Context, name: string | undefined): Promise<Outcome> {
  const example = await exampleTyped('show', name)
  const holds = (await theList()).exampleHolds(example)
  return {
    json: { ...example, ...holds },
    text: [headOf(example), `  ${example.description}`, `  It holds ${holdsSaid(holds)}.`, `  To start from it: ${commandName()} ${NAME} copy ${example.id}${placeTyped(ctx.globals)}`].join('\n'),
  }
}

/** The name is looked up before a workspace is asked for: a text that names no example reaches no folder and no server. */
async function copyExample(ctx: Context, name: string | undefined): Promise<Outcome> {
  const example = await exampleTyped('copy', name)
  const kept = await keepNew((await theList()).exampleDocument(example), undefined, ctx)
  return { json: { ...kept.json, example: example.id }, text: kept.lines.join('\n') }
}

/** What the command does, by the word after its name. */
const DOES: Record<string, (ctx: Context, name: string | undefined) => Promise<Outcome>> = {
  list: (_ctx, name) => listExamples(name),
  show: (ctx, name) => showExample(ctx, name),
  copy: copyExample,
}

export const exampleCommand: Command = {
  name: NAME,
  group: 'Diagrams',
  summary: 'start from an example that comes with the app',
  usage: `${PRODUCT_NAME.command} example <list|show|copy> [<name>] [options]`,
  help: `The app comes with examples: whole diagrams to read, to try and to start your own from. "copy" puts a copy of
one into the workspace (on the running server, or in the workspace folder) as a new diagram and says where it is.
A copy gets a new name when a diagram of that name is already there.

  ${PRODUCT_NAME.command} example list           every example with its id, its name, its kind and a short description
  ${PRODUCT_NAME.command} example show <name>    one example, with what it holds
  ${PRODUCT_NAME.command} example copy <name>    put a copy into the workspace as a new diagram

  <name>                 the id of an example, as "list" prints it

${GLOBAL_HELP}

Examples
  ${PRODUCT_NAME.command} example list
  ${PRODUCT_NAME.command} example show layered-system
  ${PRODUCT_NAME.command} example copy layered-system --dir ./diagrams`,
  options: {},
  positionals: [1, 2],
  verbs: { at: 0, names: Object.keys(DOES) },
  run: async (ctx, args) => {
    const [verb, name] = args.positionals
    if (Object.hasOwn(DOES, verb)) return DOES[verb](ctx, name)
    throw new UsageError(`"${NAME} ${asTyped(verb)}" is not something this command does: use "${NAME} list", "${NAME} show" or "${NAME} copy".`, NAME)
  },
}
