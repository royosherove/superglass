import { create } from 'zustand'
import type { ID } from '../../model/types'
import { useOpenCard } from '../whatIs/open'
import type { WhatIsItem } from '../whatIs/when'

/**
 * THE WAY BACK along the hops a person made from card to card (./hop.ts): the shapes that were left, the first
 * hop's first. It is the tab's own, in no file. It belongs to ONE opening of the open card, the one a hop
 * arrived at: when that card closes, or a card is opened by another door ("More", "What is this shape?"), it
 * leads nowhere, so nothing has to empty it. What the camera still owes that opening is kept with it (`owed`).
 */
interface Trail {
  /** The opening of the open card that the hops arrived at; null before the first hop. */
  card: WhatIsItem | null
  /** The shapes that were left on the way there. */
  left: readonly ID[]
  /** The shape of that card, while the camera owes it a place beside the card (`arrivedBy`); null where it owes none, and once it was asked for. */
  owed: ID | null
}

const useTrail = create<Trail>(() => ({ card: null, left: [], owed: null }))

/** The key that goes back along the hops, heard in the open card alone. Not Backspace: outside the card that is the app's "Delete", and a card that taught it would cost a shape one Esc later. */
export const BACK_KEY = 'Shift+Enter'

const NOWHERE: readonly ID[] = []

/** The shapes left on the way to the card that is `open`; none for a card that no hop arrived at. */
const leadsTo = (trail: Trail, open: WhatIsItem | null): readonly ID[] => (open !== null && trail.card === open ? trail.left : NOWHERE)

/** The shapes left on the way to the card that is open now. */
export const trailNow = (): readonly ID[] => leadsTo(useTrail.getState(), useOpenCard.getState().item)

/** The same, for a part of the page that is drawn anew when it changes. */
export function useTrailNow(): readonly ID[] {
  const open = useOpenCard((card) => card.item)
  return useTrail((trail) => leadsTo(trail, open))
}

/** The opening of the open card, where a hop arrived at it; null for a card that another door opened, and with none open. */
export function useArrival(): WhatIsItem | null {
  const open = useOpenCard((card) => card.item)
  return useTrail((trail) => (open !== null && trail.card === open ? open : null))
}

/**
 * The card that is open now was arrived at by a hop: these shapes were `left` on the way. `owed`: its shape,
 * where the camera owes it a place beside that card once the card stands; null where it owes none.
 */
export const arrivedBy = (left: readonly ID[], owed: ID | null): void => useTrail.setState({ card: useOpenCard.getState().item, left, owed })

/** The shape the camera owes a place beside the card that is open now, handed out ONCE a hop: after that it owes none. Null where it owes none. */
export function takeOwed(): ID | null {
  const { card, owed } = useTrail.getState()
  if (owed !== null) useTrail.setState({ owed: null })
  return card !== null && card === useOpenCard.getState().item ? owed : null
}

/**
 * Where "Back" leads from a trail: the shape left last that is still `there` (in the drawing and on the stage:
 * one that is gone or not shown is passed over), and the trail that is left once a person is back on it. Null
 * where no shape of the trail is there.
 */
export function wayBack(left: readonly ID[], there: (id: ID) => boolean): { to: ID; left: readonly ID[] } | null {
  const at = left.findLastIndex(there)
  return at < 0 ? null : { to: left[at], left: left.slice(0, at) }
}
