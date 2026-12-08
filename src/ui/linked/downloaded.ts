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
 * folders that were written last. What is older goes at the next download.
 */

const KEY = browserKey('linked.yes.v1')

/** How many addresses of one workspace folder are remembered, and of how many folders. */
const MOST_ADDRESSES = 200
const MOST_FOLDERS = 20

/** `fields` with `key` written last, as the newest, and no more than the `most` newest of them. */
function withNewest(fields: Record<string, unknown>, key: string, value: unknown, most: number): Record<string, unknown> {
  const others = Object.entries(fields).filter(([name]) => name !== key)
  return Object.fromEntries([...others, [key, value]].slice(-most))
}

/** Of one workspace folder, by address: when the copy that the person said yes to was downloaded, as its card says. */
function remembered(folder: string): Record<string, unknown> {
  const ofFolder = savedFields(KEY)?.[folder]
  return typeof ofFolder === 'object' && ofFolder !== null ? (ofFolder as Record<string, unknown>) : {}
}

/** Remembers that the person just had this copy of the address downloaded by their own yes. */
export async function noteOwnDownload(address: string, card: LinkedCard): Promise<void> {
  const folder = await workspaceFolder()
  if (folder === null) return
  const addresses = withNewest(remembered(folder), address, card.fetched, MOST_ADDRESSES)
  saveJson(KEY, withNewest(savedFields(KEY) ?? {}, folder, addresses, MOST_FOLDERS))
}

/** Whether a kept copy is the person's own download: this browser remembers the yes to this very copy, by when it was downloaded. */
export async function isOwnDownload(address: string, card: LinkedCard): Promise<boolean> {
  const folder = await workspaceFolder()
  return folder !== null && remembered(folder)[address] === card.fetched
}
