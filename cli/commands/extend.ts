import { openExtensionShelf } from '../../server/extensions'
import { show } from '../../src/api/fields'
import { contractSaid, getExtensions, listingOf, putBackExtension, removeExtension, routesPort, setExtension, tryExtension, tryOutExtension } from '../../src/api/extensions'
import type { ExtensionsPort, Said } from '../../src/api/extensions'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { parseExtension } from '../../src/extend/format'
import { kinds, noSuchKind } from '../../src/extend/kinds'
import type { KindRow } from '../../src/extend/kinds'
import { NAME as PRODUCT_NAME, TECH } from '../../src/name.mjs'
import { flag, text } from '../args'
import type { Parsed } from '../args'
import type { ArchClient } from '../client'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { readSource } from '../files'
import { commandName } from '../host/installed'
import { forgivingId, parseDiagramRef, resolveWhere } from '../where'
import type { Where } from '../where'
import { waysToExtendCommand } from './waysToExtend'

/**
 * `superglass extension`: what is added to the app, from a terminal. An extension is data the app reads (a view
 * that is described), kept in the workspace's folder `extensions/`: by the server where one runs, else by this
 * command on the folder itself.
 *
 * `add` OFFERS: the card in the app has the button that adds it. `--accept` adds it at once, as the person's.
 * Every line printed is the sentence the MCP server's tool answers (`src/api/extensions.ts`).
 */

const NAME = 'extension'
/** Who the command line's requests are reported as: a person's, never an agent's. */
const LABEL = 'cli'

/** The shelf of a server, over its routes, asked as whoever the client's label says. */
export function extensionsOn(client: ArchClient): ExtensionsPort {
  return routesPort((method, path, body) => client.request(method, path, body))
}

/** The id of the diagram a name or an id means on that server; refuses in the server's words when there is none. */
export function diagramIdOn(client: ArchClient, written: string): Promise<string> {
  return forgivingId(written).run(async (id) => {
    await client.outline(id)
    return id
  })
}

/** A workspace folder with no server: the shelf on that folder itself, asked as the person at this terminal. */
async function folderPort(where: Extract<Where, { kind: 'folder' }>): Promise<ExtensionsPort> {
  const shelf = await openExtensionShelf(where.workspace.dir)
  return {
    list: async () => listingOf(shelf.list(), shelf.takenOut()),
    read: async (id) => shelf.read(id) ?? { ok: false, status: 404, error: shelf.noSuch(id) },
    put: async (extension, options) => shelf.put(extension, 'person', options),
    tryOut: async (extension, diagram) => {
      const tried = await tryExtension(extension, diagram === undefined ? undefined : { document: (await where.workspace.get(diagram)).document })
      // What passes the door is asked what a put of it is asked, as a server's try is: an id that is taken outside the shelf is refused in the put's own sentence.
      const sent = tried.ok ? parseExtension(extension) : undefined
      const refused = sent?.ok ? shelf.refusedElsewhere(sent.extension) : null
      return refused !== null && !refused.ok ? refused : tried
    },
    setOn: async (id, on) => shelf.setState(id, { on }, 'person'),
    remove: async (id) => shelf.remove(id, 'person'),
    putBack: async (id) => shelf.putBack(id, 'person'),
  }
}

export function portOf(where: Where): Promise<ExtensionsPort> {
  return where.kind === 'server' ? Promise.resolve(extensionsOn(where.client)) : folderPort(where)
}

function usage(message: string): never {
  throw new UsageError(message, NAME)
}

function outcome(said: Said): Outcome {
  if (said.ok) return { json: said.json, text: said.text }
  const exit = said.status === 404 ? EXIT.notFound : EXIT.refused
  throw new CliError(said.text, exit, typeof said.json === 'object' && said.json !== null ? { ...said.json } : {})
}

/** An extension as a file has it. What is not JSON is no extension, and the door is not asked. */
async function readExtension(ctx: Context, file: string | undefined): Promise<unknown> {
  if (file === undefined) usage(`Give the file of the extension (costs${TECH.extension.written}), or - for standard input.`)
  const source = await readSource(ctx.io, file)
  try {
    return JSON.parse(source.text) as unknown
  } catch {
    throw new CliError(`${source.label} is not JSON, so it is not an extension.`, EXIT.refused)
  }
}

/** The diagram `--diagram` names, as an id of the workspace the command works in. */
async function diagramOf(ctx: Context, where: Where, written: string | undefined): Promise<string | undefined> {
  if (written === undefined) return undefined
  if (parseDiagramRef(written, ctx.io.cwd, ctx.io.home).kind === 'file') usage('An extension is kept in a workspace: name its folder with --dir, or a server.')
  if (where.kind === 'server') return diagramIdOn(where.client, written)
  return forgivingId(written).run(async (id) => (await where.workspace.get(id)).id)
}

function idGiven(verb: string, id: string | undefined): string {
  if (id === undefined) usage(`"extension ${verb}" needs the id of an extension (x-costs): "${commandName()} extension list" shows them.`)
  return id
}

const VERBS = ['list', 'show', 'contract', 'try', 'add', 'on', 'off', 'remove', 'undo'] as const

async function run(ctx: Context, args: Parsed): Promise<Outcome> {
  const [verb, argument] = args.positionals
  if (!VERBS.some((known) => known === verb)) usage(`"extension" needs one of ${VERBS.join(', ')}, not ${show(verb)}.`)
  registerBuiltInKinds()
  if (verb === 'contract') {
    // The contract comes with the command: no server and no folder is asked.
    const ids = kinds().map((kind) => kind.id)
    if (argument === undefined) usage(`"extension contract" needs a kind: ${ids.join(', ')}.`)
    if (!ids.includes(argument)) usage(noSuchKind(argument))
    return outcome(await contractSaid(argument, ids, 'terminal'))
  }
  const where = await resolveWhere(ctx.globals, ctx.io, LABEL)
  const port = await portOf(where)
  switch (verb) {
    case 'list':
      return outcome(await getExtensions(port, {}, 'terminal'))
    case 'show':
      return outcome(await getExtensions(port, { id: idGiven(verb, argument) }, 'terminal'))
    case 'try':
      return outcome(await tryOutExtension(port, await readExtension(ctx, argument), await diagramOf(ctx, where, text(args, 'diagram'))))
    case 'add':
      return outcome(await setExtension(port, { extension: await readExtension(ctx, argument), accept: flag(args, 'accept') === true, merge: flag(args, 'merge') === true }, 'terminal'))
    case 'on':
    case 'off':
      return outcome(await setExtension(port, { id: idGiven(verb, argument), on: verb === 'on' }, 'terminal'))
    case 'remove':
      return outcome(await removeExtension(port, idGiven(verb, argument)))
    default:
      return outcome(await putBackExtension(port, idGiven('undo', argument), 'terminal'))
  }
}

/** The command's help. What can be added is said from the kinds' own rows, so a kind that is registered is in it. */
function helpOf(rows: readonly KindRow[]): string {
  const added = rows.map((kind) => `  ${kind.id.padEnd(22)} ${kind.about}`).join('\n')
  return `An extension adds to the app itself. What this build reads, by kind:
${added}
It is data that the app reads (a description), never a program, and it is kept in the workspace's
folder extensions/, so it shows for every diagram of that workspace. With a server running the command asks
it, and the app follows at once; without one it works on the folder (--dir). With --dir on a folder that a
running server serves, an open page is not told of the change: it shows it when it is loaded again or its
window comes forward. Ask the server instead.

${PRODUCT_NAME.command} ${waysToExtendCommand.name} lists everything you can add of your own, a pack of shapes among it: what each is,
who makes it and where its steps are.

  list                   the kinds that can be added, what is built in, what is added, what is offered
                         and what was taken out
  show <id>              one extension as it is kept, as JSON
  contract <kind>        how an extension of that kind is written, in full, with an example
                         (kind: ${rows.map((kind) => kind.id).join(', ')})
  try <file>             ask whether the file passes, and keep nothing. With --diagram: what it would show
                         on that diagram's run. Every fault is said at once, each in a sentence
  add <file>             OFFER the extension: the person adds it with the button on its card in the app.
                         On an id that is added already it is a change, which shows at once
  on <id> / off <id>     switch one on or off
  remove <id>            take one out (undo puts it back)
  undo <id>              put back what was there before the last change, switch or removal

Options
  --diagram <diagram>    with try: a diagram of the workspace, by id or by name
  --accept               with add: add it at once, as the person at this terminal, with no card
  --merge                with add: lay what the file says over what is kept, where the kind can
  --json                 print the answer as JSON
  -h, --help             show this help

Examples
  ${PRODUCT_NAME.command} extension contract view
  ${PRODUCT_NAME.command} extension try costs${TECH.extension.written} --diagram ticket-line
  ${PRODUCT_NAME.command} extension add costs${TECH.extension.written}
  ${PRODUCT_NAME.command} extension off x-costs`
}

const extensionCommand: Command = {
  name: NAME,
  group: 'Reference',
  summary: 'what is added to the app: list, try, offer, switch off, take out',
  usage: `${PRODUCT_NAME.command} extension <list|show|contract|try|add|on|off|remove|undo> [<id>|<kind>|<file>] [options]`,
  // Made when it is asked for: what can be added is what this build has registered, not a list typed here.
  get help(): string {
    registerBuiltInKinds()
    return helpOf(kinds())
  },
  options: { diagram: { type: 'string' }, accept: { type: 'boolean' }, merge: { type: 'boolean' } },
  positionals: [1, 2],
  verbs: { at: 0, names: VERBS },
  run,
}

export const extendCommands: readonly Command[] = [extensionCommand]
