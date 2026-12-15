import { create } from 'zustand'
import { newId } from '../../model/ids'
import type { LinkAddress } from '../../model/linkAddress'
import type { LinkedCard } from '../../remote/linked'
import { useDoc } from '../../store/docStore'
import { useDocTabs } from '../docTabs/store'

/**
 * WHAT THIS PAGE REMEMBERS OF THE KEPT COPIES IT MET, for as long as it lives.
 *
 * A copy of a linked diagram stands on the stage under an id that the page makes when it opens the copy. Tabs
 * and the list of recent diagrams go by a diagram's id, and the id a document brings is its writer's to choose:
 * with that one, a stranger's file could take the tab of a diagram a person trusts. So the page finds a copy's
 * tab again by the address it asked for, here, and never by what a document says of itself. A file opened by
 * hand is never noted here, whatever id it names.
 *
 * Everything here is learned at a person's own press on a shape (./kept.ts, ./download.ts). Reading it asks
 * nobody anything.
 */

/** A kept copy as the page met it. */
export interface MetCopy {
  /**
   * Its name: as the page's own reader read it where the page opened the copy, else as the server's card says it,
   * which the page cuts at 200 characters and shows only between its own quotation marks.
   */
  name: string
  /** When it was downloaded, as its card says, in milliseconds since 1970. */
  fetched: number
  /** Whether the person had it downloaded themselves, as this browser remembers it (./downloaded.ts). */
  own: boolean
  /** Whether the server that answered downloaded it since it started, whoever asked. Of a copy that is neither, that time is somebody else's word. */
  here: boolean
  /** Whether a changed diagram that a check found waits beside it, for the person to take. */
  changed: boolean
  /** Whether a second copy is kept beside it, for the person to change to: the copy from before the last update, or the updated one after a step back. */
  previous: boolean
  /**
   * When that second copy was downloaded, where the page's own step moved it out of the copy's place. Where the
   * page only met the copy, by going inside or by a check, it cannot tell which of the two stands in place.
   */
  other?: number
}

/** One of the two copies that the workspace keeps of an address once an update was taken: the updated one, or the one from before it. */
export type WhichCopy = 'updated' | 'previous'

/**
 * Which of the two kept copies the one downloaded at `fetched` is, by when the other was downloaded: an update
 * is downloaded later than the copy it replaces. Undefined where the other's time is not known, or is the same.
 */
export function whichCopy(fetched: number, other: number | undefined): WhichCopy | undefined {
  if (other === undefined || other === fetched) return undefined
  return fetched > other ? 'updated' : 'previous'
}

/** Which of the two kept copies stands in the copy's place, where the page knows it by its own step. */
export function inPlace(copy: MetCopy | undefined): WhichCopy | undefined {
  return copy && whichCopy(copy.fetched, copy.other)
}

/** A copy as the page met it, from its name and what its card says. */
export function metCopy(name: string, card: LinkedCard, own: boolean): MetCopy {
  return { name, fetched: card.fetched, own, here: card.fetchedHere, changed: card.changed, previous: card.previous }
}

/** By address: the kept copy that the page met last. */
export const useMetCopies = create<{ met: Readonly<Record<string, MetCopy>> }>()(() => ({ met: {} }))

/**
 * Notes the kept copy of an address as the page just met it. What the page's own step taught it of the second
 * kept copy holds for as long as the same copy stands in the copy's place.
 */
export function noteCopy(address: string, copy: MetCopy): void {
  useMetCopies.setState(({ met }) => {
    const before = met[address]
    const still = copy.other === undefined && before?.other !== undefined && before.fetched === copy.fetched
    return { met: { ...met, [address]: still ? { ...copy, other: before.other } : copy } }
  })
}

/** The page's own step moved the copy that was downloaded at `fetched` out of the copy's place: it is the second kept copy now. */
export function noteMovedOut(address: string, fetched: number | undefined): void {
  const copy = useMetCopies.getState().met[address]
  if (copy && fetched !== undefined && copy.fetched !== fetched) noteCopy(address, { ...copy, other: fetched })
}

/** The server no longer has what the page knew beside a copy: the changed diagram that waited, or the copy before the last update. */
export function noteGone(address: string, what: 'changed' | 'previous'): void {
  const copy = useMetCopies.getState().met[address]
  if (copy?.[what]) noteCopy(address, { ...copy, [what]: false })
}

/** The workspace keeps no copy of the address any more: the page forgets what it met of one. Which tab shows which copy stays as it is. */
export function forgetMet(address: string): void {
  useMetCopies.setState(({ met }) => ({ met: Object.fromEntries(Object.entries(met).filter(([of]) => of !== address)) }))
}

/** The id the page gave each copy it opened. A later download of the same address is another copy, with another id. */
const idOf = new Map<string, string>()

const copyKey = (address: string, fetched: number): string => `${fetched} ${address}`

/** The key of the tab that still shows the copy that the page opened for this address and that was downloaded at `fetched`; undefined where none does. */
function tabAt(address: string, fetched: number): string | undefined {
  const id = idOf.get(copyKey(address, fetched))
  if (id === undefined) return undefined
  const { strip, kept } = useDocTabs.getState()
  if (useDoc.getState().doc.id === id) return strip.front
  return strip.tabs.find((tab) => kept[tab.key]?.doc.id === id)?.key
}

/** The key of the tab that still shows the copy the page opened for this address and card; undefined where none does. */
export function tabOfCopy(address: string, card: LinkedCard): string | undefined {
  return tabAt(address, card.fetched)
}

/** Whether a tab still shows the second kept copy of an address, the one that a step back would bring, where the page's own step moved it out of the copy's place. */
export function secondCopyHasTab(address: string): boolean {
  const other = useMetCopies.getState().met[address]?.other
  return other !== undefined && tabAt(address, other) !== undefined
}

/** The address of each copy the page opened, by the id it gave that copy. */
const addressOf = new Map<string, LinkAddress>()

/** The id for a copy that is about to open in a tab of its own: made here, and remembered for its address. */
export function idForCopy(asked: LinkAddress, card: LinkedCard): string {
  const id = `linked.${newId('d')}`
  idOf.set(copyKey(asked.address, card.fetched), id)
  addressOf.set(id, asked)
  return id
}

/** The address of the kept copy that stands in front, where the page opened that drawing as one; undefined for any other drawing. */
export function copyInFront(): LinkAddress | undefined {
  return addressOf.get(useDoc.getState().doc.id)
}
