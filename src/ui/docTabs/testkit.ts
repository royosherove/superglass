import { vi } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import type { ArchDocument, CameraPose, ID } from '../../model/types'
import { initPersistence } from '../../persistence'
import { keepRecent } from '../../persistence/recent'
import { diagram, edit, visit } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useFlags } from '../../store/flags'
import { MAX_TABS, withTabAt } from '../../docTabs/tabs'
import { tabWalkIsUnderWay } from './placeTabs'
import type { Opening } from './placeTabs'
import { keptAsRead } from './remembered'
import { placesStanding } from './room'
import { freshTabs, useDocTabs } from './store'

/**
 * For the tests of the diagrams' tabs: the app as it runs, with the real keeping of the browser
 * (`initPersistence`) and the real listener that fits the window to a new diagram (`startStoreSync`, started by
 * `resetApp`), on a first visit's stage, and one tab. No flag stands on it: what the page before it heard of a
 * drawing that others changed is said to nobody later.
 */
export function freshPage(search = ''): FakeCamera & { pose: CameraPose } {
  localStorage.clear()
  sessionStorage.clear()
  visit(search)
  const camera = resetApp(diagram('First'))
  initPersistence()
  useDocTabs.setState(freshTabs())
  useFlags.setState({ runs: {} })
  // A camera that stands where it was last put, as the stage's does.
  const stands = Object.assign(camera, { pose: camera.getPose() })
  stands.getPose = () => stands.pose
  return stands
}

/** Opens `doc` the way the examples do: straight into the store. */
export function open(doc: ArchDocument): ArchDocument {
  useDoc.getState().setDocument(doc)
  return doc
}

/** A diagram with a change that is not saved on the stage, by the examples' road. */
export function openChanged(name: string): ArchDocument {
  open(diagram(name))
  edit(`${name}'s own`)
  return useDoc.getState().doc
}

/** Puts `count` diagrams with changes never saved on the list of recent diagrams: a list that is full. */
export function fillTheList(count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const name = `Listed ${i + 1}`
    keepRecent(diagram(name), true)
    return name
  })
}

/** Lays tabs of untouched diagrams at the end of the strip, behind the one in front, until `free` are still to be had. */
export function fillTheStrip(free = 0): void {
  let { strip, kept } = useDocTabs.getState()
  while (strip.tabs.length + placesStanding() < MAX_TABS - free) {
    const doc = diagram(`Filler ${strip.tabs.length + 1}`)
    strip = withTabAt(strip, doc.id, strip.tabs.length)
    kept = { ...kept, [strip.tabs[strip.tabs.length - 1].key]: keptAsRead(doc, { dirty: false, workspace: null, picturesUnder: null }) }
  }
  useDocTabs.setState({ strip, kept })
}

/** What the strip holds: each tab's drawing by its name, the one in front marked with a star. */
export function tabNames(): string[] {
  const { strip, kept } = useDocTabs.getState()
  return strip.tabs.map((tab) => (tab.key === strip.front ? `${useDoc.getState().doc.name}*` : (kept[tab.key]?.doc.name ?? '?')))
}

/** The key of the tab that shows the drawing called `name`. */
export function keyOf(name: string): string {
  const { strip, kept } = useDocTabs.getState()
  const found = strip.tabs.find((tab) => (tab.key === strip.front ? useDoc.getState().doc.name : kept[tab.key]?.doc.name) === name)
  if (!found) throw new Error(`no tab shows "${name}"`)
  return found.key
}

/** Lets what was put off by a microtask happen: the keeper answers an opening a moment after it heard it. */
export const settled = (): Promise<void> => Promise.resolve().then(() => undefined)

/** How long a row waits for the presses of tabs that are on their way, in milliseconds: far more than a walk takes on a busy machine. */
const WALK_BOUND_MS = 20_000

/**
 * Waits for the walk itself: until every press of a tab that is on its way has answered, however many turns of
 * the page that takes. The row fails where one has not answered within `WALK_BOUND_MS`.
 */
export function walksEnded(): Promise<void> {
  return vi.waitFor(
    () => {
      if (tabWalkIsUnderWay()) throw new Error('the press of a tab is still on its way')
    },
    { timeout: WALK_BOUND_MS, interval: 1 },
  )
}

/** A shape of the open diagram with a diagram inside that holds one shape. The stage stays where it is. */
export function shapeWithDiagram(label: string): ID {
  const store = useDoc.getState()
  const layerId = store.doc.layers[0].id
  const id = store.addNode({ layerId, label })
  store.createSubDiagram(id)
  store.enterDiagram(id)
  useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, label: `${label} inside` })
  useDoc.getState().exitDiagram()
  return id
}

/** The key of the tab that asking for a tab of a diagram inside a shape gave; the row fails with the reason where it gave none. */
export function placeKey(opening: Opening): string {
  if (opening.key === undefined) throw new Error(opening.why)
  return opening.key
}
