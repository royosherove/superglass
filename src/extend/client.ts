import { kindNamed, parseExtension } from './format'
import type { ParsedExtension, ParseOptions } from './format'
import { kindOf, workOf } from './kinds'
import { setKnown } from './known'
import { WorkspaceShelf } from './remote'
import { MemoryShelf } from './shelf'
import type { Asker, News, ShelfAnswer, StreamNews } from './shelf'
import { settle } from './taking'
import { workspaceLabel } from './workspace'

export { list } from './listing'
export type { Listed } from './listing'

/**
 * The tab's side of the shelf: what the page, a script and (through the server) an agent's tool do with an
 * extension. Every function here answers once the change is kept AND what follows from it is on the screen (a
 * view taken in, changed in place or given back), so a script may read the app right after.
 *
 * Where a workspace is behind the page (its server answered the page's start: `./workspace.ts`) the shelf is the
 * workspace's, asked over the server's routes: what is added is kept with the project's folder, and every tab on
 * it follows. Where none is (plain hosting, the dev server, a server whose build has no shelf) the tab keeps a
 * shelf of its own for the life of the page: what is added there is gone with the page, and File, Extensions
 * says so.
 *
 * No DOM at the head of this file: the tests of a kind run these functions with no page at all.
 */

let shelf: MemoryShelf | WorkspaceShelf = new MemoryShelf()
let stopNews = shelf.on(passOn)
const listeners = new Set<(news: News) => void>()

/**
 * The shelf this tab's changes are asked of: the workspace's from the moment it answered the page, else the
 * page's own. Asked at every use, since the workspace may answer after this file was loaded.
 */
function theShelf(): MemoryShelf | WorkspaceShelf {
  const label = workspaceLabel()
  if (label !== null && shelf instanceof MemoryShelf) keepOn(new WorkspaceShelf(label, (kept) => checkExtension(kept, { kept: true })))
  return shelf
}

function keepOn(next: MemoryShelf | WorkspaceShelf): void {
  stopNews()
  shelf = next
  stopNews = shelf.on(passOn)
}

/** Lays what the shelf holds where the app reads it. */
function lay(): void {
  setKnown(shelf.list(), shelf.takenOut())
}

/**
 * The list is laid before the news is passed on: whoever hears what happened reads the state it left. With no
 * news the list was only read again (the page's start, the window coming forward).
 */
function passOn(news?: News): void {
  lay()
  if (news) for (const listener of [...listeners]) listener(news)
}

/** True while what is added lives only as long as the page. */
export function keptForThePageOnly(): boolean {
  return theShelf() instanceof MemoryShelf
}

/** Takes what the workspace's shelf listed (the page's start, the window coming forward), and takes in what follows from it. */
export async function takeListing(listing: unknown): Promise<void> {
  const workspace = theShelf()
  if (!(workspace instanceof WorkspaceShelf)) return
  await workspace.take(listing)
  await settle()
}

/** Reads the workspace's list again: File, Extensions asks when it opens. Nothing to read where the shelf is the page's own. */
export async function readAgain(): Promise<void> {
  const workspace = theShelf()
  if (workspace instanceof WorkspaceShelf && (await workspace.refresh())) await settle()
}

/** News of the workspace's shelf from a diagram's stream: the list is read again, the news passed on, and what follows taken in. */
export async function heardFromWorkspace(news: StreamNews): Promise<void> {
  const workspace = theShelf()
  if (!(workspace instanceof WorkspaceShelf)) return
  await workspace.heard(news)
  await settle()
}

/** Tells what happened to which extension, after each change. Answers what stops it. */
export function onNews(listener: (news: News) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Answers once what follows from a change is done: a member taken in, changed in place or given back. */
async function followed(answer: ShelfAnswer): Promise<ShelfAnswer> {
  if (answer.ok) await settle()
  return answer
}

/** The kind's work is loaded late in the tab: the door is asked only once it is at hand. */
async function ready(input: unknown): Promise<void> {
  const kind = kindNamed(input)
  if (kind === null || !kindOf(kind)) return
  try {
    await workOf(kind)
  } catch {
    // The door says that the kind's part did not arrive.
  }
}

/** Asks the door, with the kind's work loaded first. Keeps nothing. */
export async function checkExtension(input: unknown, options?: ParseOptions): Promise<ParsedExtension> {
  await ready(input)
  return parseExtension(input, options)
}

/**
 * Keeps an extension as OFFERED: it shows nowhere until the person adds it with the card's button. What a tool
 * of the agent's amounts to. On an id that is there it is a change: of the offer, or, once added, at once.
 */
export async function offer(input: unknown, by: Asker = 'agent'): Promise<ShelfAnswer> {
  await ready(input)
  return followed(await theShelf().put(input, by))
}

/** A person's own: a file they chose in the app, an example. Added at once, with no card. */
export async function add(input: unknown): Promise<ShelfAnswer> {
  await ready(input)
  return followed(await theShelf().put(input, 'person', { accept: true }))
}

/** The card's button: what was offered is added to the app. */
export async function accept(id: string): Promise<ShelfAnswer> {
  return followed(await theShelf().setState(id, { accepted: true }, 'person'))
}

export async function setOn(id: string, on: boolean, by: Asker = 'person'): Promise<ShelfAnswer> {
  return followed(await theShelf().setState(id, { on: on === true }, by))
}

export async function takeOut(id: string, by: Asker = 'person'): Promise<ShelfAnswer> {
  return followed(await theShelf().remove(id, by))
}

export async function putBack(id: string, by: Asker = 'person'): Promise<ShelfAnswer> {
  return followed(await theShelf().putBack(id, by))
}

/** The way forward again after a put back: what it replaced is brought back, a state each time. */
export async function putNewer(id: string, by: Asker = 'person'): Promise<ShelfAnswer> {
  return followed(await theShelf().putNewer(id, by))
}

/** For tests: an empty shelf, an empty list, and nothing taken in from it. */
export async function forgetExtensions(): Promise<void> {
  keepOn(new MemoryShelf())
  lay()
  await settle()
}
