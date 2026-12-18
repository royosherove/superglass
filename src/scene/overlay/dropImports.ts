/**
 * THE RULE OF A DROP THAT BRINGS FILES OF OTHER DIAGRAM TOOLS which a reader of the list reads. Pure: the door
 * that reads a file is handed in. Such a file is planned as the diagram of the drop and read. Where its reader
 * opens it, the drop ends as a diagram's does. Where it does not: a plain-text file is kept as the file it is,
 * told `import-kept` and with its sentence, and the drop is planned anew, so that what came with it is added; a
 * file that is no plain text ends the drop, and nothing is kept or added, as a file does whose reading did not
 * end in time or that came while another file was being converted. Of one drop only the first few are read,
 * one after another: each one past them is kept as a file, unread, and told so.
 */
import type { Lists, Told } from '../../drop/tell'
import { LISTS } from '../../drop/tell'
import type { ImportFormat } from '../../import/format'
import { IMPORT_LIMITS } from '../../import/limits'
import type { NeverRead } from '../../import/neverRead'
import { neverReadKept, PAST_THE_READ } from '../../import/words'
import type { ImportEnded } from '../../persistence/files'
import { formatTold, storable } from './dropFiles'
import type { DropOptions, DropPlan, FileLike } from './dropFiles'

/** A format with a reader of its own in the list. A format without one is read by the door that opens diagrams. */
export type ReadFormat = ImportFormat & Required<Pick<ImportFormat, 'load'>>

export interface ImportsTaken<F extends FileLike> {
  /** The plan that stands once no file is left to read; 'done' where the planning took the drop for itself. */
  plan: DropPlan<F> | 'done'
  /** `opened`: the plan's document was opened by its reader. `refused`: it was not, and nothing of the drop is kept or added. `planned`: the plan is to be gone on with. */
  ended: 'opened' | 'refused' | 'planned'
  /** What is said of each file that is kept and not opened, as a sentence about "it". */
  said: ReadonlyMap<F, string>
  /** What is said of a file that its reader did not open where the store then does not take it: the sentence of its refusal. */
  unkept: ReadonlyMap<F, string>
  /** The row of each file that is told and never read: what it is, for the door that says that before anything else. */
  never: ReadonlyMap<F, NeverRead>
}

/**
 * Reads the files of a drop that a reader of the list reads. `plans`: plans the files that are left, by what
 * `options.told` says of each. `read`: reads one file; `keeps`: the drop keeps the file where it is not opened,
 * so the door hands its sentence back and says nothing.
 */
export async function takeImports<F extends FileLike>(
  files: readonly F[],
  options: DropOptions<F> & { told: Map<F, Told> },
  plans: (files: readonly F[]) => Promise<DropPlan<F> | 'done'>,
  read: (file: F, format: ReadFormat, keeps: boolean) => Promise<ImportEnded>,
): Promise<ImportsTaken<F>> {
  const lists: Lists = options.lists ?? LISTS
  // A file that is told and never read is kept as a file from the start: its sentence is known already.
  const never = new Map(
    files.flatMap((file) => {
      const row = lists.neverRead.find((one) => one.word === options.told.get(file))
      return row ? [[file, row] as const] : []
    }),
  )
  const said = new Map([...never].map(([file, row]) => [file, neverReadKept(row)]))
  const unkept = new Map<F, string>()
  const keep = (file: F, sentence: string | undefined, refusal?: string): void => {
    options.told.set(file, 'import-kept')
    if (sentence) said.set(file, sentence)
    if (refusal) unkept.set(file, refusal)
  }
  /** The files that were refused in a sentence of their own and that the drop cannot keep. */
  const refused = new Set<F>()
  let readSoFar = 0
  // Every turn ends the drop or takes one file out of the files that may still be read.
  for (;;) {
    const plan = await plans(files.filter((file) => !refused.has(file)))
    const file = plan === 'done' ? null : plan.document
    const format = file && formatTold(options.told.get(file), lists)
    if (!file || !format?.load) return { plan, ended: 'planned', said, unkept, never }
    if (readSoFar >= IMPORT_LIMITS.readOfADrop) {
      keep(file, PAST_THE_READ)
      continue
    }
    readSoFar += 1
    const ended = await read(file, format as ReadFormat, format.plainText && storable(file))
    if (ended === 'opened') return { plan, ended, said, unkept, never }
    if (ended === 'busy' || ended === 'tooLong' || (ended === 'refused' && !format.plainText)) return { plan, ended: 'refused', said, unkept, never }
    if (ended === 'refused') refused.add(file)
    else keep(file, ended.kept, ended.unkept)
  }
}
