import { create } from 'zustand'
import { nameInMarksWhole } from '../../api/labelSaid'
import { toast } from '../../commands/context'
import { newId } from '../../model/ids'
import { readItem, storageIsThere, writeItem } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ownShapeOf, sameBody } from './bodies'
import type { OwnShape } from './bodies'
import { keep, KEPT_KEY, MY_SHAPES, readKept, writeKept } from './kept'
import type { KeptShape } from './kept'
import { withFront } from './modelFront'

/** The browser's side of "Kept" (`kept.ts`): the list as the page holds it, read once and written at every change. */

export const useKept = create<{ kept: KeptShape[] }>(() => ({ kept: readKept(readItem(KEPT_KEY)) }))

function hold(kept: KeptShape[]): void {
  useKept.setState({ kept })
  // Said where a write was refused. A browser that keeps nothing for this page is told nothing: the list lives as
  // long as the page does.
  if (writeItem(KEPT_KEY, writeKept(kept)) !== 'ok' && storageIsThere()) {
    toast('This browser has no room left to keep my shapes: they are kept until this page is closed.', 'error')
  }
}

/**
 * What there is to say of a keeping or a taking out. Whoever asked says it where it is clear of what it speaks
 * of: a command as a toast, the list in a line of its own (a toast would lie over the list's title).
 */
export interface Said {
  words: string
  tone?: 'success' | 'error'
}

/**
 * Keeps a shape, and answers that it is kept or why it cannot be. A 3D model is kept with the small picture of
 * its front where the stage has one, and without it where the list has no room for the picture too.
 */
export function keepShape(shape: OwnShape): Said {
  const { kept } = useKept.getState()
  const id = newId('k')
  const pictured = withFront(shape)
  const first = keep(kept, pictured, id)
  const answer = first.ok || pictured === shape ? first : keep(kept, shape, id)
  if (!answer.ok) return { words: answer.refusal, tone: 'error' }
  hold(answer.kept)
  return { words: `${nameInMarksWhole(shape.name)} is kept in my shapes, in this browser. Insert › ${MY_SHAPES} places it in any diagram.`, tone: 'success' }
}

/** Takes the kept shape that has this body out of the list, and answers that it did. */
export function removeKept(shape: OwnShape): Said {
  hold(useKept.getState().kept.filter((one) => !sameBody(one, shape)))
  return { words: `${nameInMarksWhole(shape.name)} was taken out of my shapes.` }
}

/** The one selected shape as a shape of its owner's own, or null: nothing or more is selected, or the catalogue draws it. */
export function selectedOwnShape(): OwnShape | null {
  const { nodeIds, edgeIds } = useUI.getState().selection
  const { doc } = useDoc.getState()
  const node = nodeIds.length === 1 && edgeIds.length === 0 ? doc.nodes[nodeIds[0]] : undefined
  return node ? ownShapeOf(node, doc.files) : null
}
