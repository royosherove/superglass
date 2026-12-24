import { forgetTilesOf } from '../art/registry'
import { lookAtPackSets } from '../extend/icons/packSetsHere'
import { layCopiedConcepts } from '../model/defaults'
import type { ConceptGroup } from '../model/defaults'
import { everyContent, layCopiedRuns } from '../model/factory'
import type { FactoryRow } from '../model/factory'
import type { ArchDocument, ShapeKind } from '../model/types'
import { conceptOfReadShape } from '../packs/concept'
import type { CopiedConcept } from '../packs/concept'
import { isCopiedShapeId, packOfCopiedShape } from '../packs/id'
import { packsNamedHere } from '../packs/shapesHere'

/**
 * A batch of operations run with the shapes of the workspace's installed packs laid, for the length of that
 * batch alone: in a process with no page nothing lays those shapes for good, so a drawing that stands is read
 * the same before and after.
 */

/** The longest id of a pack's shape: "x-", a folder's name of 30 letters, a dot, a file's name of 80 (src/packs/id.ts). */
const LONGEST_ID = 113

type Laid = CopiedConcept<ShapeKind, ConceptGroup>

/** Takes any run but one whose answer is, or may be, a promise. */
type NotAwaited<T> = [Extract<T, PromiseLike<unknown>>] extends [never] ? unknown : never

/** The values that plain data holds: those of a list and of an object written as one. Anything else holds none, and so does data that throws when it is read. */
function valuesOf(value: object): unknown[] {
  try {
    const made = Object.getPrototypeOf(value)
    return Array.isArray(value) || made === Object.prototype || made === null ? Object.values(value) : []
  } catch {
    return []
  }
}

/**
 * The ids of packs' shapes that a batch can meet: every text of that form that the operations hold as a value,
 * at any depth, and the concept of every shape of the drawing. One walk, with no call that nests: operations
 * come from outside, as deep as they were sent and in a ring too.
 */
function idsMet(doc: ArchDocument, ops: unknown): Set<string> {
  const ids = new Set<string>()
  const take = (text: unknown): void => {
    if (typeof text === 'string' && text.length <= LONGEST_ID && isCopiedShapeId(text)) ids.add(text)
  }
  for (const content of everyContent(doc)) for (const node of Object.values(content.nodes)) take(node.concept)
  const seen = new Set<object>()
  const open: unknown[] = [ops]
  while (open.length > 0) {
    const value = open.pop()
    if (typeof value !== 'object' || value === null) take(value)
    else if (!seen.has(value)) {
      seen.add(value)
      for (const held of valuesOf(value)) open.push(held)
    }
  }
  return ids
}

/**
 * The concept of each of these ids that a read pack of the last look handed, named with the pack's name as the
 * look says it. The kept shapes are asked once, for the folders that the ids name. Nothing for a pack that is
 * away or unreadable, for an id that no file answers, and where no look was handed or made.
 */
function conceptsHanded(ids: ReadonlySet<string>): Laid[] {
  const files = new Map<string, string[]>()
  for (const id of ids) {
    const folder = packOfCopiedShape(id)
    if (folder === null) continue
    const named = files.get(folder) ?? []
    named.push(id.slice(`x-${folder}.`.length))
    files.set(folder, named)
  }
  const here = packsNamedHere([...files.keys()])
  if (here.look !== 'made') return []
  const made: Laid[] = []
  for (const [folder, named] of files) {
    const pack = here.packs.get(folder)
    if (pack?.stands !== 'read') continue
    const handed = new Map(pack.shapes.map(({ file, shape }) => [file, shape]))
    for (const file of named) {
      const shape = handed.get(file)
      const concept = shape && conceptOfReadShape(folder, file, shape, pack.name)
      if (concept) made.push(concept)
    }
  }
  return made
}

/** The run rows that stood, with those of the made shapes beside them: for an id that both say, what the made shape's file says, also where it says nothing. */
function rowsBeside(stood: ReadonlyMap<string, FactoryRow>, made: readonly Laid[]): Map<string, FactoryRow> {
  const rows = new Map(stood)
  for (const { concept, run } of made) {
    if (run) rows.set(concept.id, run)
    else rows.delete(concept.id)
  }
  return rows
}

/**
 * Runs `run` with the shapes of installed packs laid that the operations name or the drawing holds, and answers
 * what it answers. `run` is not awaited: the shapes are put back the moment it returns, so its type refuses a
 * run that answers a promise.
 *
 * Only what the last look at the packs handed is laid, beside what stood; for an id that both say, the shape of
 * the look stands for the run. Afterwards what stood is laid again, the very same objects, also when the run
 * throws, and the pictures made of the laid shapes are forgotten before the run and after it. Where no id is
 * met, nothing but the run happens.
 *
 * A look that throws passes on with nothing laid; the kept shapes are then those of the look before until the
 * next turn's look, and within the turn of a look they may differ from a list of packs that is asked afterwards.
 */
export function withPackShapesLaid<T>(doc: ArchDocument, ops: unknown, run: (() => T) & NotAwaited<T>): T {
  const ids = idsMet(doc, ops)
  if (ids.size === 0) return run()
  lookAtPackSets()
  const made = conceptsHanded(ids)
  if (made.length === 0) return run()
  const laid = made.map(({ concept }) => concept.id)
  const stoodConcepts = layCopiedConcepts([])
  const stoodRuns = layCopiedRuns(new Map())
  try {
    layCopiedConcepts([...stoodConcepts, ...made.map(({ concept }) => concept)])
    layCopiedRuns(rowsBeside(stoodRuns, made))
    forgetTilesOf(laid)
    return run()
  } finally {
    layCopiedConcepts(stoodConcepts)
    layCopiedRuns(stoodRuns)
    forgetTilesOf(laid)
  }
}
