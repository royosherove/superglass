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
 * Whether the app may now ask, by itself, if the diagram at this address has changed: its own server serves the
 * page, no check of the address is asking, the yes stands in this workspace folder, and a day has gone by since
 * it was given and since the last check of the address was sent.
 *
 * A check writes the moment it is sent, so a kept moment lies ahead of the clock only where the clock was set
 * back or something else wrote it. One that lies more than a day ahead is due too: the check then writes its
 * own moment in its place, and a day counts from there again.
 */
export async function checkIsDue(address: string, now: number): Promise<boolean> {
  if (!mayAskServer() || isChecking(address)) return false
  const since = await yesSince(address)
  return since !== undefined && (now - since >= DAY_MS || since - now > DAY_MS)
}
