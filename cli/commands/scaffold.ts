import path from 'node:path'
import { pathPart, phaseAsked, scaffoldOf, scaffoldRefused, scaffoldSays } from '../../src/api/scaffold'
import type { Scaffold } from '../../src/api/scaffold'
import { filesSaid } from '../../src/api/scaffold/words'
import type { KeptNamed } from '../../src/model/validate'
import { NAME as PRODUCT_NAME, TECH } from '../../src/name.mjs'
import { flag, text } from '../args'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP } from '../command'
import type { Command, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { starterNamesIn, writeStarter } from '../scaffoldFolder'
import type { StarterWritten } from '../scaffoldFolder'
import { expandHome, openDiagram } from '../where'

/**
 * `superglass scaffold`: a starter repository made from a drawing, written into a folder. The files are made by the
 * one maker every door reads (src/api/scaffold) and said by its one writer (`scaffoldSays`); this file adds
 * where they were written, and what a second writing kept. The folder's care is cli/scaffoldFolder.ts, which is
 * asked first which names a starter in the folder has.
 */

const NAME = 'scaffold'

const NOTHING_WRITTEN: StarterWritten = { written: [], kept: [], left: [], nowSaysElse: [], links: [], unwritable: [] }

/** A count of files with their names after it, where there are any. */
const named = (paths: readonly string[]): string => `${filesSaid(paths.length)}${paths.length === 0 ? '' : `: ${paths.join(', ')}`}`

/** What a second writing did, a line each: written, kept, left; then the links, and the kept files the drawing has moved on from. */
function againLines(done: StarterWritten): string[] {
  return [
    `Written: ${filesSaid(done.written.length)}.`,
    `Kept as a person left them: ${named(done.kept)}.`,
    `Left, though the drawing no longer gives them: ${named(done.left)}.`,
    ...done.links.map((link) => `${link} is a link, so it is left alone.`),
    ...(done.nowSaysElse.length === 0 ? [] : [`Kept, and the drawing now says something else: ${named(done.nowSaysElse)}. Write a second folder with --out to read them as the drawing has them now.`]),
  ]
}

/** The files the system did not let it write, with what a person looks at; no line where there are none. */
function unwritableLines({ unwritable }: StarterWritten): string[] {
  if (unwritable.length === 0) return []
  return [`Could not be written: ${named(unwritable)}. See that each can be written (a file may be read-only, or a file may stand where a folder belongs), then use --force again.`]
}

/** `keptLook`: the names of the properties the drawing keeps without knowing them, which the starter's copy of the drawing holds too. */
function outcome(scaffold: Scaffold, out: string, done: StarterWritten | null, again: boolean, keptLook: KeptNamed): Outcome {
  const { written, kept, left, nowSaysElse, unwritable } = done ?? NOTHING_WRITTEN
  const last = done === null ? ['A dry run: nothing was written.'] : [...(again ? againLines(done) : []), ...unwritableLines(done), `Written to ${out}. The README's first paragraph says how to list the places.`]
  return {
    json: { out, files: scaffold.files.map(({ path: file, toWrite }) => ({ path: file, toWrite })), shapes: scaffold.shapes, toWrite: scaffold.toWrite, written: written.length, kept, left, nowSaysElse, unwritable, ...keptLook, ...(done === null ? { dryRun: true } : {}) },
    text: [...scaffoldSays(scaffold), '', ...last].join('\n'),
    kept: keptLook,
  }
}

export const scaffoldCommand: Command = {
  name: NAME,
  group: 'Output',
  summary: 'write a starter repository made from a drawing: a place for every agent, marked where a person writes',
  usage: `${PRODUCT_NAME.command} scaffold <diagram> [--out <folder>] [--dry-run] [--force] [--phase <name>] [options]`,
  help: `Writes the folder a team starts building the factory in: a README that tells the drawing's own story and
says where to begin, a folder for every agent with a file for its instructions, a page for every gate, store,
model, tool, pipeline, test suite and environment, one page for each diagram inside, and the drawing itself
with its design as text under docs. Nothing is invented: every place the drawing does not answer is marked
"TO WRITE:" and says what belongs there, and no program's own file is written. It answers how many files it
made from how many shapes and how many places are left for a person to write, then the tree of files.

${DIAGRAM_ARGUMENT}

Options
  --out <folder>     the folder to write (default: ./<the drawing's name>). A folder that holds anything else
                     than an earlier starter is left alone
  --dry-run          write nothing: say what would be made
  --force            write an earlier starter again: a file a person changed is kept, a file the drawing no
                     longer gives is left, nothing is ever deleted
  --phase <name>     on a drawing with phases, the drawing as of that phase (default: the whole drawing)

${GLOBAL_HELP}

Examples
  ${PRODUCT_NAME.command} scaffold ./factory${TECH.drawing.written} --out ./starter
  ${PRODUCT_NAME.command} scaffold "Ticket line" --dry-run
  ${PRODUCT_NAME.command} scaffold ./factory${TECH.drawing.written} --out ./starter --force
  ${PRODUCT_NAME.command} scaffold ./factory${TECH.drawing.written} --out ./pilot --phase Pilot`,
  options: {
    out: { type: 'string' },
    'dry-run': { type: 'boolean' },
    force: { type: 'boolean' },
    phase: { type: 'string' },
  },
  positionals: [1, 1],
  run: async (ctx, args) => {
    const handle = await openDiagram(args.positionals[0], ctx.globals, ctx.io)
    const { document, kept } = await handle.read()
    const refused = scaffoldRefused(document)
    if (refused !== null) throw new CliError(refused, EXIT.refused)
    const word = text(args, 'phase')
    const phase = word === undefined ? undefined : phaseAsked(document, word)
    if (phase && 'refused' in phase) throw new CliError(phase.refused, EXIT.refused)
    const asked = text(args, 'out')
    if (asked === '-') throw new UsageError('--out names a folder: a starter repository is many files, so it cannot go to standard output.', NAME)
    const fresh = scaffoldOf(document, { phase: phase?.phase })
    const out = path.resolve(ctx.io.cwd, expandHome(asked ?? pathPart(fresh.name, 'starter'), ctx.io.home))
    // A starter that the folder holds keeps the names that it was made with: the maker is told them.
    const names = await starterNamesIn(out)
    const scaffold = names === null ? fresh : scaffoldOf(document, { phase: phase?.phase, names })
    if (flag(args, 'dry-run')) return outcome(scaffold, out, null, false, kept)
    const force = flag(args, 'force') === true
    return outcome(scaffold, out, await writeStarter(out, scaffold.files, force), force, kept)
  },
}
