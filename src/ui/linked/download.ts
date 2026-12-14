import { readLinkAddress } from '../../model/linkAddress'
import type { LinkAddress } from '../../model/linkAddress'
import { askLinked } from '../../remote/linked'
import type { LinkedRefusal } from '../../remote/linked'
import { whyNoTab } from '../docTabs/linked'
import { noteOwnDownload } from './downloaded'
import { showCopy } from './onStage'
import { setYes } from './standingYes'
import { QUESTION, refusalSays } from './words'

/**
 * The download a person said yes to: the server fetches the one file and keeps a copy of it in the workspace,
 * and the copy comes onto the stage as every kept copy does (./onStage.ts).
 */

/** What came of a download: the copy is on the stage, or one sentence that says what became of it, and the address a host sent on to. */
export type Outcome = { opened: true } | { says: string; to?: LinkAddress }

/**
 * The place a host sent on to, as an address a person may be asked about: read again by the page's own reader,
 * and never the address that was just asked.
 */
function sentOnTo(to: string | undefined, asked: LinkAddress): LinkAddress | undefined {
  const place = to === undefined ? undefined : readLinkAddress(to)
  return place === undefined || 'refused' in place || place.address !== to || to === asked.address ? undefined : place
}

function refused(refusal: LinkedRefusal, asked: LinkAddress): Outcome {
  const to = refusal.why === 'sends-on' ? sentOnTo(refusal.to, asked) : undefined
  return to === undefined ? { says: refusalSays(refusal) } : { says: refusalSays(refusal), to }
}

/**
 * Downloads the diagram at the address a person said yes to and opens the copy that the server kept. Never
 * rejects. Null where the person stopped it through `signal`.
 */
export async function downloadCopy(asked: LinkAddress, signal: AbortSignal): Promise<Outcome | null> {
  // No tab can be made: the tabs' own sentence, and nothing is downloaded that could not open.
  const full = whyNoTab()
  if (full !== undefined) return { says: full }
  const answer = await askLinked('fetch', asked.address, signal)
  if (answer === null) return null
  if (!('document' in answer)) return refused(answer, asked)
  // The yes made a download only where the server downloaded for this very request and knows the copy as its
  // own. A copy that it found in its folder was asked of no host: no yes is remembered for that one. The
  // question said that the app checks this address by itself from now on: that yes stands with the download.
  if (answer.downloaded && answer.card.fetchedHere) {
    await noteOwnDownload(asked.address, answer.card)
    await setYes(asked.address, true, Date.now())
  }
  const shown = await showCopy(asked, answer)
  if ('says' in shown) return shown
  // The copy is kept whether or not it opened: a hand that grew busy meanwhile is told where its download went.
  return shown.opened ? { opened: true } : { says: QUESTION.keptUnopened }
}
