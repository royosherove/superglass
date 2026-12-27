import { useId, useState } from 'react'
import type { NodeItem } from '../../model/types'
import { ZONE_STRENGTHS_SET } from '../../model/zoneStrengths'
import type { ZoneStrengthSet } from '../../model/zoneStrengths'
import { foldLeft, noteFold } from './folds'

/** The name that the fold is remembered under for the session (./folds.ts). */
const FOLD = 'zone-strengths'

/** The word that says how strong the floor of a zone is. */
const FLOOR_WORD = 'fillOpacity' satisfies ZoneStrengthSet

/** A zone whose style says one of the words that the rows set. */
export const saysStrength = (zone: NodeItem): boolean => ZONE_STRENGTHS_SET.some(({ word }) => word in zone.style)

/** The fold of the strengths over the selected zones: whether its rows stand, the id that they bear, the press that opens it or folds it away, and the id of its button. */
export interface ZoneStrengthsFold {
  open: boolean
  rowsId: string
  press: () => void
  buttonId: string
  /** Every one of the zones says how strong its floor is: the row "Opacity" moves no floor of them. */
  floorSaid: boolean
}

/**
 * THE FOLD UNDER THE ROW "Opacity", there only while every selected shape is a zone. It stands open by itself
 * where one of the zones says a word, of its floor, its frame or its title, so that a state is shown. A press opens it and that is kept for the
 * session, as every fold of the panel; a press folds it away, over zones that say a word too, and there it stays
 * folded until other shapes are selected. Opened by itself, it folds away when the last word is taken off.
 */
export function useZoneStrengthsFold(nodes: readonly NodeItem[]): ZoneStrengthsFold | undefined {
  const rowsId = useId()
  const buttonId = useId()
  const [opened, setOpened] = useState(() => foldLeft(FOLD) === true)
  const [foldedOver, setFoldedOver] = useState<string>()
  if (nodes.length === 0 || nodes.some((node) => node.kind !== 'zone')) return undefined
  const these = JSON.stringify(nodes.map((node) => node.id))
  const open = opened || (nodes.some(saysStrength) && foldedOver !== these)
  const press = () => {
    noteFold(FOLD, !open)
    setOpened(!open)
    setFoldedOver(open ? these : undefined)
  }
  return { open, rowsId, press, buttonId, floorSaid: nodes.every((zone) => FLOOR_WORD in zone.style) }
}
