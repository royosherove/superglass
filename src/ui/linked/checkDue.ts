import { pageHealth } from '../../remote/health'
import { mayAskServer } from '../agent/agent'
import { isChecking } from './asking'
import { learnFolder, yesSince } from './standingYes'

/**
 * WHEN THE APP CHECKS A LINKED DIAGRAM FOR CHANGES BY ITSELF: one question, asked behind a kept copy that a
 * person's own press just opened (`checkBehind` of ./check.ts), and answered from the yes that this browser
 * keeps for the address (./standingYes.ts).
 */

/** The least time from the yes to the first check that the app makes by itself, and from any check of an address to the next such one. */
export const DAY_MS = 24 * 60 * 60 * 1000

// A row of a menu says whether the yes stands before anything could wait for the server. So the workspace's
// folder is read as the page starts, from the one answer that the page's server gives to every part that asks then.
if (mayAskServer()) void learnFolder()

/**
 * Whether a day has gone by since the moment that is kept for an address; never where none is kept.
 *
 * A check writes the moment it is sent, so a kept moment lies ahead of the clock only where the clock was set
 * back or something else wrote it. One that lies more than a day ahead is due too: the check then writes its
 * own moment in its place, and a day counts from there again.
 */
function dayHasGone(since: number | undefined, now: number): boolean {
  return since !== undefined && (now - since >= DAY_MS || since - now > DAY_MS)
}

/**
 * Whether the app may now ask, by itself, if the diagram at this address has changed: its own server serves the
 * page, no check of the address is asking, the yes stands in this workspace folder, and a day has gone by since
 * it was given and since the last check of the address was sent.
 *
 * Before it says yes, the server says once more who it is: one request, or the one that is on its way. The
 * yes is then read in the folder that a Superglass server names in that answer, and no check is due where none
 * answers or the answer names no folder. Where no check is due by what the page knew, nothing is asked.
 */
export async function checkIsDue(address: string, now: number): Promise<boolean> {
  if (!mayAskServer() || isChecking(address)) return false
  if (!dayHasGone(await yesSince(address), now)) return false
  const served = await pageHealth(true)
  return served.answer === 'there' && served.folder !== null && dayHasGone(await yesSince(address), now)
}
