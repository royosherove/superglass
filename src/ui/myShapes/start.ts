import type { PackList } from '../../extend/packs/client'
import { packsAreMarked } from '../../extend/packs/marked'
import { listedFolders } from './packsListed'

/** Whether the row of a pack ever said an icon set: from then on every list is handed to the taker of the sets, which gives back what a list no longer names. */
let setsMet = false

/**
 * Brings the icon sets of packs in line with a list (./setsOfPacks.ts). The taker is loaded with the first pack
 * whose row says a set, so that a workspace without one loads no check of a set. A taker that did not load, and
 * a laying that could not be made, say nothing: the sets stay as they were, and the next look asks again.
 */
async function laySets(list: PackList): Promise<void> {
  setsMet ||= list.packs.some((pack) => pack.iconSet !== undefined)
  if (!setsMet) return
  try {
    await (await import('./setsOfPacks')).laySetsOfPacks(list)
  } catch {
    // Said above: nothing.
  }
}

/** Settles when the first look of this page is over, however it ended; null where no look was begun. */
let firstLook: Promise<void> | null = null

/**
 * Settles when the page's first look at the packs is over: what they bring is laid, or the look failed. Settled
 * where the page looks at no packs. Until then the icon set of a pack may still be on its way.
 */
export function packsFirstLooked(): Promise<void> {
  return firstLook ?? Promise.resolve()
}

/** Whether a look is on its way: no second one begins beside it. */
let looking = false

/** The least time from the beginning of one look to the beginning of the next, in ms: a window that comes forward many times in a second asks its server once. */
const LOOKS_APART = 1_000

/** When the last look began, by the page's clock; null before the first. */
let began: number | null = null

/** How long a look that is asked for at `now` still waits for the look before, in ms: 0 where it may begin. A clock that was set back since holds no look back. */
const waitsStill = (now: number): number => (began === null || now < began ? 0 : Math.max(0, began + LOOKS_APART - now))

/** A look was asked for at once while one was on its way: it begins the moment that one has ended, whatever the clock says. */
let follows = false

/** The timer of the one look that is owed, where one is. */
let owed: ReturnType<typeof setTimeout> | null = null

/** The look that is owed, when its wait has ended: only where the page is seen then. Nothing stays owed. */
function lookAsOwed(): void {
  owed = null
  if (document.visibilityState === 'visible') void lookWhen(false)
}

/**
 * One look: the workspace's packs are asked for, their shapes and their icon sets laid, and the packs that are new
 * since the list before are shown on a card as soon as their shapes are laid: the card waits for no icon set.
 * Settles when the look is over. Nothing while another look is on its way. Within `LOOKS_APART` of the beginning of
 * the look before nothing is asked either, and one look is owed: it begins by itself when that time ends, once for
 * all the comings forward of that time. A list that did not come, a script that did not load and a list that
 * could not be laid say nothing: the app goes on with the packs' shapes as they were, and the next look asks again.
 * A look that is asked for `atOnce` waits for no clock: it begins now, or follows the look that is on its way, so
 * that a list which was asked for earlier is never the last word.
 */
function lookWhen(atOnce: boolean): Promise<void> {
  const now = Date.now()
  if (looking) {
    follows ||= atOnce
    return Promise.resolve()
  }
  const wait = atOnce ? 0 : waitsStill(now)
  if (wait > 0) {
    owed ??= setTimeout(lookAsOwed, wait)
    return Promise.resolve()
  }
  if (owed !== null) clearTimeout(owed)
  owed = null
  looking = true
  began = now
  return Promise.all([import('../../extend/packs/client'), import('./copiedShapes'), import('../packs/raise')])
    .then(async ([client, shapes, card]) => {
      const list = await client.askPacks()
      if (!list) return
      // The list before is the one that was laid last, whoever asked for it: a pack that "My shapes…" met first is not new.
      const before = listedFolders()
      const sets = laySets(list)
      try {
        await shapes.layCopiedShapes(list)
        card.raiseForNewPacks(before, list.packs)
      } finally {
        // The look is over only when the sets are laid too, however the shapes ended: until then a set may be on its way.
        await sets
      }
    })
    .catch(() => undefined)
    .finally(() => {
      looking = false
      if (!follows) return
      follows = false
      void lookWhen(true)
    })
}

/** A look as the window's coming forward asks for it. */
const look = (): void => void lookWhen(false)

/**
 * A look for the moment after the app itself installed a pack: the packs are asked for now and the card is raised
 * for the new ones, before any other list is laid. Only where a server that reads packs handed the page out.
 */
export function lookAtOnce(): void {
  if (packsAreMarked()) void lookWhen(true)
}

/**
 * Reads the workspace's packs when the app starts and lays their shapes, and again whenever the window of the
 * app comes forward: when the page is seen again, and when the window takes the keyboard again, which is all
 * that a terminal beside the browser raises. So a pack that was installed or copied in meanwhile is there with
 * no reload. Only where a server that reads packs handed the page out: where none did (the app served as plain
 * files) nothing is asked, nothing is heard and nothing is loaded.
 */
export function layCopiedPacksAtStart(): void {
  if (!packsAreMarked()) return
  firstLook = lookWhen(false)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') look()
  })
  window.addEventListener('focus', look)
}
