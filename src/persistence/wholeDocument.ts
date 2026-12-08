import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument } from '../model/types'

/**
 * The document as a whole, whichever of its diagrams is open on the stage.
 *
 * While the diagram inside a shape is open, the document in the store is arranged around that diagram: its
 * content sits on top and the main diagram waits on a trail (see `ArchDocument`). Opening and closing a diagram
 * therefore puts a different document object in the store without changing anything a file would hold. What is
 * kept, compared and counted here is always the whole document, in the form it is saved in.
 */

/** The document with its main diagram on top: the form it is saved in. */
export function mainDiagramOnTop(doc: ArchDocument): ArchDocument {
  try {
    return flattenToRoot(doc)
  } catch {
    // The way back to the main diagram is damaged (a bug somewhere else). Nothing here may fail over it: the
    // document is taken as it stands, as `serializeDocument` takes it.
    return doc
  }
}

type Parts = Record<string, unknown>

/** Which diagram is open: not part of what a document holds. */
const NAVIGATION: ReadonlySet<string> = new Set(['openDiagramId', 'trail'])
/** Compared entry by entry instead: closing a diagram wraps the same content in new objects. */
const DIAGRAMS: ReadonlySet<string> = new Set(['diagrams'])
const NOTHING: ReadonlySet<string> = new Set()

/** True when every part of the two objects is the very same value, leaving the given parts aside. */
function sameParts(a: Parts, b: Parts, aside: ReadonlySet<string>): boolean {
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!aside.has(key) && !NAVIGATION.has(key) && a[key] !== b[key]) return false
  }
  return true
}

function sameWhole(x: ArchDocument, y: ArchDocument): boolean {
  if (x === y) return true
  if (!sameParts(x as unknown as Parts, y as unknown as Parts, DIAGRAMS)) return false

  const inX = subDiagramsOf(x)
  const inY = subDiagramsOf(y)
  if (inX === inY) return true
  const ids = Object.keys(inX)
  const others = Object.keys(inY)
  if (ids.length !== others.length) return false
  // In order: the order of the diagrams is the order they are written in.
  return ids.every((id, i) => {
    if (id !== others[i]) return false
    return inX[id] === inY[id] || sameParts(inX[id] as unknown as Parts, inY[id] as unknown as Parts, NOTHING)
  })
}

/**
 * True when the two documents hold the same thing, so that saving one or the other writes the same file. They
 * differ at most in which diagram is open on the stage.
 *
 * Nothing is read: documents are never changed in place, so content is the same exactly when it is made of the
 * same objects. This costs next to nothing, which matters because it is asked after every change to the store.
 */
export function sameContent(a: ArchDocument, b: ArchDocument): boolean {
  if (a === b) return true
  try {
    return sameWhole(mainDiagramOnTop(a), mainDiagramOnTop(b))
  } catch {
    // A document too damaged to compare is not known to be the same as anything.
    return false
  }
}

function isEmpty(shapes: unknown): boolean {
  return typeof shapes !== 'object' || shapes === null || Object.keys(shapes).length === 0
}

/** True when there is not one shape in the document: not in the diagram on the stage, nor in any other. */
export function hasNoShapes(doc: ArchDocument): boolean {
  const whole = mainDiagramOnTop(doc)
  return isEmpty(whole.nodes) && Object.values(subDiagramsOf(whole)).every((diagram) => isEmpty(diagram?.nodes))
}
