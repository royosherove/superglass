import path from 'node:path'
import { listBrands, putBrand, removeBrand, showBrand } from '../../server/brandDoor'
import type { BrandRemoved, BrandSaved, BrandShown, BrandsListed } from '../../server/brandDoor'
import { isRecord, show } from '../../src/api/fields'
import { BRAND_FORMAT, BRAND_LIMITS } from '../../src/look/brandRead'
import { NAME } from '../../src/name.mjs'
import { flag, text } from '../args'
import type { Parsed } from '../args'
import { ServerError, ServerOlder } from '../client'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { PIPE_WITHIN, textOf } from '../files'
import { commandName } from '../host/installed'
import { pathSaid } from '../pathSaid'
import { describeWhere, expandHome, openDiagram, resolveWhere } from '../where'
import type { Where } from '../where'

/**
 * `superglass brand`: the brands that a workspace keeps. With a server each question goes to its routes under
 * `/api/brands`; on a folder the functions behind those routes (server/brandDoor.ts) are asked, so both answer
 * the same words.
 */

const LONGEST_ERROR = 2_000

/** One request to the server's routes of the brands: its answer, or its refusal as the command says one. */
async function asked<T>(where: Where & { kind: 'server' }, method: string, address: string, body?: unknown): Promise<T> {
  const { status, body: answer } = await where.client.request(method, address, body)
  if (status >= 200 && status < 300) return answer as T
  const said = isRecord(answer) && typeof answer.error === 'string' ? answer.error.slice(0, LONGEST_ERROR) : ''
  // A server that knows no brands says that there is no such address.
  if (status === 404 && !said.startsWith('There is no brand') && !said.startsWith('There is no diagram')) throw new ServerOlder(where.client.url, '"brand"')
  throw new ServerError(status, said || `The server answered with ${status}.`)
}

const at = (id: string): string => `/api/brands/${encodeURIComponent(id)}`

async function listed(where: Where): Promise<Outcome> {
  const { brands, more, text: said } = where.kind === 'server' ? await asked<BrandsListed>(where, 'GET', '/api/brands') : listBrands(where.workspace.dir)
  return { json: { brands, more, where: describeWhere(where) }, text: said }
}

async function shown(where: Where, id: string): Promise<Outcome> {
  const { brand, text: said } = where.kind === 'server' ? await asked<BrandShown>(where, 'GET', at(id)) : showBrand(where.workspace.dir, id)
  return { json: { id, brand, where: describeWhere(where) }, text: said }
}

async function kept(where: Where, id: string, body: unknown, replace: boolean): Promise<Outcome> {
  const { text: said, ...saved } = where.kind === 'server' ? await asked<BrandSaved>(where, 'PUT', `${at(id)}${replace ? '?replace=true' : ''}`, body) : await putBrand(where.workspace, id, body, replace)
  return { json: { ...saved, where: describeWhere(where) }, text: `${said}\nA new diagram in it: ${commandName()} new "<name>" --brand ${id}`, warnings: saved.warnings }
}

async function removed(where: Where, id: string): Promise<Outcome> {
  const { text: said, ...answer } = where.kind === 'server' ? await asked<BrandRemoved>(where, 'DELETE', at(id)) : removeBrand(where.workspace.dir, id)
  return { json: { ...answer, where: describeWhere(where) }, text: said }
}

/** The brand in a file of this computer, as JSON: what is wrong with it is said by the reader of brands. */
async function brandIn(ctx: Context, written: string): Promise<unknown> {
  const file = path.resolve(ctx.io.cwd, expandHome(written, ctx.io.home))
  const most = BRAND_LIMITS.bytes
  const read = await textOf(file, { most, what: 'a brand', tooLargeFor: 'to be a brand', tooLarge: () => `${show(path.basename(file))} holds more than a brand may: ${most / 1024} KB, its pictures too.`, pipeWithin: ctx.io.pipeWithin ?? PIPE_WITHIN })
  try {
    return JSON.parse(read) as unknown
  } catch {
    throw new CliError(`${show(path.basename(file))} is not JSON. A brand begins so: { "format": "${BRAND_FORMAT}", "version": 1, "name": "..." }.`, EXIT.refused)
  }
}

/** The logo in a file of this computer, as text: the reader of brands judges it as every picture that is sent. */
function logoIn(ctx: Context, written: string): Promise<string> {
  const file = path.resolve(ctx.io.cwd, expandHome(written, ctx.io.home))
  const most = BRAND_LIMITS.bytes
  return textOf(file, { most, what: 'a logo', tooLargeFor: 'to be the logo of a brand', tooLarge: () => `${show(path.basename(file))} holds more than a brand may: ${most / 1024} KB, its rules too. Simplify it in a drawing tool.`, pipeWithin: ctx.io.pipeWithin ?? PIPE_WITHIN })
}

/** A brand that was read, with a logo. What is no brand is left for its reader to say. */
const withLogo = (brand: unknown, logo: string): unknown => (isRecord(brand) ? { ...brand, pictures: { ...(isRecord(brand.pictures) ? brand.pictures : {}), logo } } : brand)

/** The diagram that a brand is taken from, found by its id or its name in the same place that keeps the brand. */
async function diagramOf(ctx: Context, written: string): Promise<string> {
  const handle = await openDiagram(written, ctx.globals, ctx.io)
  if (handle.kind === 'file') throw new CliError(`A brand is taken from a diagram of the workspace, and ${pathSaid(written)} is a file: name the diagram by its id. For a folder: --dir <folder>.`, EXIT.refused)
  await handle.read()
  return handle.id() ?? written
}

/** The id that a file's name says: the name without the ending of a brand's file, or without ".json". */
const idOfFile = (file: string): string => path.basename(file).replace(new RegExp(`(\\.${BRAND_FORMAT})?\\.json$`, 'i'), '')

const VERBS = ['show', 'add', 'from', 'remove'] as const
type Verb = (typeof VERBS)[number]

/** What each word takes behind it, for the refusal of a line that lacks it. */
const LINES: Record<Verb, string> = {
  show: 'show <id>',
  add: 'add <file.json> [--as <id>] [--logo <file.svg>] [--replace]',
  from: 'from <diagram> --as <id> [--name <text>] [--logo <file.svg>] [--replace]',
  remove: 'remove <id>',
}

/** The options that belong to some of the words alone. */
const OPTION_OF: Record<string, readonly Verb[]> = { as: ['add', 'from'], name: ['from'], logo: ['add', 'from'], replace: ['add', 'from'] }

function refuseStrayOptions(args: Parsed, verb: Verb | undefined): void {
  for (const [option, verbs] of Object.entries(OPTION_OF)) {
    if (args.values[option] !== undefined && (verb === undefined || !verbs.includes(verb))) throw new UsageError(`--${option} goes with ${verbs.map((one) => `"brand ${one}"`).join(' and ')}.`, 'brand')
  }
}

export const brandCommand: Command = {
  name: 'brand',
  group: 'Diagrams',
  summary: 'keep the look of a company under a name, and give it to other diagrams',
  usage: `${NAME.command} brand [${Object.values(LINES).join(' | ')}]`,
  help: `Keeps brands in the workspace. A brand is a small file with your colours, lines, corners and background, and
rules that say which shapes wear them. It lies in the folder "brands" of the workspace.

The same look on several diagrams: style one until it looks right, take the brand from it, and lay it on each
of the others with one word.

  ${NAME.command} brand                              list the brands: id, name, colours, rules
  ${NAME.command} brand show <id>                    print a brand as JSON, to change it and add it again
  ${NAME.command} brand from <diagram> --as <id>     take the brand out of a diagram that looks right. It says what it
                                                took and what it left
  ${NAME.command} brand add <file.json> [--as <id>]  keep a brand that you wrote. Every fault is said in one answer
  ${NAME.command} brand remove <id>                  remove a brand. There is no undo. Diagrams that wear it keep
                                                their look

Lay it on a diagram: echo '[{"op":"setSettings","brand":"crumb"}]' | ${NAME.command} apply orders -
A new diagram in it:  ${NAME.command} new "Orders" --brand crumb

What somebody coloured by hand in a diagram stays as it is. Sent again after a change, a brand is laid anew.

Options
  --as <id>              the id to keep it under: lower-case letters, digits, "-" and "_"
                         (with add, default: the name of the file)
  --name <text>          with from: what the brand is called (default: the name of the diagram)
  --logo <file.svg>      the logo of the brand. On a diagram that wears it:
                         { "op": "addShape", "artSvg": "brand:logo" }
  --replace              put it in the place of a brand that has this id. There is no undo. The answer names
                         the diagrams that wear the earlier one

Examples
  ${NAME.command} brand from orders --as crumb --name "Crumb & Kettle"
  ${NAME.command} brand show crumb > crumb.json
  ${NAME.command} brand add crumb.json --replace

${GLOBAL_HELP}`,
  options: { as: { type: 'string' }, name: { type: 'string' }, logo: { type: 'string' }, replace: { type: 'boolean' } },
  positionals: [0, 2],
  verbs: { at: 0, names: VERBS },
  run: async (ctx, args) => {
    const [word, what] = args.positionals
    const verb = VERBS.find((one) => one === word)
    if (word !== undefined && verb === undefined) throw new UsageError(`"brand" does not know ${show(word)}. To print a brand: ${commandName()} brand show <id>.`, 'brand')
    refuseStrayOptions(args, verb)
    if (verb === undefined) return listed(await resolveWhere(ctx.globals, ctx.io))
    if (what === undefined) throw new UsageError(`Give it so: ${commandName()} brand ${LINES[verb]}`, 'brand')
    const id = text(args, 'as')
    if (verb === 'from' && id === undefined) throw new UsageError(`Say the id to keep it under: ${commandName()} brand ${LINES.from}`, 'brand')
    const written = text(args, 'logo')
    const logo = written === undefined ? undefined : await logoIn(ctx, written)
    const sent = verb === 'add' ? await brandIn(ctx, what) : undefined
    const where = await resolveWhere(ctx.globals, ctx.io)
    if (verb === 'show') return shown(where, what)
    if (verb === 'remove') return removed(where, what)
    if (verb === 'from') return kept(where, id ?? '', { from: await diagramOf(ctx, what), ...(text(args, 'name') !== undefined && { name: text(args, 'name') }), ...(logo !== undefined && { logo }) }, flag(args, 'replace') === true)
    return kept(where, id ?? idOfFile(what), logo === undefined ? sent : withLogo(sent, logo), flag(args, 'replace') === true)
  },
}
