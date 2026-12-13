import { packsAreMarked } from '../../extend/packs/marked'
import { listedFolders } from './packsListed'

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
  if (document.visibilityState === 'visible') lookWhen(false)
}

/**
 * One look: the workspace's packs are asked for and their shapes laid, and the packs that are new since the list
 * before are shown on a card. Nothing while another look is on its way. Within `LOOKS_APART` of the beginning of
 * the look before nothing is asked either, and one look is owed: it begins by itself when that time ends, once for
 * all the comings forward of that time. A list that did not come, a script that did not load and a list that
 * could not be laid say nothing: the app goes on with the packs' shapes as they were, and the next look asks again.
 * A look that is asked for `atOnce` waits for no clock: it begins now, or follows the look that is on its way, so
 * that a list which was asked for earlier is never the last word.
 */
function lookWhen(atOnce: boolean): void {
  const now = Date.now()
  if (looking) {
    follows ||= atOnce
    return
  }
  const wait = atOnce ? 0 : waitsStill(now)
  if (wait > 0) {
    owed ??= setTimeout(lookAsOwed, wait)
    return
  }
  if (owed !== null) clearTimeout(owed)
  owed = null
  looking = true
  began = now
  void Promise.all([import('../../extend/packs/client'), import('./copiedShapes'), import('../packs/raise')])
    .then(async ([client, shapes, card]) => {
      const list = await client.askPacks()
      if (!list) return
      // The list before is the one that was laid last, whoever asked for it: a pack that "My shapes…" met first is not new.
      const before = listedFolders()
      await shapes.layCopiedShapes(list)
      card.raiseForNewPacks(before, list.packs)
    })
    .catch(() => undefined)
    .finally(() => {
      looking = false
      if (!follows) return
      follows = false
      lookWhen(true)
    })
}

/** A look as the window's coming forward asks for it. */
const look = (): void => lookWhen(false)

/**
 * A look for the moment after the app itself installed a pack: the packs are asked for now and the card is raised
 * for the new ones, before any other list is laid. Only where a server that reads packs handed the page out.
 */
export function lookAtOnce(): void {
  if (packsAreMarked()) lookWhen(true)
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
  look()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') look()
  })
  window.addEventListener('focus', look)
}
