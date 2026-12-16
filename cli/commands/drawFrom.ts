import path from 'node:path'
import { tell } from '../../src/drop/tell'
import { typeOfBytes } from '../../src/files/kinds'
import { cleanName } from '../../src/files/table'
import { cutAtBound, HANDED_MOST, plainLines } from '../../src/fromFile/bounds'
import { cardOf } from '../../src/fromFile/draft/tail'
import { readable } from '../../src/fromFile/readable'
import { keyFurtherOn, seemsSecret, stateFurtherOn } from '../../src/fromFile/secrets'
import type { Seems } from '../../src/fromFile/secrets'
import { draftName, DRAW_MESSAGE, notPlainText, refusals, seemsSecretSays } from '../../src/fromFile/words'
import { fileBlock } from '../../server/agent/fromFile/turn'
import type { FileSubject } from '../../server/agent/fromFile/turn'
import { slugify } from '../../server/workspace'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { flag, text } from '../args'
import type { Parsed } from '../args'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT } from '../errors'
import { commandName } from '../host/installed'
import { toCopy } from '../toCopy'
import { expandHome, resolveWhere } from '../where'
import type { Where } from '../where'
import { fileBytes, stored } from './files'

/**
 * `superglass draw-from <path>`: the command line's door to "Draw from a file". It asks NOBODY: whoever calls it
 * is an agent or a script, and the door asks no second one. The file is stored as `superglass files add` stores
 * one, and what an agent would be told of it is printed, for the caller to answer by one call.
 */
const NAME = 'draw-from'

/** Who a refusal names: the door itself asks nobody. */
const ANY_AGENT = 'any agent'

/** What follows the refusal of a file that seems to hold a secret: the way on where there is one, and of the flag that it opens none where there is not. */
function wayOn(seems: Seems, sendAnyway: boolean): string {
  if (seems.mayBeSent) return ' To print it all the same, add --send-anyway.'
  return sendAnyway ? ' --send-anyway does not print it either.' : ''
}

/** The file's text as an agent is handed it, judged, screened and cut by the piece's pure rules; a file that is no text, or seems to hold a secret, is refused in the piece's own words. */
function handedOver(bytes: Buffer, name: string, sendAnyway: boolean): Pick<FileSubject, 'text' | 'cut' | 'sentAnyway'> {
  const head = bytes.subarray(0, HANDED_MOST + 1)
  const told = tell(head, bytes.length, name)
  const can = readable(typeOfBytes(head), told)
  if (can !== 'offer') throw new CliError(can === 'notText' ? notPlainText(name, ANY_AGENT) : told === 'empty' ? refusals.empty(name) : refusals.notHandedOver(name), EXIT.refused)
  const handed = cutAtBound(head, bytes.length)
  const read = plainLines(handed.text)
  // The whole file is in hand: a key whose first line, and a state whose word, stands after what is read is known by it.
  const seems = keyFurtherOn(bytes, handed.cut) ?? stateFurtherOn(bytes, read, handed.cut) ?? seemsSecret(name, read)
  if (seems !== null && !(sendAnyway && seems.mayBeSent)) throw new CliError(`${seemsSecretSays(name, seems, ANY_AGENT)}${wayOn(seems, sendAnyway)}`, EXIT.refused)
  return { text: read, cut: handed.cut, sentAnyway: seems !== null }
}

const idsOf = async (where: Where): Promise<string[]> => (await (where.kind === 'server' ? where.client.list() : where.workspace.list())).map((diagram) => diagram.id)

/** A free id made from the file's name: "ci-yml", then "ci-yml-2". */
function freeId(name: string, taken: readonly string[]): string {
  const base = slugify(name)
  let id = base
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`
  return id
}

/** How the block ends: nobody wrote a message, and the block says who asks in the place of a person's. */
const ASKS = ['', `[Asked by the command ${NAME}: no person wrote a message]`, DRAW_MESSAGE] as const

/**
 * The command that makes the drawing from a list of operations on standard input. The drawing's name is a
 * stranger's (a file's name is in it): it stands in the line only as a line to copy lets a text through. The id
 * is a slug: letters, digits and hyphens, never a hyphen first.
 */
export const newFromOps = (name: string, id: string): string => `${commandName()} new ${toCopy(name, "<the drawing's name>")} --id ${id} --from-ops -`

async function drawFrom(ctx: Context, args: Parsed): Promise<Outcome> {
  const file = path.resolve(ctx.io.cwd, expandHome(args.positionals[0], ctx.io.home))
  const name = cleanName(text(args, 'name') ?? path.basename(file))
  const bytes = await fileBytes(file, name, ctx.io.pipeWithin)
  // Judged before anything is stored or printed: of a file that is refused nothing is kept.
  const handed = handedOver(bytes, name, flag(args, 'send-anyway') === true)
  const where = await resolveWhere(ctx.globals, ctx.io)
  const card = cardOf(await stored(where, bytes, name))
  const id = freeId(name, await idsOf(where))
  const told = fileBlock({ sort: 'file', name, bytes: bytes.length, draft: id, card, ...handed }, ASKS)
  const answer = `Nobody was asked. Answer by ONE call: create_diagram with that "id", "name" and "ops"; or send the ops, as one JSON list, to: ${newFromOps(draftName(name), id)}`
  return { json: { asked: false, id, name: draftName(name), file: card, told }, text: `${told}\n\n${answer}` }
}

export const drawFromCommand: Command = {
  name: NAME,
  group: 'Diagrams',
  summary: 'print what an agent would be told to draw a first diagram from a file (a CI workflow); asks nobody',
  usage: `${PRODUCT_NAME.command} draw-from <path> [--send-anyway] [--name <name>] [options]`,
  help: `Prints what an agent would be told to draw what a file describes (a CI workflow; any text an agent can
tell) as a new diagram of its own, and asks nobody: the question, the guide, the operations the batch ends with,
and the file's text between two marked lines, as a stranger's data. The last line says how to answer by one
call. It is for an agent or a script that calls this command and draws the diagram itself.

The file is stored in the workspace as "${PRODUCT_NAME.command} files add" stores one, and no more than its first 60,000 bytes
are printed. A mark that no person sees, in the text or in the file's name, is written out (\\u202e).

What is printed is words. An agent that reads it is held by nothing else: the file's text may say anything, and
this command cannot keep a reader from doing what it says.

Options
  --send-anyway       print a file that seems to hold a secret (a password set to a plain value, a key, a token).
                      THE SECRET IS PRINTED WITH THE REST, to whoever reads this output. Without it nothing of
                      such a file is stored or printed: the line is named, never the value. A file printed this
                      way is not kept in the new diagram. A Terraform state and a file with a private key on
                      any line are never printed, with or without it, nor is a text that only names the first
                      line of a key
  --name <name>       the file's name on the drawing (default: the name it has on this disk)

${GLOBAL_HELP}

Examples
  ${PRODUCT_NAME.command} draw-from .github/workflows/deploy.yml
  ${PRODUCT_NAME.command} draw-from deploy.yml --name release.yml > question.txt`,
  options: {
    'send-anyway': { type: 'boolean' },
    name: { type: 'string' },
  },
  positionals: [1, 1],
  run: drawFrom,
}
