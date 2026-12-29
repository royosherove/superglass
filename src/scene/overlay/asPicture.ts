import { addAfterEffect } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { addImageFromFile } from '../../commands/images'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { usePartOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { screenBounds, selectionWorldPoints } from '../../ui/inspector/anchor'
import { stageOnPage, worldToScreen } from '../bridge'

/**
 * The way out for an SVG that lost something on its way to a shape (a gradient that became one colour, text that
 * was left out): the same file put there as the flat picture Alt gives, in the shape's place. The offer is made
 * for the shape the last such file became, and stands for as long as that shape is the one selected.
 */

interface Offer {
  /** The SVG as it came. */
  file: Blob
  /** The shape it became. */
  shape: ID
}

const useOffer = create<{ offer: Offer | null }>(() => ({ offer: null }))

export function offerAsPicture(offer: Offer): void {
  useOffer.setState({ offer })
}

function stands(offer: Offer | null, selected: readonly ID[], there: boolean): offer is Offer {
  return offer !== null && there && selected.length === 1 && selected[0] === offer.shape
}

/** The offer that can be taken now, or null: its shape is still in the diagram and is the one selected. */
export function standingOffer(): Offer | null {
  const { offer } = useOffer.getState()
  return stands(offer, useUI.getState().selection.nodeIds, offer !== null && offer.shape in useDoc.getState().doc.nodes) ? offer : null
}

/** The name that the stage draws of the shape the standing offer is for, for the plate that makes it; null while no offer stands. */
export function useOfferedShape(): string | null {
  const offer = useOffer((s) => s.offer)
  const selected = useUI((s) => s.selection.nodeIds)
  const label = usePartOnStage((drawn) => (offer ? drawn.nodes[offer.shape]?.label : undefined))
  return stands(offer, selected, label !== undefined) ? label || 'This shape' : null
}

/** How near the top of the stage an offer's shape may stand, in pixels of the page, before the plate at the top lies on it. */
const NEAR_TOP = 90

/** Whether a shape stands that near the top of the stage, as it is drawn now. */
function nearStageTop(shape: ID): boolean {
  const stage = stageOnPage()
  const box = screenBounds(selectionWorldPoints(useDoc.getState().doc, [shape], [], new Map()), worldToScreen)
  return stage !== null && box !== null && box.top - stage.toPage(0, 0).y < NEAR_TOP
}

/**
 * Where the plate of the offer stands: at the top of the stage, and above the stage's bottom bars for as long as
 * its shape is so near the top that the plate would lie on it. Asked again after every frame the stage draws: the
 * view moves under the shape, and the shape is moved.
 */
export function useOfferPlace(): 'top' | 'bottom' {
  const shape = useOffer((s) => s.offer?.shape)
  const [low, setLow] = useState(false)
  useEffect(() => {
    if (shape === undefined) return
    const look = (): void => setLow(nearStageTop(shape))
    look()
    return addAfterEffect(look)
  }, [shape])
  return low ? 'bottom' : 'top'
}

/**
 * Takes the offer: the file is added as a flat picture where its shape stands, and the shape goes, in one undo
 * step. The picture is kept light (twice its shape's size): it stands in for a drawing of a few hundred bytes.
 * A picture that cannot be read leaves the shape as it is (the reading says why).
 */
export async function addAsPictureInstead(): Promise<void> {
  const offer = standingOffer()
  if (!offer) return
  const { position } = useDoc.getState().doc.nodes[offer.shape]
  useOffer.setState({ offer: null })
  useDoc.getState().begin()
  try {
    const picture = await addImageFromFile(offer.file, position, true)
    if (picture) {
      useDoc.getState().removeNodes([offer.shape])
      useUI.getState().select({ nodeIds: [picture] })
    }
    useDoc.getState().commit()
  } catch (err) {
    useDoc.getState().cancel()
    throw err
  }
}
