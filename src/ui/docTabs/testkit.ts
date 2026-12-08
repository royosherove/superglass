import { resetApp } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import type { ArchDocument, CameraPose } from '../../model/types'
import { initPersistence } from '../../persistence'
import { keepRecent } from '../../persistence/recent'
import { diagram, edit, visit } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { freshTabs, useDocTabs } from './store'

/**
 * For the tests of the diagrams' tabs: the app as it runs, with the real keeping of the browser
 * (`initPersistence`) and the real listener that fits the window to a new diagram (`startStoreSync`, started by
 * `resetApp`), on a first visit's stage, and one tab.
 */
export function freshPage(search = ''): FakeCamera & { pose: CameraPose } {
  localStorage.clear()
  sessionStorage.clear()
  visit(search)
  const camera = resetApp(diagram('First'))
  initPersistence()
  useDocTabs.setState(freshTabs())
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
