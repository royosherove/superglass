import { useSyncExternalStore } from 'react'
import type { ComponentType } from 'react'
import type { Cursor } from '../../factory/engine'
import type { ID, SavedView } from '../../model/types'
import type { AnyView } from '../../store/uiStore'

/**
 * How a view of the AI factory interface fills its places without the shell knowing it by name
 * (docs/design/ai-factory-core.md, 1.6 and 8.1). A contract: it changes only through the lead.
 *
 * A view has exactly these places of its own: its tab of the side panel, the dock under the stage, one card on
 * the stage and up to three buttons at the right end of the playback bar. Everything else on the screen is
 * shared. The shell (src/ui/factory) draws the places and calls `enter` and `leave`; each view registers its
 * parts once, when its module is loaded.
 *
 * In its second edition (docs/design/ai-factory-spec.md, 5.7) a view also says which part of the scenario it
 * plays, whether it shows a run the moment it opens, and what the Agent tab offers while it is open: the shell
 * hands the first two to the runtime when the view opens (lifecycle.ts).
 */
export interface FactoryViewParts {
  /** The view's tab of the side panel. Absent for Build, whose panel is Design. */
  Panel?: ComponentType
  /** The content of the dock under the stage. Absent = the view has no dock. */
  Dock?: ComponentType
  /**
   * How the view's dock starts the first time the view is opened in this browser: open or not, and how tall.
   * After that it is as the person left it (`useUI.dock`). Absent = closed, at the standard height.
   */
  dock?: { open: boolean; height: number }
  /** The card at the top left of the stage: at most 360 px wide. */
  Card?: ComponentType
  /** Up to three icon buttons at the right end of the playback bar. */
  Extras?: ComponentType
  /**
   * One sentence for the status bar while the view is open and nothing else has something to say there:
   * what a person can do next in this view ("Click a piece of work to read its trace."). A function where the
   * sentence depends on what is going on (telling, recording, a scenario with no story): it is asked again when
   * the document, the scenario in hand, the run or the open view changes, and may answer null for no hint.
   */
  hint?: string | (() => string | null)
  /** Called when the view opens: set the motion, the spotlight, the callouts, the caption. */
  enter?: () => void
  /** Called when the view closes (another view opens, or the interface is left): clear what `enter` set. */
  leave?: () => void

  /** Which part of the scenario plays when the view opens (2.3). Absent: 'lead'. */
  part?: 'lead' | 'load' | 'keep'
  /** True when the view shows a run the moment it opens: the run is made then (5.3). Absent: it waits for the first press of Play. Story, Simulate and Observe say true. */
  needsRun?: boolean
  /** What the Agent tab offers under its message box while this view is open: five at most. */
  suggestions?: readonly string[]
  /** For the wave after: a camera pose for the playhead. Declared; nothing calls it yet. */
  shot?: (cursor: Cursor) => SavedView['pose'] | null
}

/**
 * The sections of the properties panel that show and edit what the selection does in a run. They are the Build
 * view's, and the properties panel shows them in every view of the AI factory interface, in place of Basic's
 * "Data flow" sections.
 */
export interface InspectorSections {
  /** For one or more selected shapes. With `only`: the rows of a run alone, or what is said about the shapes alone. */
  Shape?: ComponentType<{ nodeIds: readonly ID[]; only?: 'run' | 'about' }>
  /** For one or more selected connectors. */
  Connector?: ComponentType<{ edgeIds: readonly ID[] }>
  /** For nothing selected: what is said of the factory as a whole (office hours, the kinds of work, what takes part). */
  Diagram?: ComponentType
  /**
   * The few run properties worth changing without going to the panel, for the left end of the floating selection
   * toolbar: for the selected shapes, and for the selected connectors. `opens` says which way the bar's own
   * popovers open, so that a control of these opens the same way.
   */
  ShapeQuick?: ComponentType<{ nodeIds: readonly ID[]; opens: 'above' | 'below' }>
  ConnectorQuick?: ComponentType<{ edgeIds: readonly ID[]; opens: 'above' | 'below' }>
}

const NOTHING: FactoryViewParts = Object.freeze({})
const views = new Map<AnyView, FactoryViewParts>()
let sections: InspectorSections = Object.freeze({})
const listeners = new Set<() => void>()

function changed(): void {
  for (const listener of [...listeners]) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * For code outside React that must know when a view registers its parts or takes them back (the shell enters a
 * view that registers while it is already the open one). Returns a function that stops listening.
 */
export function onFactoryViewsChanged(listener: () => void): () => void {
  return subscribe(listener)
}

/** Says what a view puts in its places. Returns a function that takes it back (for tests and hot reloading). */
export function registerFactoryView(view: AnyView, parts: FactoryViewParts): () => void {
  const mine = Object.freeze({ ...parts })
  views.set(view, mine)
  changed()
  return () => {
    if (views.get(view) !== mine) return
    views.delete(view)
    changed()
  }
}

/** What a view has registered; an empty object, always the same one, when it has registered nothing. */
export function factoryViewParts(view: AnyView): FactoryViewParts {
  return views.get(view) ?? NOTHING
}

/** The same for a component: it draws again when the view registers or takes its parts back. */
export function useFactoryViewParts(view: AnyView): FactoryViewParts {
  return useSyncExternalStore(
    subscribe,
    () => factoryViewParts(view),
    () => factoryViewParts(view),
  )
}

/** Says which sections the properties panel shows for the run properties. Returns a function that takes them back. */
export function registerInspectorSections(next: InspectorSections): () => void {
  const mine = Object.freeze({ ...next })
  sections = mine
  changed()
  return () => {
    if (sections !== mine) return
    sections = Object.freeze({})
    changed()
  }
}

export function inspectorSections(): InspectorSections {
  return sections
}

export function useInspectorSections(): InspectorSections {
  return useSyncExternalStore(subscribe, inspectorSections, inspectorSections)
}
