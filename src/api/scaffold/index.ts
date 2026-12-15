import { listWords } from '../../factory/findings/sentences'
import { bindingsOf } from '../../aws/binding'
import { flattenToRoot } from '../../model/diagrams'
import { everyContent } from '../../model/factory'
import { notMeantToRun } from '../../model/notMeantToRun'
import { docAsOf, phasesOf, ranksOf } from '../../model/phases'
import type { ArchDocument, ID } from '../../model/types'
import { writtenTooLong } from '../../model/validate'
import { show } from '../fields'
import { quoted } from '../labelSaid'
import { fileTooLong } from '../tooLongSaid'
import { markOf, markText, NAMES_WRITTEN } from './mark'
import { docsFiles } from './pages/docs'
import type { Made } from './pages/made'
import { readme } from './pages/readme'
import type { AsOf } from './pages/readme'
import { groupPage, insidePage, ownFiles } from './pages/files'
import { pathsRefused } from './paths'
import { placeOf, placeRank } from './places'
import { readDrawing } from './reading'
import type { Reading, Shape } from './reading'
import type { Scaffold, ScaffoldTold } from './types'

/**
 * A STARTER REPOSITORY MADE FROM A DRAWING (docs/scaffold.md). ONE PURE FUNCTION, `scaffoldOf`: the same drawing
 * gives the same list of paths and texts by every door on any day. It reads no clock and runs nothing; it
 * invents nothing: a place the drawing does not answer says `TO_WRITE` and what belongs there. The page, the
 * server and the command line read this file and nothing deeper (the folder's writer also reads `mark.ts`).
 */

export { pathPart } from './pathPart'
export { pathsRefused } from './paths'
export { scaffoldSays } from './tree'
export type { Scaffold, ScaffoldFile, ScaffoldHome, ScaffoldTold } from './types'
export { TO_WRITE } from './words'

/** The shapes of a list by the page they share, in the order the list first names each page. */
function byPage(shapes: readonly Shape[]): Map<string, Shape[]> {
  const pages = new Map<string, Shape[]>()
  for (const shape of shapes) pages.set(shape.home, [...(pages.get(shape.home) ?? []), shape])
  return pages
}

/** Every file that holds shapes: each shape's own, the pages the groups share, then the diagrams inside. */
function shapeFiles(reading: Reading, noRun: boolean): Made[] {
  const asked = { reading, noRun }
  const [main, ...inside] = reading.diagrams
  const byPlace = <T>(rank: (one: T) => number, list: T[]): T[] => list.sort((a, b) => rank(a) - rank(b))
  const own = byPlace((shape) => placeRank(placeOf(shape.node)), reading.shapes.filter((shape) => shape.own !== null))
  const shared = byPlace(([, shapes]) => placeRank(placeOf(shapes[0].node)), [...byPage(main.shapes.filter((shape) => shape.own === null))])
  return [
    ...own.flatMap((shape) => ownFiles(asked, shape)),
    ...shared.map(([path, shapes]) => groupPage(asked, path, placeOf(shapes[0].node).title, shapes)),
    ...inside.map((diagram) => insidePage(asked, diagram)),
  ]
}

/** What a starter of one phase leaves out: the shapes that work in the whole drawing and are not there as of the phase. */
function asOfSays(document: ArchDocument, reading: Reading, phase: ID): AsOf {
  const phases = phasesOf(document)
  const ranks = ranksOf(phases)
  const at = ranks.get(phase) ?? 0
  const there = new Set(reading.shapes.map((shape) => `${shape.diagram.id ?? ''}\n${shape.node.id}`))
  const missing = readDrawing(document).shapes.filter((shape) => !there.has(`${shape.diagram.id ?? ''}\n${shape.node.id}`))
  const gone = (shape: Shape): boolean => (shape.node.until === undefined ? Infinity : (ranks.get(shape.node.until) ?? Infinity)) <= at
  return { phase: phases[at].name, later: missing.filter((shape) => !gone(shape)).map((shape) => shape.name), gone: missing.filter(gone).map((shape) => shape.name) }
}

/** What the drawing's own file carries as pasted: the AWS accounts its shapes stand for, and the files kept inside it. */
function wholeOf(document: ArchDocument): Scaffold['whole'] {
  const accounts = new Set<string>()
  for (const content of everyContent(document)) {
    for (const node of Object.values(content.nodes)) {
      for (const binding of bindingsOf(node)) if (binding.form === 'arn' && /^\d{12}$/.test(binding.account)) accounts.add(binding.account)
    }
  }
  return { accounts: accounts.size, files: Object.values(document.files ?? {}).filter((file) => file.data !== undefined).length }
}

/**
 * The starter of a drawing: the README, the mark, a place for every shape that works (each once), the diagrams
 * inside and `docs`. It never throws on a drawing; it throws on a list of its own that would leave a folder,
 * which is a fault of this code.
 */
export function scaffoldOf(document: ArchDocument, told: ScaffoldTold = {}): Scaffold {
  const phase = phasesOf(document).find((one) => one.id === told.phase)?.id
  const reading = readDrawing(docAsOf(document, phase ?? null))
  const noRun = notMeantToRun(reading.doc)
  const names = told.names ?? NAMES_WRITTEN
  const pages = [...shapeFiles(reading, noRun), ...docsFiles(document, { phase }, names.drawingFile)]
  const first = readme({ reading, files: pages, names, noRun, phases: phasesOf(document).length > 0, asOf: phase === undefined ? null : asOfSays(document, reading, phase) })
  const made = [first, ...pages].map(({ path, text, toWrite }) => ({ path, text, toWrite }))
  const files = [...made, { path: names.markFile, text: markText(markOf(reading.doc.name, made)), toWrite: 0 }]
  const refused = pathsRefused(files)
  if (refused !== null) throw new Error(refused)
  return {
    name: reading.doc.name,
    files,
    names,
    shapes: reading.shapes.length,
    toWrite: files.reduce((sum, file) => sum + file.toWrite, 0),
    homes: reading.shapes.map((shape) => ({ diagram: shape.diagram.id, node: shape.node.id, path: shape.home })),
    leftOut: reading.leftOut,
    whole: wholeOf(document),
    notMeantToRun: noRun,
  }
}

/**
 * Why no starter is made of a drawing, in the one sentence every door says: it has no shape, or its file, which a
 * starter holds whole, would be longer than a drawing file may be. Null for a drawing that a starter is made of.
 */
export function scaffoldRefused(document: ArchDocument): string | null {
  const doc = flattenToRoot(document)
  if (Object.keys(doc.nodes).length === 0) return `${doc.name} has no shapes: there is nothing to make a starter repository from.`
  const tooLong = writtenTooLong(document)
  return tooLong ? fileTooLong(tooLong, 'written') : null
}

/** A phase asked by its name or its id, alike at every door; a word that names none is refused with the names there are. */
export function phaseAsked(document: ArchDocument, word: string): { phase: ID } | { refused: string } {
  const phases = phasesOf(document)
  const asked = word.trim().toLowerCase()
  const found = phases.find((phase) => phase.id === word) ?? phases.find((phase) => phase.name.toLowerCase() === asked)
  if (found) return { phase: found.id }
  return { refused: phases.length === 0 ? `${show(word)} is no phase: this drawing has no phases.` : `${show(word)} is no phase of this drawing. Its phases are ${listWords(phases.map((phase) => quoted(phase.name)))}.` }
}
