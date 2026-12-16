import { create } from 'zustand'
import { sha256 } from '../../files/sha256'
import { allNodes } from '../../model/diagrams'
import { readLinkAddress } from '../../model/linkAddress'
import type { LinkAddress } from '../../model/linkAddress'
import { addressLinkedBy } from '../../model/linkedDiagram'
import { notify } from '../../persistence/notify'
import { askLinkedList } from '../../remote/linked'
import type { ListedCopy } from '../../remote/linked'
import { useDoc } from '../../store/docStore'
import { useDocTabs } from '../docTabs/store'
import { handIsBusy } from '../docTabs/swap'
import { serverMayBeAsked } from './check'
import { isOwnDownload, ownDownloads } from './downloaded'
import { useForgetsAnswered } from './forget'
import { useMetCopies } from './opened'
import { addressesWithYes, yesStands } from './standingYes'
import { refusalSays } from './words'

/**
 * THE LIST OF THE COPIES OF LINKED DIAGRAMS THAT THE WORKSPACE KEEPS, behind the window that shows it
 * (./KeptList.tsx).
 *
 * One command opens it. The server says of each copy the hash that names its files, its host, when it was
 * downloaded and what it weighs; it keeps no address. So the page pairs a copy with an address that this browser
 * knows: one that it remembers a download of, or a yes to checks of, for this workspace folder; one that a
 * Diagram shape of an open diagram links to; or one whose copy this page met. A copy is paired only where the
 * SHA-256 of the address is the hash and the address's host is the host that the folder names. A copy that is
 * not paired is listed with the host as the folder names it, and cannot be forgotten from here.
 *
 * The list asks no host, opens no copy and changes no file. It is read once at its opening, and again each time
 * the server has answered a forget.
 */

/** One copy as the window lists it. */
export interface KeptRow extends Pick<ListedCopy, 'hash' | 'host' | 'fetched' | 'bytes'> {
  /** The address of the copy, where this browser knows it. */
  asked?: LinkAddress
  /** Whether the person had it downloaded themselves, as this browser remembers it. */
  own: boolean
  /** Whether the server that answered downloaded it since it started. */
  here: boolean
  /** Whether the app checks it for changes by itself. */
  itself: boolean
}

/** The rows of the window while it is open, the newest download first, and whether the folder holds more. */
export const useKeptList = create<{ list: { rows: KeptRow[]; more: boolean } | null }>()(() => ({ list: null }))

/** How many addresses the page hashes for one list at the most. */
const MOST_HASHED = 2000

/** Every address that this browser knows: remembered for this workspace folder, linked by a shape of an open diagram, or met by this page. */
async function knownAddresses(): Promise<string[]> {
  const open = [useDoc.getState().doc, ...Object.values(useDocTabs.getState().kept).map((tab) => tab.doc)]
  const linked = open.flatMap((doc) => allNodes(doc).flatMap(({ node }) => addressLinkedBy(node)?.address ?? []))
  return [...new Set([...(await ownDownloads()), ...(await addressesWithYes()), ...linked, ...Object.keys(useMetCopies.getState().met)])]
}

const UTF8 = new TextEncoder()

/** By the hash that names a copy's files: the address that this browser knows for it. */
async function addressesByHash(): Promise<Map<string, LinkAddress>> {
  const byHash = new Map<string, LinkAddress>()
  for (const address of (await knownAddresses()).slice(0, MOST_HASHED)) {
    const read = readLinkAddress(address)
    if (!('refused' in read) && read.address === address) byHash.set(sha256(UTF8.encode(address)), read)
  }
  return byHash
}

/** The copies as rows, the newest download first: each with its address where the hash and the host are both that address's. */
async function rowsOf(copies: readonly ListedCopy[]): Promise<KeptRow[]> {
  const byHash = await addressesByHash()
  const rows = copies.map(async ({ fetchedHere, ...copy }): Promise<KeptRow> => {
    const known = byHash.get(copy.hash)
    const asked = known?.host === copy.host ? known : undefined
    return { ...copy, asked, here: fetchedHere, own: asked !== undefined && (await isOwnDownload(asked.address, copy)), itself: asked !== undefined && yesStands(asked.address) }
  })
  return (await Promise.all(rows)).sort((a, b) => b.fetched - a.fetched)
}

/** Reads the list from the server. Where the server refuses or does not answer, no window stands and the app says why. */
async function readList(): Promise<void> {
  const answer = await askLinkedList(new AbortController().signal)
  if (answer === null) return
  if ('why' in answer) {
    closeKeptList()
    notify(refusalSays(answer), 'error')
    return
  }
  useKeptList.setState({ list: { rows: await rowsOf(answer.copies), more: answer.more } })
}

/** Opens the window with the list as the server says it now. Nothing happens while a shape is in hand or a label is typed. Never rejects. */
export async function openKeptList(): Promise<void> {
  if (!handIsBusy() && serverMayBeAsked()) await readList()
}

/** Closes the window: nothing has changed. */
export function closeKeptList(): void {
  useKeptList.setState({ list: null })
}

// A forget that was asked from a row has been answered: the row is gone where the copy is, and stands where it is not.
useForgetsAnswered.subscribe(() => {
  if (useKeptList.getState().list !== null) void readList()
})
