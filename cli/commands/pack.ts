import { lstatSync } from 'node:fs'
import path from 'node:path'
import { readPack, readStanding, standingIn } from '../../server/packs'
import type { ReadPack } from '../../server/packs'
import { show } from '../../src/api/fields'
import { describe } from '../../src/extend/format'
import { cardLines, packCard } from '../../src/extend/packs/card'
import type { CardShape, PackCard } from '../../src/extend/packs/card'
import { COPIED_SHAPE_LISTS } from '../../src/extend/packs/lists'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { formatCount } from '../../src/factory/words'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { readCopiedShape } from '../../src/packs/copied'
import type { Parsed } from '../args'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'

/**
 * `superglass pack check <folder>`: the card of a pack that lies in a folder of this computer, and whether
 * the app takes it. A look: nothing is written, no program is started and no network is asked.
 *
 * The pack is read by the reader of the app's server (`readPack`), so the answer is the app's own. The folder is
 * a stranger's: a link is not followed, and every text of it is printed inside quotation marks, on one line.
 */

const NAME = 'pack'
const VERBS = ['check'] as const

function usage(message: string): never {
  throw new UsageError(message, NAME)
}

/**
 * A path that was typed, as a refusal says it: whole where it is short, else by the name of the folder that is
 * meant, which is its last part. The beginning of that name is said, as of every text that a command is handed.
 */
const shown = (typed: string): string => describe(typed.length > SHOWN ? `…/${path.basename(typed)}` : typed)
/** As many characters as `describe` shows of a text before it cuts it. */
const SHOWN = 40

/** The folder that was typed, as a folder of its own; refuses a path that is not there, a file and a link, each in a sentence. */
function folderTyped(typed: string, cwd: string): string {
  const folder = path.resolve(cwd, typed)
  let there
  try {
    there = lstatSync(folder)
  } catch {
    throw new CliError(`There is no folder ${shown(typed)}.`, EXIT.notFound)
  }
  if (there.isSymbolicLink()) throw new CliError(`${shown(typed)} is a link. Give the path of the real folder.`)
  if (!there.isDirectory()) throw new CliError(`${shown(typed)} is a file, and a pack is a folder.`)
  return folder
}

const SAYS = {
  more: (count: number): string => `${formatCount(count)} more ${count === 1 ? 'folder was' : 'folders were'} not looked at: a workspace holds ${PACK_LIMITS.packs} packs.`,
  passed: (count: number): string => `${formatCount(count)} ${count === 1 ? 'folder was' : 'folders were'} passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.`,
} as const

/**
 * The packs in a folder, as the app's list reads `packs/` of a workspace: the first by name are read, a link and
 * a name that the list refuses are packs with that fault, and a sentence each says what the list has no row for.
 */
function packsInside(folder: string): { packs: ReadPack[]; loose: number; more: number; said: string[] } {
  const { packs, left, loose, passed, beyond } = standingIn(folder)
  const looked = packs.filter((standing) => !standing.past)
  const more = packs.length - looked.length + beyond
  return { packs: looked.map((standing) => readStanding(folder, standing)), loose, more, said: [...left, ...(more > 0 ? [SAYS.more(more)] : []), ...(passed > 0 ? [SAYS.passed(passed)] : [])] }
}

/** The card of a pack that was read. */
function cardOf({ row, said, shapes }: ReadPack): PackCard {
  const taken: CardShape[] = [...shapes.files].flatMap(([shape, { text }]) => {
    const read = readCopiedShape(shape, text, COPIED_SHAPE_LISTS)
    return read.ok ? [{ id: shape, name: read.shape.name, ...(read.order !== undefined && { order: read.order }) }] : []
  })
  return packCard(row, said, taken)
}

/**
 * The last line: whether the app takes what was looked at. A folder that was read as a folder of packs is never
 * called "this pack" (the app would not take the folder itself), and a folder of which some packs were not looked
 * at gets no yes: `more` is how many.
 */
function verdict(cards: readonly PackCard[], inside: boolean, more: number): string {
  const refused = cards.filter((card) => card.faults.length > 0)
  if (cards.length === 1) {
    const faults = refused[0]?.faults.length ?? 0
    const which = inside ? 'the 1 pack in this folder' : 'this pack'
    return faults === 0 ? `${PRODUCT_NAME.display} takes ${which}.` : `${PRODUCT_NAME.display} does not take ${which}: ${faults} ${faults === 1 ? 'fault' : 'faults'}.`
  }
  if (refused.length > 0) return `${PRODUCT_NAME.display} does not take ${refused.length} of these ${cards.length} packs.`
  if (more > 0) return `${PRODUCT_NAME.display} takes the ${cards.length} packs it looked at, not the whole folder: ${formatCount(more)} more ${more === 1 ? 'was' : 'were'} not looked at.`
  return `${PRODUCT_NAME.display} takes these ${cards.length} packs.`
}

async function run(ctx: Context, args: Parsed): Promise<Outcome> {
  const [verb, typed] = args.positionals
  if (!VERBS.some((known) => known === verb)) usage(`"pack" needs ${VERBS.join(', ')}, not ${show(verb)}.`)
  if (typed === undefined) usage(`"pack check" needs the folder of a pack, or a folder of packs: ${PRODUCT_NAME.command} pack check ./my-pack`)
  const folder = folderTyped(typed, ctx.io.cwd)
  const own = readPack(folder, path.basename(folder))
  // A folder with a pack file is one pack. Without one it is a folder of packs where a folder inside holds a pack file,
  // or brings a picture while no picture lies at the top; in every other case it is one pack, as the app reads a folder in packs/.
  const inside = own.small ? null : packsInside(folder)
  const several = inside !== null && inside.packs.some((pack) => pack.small || (inside.loose === 0 && pack.pictures.size > 0))
  const cards = (several ? inside.packs : [own]).map(cardOf)
  const said = several ? inside.said : []
  const more = several ? inside.more : 0
  const taken = more === 0 && cards.every((card) => card.faults.length === 0)
  return {
    json: { folder, taken, ...(several && { notLookedAt: more }), said, packs: cards.map((card) => ({ ...card, taken: card.faults.length === 0 })) },
    text: [...cards.flatMap(cardLines), ...said, verdict(cards, several, more)].join('\n'),
    exit: taken ? EXIT.ok : EXIT.failed,
  }
}

const HELP = `Looks at a pack of shapes or pictures in a folder of this computer, prints its card and says whether
${PRODUCT_NAME.display} takes it, as the app would when the folder is copied into packs/ of a workspace.
Nothing is installed and nothing is written.

  check <folder>         the folder of one pack, or a folder that holds several: a card for each, by name

Options
  --json                 print the same as JSON
  -h, --help             show this help

Exit code: 0 when every pack is taken, 1 when one has a fault, when packs of the folder were not looked at, or when the
folder is a link or a file, 3 when the folder is not there.

Examples
  ${PRODUCT_NAME.command} pack check examples/packs/hello`

const packCommand: Command = {
  name: NAME,
  group: 'Reference',
  summary: 'a pack of shapes in a folder: its card, and whether the app takes it',
  usage: `${PRODUCT_NAME.command} pack check <folder> [--json]`,
  help: HELP,
  options: {},
  positionals: [1, 2],
  verbs: { at: 0, names: VERBS },
  run,
}

export const packCommands: readonly Command[] = [packCommand]
