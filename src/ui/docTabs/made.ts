import { LONGEST_FOUND_ID } from '../../api/fields'
import { MAX_MADE_TABS, MAX_TABS, tabOf, withTabAt } from '../../docTabs/tabs'
import { moreMade } from '../../docTabs/words'
import { inPractice } from '../../persistence/practice'
import { readWorkspaceDiagrams, tellOfMade } from '../../remote/sync'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { keptAsRead, tabsAwaited } from './remembered'
import { placesStanding } from './room'
import { useDocTabs } from './store'
import type { Kept } from './store'
import { linkedAs } from './taken'

/**
 * A DIAGRAM THAT AN AGENT MADE GETS A TAB. While the app is open, the server says on every event stream when an
 * agent makes a diagram in the workspace (the news `made`: the id the workspace knows the diagram by, and who
 * made it). For each, the workspace is asked for the diagram once, and it gets a tab at the end of the strip,
 * behind the one in front, with what a tab of a workspace diagram keeps after a reload. Nothing else moves: the
 * stage, the selection, Undo and the link of the page are what they were, and nothing is said.
 *
 * Two bounds keep a run of many new diagrams from taking the strip over: at most `MAX_MADE_TABS` such tabs
 * stand that a person has neither visited nor closed, and the last free place of the strip is never taken, so
 * "New tab" and an opening of the person's own still get a tab. A news that gets no tab asks for nothing and is
 * not kept for later; one message says how many there were, once for the whole run of them.
 *
 * Nothing is caught up: a news that the page did not hear lays no tab, and the workspace is never asked for a
 * list. The server says the news of a diagram once, so a tab that a person closed stays closed.
 */

/** How long after the last news that got no tab the app says how many there were: a run of them is said once. */
export const MADE_RUN_MS = 2000

/**
 * What the tabs that a news laid keep, for as long as no person has seen them: a tab that comes to the front
 * keeps nothing beside the stage, and keeps a new thing when it goes behind; a closed tab keeps nothing.
 */
const unseen = new WeakSet<Kept>()

/** The diagrams that are asked for now, by the id the workspace knows each by: each has its place on the strip already. */
const asking = new Set<string>()

/** One request at a time: each waits for the one before it, however that one ended. */
let turn: Promise<void> = Promise.resolve()

/** How many news of this run got no tab, and the wait that ends the run. */
let without = 0
let runEnds: ReturnType<typeof setTimeout> | undefined

/** Whether what a tab keeps is a diagram that a news laid and that no person has seen yet. */
export function neverShown(kept: Kept): boolean {
  return unseen.has(kept)
}

/** The key of the tab that shows the workspace's diagram `id`, where one does. */
export function tabOfWorkspace(id: string): string | undefined {
  const { strip, kept } = useDocTabs.getState()
  if (linkedAs(useDoc.getState()) === id) return strip.front
  return strip.tabs.find((tab) => kept[tab.key]?.workspace === id)?.key
}

/** The id of a news, held to its shape; null for anything else. */
function idIn(news: string): string | null {
  try {
    const { id } = JSON.parse(news) as { id?: unknown }
    return typeof id === 'string' && id.length > 0 && id.length <= LONGEST_FOUND_ID ? id : null
  } catch {
    return null
  }
}

/**
 * Whether this page lays tabs for what it hears. Not in a practice drawing, which has no tabs; not in the page
 * that the server opens for its own pictures (its address hides the interface); and not while the tabs of a
 * reload are still waited for, which have places on the strip that it does not show yet.
 */
function laysTabs(): boolean {
  return !inPractice() && !tabsAwaited() && new URLSearchParams(window.location.search).get('ui') !== '0'
}

/** How many tabs are taken, of drawings and of diagrams inside shapes, with those of the diagrams that are asked for. */
const placesTaken = (): number => useDocTabs.getState().strip.tabs.length + placesStanding() + asking.size

/** Whether one more news gets a tab: by both bounds, with the diagrams that are asked for counted as laid. */
function hasRoom(): boolean {
  const waiting = Object.values(useDocTabs.getState().kept).filter(neverShown).length + asking.size
  return waiting < MAX_MADE_TABS && placesTaken() < MAX_TABS - 1
}

/** Counts a news that got no tab, and says the count once the run of them is over. Nothing is said over a presentation or a hidden interface. */
function countWithout(): void {
  without += 1
  clearTimeout(runEnds)
  runEnds = setTimeout(() => {
    const { presenting, showUI, toast } = useUI.getState()
    if (!presenting && showUI) toast(moreMade(without))
    without = 0
  }, MADE_RUN_MS)
}

/** Asks the workspace for the diagram `id` and lays its tab at the end of the strip, behind. An answer that is no diagram lays nothing and says nothing. */
async function lay(id: string): Promise<void> {
  const answer = await readWorkspaceDiagrams([id], true)[0]
  asking.delete(id)
  if (answer === null || answer === 'gone' || !laysTabs()) return
  const { strip, kept } = useDocTabs.getState()
  // What the person opened while the workspace was asked: a tab of this diagram, or of a drawing of its id, or the places that were free.
  if (tabOfWorkspace(id) !== undefined || tabOf(strip, answer.id) !== undefined || placesTaken() >= MAX_TABS - 1) return
  const laid = withTabAt(strip, answer.id, strip.tabs.length)
  const keeps = keptAsRead(answer, { dirty: false, workspace: id, picturesUnder: null })
  unseen.add(keeps)
  useDocTabs.setState({ strip: laid, kept: { ...kept, [laid.tabs[laid.tabs.length - 1].key]: keeps } })
}

/**
 * The news of a diagram that an agent made, as an event stream brought it. A news of any other shape, one for a
 * diagram that has a tab or is asked for already, and one that finds no room lay nothing and throw nothing.
 */
export function hearMade(news: string): void {
  const id = idIn(news)
  if (id === null || !laysTabs() || asking.has(id) || tabOfWorkspace(id) !== undefined) return
  if (!hasRoom()) {
    countWithout()
    return
  }
  asking.add(id)
  // A diagram whose tab could not be laid gives its place back, and the next one is asked for all the same.
  turn = turn.then(() => lay(id)).catch(() => void asking.delete(id))
}

// A page that is linked to a workspace diagram hears the news on the stream of that diagram.
tellOfMade(hearMade)
