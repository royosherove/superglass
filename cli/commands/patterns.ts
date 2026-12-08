import path from 'node:path'
import { DEFAULT_MAX_BODY } from '../../server'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { listed, partsOf, patternRow } from '../../src/patterns/list'
import { makeFrom } from '../../src/patterns/make'
import { readReference } from '../../src/patterns/reference'
import { PATTERNS, REFERENCES } from '../../src/patterns/registry'
import type { Made, MakeWhat, Reference } from '../../src/patterns/types'
import { madeLines, NO_REFERENCES, patternLines, referenceLine, refusals } from '../../src/patterns/words'
import { asTyped, flag, keyValues, list, text } from '../args'
import type { Parsed } from '../args'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { textOf } from '../files'
import type { Taken } from '../files'
import { commandName } from '../host/installed'
import { expandHome, resolveWhere } from '../where'

/**
 * `superglass pattern`: start from a pattern, not from an empty page. `list` and `show` name the patterns with their
 * questions; `make` answers them and puts the drawing into the workspace. The drawing is built here, by the one
 * maker the app's page uses (src/patterns/make.ts), and every sentence printed is that folder's (words.ts).
 */

const NAME = 'pattern'

/** A refusal of the maker, as the command ends on it: its one sentence, exit 1. */
const refused = (sentence: string): CliError => new CliError(sentence, EXIT.failed)

function listPatterns(): Outcome {
  const references = REFERENCES.length > 0 ? ['Reference factories', ...REFERENCES.map(referenceLine)] : [NO_REFERENCES]
  return { json: { rows: listed() }, text: [...PATTERNS.flatMap((pattern) => patternLines(pattern, partsOf(pattern))), '', ...references].join('\n') }
}

function showPattern(id: string | undefined): Outcome {
  if (id === undefined) throw new UsageError(`Say which pattern: ${commandName()} ${NAME} show <pattern>.`, NAME)
  const pattern = PATTERNS.find((one) => one.id === id)
  if (!pattern) throw refused(refusals.noPattern(id, PATTERNS))
  return { json: patternRow(pattern), text: patternLines(pattern, partsOf(pattern)).join('\n') }
}

/**
 * A reference's file: a drawing with what somebody answered. What is made from it is sent to the server as one
 * request, so no more is read of it than the server takes as one.
 */
const REFERENCE_FILE: Taken = { most: DEFAULT_MAX_BODY, what: 'a reference', tooLargeFor: 'to be a reference' }

/** A reference factory from a file, read as untrusted: looked at before a byte is read, and read no further than its bound. */
async function referenceFrom(file: string, ctx: Context): Promise<Reference> {
  const reference = readReference(await textOf(path.resolve(ctx.io.cwd, expandHome(file, ctx.io.home)), REFERENCE_FILE))
  if ('refused' in reference) throw refused(reference.refused)
  return reference
}

/** The question that `--answer` names a second time, if it names one: the later answer would win and nothing would say so. */
function answeredTwice(pairs: readonly string[]): string | undefined {
  const asked = pairs.map((pair) => pair.split('=')[0].trim())
  return asked.find((id, index) => asked.indexOf(id) !== index)
}

/** Where the drawing was kept, and what to do next: a line each. */
async function keep(made: Made, id: string | undefined, ctx: Context): Promise<{ json: Record<string, unknown>; lines: string[] }> {
  const where = await resolveWhere(ctx.globals, ctx.io)
  if (where.kind === 'server') {
    const created = await where.client.create({ name: made.doc.name, id, document: made.doc })
    return { json: { id: created.id, server: where.client.url, url: created.url }, lines: [`Created "${created.id}" on ${where.client.url}`, `Open it at ${created.url}`] }
  }
  const created = await where.workspace.create({ name: made.doc.name, id, document: made.doc }, 'cli')
  return { json: { id: created.id, dir: where.workspace.dir }, lines: [`Created "${created.id}" in ${where.workspace.dir}`, `No server is running: start one with "${commandName()} serve --background" to open it in the app.`] }
}

async function makePattern(ctx: Context, id: string | undefined, args: Parsed): Promise<Outcome> {
  const file = text(args, 'reference')
  if ((id === undefined) === (file === undefined)) throw new UsageError(`Say what to make, once: ${commandName()} ${NAME} make <pattern>, or ${commandName()} ${NAME} make --reference <file>.`, NAME)
  const pairs = list(args, 'answer')
  const twice = answeredTwice(pairs)
  if (twice !== undefined) throw refused(refusals.answeredTwice(twice))
  const given = keyValues(pairs, '--answer') as Record<string, string | number>
  const what: MakeWhat = file === undefined ? { pattern: id as string, answers: given } : { reference: await referenceFrom(file, ctx), answers: given }
  const made = makeFrom(what, { theme: text(args, 'theme'), name: text(args, 'name') })
  if ('refused' in made) throw refused(made.refused)
  const said = { says: made.says, answers: made.answers, toFix: made.toFix, verdict: made.verdict, standsOn: made.standsOn }
  if (flag(args, 'dry-run')) return { json: { dryRun: true, ...said }, text: [...madeLines(made), 'A dry run: nothing was kept.'].join('\n') }
  const kept = await keep(made, text(args, 'id'), ctx)
  return { json: { ...kept.json, ...said }, text: [kept.lines[0], ...madeLines(made), ...kept.lines.slice(1)].join('\n') }
}

/** What the command does, by the word after its name. */
const DOES: Record<string, (ctx: Context, id: string | undefined, args: Parsed) => Outcome | Promise<Outcome>> = {
  list: () => listPatterns(),
  show: (_ctx, id) => showPattern(id),
  make: (ctx, id, args) => makePattern(ctx, id, args),
}

export const patternCommand: Command = {
  name: NAME,
  group: 'Factory',
  summary: 'start from a pattern: answer a few questions and get a factory that runs',
  usage: `${PRODUCT_NAME.command} pattern <list|show|make> [<pattern>] [--answer <question>=<answer>]... [--reference <file>] [options]`,
  help: `A pattern asks a few questions and draws the factory that answers them: its shapes, its connectors, its
story and its load, with nothing left to fix. "make" puts that drawing into the workspace (on the running server,
or in the workspace folder) and says what it made, the answers it used, what is left to fix, whether the factory
keeps up with its work, and the figures that verdict stands on.

  ${PRODUCT_NAME.command} pattern list              every pattern with its questions, and the reference factories that ship
  ${PRODUCT_NAME.command} pattern show <pattern>    one pattern: each question, what may be answered, the usual answer
  ${PRODUCT_NAME.command} pattern make <pattern>    make the drawing; a question with no --answer gets its usual answer

Options
  --answer <question>=<answer>   an answer, as "list" offers it; repeat it for each question
  --reference <file>             make from a reference factory's file (answers somebody signed, or their
                                 drawing) in place of <pattern>; an --answer beside it replaces one of its own
  --name <name>                  the drawing's name (default: the pattern's, or the reference's)
  --id <id>                      the diagram's id in the workspace (default: made from the name)
  --theme <theme>                the shape theme to draw it in (default: the theme new diagrams start in)
  --dry-run                      keep nothing: say what would be made

${GLOBAL_HELP}

Examples
  ${PRODUCT_NAME.command} pattern list
  ${PRODUCT_NAME.command} pattern make ticket-to-production
  ${PRODUCT_NAME.command} pattern make ticket-to-production --answer work=60 --answer review=person
  ${PRODUCT_NAME.command} pattern make --reference ./our-factory.reference.json --dry-run`,
  options: {
    answer: { type: 'string', multiple: true },
    reference: { type: 'string' },
    name: { type: 'string' },
    id: { type: 'string' },
    theme: { type: 'string' },
    'dry-run': { type: 'boolean' },
  },
  positionals: [1, 2],
  verbs: { at: 0, names: Object.keys(DOES) },
  run: async (ctx, args) => {
    const [verb, id] = args.positionals
    if (Object.hasOwn(DOES, verb)) return DOES[verb](ctx, id, args)
    throw new UsageError(`"${NAME} ${asTyped(verb)}" is not something this command does: use "${NAME} list", "${NAME} show" or "${NAME} make".`, NAME)
  },
}
