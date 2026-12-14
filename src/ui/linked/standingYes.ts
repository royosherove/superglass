import type { LinkAddress } from '../../model/linkAddress'
import { notify } from '../../persistence/notify'
import { workspaceFolder } from '../../remote/workspaceFolder'
import { browserKey } from '../../store/browserMemory'
import { remembered, rememberFor } from './downloaded'
import { ITSELF_SAYS, refusalSays } from './words'

/**
 * FOR WHICH LINKED DIAGRAMS THE APP CHECKS FOR CHANGES BY ITSELF, as this browser remembers it.
 *
 * A person may say yes to this for a linked diagram: when they go inside its shape themselves, the app asks the
 * diagram's host whether it has changed, once a day at the most. That yes is the person's own, so this browser
 * keeps it and nothing else does: no drawing, no file of the workspace and no request carries it. It is kept by
 * workspace folder and address as one moment: when the yes was given, or when a check of the address was last
 * sent. What the browser remembers of a download (./downloaded.ts) is no such yes. A person gives it and takes
 * it back by one command, which a row of the shape's own menu runs too (`switchYes`). When a check is due by it
 * is answered in ./checkDue.ts.
 *
 * The browser is read at each call, so a second window follows without listening. Where no server names a
 * workspace folder nothing is kept, and nothing is checked.
 */

const KEY = browserKey('linked.checks.v1')

/** The workspace's folder as the server last named it here: with it a menu's row says at once whether the yes stands. */
let folder: string | null = null

/** Asks the server for the workspace's folder and keeps the answer for `yesStands`. Null where no server names one. Never rejects. */
export async function learnFolder(): Promise<string | null> {
  folder = await workspaceFolder()
  return folder
}

/** The moment that is kept for an address of a workspace folder; undefined where no yes stands there. */
function momentOf(ofFolder: string | null, address: string): number | undefined {
  const moment = ofFolder === null ? undefined : remembered(KEY, ofFolder)[address]
  return typeof moment === 'number' ? moment : undefined
}

/** Whether the yes stands for this address, as far as the page knows without waiting: never before the server named the workspace's folder. */
export function yesStands(address: string): boolean {
  return momentOf(folder, address) !== undefined
}

/** The moment that the browser keeps for this address, read anew: when the yes was given, or a check of the address was last sent. Undefined where no yes stands. */
export async function yesSince(address: string): Promise<number | undefined> {
  return momentOf(await learnFolder(), address)
}

/**
 * Gives the yes for this address, whose first day begins at `now`, or takes it back. False where no server names
 * a workspace folder: nothing is kept then.
 */
export async function setYes(address: string, given: boolean, now: number): Promise<boolean> {
  const ofFolder = await learnFolder()
  if (ofFolder === null) return false
  rememberFor(KEY, ofFolder, address, given ? now : undefined)
  return true
}

/**
 * A person's own press switches the yes for this address: given where it did not stand, taken back where it
 * did, and the app says which. It asks no host. Never rejects.
 */
export async function switchYes(asked: LinkAddress): Promise<void> {
  const given = (await yesSince(asked.address)) === undefined
  if (await setYes(asked.address, given, Date.now())) notify(ITSELF_SAYS[given ? 'on' : 'off'](asked.host))
  else notify(refusalSays({ why: 'no-server' }), 'error')
}

/** A check of this address is being sent, by the app itself or at a person's press: where the yes stands, its day begins anew. */
export async function checkWasSent(address: string, now: number): Promise<void> {
  if ((await yesSince(address)) !== undefined) await setYes(address, true, now)
}
