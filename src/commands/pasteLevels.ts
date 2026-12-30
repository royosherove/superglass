import { CLASSIC_THEME, isShapeTheme } from '../art'
import { landedIds } from '../files/carry'
import type { LandedIds } from '../files/carry'
import type { FileTable } from '../files/table'
import { lostArtwork, withoutArtwork } from '../model/copyLanding'
import { createDocument } from '../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import { explanationOf, orderedExplanation } from '../model/explanation'
import { newId } from '../model/ids'
import { diagramIn } from '../model/ownEntry'
import { copyMarks, copyShape, phasesOf } from '../model/phases'
import { shapePictureLanded } from '../model/pictureFill'
import { sameName } from '../model/shapeFilter'
import { restyleNode, shapeThemeOf } from '../model/themes'
import type { ArchDocument, EdgeItem, Explanation, ID, NodeItem, SubDiagram } from '../model/types'
import { serializeDocument } from '../model/validate'
import type { ClipboardFragment } from './fragment'

/*
 * The diagrams that the shapes of a paste open, on every level: which of them the drawing has already, and what
 * the others are where they land. An id names a diagram, a file and an explanation of one drawing alone.
 */

/** The shape themes of the drawing that a copy was made in and of the one it lands in. */
export interface Themes {
  from: string
  to: string
}

/** The themes of this paste. A copy that does not say its theme is taken to be in the classic one. */
export const themesOfPaste = (fragment: Pick<ClipboardFragment, 'theme'>, doc: ArchDocument): Themes => ({
  from: isShapeTheme(fragment.theme) ? fragment.theme : CLASSIC_THEME,
  to: shapeThemeOf(doc),
})

/**
 * A copied shape as the drawing it lands in draws it: in the shape theme of that drawing, with the ids that its
 * file and the picture it wears have there. One whose artwork or stored 3D model did not come along is drawn as its
 * concept is, or as a plain box.
 */
export function shapeLanded(shape: NodeItem, { from, to }: Themes, files: LandedIds): NodeItem {
  const copy: NodeItem = { ...restyleNode(shape, from, to) }
  const file = files.file(copy)
  if (file === undefined) delete copy.file
  else copy.file = file
  copy.style = shapePictureLanded(copy.style, files.picture)
  return lostArtwork(copy) ? withoutArtwork(copy, to) : copy
}

/**
 * A shape of a diagram that comes along as it stands in the drawing it lands in: `shapeLanded`, with what it says of
 * phases held to those of the drawing, as of a copy that is made with no phase in hand.
 */
export function insideLanded(shape: NodeItem, doc: ArchDocument, themes: Themes, files: LandedIds): NodeItem {
  const copy = shapeLanded(shape.later ? structuredClone(shape) : shape, themes, files)
  copyShape(doc, copy, null)
  return copy
}

/** A connector of a diagram that comes along, with what it says of phases held to those of the drawing. */
export function wireLanded(connector: EdgeItem, doc: ArchDocument): EdgeItem {
  if (!namesPhase(connector)) return connector
  const copy = { ...connector }
  copyMarks(doc, copy, null)
  return copy
}

type SaysPhases = Pick<NodeItem, 'phase' | 'until' | 'later'>

/** Whether a shape or a connector says anything of phases. */
export const namesPhase = (item: SaysPhases): boolean => item.phase !== undefined || item.until !== undefined || item.later !== undefined

/**
 * The fragment as it arrives in `doc`, as far as its phases go. An id of a phase says nothing in another drawing: a
 * phase is the same one where the drawing has one of its name, and what a copied item says of it is said of that one,
 * on every level. What it says of a phase that the drawing has not is left out, whatever has that id there. In the
 * drawing that it was copied from the ids stand, and so they do for a copy that does not say its phases.
 */
export function withArrivingPhases(fragment: ClipboardFragment, doc: ArchDocument): ClipboardFragment {
  if (fragment.phases === undefined || fragment.drawing === doc.id) return fragment
  const here = phasesOf(doc)
  const idOf = new Map(fragment.phases.map((phase) => [phase.id, here.find((one) => sameName(one.name, phase.name))?.id]))
  const said = <T extends SaysPhases>(item: T): T => {
    if (!namesPhase(item)) return item
    const { phase: _phase, until: _until, later: _later, ...plain } = item
    const [phase, until] = [item.phase, item.until].map((id) => (id === undefined ? undefined : idOf.get(id)))
    const later = item.later?.flatMap((entry) => {
      const from = idOf.get(entry.from)
      return from === undefined ? [] : [{ ...entry, from }]
    })
    return { ...plain, ...(phase !== undefined && { phase }), ...(until !== undefined && { until }), ...(later && later.length > 0 && { later }) } as T
  }
  const out: ClipboardFragment = { ...fragment, nodes: fragment.nodes.map(said), edges: fragment.edges.map(said) }
  if (fragment.diagrams) out.diagrams = eachOf(fragment.diagrams, (diagram) => diagramTurned(diagram, said, said))
  return out
}

/** Every item of a table, turned. */
const eachOf = <T>(items: Record<ID, T>, turn: (item: T) => T): Record<ID, T> => Object.fromEntries(Object.entries(items).map(([id, item]) => [id, turn(item)]))

/** The diagram with its shapes and its connectors turned. */
export const diagramTurned = (diagram: SubDiagram, shape: (node: NodeItem) => NodeItem, connector: (edge: EdgeItem) => EdgeItem): SubDiagram => ({
  ...diagram,
  nodes: eachOf(diagram.nodes, shape),
  edges: eachOf(diagram.edges, connector),
})

/** The item with another diagram inside, or with none. */
function opening(shape: NodeItem, diagram: ID | undefined): NodeItem {
  if (shape.explodesTo === diagram) return shape
  const { explodesTo: _opened, ...plain } = shape
  return diagram === undefined ? plain : { ...plain, explodesTo: diagram }
}

/** One of the two sides that are compared, the copy or the drawing: its diagrams, and what the ids in them name. */
interface Side {
  diagrams: Record<ID, SubDiagram> | undefined
  explanations: Pick<ArchDocument, 'explanations'>
  files: LandedIds
  themes: Themes
}

/**
 * The text of one diagram as this side has it, for a comparison: as a file writes it, with each file named by its
 * bytes and each explanation by its words. A shape opens what it says as far as this side has that diagram.
 */
function textOf(diagram: SubDiagram, side: Side, doc: ArchDocument, wordsOf: (shown: Explanation) => ID): string {
  const explained = <T extends NodeItem | EdgeItem>(item: T): T => {
    const shown = explanationOf(side.explanations, item.explainedBy)
    const { explainedBy: _id, ...plain } = item
    return (shown ? { ...plain, explainedBy: wordsOf(shown) } : plain) as T
  }
  const shape = (node: NodeItem): NodeItem => opening(explained(insideLanded(node, doc, side.themes, side.files)), diagramIn(side.diagrams, node.explodesTo)?.id)
  const connector = (edge: EdgeItem): EdgeItem => explained(wireLanded(edge, doc))
  return serializeDocument({ ...HOLDER, diagrams: { [diagram.id]: diagramTurned(diagram, shape, connector) } }, { compact: true })
}

/** The drawing that a diagram is written in to be compared: the same one for both sides. */
const HOLDER = createDocument('Compared')

/** The diagrams that these shapes open. */
const openedBy = (diagram: SubDiagram): ID[] => Object.values(diagram.nodes).flatMap((shape) => (shape.explodesTo === undefined ? [] : [shape.explodesTo]))

/**
 * The ids under which a copy brings the very diagram that the drawing has: its content is the same as it would
 * land, and so is that of every diagram further in. Files are the same by their bytes, explanations by their words.
 */
function sameInBoth(fragment: ClipboardFragment, doc: ArchDocument, here: Record<ID, SubDiagram>): Set<ID> {
  const carried = fragment.diagrams ?? {}
  const both = Object.keys(carried).filter((id) => diagramIn(here, id))
  if (both.length === 0) return new Set()
  const byBytes: FileTable = Object.fromEntries([fragment.files, doc.files].flatMap((table) => Object.values(table ?? {}).map((file) => [file.hash, file])))
  const themes = themesOfPaste(fragment, doc)
  const copy: Side = { diagrams: carried, explanations: fragment, files: landedIds(fragment.files, byBytes), themes }
  const drawing: Side = { diagrams: here, explanations: doc, files: landedIds(doc.files, byBytes), themes: { from: themes.to, to: themes.to } }
  // One number for each text of an explanation, and each explanation is written once: many shapes may show one long one.
  const numbers = new Map<string, ID>()
  const written = new Map<Explanation, ID>()
  const wordsOf = (shown: Explanation): ID => {
    let number = written.get(shown)
    if (number === undefined) {
      const text = JSON.stringify(orderedExplanation(shown).blocks)
      number = numbers.get(text) ?? `x${numbers.size}`
      numbers.set(text, number)
      written.set(shown, number)
    }
    return number
  }
  const same = new Set(both.filter((id) => textOf(carried[id], copy, doc, wordsOf) === textOf(here[id], drawing, doc, wordsOf)))
  // One that leads to a diagram that is not the same is not the same either, however far in that one is.
  const openers = new Map<ID, ID[]>()
  const differs: ID[] = []
  for (const id of Object.keys(carried)) {
    if (!same.has(id)) differs.push(id)
    for (const further of new Set(openedBy(carried[id]))) {
      const known = openers.get(further)
      if (known) known.push(id)
      else openers.set(further, [id])
    }
  }
  for (const id of differs) {
    for (const opener of openers.get(id) ?? []) if (same.delete(opener)) differs.push(opener)
  }
  return same
}

/**
 * The fragment as it arrives in `doc`, as far as its diagrams go: after it, an id that the drawing has too names the
 * very diagram that is there. In the drawing that it was copied from that is so already, whatever was changed there
 * since. In any other one a diagram is the same where its content is (`sameInBoth`); one whose id is taken by another
 * diagram arrives under a new id, and every shape that opens it is re-pointed, on every level. The same fragment back
 * where no id is taken by another diagram.
 */
export function withArrivingDiagrams(fragment: ClipboardFragment, doc: ArchDocument): ClipboardFragment {
  if (fragment.drawing === doc.id) return fragment
  const carried = Object.values(fragment.diagrams ?? {})
  const here = subDiagramsOf(flattenToRoot(doc))
  const named = new Set([...fragment.nodes.flatMap((shape) => shape.explodesTo ?? []), ...carried.flatMap(openedBy), ...carried.map((diagram) => diagram.id)])
  const taken = [...named].filter((id) => diagramIn(here, id))
  if (taken.length === 0) return fragment
  const same = sameInBoth(fragment, doc, here)
  const renamed = new Map(taken.filter((id) => !same.has(id)).map((id) => [id, newId('g')]))
  if (renamed.size === 0) return fragment
  const arrived = (shape: NodeItem): NodeItem => opening(shape, renamed.get(shape.explodesTo ?? '') ?? shape.explodesTo)
  const out: ClipboardFragment = { ...fragment, nodes: fragment.nodes.map(arrived) }
  if (fragment.diagrams) {
    out.diagrams = Object.fromEntries(
      carried.map((diagram) => {
        const id = renamed.get(diagram.id) ?? diagram.id
        return [id, { ...diagramTurned(diagram, arrived, (edge) => edge), id }]
      }),
    )
  }
  return out
}
