import { packsAreMarked } from '../../extend/packs/marked'
import { listedFolders } from './packsListed'

/** Whether a look is on its way: no second one begins beside it. */
let looking = false

/** The least time from the beginning of one look to the beginning of the next, in ms: a window that comes forward many times in a second asks its server once. */
const LOOKS_APART = 1_000

/** When the last look began, by the page's clock; null before the first. */
let began: number | null = null

/** Whether the look before began long enough before `now`. A clock that was set back since holds no look back. */
const longEnoughSince = (now: number): boolean => began === null || now < began || now - began >= LOOKS_APART

/**
 * One look: the workspace's packs are asked for and their shapes laid, and the packs that are new since the list
 * before are shown on a card. Nothing while another look is on its way, and nothing within `LOOKS_APART` of the
 * beginning of the look before: that coming forward is dropped, not kept, and the next one asks. A list that did
 * not come, a script that did not load and a list that could not be laid say nothing: the app goes on with the
 * packs' shapes as they were, and the next look asks again.
 */
function look(): void {
  const now = Date.now()
  if (looking || !longEnoughSince(now)) return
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
    })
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
