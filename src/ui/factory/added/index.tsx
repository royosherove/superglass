import { onNews } from '../../../extend/client'
import type { Extension } from '../../../extend/format'
import type { Preview, Taken, Taker } from '../../../extend/taking'
import { checkViewContent } from '../../../extend/view/check'
import type { ViewContent } from '../../../extend/view/types'
import { useUI } from '../../../store/uiStore'
import type { AddedView } from '../../../store/uiStore'
import { registerFactoryView } from '../slots'
import type { FactoryViewParts } from '../slots'
import { allViews, isAddedView, registerViewRow, replaceViewRow, rowRefusal } from '../viewList'
import type { ViewRow } from '../viewList'
import { dropEntry, entryOf, setEntry } from './entries'
import { ICONS } from './icons'
import { adoptLook, beginLook, endLook, isLooking } from './look'
import { AddedCard, AddedDock, AddedPanel } from './parts'
import { forgetFilled, inHandOf } from './read'
import { startStage } from './stage'
import { useAdded } from './store'

/**
 * The host of views that are added from a description (the plan of "extend", section 3): a new kind of view
 * can be asked for in words, and the app is extended with it by this one mechanism.
 * ONE host reads a description (data) and fills a view's places from it with blocks the app
 * owns, registered through the same two calls as the five: a row of the list of views (`registerViewRow`) and
 * what it puts in its places (`registerFactoryView`). No code of an extension runs: this file and its blocks
 * are the app's own.
 *
 * Loaded with the first view that is taken in, never with the shell (`lazyTaker('view', ...)` in
 * src/extend/start.ts names this folder): the module exports `take` and `preview`, as a taker's module does.
 *
 * - `take(extension)` puts the view on the strip and answers how to give it back and how to CHANGE IT IN
 *   PLACE: the new parts are registered over the old and the row is replaced where it stands, so a person who
 *   looks at the view while the agent changes it stays in it.
 * - `preview(extension)` is "Look first": the view is taken in and opened for the look, its card under a band
 *   "Not added yet"; "Not now" gives it back and opens the view that was open.
 *
 * A described view registers no suggestions for the chat: what stands under the chat's box becomes the person's
 * own message at one click, and a description's words are a stranger's.
 */

/**
 * How tall the dock of an added view starts: Observe's and Simulate's height for a table. The shell gives the
 * dock this start, open or not as the description says, the first time the view's row and parts are there
 * (../lifecycle.ts, `startDocks`); from the person's first change it is the person's.
 */
const DOCK_HEIGHT = 240

/** What `enter` started for each view that is open, for `leave` to stop. */
const stages = new Map<string, () => void>()

function enter(id: AddedView): void {
  stages.get(id)?.()
  stages.set(id, startStage(id))
}

function leave(id: string): void {
  stages.get(id)?.()
  stages.delete(id)
  // A view that was only looked at and is left for another is given back: it was never added. Asked a moment
  // later, since a view that is changed in place is left and entered again without anybody going away.
  if (isLooking(id)) {
    setTimeout(() => {
      if (isLooking(id) && useUI.getState().factoryView !== id) endLook(id)
    }, 0)
  }
}

/** The content of an extension, read once more by the kind's own check: the host takes in nothing it did not read itself. */
function contentOf(extension: Extension): ViewContent {
  const problems: string[] = []
  const content = checkViewContent(extension.content, problems)
  if (content === null) throw new Error(problems[0] ?? 'Its content could not be read.')
  return content
}

function idOf(extension: Extension): AddedView {
  if (!isAddedView(extension.id)) throw new Error(`A view that is added has an id that begins with x-: "${String(extension.id)}" does not.`)
  return extension.id
}

function rowOf(id: AddedView, extension: Extension, content: ViewContent): ViewRow {
  return {
    view: id,
    name: extension.name,
    about: extension.about,
    icon: ICONS[content.icon],
    command: `factory.view.${id}`,
    // Every figure of a described view is the whole run's: its playhead moves in time, as Simulate's does.
    motion: 'time',
    lens: content.lens,
    inHand: () => inHandOf(id),
  }
}

function partsOf(id: AddedView, extension: Extension, content: ViewContent): FactoryViewParts {
  const parts: FactoryViewParts = {
    Card: () => <AddedCard view={id} />,
    // A view that describes no hint says what it is about: with none the status bar would keep Build's, about drawing, over a view that only reads.
    hint: content.hint ?? extension.about,
    part: content.plays,
    needsRun: true,
    enter: () => enter(id),
    leave: () => leave(id),
  }
  if (content.dock) {
    parts.Dock = () => <AddedDock view={id} />
    parts.dock = { open: content.dock.open, height: DOCK_HEIGHT }
  }
  if (content.panel) parts.Panel = () => <AddedPanel view={id} />
  return parts
}

/** Takes a view in: its entry, its parts, its row. Answers what gives all three back. Throws, with nothing left behind, for a view that cannot join. */
function lay(extension: Extension, look: boolean): () => void {
  const id = idOf(extension)
  const content = contentOf(extension)
  const row = rowOf(id, extension, content)
  // Refused before anything is touched: a row that cannot stand changes nothing.
  const refused = rowRefusal(row)
  if (refused) throw new Error(refused)
  setEntry({ id, name: extension.name, about: extension.about, content, look })
  const takeParts = registerFactoryView(id, partsOf(id, extension, content))
  let takeRow: () => void
  try {
    takeRow = registerViewRow(row)
  } catch (error) {
    takeParts()
    dropEntry(id)
    throw error
  }
  return () => {
    takeRow()
    takeParts()
    stages.get(id)?.()
    stages.delete(id)
    dropEntry(id)
    forgetFilled(id)
  }
}

/** Lays the next state of a view over the one that stands: the entry, new parts over the old, the row in its place. */
function relay(extension: Extension): () => void {
  const id = idOf(extension)
  const content = contentOf(extension)
  const row = rowOf(id, extension, content)
  const refused = rowRefusal(
    row,
    allViews().filter((other) => other.view !== id),
  )
  if (refused) throw new Error(refused)
  setEntry({ id, name: extension.name, about: extension.about, content, look: false })
  // `registerFactoryView` replaces: the lifecycle leaves the old parts and enters the new, and the view stays open.
  const takeParts = registerFactoryView(id, partsOf(id, extension, content))
  const takeRow = replaceViewRow(row)
  return () => {
    takeRow()
    takeParts()
    stages.get(id)?.()
    stages.delete(id)
    dropEntry(id)
    forgetFilled(id)
  }
}

// What a person chose in a view (how its table is sorted, what is unfolded) goes with the view when it is taken
// out: another description under the same id starts as it is described. Switched off, or changed, it keeps them.
onNews((news) => {
  if (news.kind === 'view' && news.what === 'removed') useAdded.getState().forget(news.id)
})

/**
 * The taker of the kind `view`. A view that is being looked at when it is added stays where it is: its look is
 * over, its band goes, and the tab does not move.
 */
export const take: Taker = (extension: Extension): Taken => {
  let giveBack: () => void
  if (isLooking(extension.id) && entryOf(extension.id) !== null) {
    adoptLook(extension.id)
    giveBack = relay(extension)
  } else {
    giveBack = lay(extension, false)
  }
  return {
    giveBack: () => giveBack(),
    change: (next: Extension) => {
      if (next.id !== extension.id) throw new Error(`The view ${extension.id} cannot become ${next.id}: a change keeps the id.`)
      giveBack = relay(next)
    },
  }
}

/**
 * "Look first": takes an offered view in for the look, opens it, and answers what ends the look. A view that is
 * on the strip already (it was added, or it is being looked at) is only opened.
 */
export const preview: Preview = (extension: Extension): (() => void) => {
  const id = idOf(extension)
  const ui = useUI.getState()
  if (entryOf(id) === null) {
    const before = { appMode: ui.appMode, view: ui.factoryView }
    beginLook(id, { before, giveBack: lay(extension, true) })
  }
  if (useUI.getState().appMode !== 'factory') useUI.getState().setAppMode('factory')
  useUI.getState().setFactoryView(id)
  return () => endLook(id, { back: true })
}
