import path from 'node:path'
import type { ApplyResult } from '../../src/api'
import { LONGEST_SHOWN } from '../../src/api/fields'
import { readDrawio } from '../../src/drawio'
import { DRAWIO_LIMITS } from '../../src/drawio/limits'
import { cutName } from '../../src/drop/words'
import { DRY_RUN_MADE_NOTHING, leftOutLine, leftOutSays, notChangedSays, readSays, refusedSays, WRITES_THE_FILE_READ } from '../../src/drawio/words'
import type { ArchDocument } from '../../src/model/types'
import { USAGE } from '../../src/openFactory'
import { flag, list, text } from '../args'
import type { Parsed } from '../args'
import type { Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { bytesOf, PIPE_WITHIN, sameFolder } from '../files'
import { expandHome } from '../where'

/** A name that is typed as the argument of `new` and ends so is the file of the diagram, as --file names one. */
export const NAMES_A_FILE = /\.json$/i

/** With --dry-run nothing is made, so nothing that names or places a diagram goes with it. */
export function refuseWhatMakes(args: Parsed): void {
  for (const option of ['file', 'force', 'id', 'name']) if (args.values[option] !== undefined) throw new UsageError(USAGE.makesNothing(`--${option}`), 'new')
  if (args.positionals.length > 0) throw new UsageError(USAGE.makesNothing("A diagram's name"), 'new')
}

/** A draw.io file as it was read: the diagram that was made of it, and what the answer says of the file, in lines and under --json. */
export interface DrawioFileRead {
  doc: ArchDocument
  /** What was read, then each kind that was left out: a sentence a line. */
  lines: string[]
  /** That the file was not changed: the last line where a diagram was made. */
  notChanged: string
  json: Record<string, unknown>
}

/**
 * `new --from-drawio <file>`: the file is looked at, read within its bound and converted by the reader that File,
 * Open diagram asks. Nothing in it is run or fetched and nothing is written into it: a command line that names it
 * as the file of the diagram is refused before a byte is read.
 */
export async function readDrawioFileOf(ctx: Context, args: Parsed, written: string): Promise<DrawioFileRead> {
  for (const other of ['from-ops', 'from-open-factory']) if (text(args, other) !== undefined) throw new UsageError(USAGE.twoSources(`--${other}`, '--from-drawio'), 'new')
  if (list(args, 'leave-out').length > 0) throw new UsageError(USAGE.leaveOutAlone, 'new')
  if (written.trim() === '') throw new UsageError(USAGE.noDrawioFile, 'new')
  if (flag(args, 'dry-run')) refuseWhatMakes(args)

  const typed = (one: string): string => path.resolve(ctx.io.cwd, expandHome(one, ctx.io.home))
  const file = typed(written)
  const diagramFile = text(args, 'file') ?? args.positionals.find((name) => NAMES_A_FILE.test(name))
  if (diagramFile !== undefined && (await sameFolder(file, typed(diagramFile)))) throw new CliError(WRITES_THE_FILE_READ, EXIT.usage)

  const name = path.basename(file)
  // Whoever runs the command typed the name: a sentence says as much of it as the command line says back of any text that it was handed.
  const said = cutName(name, LONGEST_SHOWN)
  const bytes = await bytesOf(file, { most: DRAWIO_LIMITS.fileBytes, what: 'a file', tooLargeFor: 'to open as a diagram', tooLarge: () => refusedSays(said, { kind: 'tooLarge' }, 'made'), pipeWithin: ctx.io.pipeWithin ?? PIPE_WITHIN })
  const read = await readDrawio(bytes, name)
  if ('refused' in read) throw new CliError(refusedSays(said, read.refused, 'made'), EXIT.refused)
  return {
    doc: read.doc,
    lines: [readSays(said, read.counts), ...read.leftOut.map(leftOutLine)],
    notChanged: notChangedSays(said),
    json: {
      from: file,
      pages: [{ shapes: read.counts.shapes, connectors: read.counts.connectors }],
      pagesNotRead: read.counts.pages - 1,
      leftOut: read.leftOut.map((one) => ({ ...one, says: leftOutSays(one) })),
    },
  }
}

/** The diagram of a draw.io file under the name that its command line gave it: the whole drawing, which each door of `new` is handed. */
export const drawnOf = (read: DrawioFileRead, name: string): ApplyResult => ({ doc: { ...read.doc, name }, results: [], warnings: [] })

/** The answer about a file that was only looked at: what it holds and what would be left out. */
export const lookedAt = (read: DrawioFileRead): Outcome => ({ json: { ...read.json, made: false }, text: [...read.lines, DRY_RUN_MADE_NOTHING].join('\n') })

/** The answer about a file of which a diagram was made: what was read, the answer of `new` about the diagram, and that the file was not changed. */
export const madeOf = (read: DrawioFileRead, made: { json: Record<string, unknown>; said: readonly string[]; warnings: readonly string[] }): Outcome => ({
  json: { ...read.json, made: true, ...made.json },
  text: [...read.lines, ...made.said, read.notChanged].join('\n'),
  warnings: made.warnings,
})
