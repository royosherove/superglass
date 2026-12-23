import { create } from 'zustand'
import type { ID } from '../../model/types'
import { browserKey, savedSwitch, saveSwitch } from '../../store/browserMemory'

/**
 * What the page remembers of the offers beside a new shape, and nothing else does: the shapes a person put in
 * this session, the menu that is open, what the app last said of an item a press made, and whether offers come
 * by themselves at all. THE OFFERS ARE THE PAGE'S, NEVER THE DRAWING'S: no document, Undo
 * step, saved file, run or export, and nothing a program or an agent reads, holds any of this.
 */

/** Where this browser keeps whether offers come by themselves: the person's choice, on where nothing is kept. */
const KEY = browserKey('offers')

/** The open menu of what goes with a shape. */
export interface OffersMenuAt {
  nodeId: ID
  /** Where it opens, in pixels of the window. */
  at: { x: number; y: number }
  /** True where a key opened it: its first usable row is lit, as a menu opened by keys is. */
  byKey: boolean
  /** The row whose list alone is shown (the offer "Trigger" opens its list); null for every row. */
  listOf: string | null
  /** True where the offer "More…" opened it beside the offers: that list ends with the row that turns them off. */
  besideOffers?: boolean
}

/** The item a press made last and the shape it was made for, with the app's message about it. */
export interface MadeSaid {
  nodeId: ID
  hostId: ID
  message: string
}

interface OffersState {
  /** The shapes a person put in this session, by id: for those the offers come by themselves. */
  put: ReadonlySet<ID>
  menu: OffersMenuAt | null
  said: MadeSaid | null
  /** Whether offers come by themselves beside a new shape. The list of what goes with a shape opens either way. */
  on: boolean
}

export const useOffers = create<OffersState>(() => ({ put: new Set(), menu: null, said: null, on: savedSwitch(KEY, true) }))

/** Turns the offers beside a new shape on or off, for this browser. */
export function setOffersOn(on: boolean): void {
  useOffers.setState({ on })
  // In a browser that keeps nothing the choice holds until the page is closed.
  saveSwitch(KEY, on)
}

/** Notes the item a press has just made and what the app says of it: that message keeps clear of the two shapes (./MadeRoom.tsx). */
export function noteSaid(said: MadeSaid): void {
  useOffers.setState({ said })
}

/** Notes that a person put the shape in this session. */
export function notePut(id: ID): void {
  const { put } = useOffers.getState()
  if (!put.has(id)) useOffers.setState({ put: new Set([...put, id]) })
}

export function openOffersMenu(menu: OffersMenuAt): void {
  useOffers.setState({ menu })
}

export function closeOffersMenu(): void {
  if (useOffers.getState().menu) useOffers.setState({ menu: null })
}
