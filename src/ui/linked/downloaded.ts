import type { LinkedCard } from '../../remote/linked'
import { workspaceFolder } from '../../remote/workspaceFolder'
import { browserKey, savedFields, saveJson } from '../../store/browserMemory'

/**
 * WHICH KEPT COPIES ARE THE PERSON'S OWN DOWNLOADS, as this browser remembers it.
 *
 * A workspace's folder may come from somebody else with copies in it, and a kept copy opens with no question.
 * So the app says of each copy whether the person had it downloaded themselves. The server cannot say that: it
 * knows which copies it downloaded since it started (`fetchedHere`), and a program can have asked for those.
 * The browser therefore keeps, by workspace folder and address, when the copy was downloaded that the person
 * said yes to. This memory words a sentence and does nothing else: it opens nothing and sends nothing.
 *
 * It holds a folder's path and each address whole, so it has a bound: the newest addresses of a folder and the
 * folders that were written last. What is older goes at the next download. Whatever else the browser keeps by
 * workspace folder and address is kept through the same two functions, inside the same bound.
 */

const KEY = browserKey('linked.yes.v1')

/** How many addresses of one workspace folder are remembered under one key, and of how many folders. */
const MOST_ADDRESSES = 200
const MOST_FOLDERS = 20

/** `fields` but `key`, in their order. */
function without(fields: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([name]) => name !== key))
}

/** `fields` with `key` written last, as the newest, and no more than the `most` newest of them. */
function withNewest(fields: Record<string, unknown>, key: string, value: unknown, most: number): Record<string, unknown> {
  return Object.fromEntries([...Object.entries(without(fields, key)), [key, value]].slice(-most))
}

/** What the browser keeps under `key` of one workspace folder, by address. */
export function remembered(key: string, folder: string): Record<string, unknown> {
  const ofFolder = savedFields(key)?.[folder]
  return typeof ofFolder === 'object' && ofFolder !== null ? (ofFolder as Record<string, unknown>) : {}
}

/**
 * Keeps `value` under `key` for an address of a workspace folder, as the newest of that folder, or forgets the
 * address where the value is `undefined`. The folder is then the one written last. Forgetting an address that
 * the folder does not hold writes nothing: what is remembered of every folder stays, in its order.
 */
export function rememberFor(key: string, folder: string, address: string, value: number | undefined): void {
  const kept = remembered(key, folder)
  if (value === undefined && !Object.hasOwn(kept, address)) return
  const addresses = value === undefined ? without(kept, address) : withNewest(kept, address, value, MOST_ADDRESSES)
  saveJson(key, withNewest(savedFields(key) ?? {}, folder, addresses, MOST_FOLDERS))
}

/** The addresses that the browser keeps something of under `key`, for the workspace folder that the server names: none where no server names one. */
export async function addressesRemembered(key: string): Promise<string[]> {
  const folder = await workspaceFolder()
  return folder === null ? [] : Object.keys(remembered(key, folder))
}

/** The addresses whose download the person said yes to, in this workspace folder. */
export const ownDownloads = (): Promise<string[]> => addressesRemembered(KEY)

/** Remembers that the person just had this copy of the address downloaded by their own yes: when it was downloaded, as its card says. */
export async function noteOwnDownload(address: string, card: LinkedCard): Promise<void> {
  const folder = await workspaceFolder()
  if (folder !== null) rememberFor(KEY, folder, address, card.fetched)
}

/** Forgets the download of this address that the person said yes to, in the workspace folder that the server names: no copy of it is kept any more. */
export async function forgetDownload(address: string): Promise<void> {
  const folder = await workspaceFolder()
  if (folder !== null) rememberFor(KEY, folder, address, undefined)
}

/** Whether a kept copy is the person's own download: this browser remembers the yes to this very copy, by when it was downloaded. */
export async function isOwnDownload<Copy extends Pick<LinkedCard, 'fetched'>>(address: string, card: Copy): Promise<boolean> {
  const folder = await workspaceFolder()
  return folder !== null && remembered(KEY, folder)[address] === card.fetched
}
