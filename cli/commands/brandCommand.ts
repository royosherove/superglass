import path from 'node:path'
import { listBrands, putBrand, removeBrand, saveFont, showBrand } from '../../server/brandDoor'
import type { BrandFontSaved } from '../../server/brandDoor'
import { fontOf } from '../../server/brands'
import { isRecord, show } from '../../src/api/fields'
import type { FontCutName } from '../../src/files/fontCut'
import { FONT_LIMITS } from '../../src/files/fontRead'
import { BRAND_FORMAT, BRAND_LIMITS } from '../../src/look/brandRead'
import { NAME } from '../../src/name.mjs'
import { flag, text } from '../args'
import type { Parsed } from '../args'
import { askBrand, askBrands, askToKeep, askToKeepFont, askToRemove } from '../brandsAsked'
import { ServerOlder } from '../client'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { bytesOf, PIPE_WITHIN, textOf } from '../files'
import { commandName } from '../host/installed'
import { placeTyped } from '../many'
import { pathSaid } from '../pathSaid'
import { describeWhere, expandHome, openDiagram, resolveWhere } from '../where'
import type { Where } from '../where'

/**
 * `superglass brand`: the brands that a workspace keeps. With a server each question goes to its routes under
 * `/api/brands`; on a folder the functions behind those routes (server/brandDoor.ts) are asked, so both answer
 * the same words.
 */

async function listed(where: Where): Promise<Outcome> {
  const { brands, more, text: said } = where.kind === 'server' ? await askBrands(where.client) : listBrands(where.workspace.dir)
  return { json: { brands, more, where: describeWhere(where) }, text: said }
}

async function shown(where: Where, id: string): Promise<Outcome> {
  const { brand, text: said } = where.kind === 'server' ? await askBrand(where.client, id) : showBrand(where.workspace.dir, id)
  return { json: { id, brand, where: describeWhere(where) }, text: said }
}

async function kept(ctx: Context, where: Where, id: string, body: unknown, replace: boolean, force = false): Promise<Outcome> {
  const { text: said, ...saved } = where.kind === 'server' ? await askToKeep(where.client, id, body, replace, force) : await putBrand(where.workspace, id, body, replace, force)
  return { json: { ...saved, where: describeWhere(where) }, text: `${said}\nA new diagram in it: ${commandName()} new "<name>" --brand ${id}${placeTyped(ctx.globals)}`, warnings: saved.warnings }
}

async function removed(where: Where, id: string): Promise<Outcome> {
  const { text: said, ...answer } = where.kind === 'server' ? await askToRemove(where.client, id) : removeBrand(where.workspace.dir, id)
  return { json: { ...answer, where: describeWhere(where) }, text: said }
}

type FontFile = readonly [cut: FontCutName, bytes: Uint8Array]

/** The font files that a line names, each read and judged here, so that nothing is sent where one of them is no font for a brand. */
async function fontsIn(ctx: Context, written: ReadonlyArray<readonly [cut: FontCutName, file: string | undefined]>): Promise<FontFile[]> {
  const fonts: FontFile[] = []
  const refused: string[] = []
  for (const [cut, typed] of written) {
    if (typed === undefined) continue
    const file = path.resolve(ctx.io.cwd, expandHome(typed, ctx.io.home))
    const most = FONT_LIMITS.bytes
    const tooLarge = (): string => `${show(path.basename(file))} holds more than a font of a brand may: ${most / 1024} KB. Give one with fewer letters, such as its Latin part.`
    const bytes = await bytesOf(file, { most, what: 'a font', tooLargeFor: 'to be a font of a brand', tooLarge, pipeWithin: ctx.io.pipeWithin ?? PIPE_WITHIN })
    const font = fontOf(bytes)
    if ('refusal' in font) refused.push(`${show(path.basename(file))}: ${font.refusal}`)
    fonts.push([cut, bytes])
  }
  if (refused.length > 0) throw new CliError(`The font was not taken, and the brand is as it was. ${refused.join(' ')}`, EXIT.refused)
  return fonts
}

/** Fails as `error` does, with what else is to be said. */
function endWith(error: unknown, says: (said: string) => string): never {
  const { message, exit, details } = toCliError(error)
  throw new CliError(says(message), exit, details)
}

async function fontGiven(where: Where, id: string, fonts: readonly FontFile[], name: string | undefined, replace: boolean): Promise<Outcome> {
  const give = ([cut, bytes]: FontFile, dryRun: boolean): Promise<BrandFontSaved> =>
    where.kind === 'server' ? askToKeepFont(where.client, id, cut, bytes, { name, replace, dryRun }) : saveFont(where.workspace, id, cut, bytes, name, replace, dryRun)
  // Two files are two steps: the place of each is looked at before the first is written. A server of an older build writes at the look, which its refusal says.
  if (fonts.length > 1) for (const font of fonts) await give(font, true).catch((error: unknown) => endWith(error, (said) => (error instanceof ServerOlder ? said : `${said} Neither file was kept.`)))
  const saved: BrandFontSaved[] = []
  for (const font of fonts) {
    const [before] = saved
    saved.push(await give(font, false).catch((error: unknown) => endWith(error, (said) => (before ? `The ${before.cut} font was kept: ${before.file}. Then, for the ${font[0]} one: ${said}` : said))))
  }
  const last = saved[saved.length - 1]
  const warnings = [...new Set(saved.flatMap((one) => one.warnings))]
  const firstLines = saved.slice(0, -1).map(({ text: said }) => said.split('\n')[0])
  return {
    json: { id, font: last.font, files: saved.map(({ cut, file, letters, changed }) => ({ cut, file, letters, changed })), wornAsItWas: last.wornAsItWas, warnings, where: describeWhere(where) },
    text: [...firstLines, last.text].join('\n'),
    warnings,
  }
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

const VERBS = ['show', 'add', 'from', 'font', 'remove'] as const
type Verb = (typeof VERBS)[number]

/** What each word takes behind it, for the refusal of a line that lacks it. */
const LINES: Record<Verb, string> = {
  show: 'show <id>',
  add: 'add <file.json> [--as <id>] [--logo <file.svg>] [--replace]',
  from: 'from <diagram> --as <id> [--name <text>] [--logo <file.svg>] [--replace [--force]]',
  font: 'font <id> <file.ttf> [--bold <file.ttf>] [--name <text>] [--replace]',
  remove: 'remove <id>',
}

/** The options that belong to some of the words alone. */
const OPTION_OF: Record<string, readonly Verb[]> = { as: ['add', 'from'], name: ['from', 'font'], bold: ['font'], logo: ['add', 'from'], replace: ['add', 'from', 'font'], force: ['from'] }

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
  ${NAME.command} brand font <id> <file.ttf>         give a brand its font: a .ttf or a .woff of this computer, 512 KB at
                                                the most. Words are drawn in it. A font
                                                that says it may not be put into files is refused. You need
                                                the right to use it
  ${NAME.command} brand remove <id>                  remove a brand. There is no undo. Diagrams that wear it keep
                                                their look

Lay it on a diagram: echo '[{"op":"setSettings","brand":"crumb"}]' | ${NAME.command} apply orders -
A new diagram in it:  ${NAME.command} new "Orders" --brand crumb

What somebody coloured by hand in a diagram stays as it is. Sent again after a change, a brand is laid anew.

Options
  --as <id>              the id to keep it under: lower-case letters, digits, "-" and "_"
                         (with add, default: the name of the file)
  --name <text>          with from: what the brand is called (default: the name of the diagram); with font: what
                         the font is called (default: the name that it gives itself)
  --bold <file.ttf>      with font: the bold cut of the same font
  --logo <file.svg>      the logo of the brand. On a diagram that wears it:
                         { "op": "addShape", "artSvg": "brand:logo" }
  --replace              put it in the place of a brand that has this id, or of the font of one. There is no undo.
                         The answer names the diagrams that wear the earlier one
  --force                with from and --replace: go on where pictures of the earlier brand cannot be taken
                         along. Without it they are named and nothing is written

Examples
  ${NAME.command} brand from orders --as crumb --name "Crumb & Kettle"
  ${NAME.command} brand show crumb > crumb.json
  ${NAME.command} brand add crumb.json --replace
  ${NAME.command} brand font crumb KettleSans.ttf --bold KettleSans-Bold.ttf

${GLOBAL_HELP}`,
  options: { as: { type: 'string' }, name: { type: 'string' }, bold: { type: 'string' }, logo: { type: 'string' }, replace: { type: 'boolean' }, force: { type: 'boolean' } },
  positionals: [0, 3],
  verbs: { at: 0, names: VERBS },
  run: async (ctx, args) => {
    const [word, what, file] = args.positionals
    const verb = VERBS.find((one) => one === word)
    if (word !== undefined && verb === undefined) throw new UsageError(`"brand" does not know ${show(word)}. To print a brand: ${commandName()} brand show <id>.`, 'brand')
    refuseStrayOptions(args, verb)
    if (verb === undefined) return listed(await resolveWhere(ctx.globals, ctx.io))
    if (what === undefined || (file !== undefined && verb !== 'font') || (verb === 'font' && file === undefined && text(args, 'bold') === undefined)) throw new UsageError(`Give it so: ${commandName()} brand ${LINES[verb]}`, 'brand')
    const id = text(args, 'as')
    if (verb === 'from' && id === undefined) throw new UsageError(`Say the id to keep it under: ${commandName()} brand ${LINES.from}`, 'brand')
    if (verb === 'font') {
      const fonts = await fontsIn(ctx, [['regular', file], ['bold', text(args, 'bold')]])
      return fontGiven(await resolveWhere(ctx.globals, ctx.io), what, fonts, text(args, 'name'), flag(args, 'replace') === true)
    }
    const written = text(args, 'logo')
    const logo = written === undefined ? undefined : await logoIn(ctx, written)
    const sent = verb === 'add' ? await brandIn(ctx, what) : undefined
    const where = await resolveWhere(ctx.globals, ctx.io)
    if (verb === 'show') return shown(where, what)
    if (verb === 'remove') return removed(where, what)
    if (verb === 'from') return kept(ctx, where, id ?? '', { from: await diagramOf(ctx, what), ...(text(args, 'name') !== undefined && { name: text(args, 'name') }), ...(logo !== undefined && { logo }) }, flag(args, 'replace') === true, flag(args, 'force') === true)
    return kept(ctx, where, id ?? idOfFile(what), logo === undefined ? sent : withLogo(sent, logo), flag(args, 'replace') === true)
  },
}
