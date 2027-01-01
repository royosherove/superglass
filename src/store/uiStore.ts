import { create } from 'zustand'
import type { NewNodeInput } from '../model/defaults'
import type { HomeLoopTrip } from '../model/homeLoop'
import type { ID, Projection, Selection, ShapeKind } from '../model/types'
import { browserKey, readItem, savedChoice, savedSwitch, saveSwitch, saveText, writeItem } from './browserMemory'
import type { Hover } from './canvasToolsHidden'
import type { FilmCardLaid } from './filmCardLaid'
import { leanInUse } from './shellChoice'

/**
 * UI state: everything that is about the editor rather than the diagram
 * (selection, current tool, view mode, open dialogs…). Not part of undo history.
 */

export type Tool = 'select' | 'hand' | 'connect' | 'place'

/** What the 'place' tool will drop on the next click. */
export interface PlacingSpec {
  kind?: ShapeKind
  concept?: string
  imageSrc?: string
  /** A shape of one's own, whole: placed as it is, with its name, its body and its size (src/ui/myShapes). */
  own?: Omit<NewNodeInput, 'layerId' | 'x' | 'z'>
  /**
   * Stay armed after a drop, to place several in a row (a tile armed with Shift held), as Shift held on the
   * stage does for one drop. Ends like any armed shape: Esc, or picking another tool.
   */
  keep?: boolean
}

/** 2d: flat, top-down, Miro-style. 3d: free camera, layers stacked in space. */
export type ViewMode = '2d' | '3d'

/** The shapes and connectors that stand out for a while (`UIState.standOut`). */
export interface StandOut {
  nodeIds: ReadonlySet<ID>
  edgeIds: ReadonlySet<ID>
  /** The shape that the view which chose them starts at, where it has one: it wears a mark of its own (src/scene/reach). */
  start?: ID
}

/** Camera presets for the 3D view (3ds Max-style viewports). */
export type ViewPreset = 'top' | 'front' | 'side' | 'iso'

export type Theme = 'dark' | 'light'

export type DialogId = 'export' | 'recentAll' | 'shortcuts' | 'palette' | 'examples' | 'wrap' | 'traces' | 'tutorials' | 'extensions' | 'explain' | 'connectTo' | 'loopTo' | 'turnInto' | 'shapeByName' | 'chats' | 'connect' | 'settings' | 'moveInto' | 'myShapes' | 'roadmap' | 'block' | 'decisions' | 'document' | 'case' | 'shapeOptions' | 'noteDoc' | 'extendGuide' | 'factoryFolders' | 'legendColours' | 'checkPicture' | 'exportSeveral' | 'brandMake' | 'putCopy' | 'updateCopy'

export interface Toast {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
  /** The id of the one command that the message offers: a button beside it for as long as that command can run. */
  action?: string
  /** It stays until whoever said it takes it back: no time of its own ends it. */
  stays?: true
}

/** What the side panel shows. 'view' is the open AI factory view's own tab (Build has none: it shows Design). */
export type SidePanelTab = 'design' | 'agent' | 'view'

/** The two interfaces: AI factory (the default) and Basic, plain diagramming with data flow. */
export type AppMode = 'factory' | 'basic'

/** The views of the AI factory interface, in the order of their tabs. */
export type FactoryView = 'build' | 'story' | 'simulate' | 'observe' | 'bottleneck' | 'movie' | 'phases'
export const FACTORY_VIEWS: readonly FactoryView[] = ['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases']

/**
 * A view that was added while the app runs (an extension). Its id is `x-` and then lower-case letters, digits
 * and hyphens, 32 characters at most in all. No built-in view begins with `x-`, so the five above stay the five
 * and every table keyed by them stays whole.
 */
export type AddedView = `x-${string}`
/** The view that is open: one of the five, or one that was added. */
export type AnyView = FactoryView | AddedView

const ADDED_VIEW_ID = /^x-[a-z0-9][a-z0-9-]{0,29}$/

/** True for one of the five built-in views. */
export function isBuiltInView(view: unknown): view is FactoryView {
  return typeof view === 'string' && (FACTORY_VIEWS as readonly string[]).includes(view)
}

/** True for a text that may be an added view's id, whether or not such a view is on the strip now. */
export function isAddedView(view: unknown): view is AddedView {
  return typeof view === 'string' && ADDED_VIEW_ID.test(view)
}

/** What the shapes show and what is lit (2.7). Was `FactoryOverlay`; `overlay` and `setOverlay` are renamed. */
export type FactoryLens =
  | 'none' | 'setup' | 'by' | 'memory' | 'unattended' | 'record' | 'people'
  | 'waiting' | 'load' | 'cost' | 'time' | 'outcomes'
  | 'teams'
/** The lenses, in the order 9 steps through them (docs/design/ai-factory-spec.md, 2.7). */
export const FACTORY_LENSES: readonly FactoryLens[] = ['none', 'setup', 'by', 'memory', 'unattended', 'record', 'people', 'waiting', 'load', 'cost', 'time', 'outcomes', 'teams']

/** The dock under the stage: open or not, and how tall. */
export interface DockState {
  open: boolean
  height: number
}

/** What the field in place types: the name of a shape, the text of a connector, the amount of a band of a Sankey (by its connector), or the text of one trip of a loop. */
export type EditingTarget = { type: 'node' | 'edge' | 'amount'; id: ID } | { type: 'loop'; id: ID; trip: HomeLoopTrip }

/** A pointer gesture in progress on the stage (drives the cursor and the status-bar hint). */
export type GestureKind = 'move' | 'marquee' | 'connect' | 'homeLoop' | 'resize' | 'rotate' | 'lift' | 'layerRaise' | 'layerMove' | 'layerSize' | 'pan' | 'orbit'

/** The phase on the stage and what of the open diagram is there as of it (the model's `thereIn`). */
export interface PhaseHolds {
  phase: ID
  /** The shapes that are there. Empty: nothing is there yet, which is not "everything". */
  shapes: ID[]
  /** The connectors that are NOT there though both their ends are. */
  gone: ID[]
}

export interface UIState {
  tool: Tool
  placing: PlacingSpec | null
  selection: Selection
  /**
   * The loop that is picked, by its id among the loops of the open diagram: one at a time, beside the selection
   * and never with it. Kept true by `store/sync.ts`.
   */
  pickedHomeLoopId: ID | null
  /**
   * The drawing, by its id, whose findings a person asked to have listed where they are not listed unasked
   * ("List them" in Build's dock; src/ui/factory/quietDrawing/actions.ts reads and ends it). A choice of this window:
   * it is in no file and in no memory of the browser, and is null again when another drawing is opened.
   */
  findingsListedOf: ID | null
  hoveredNodeId: ID | null
  hoveredEdgeId: ID | null
  /** New items are created on this layer. Kept valid by `store/sync.ts`. */
  activeLayerId: ID
  /** While a layer is soloed: the visibility every layer had before, so it can be restored. */
  soloRestore: Record<ID, boolean> | null
  viewMode: ViewMode
  /** Projection used by the 3D view. (The 2D view is always orthographic, straight down.) */
  projection: Projection
  /**
   * Layers in focus. When not empty, content on every other layer is dimmed and ignores the pointer.
   * A layer joins or leaves the set from its row's menu in the layers panel or with `layer.focusToggle`;
   * `layer.focus` puts the ticked layers in it when any are ticked, else the active layer. Kept valid by
   * `store/sync.ts`.
   */
  focusLayerIds: ID[]
  /**
   * The shapes and connectors that stand out for a while; null while none do. Everything else on the stage is
   * drawn faint and ignores the pointer, as what is on a layer out of focus: asked of the reader of "faint" in
   * `store/selectors.ts`, never read here by what draws. A way of looking: in no document, no saved file and no
   * undo step. Escape ends it, and so does another diagram that comes onto the stage (`store/sync.ts`).
   */
  standOut: StandOut | null
  /**
   * Layers an agent set aside on this page (the view action `focusLayers.hide`): off the stage exactly as a layer
   * above the cut is (scene/layerDive.ts), in no document, no saved file and no undo step. "Show everything" ends it.
   */
  asideLayerIds: ID[]
  /**
   * Which layers of `asideLayerIds` the person hid themselves; every other layer of that set was hidden by an
   * agent. It speaks of one list alone, the one it was written with (`of`): read it through `hiddenByPerson`.
   * Kept on this page like the set, and it ends with it.
   */
  asidePerson: { of: readonly ID[]; ids: readonly ID[] }
  /** Fade layers to a ghost as the 3D camera zooms down through them (see scene/layerDive.ts). Remembered across reloads. */
  dive: boolean
  /** Keep lower layers out of sight until the 3D camera has zoomed in far enough to reach them. Remembered across reloads. */
  reveal: boolean
  /** Layers that are currently ghosted by the dive; published by the stage for the layers panel and picking. */
  ghostLayerIds: ID[]
  /**
   * The layer the user last made active on purpose (layers panel, name tab, keyboard, selecting something on
   * it). The dive keeps it solid until the user zooms in at something else; the stage clears it then.
   */
  pinnedLayerId: ID | null
  /**
   * "Show only": when not null, only these shapes are on the stage, with the connectors between them; every
   * other shape is out of sight and cannot be touched. A way of looking, not part of the diagram: it is not
   * saved and not undone. Kept valid by `store/sync.ts`. See `isNodeShown` in store/selectors.ts.
   */
  shownNodeIds: ID[] | null
  /** What the side panel shows: the layers and the properties, the chat with an agent, or the open view's own tab. */
  sidePanel: SidePanelTab
  /** The interface in use. Remembered in this browser. */
  appMode: AppMode
  /** The AI factory view that is open. Remembered in this browser. */
  factoryView: AnyView
  /**
   * The scenario in hand: an id of the document's or of a built-in one. Null = the document's first (the first
   * built-in one when it has none). Kept valid by `store/sync.ts`.
   */
  scenarioId: ID | null
  /** The lens, for each view. Starts: Build 'none', Story 'none', Simulate 'waiting', Observe 'time', Bottleneck 'waiting'. */
  lens: Record<AnyView, FactoryLens>
  /** Telling on a bare stage (2.8). Set by `factory.present` only. */
  presenting: boolean
  /**
   * The distraction-free build: only the stage, the shapes on the left and the status bar, for building and
   * thinking. What is on screen in it is src/ui/modes/parts.ts; what it closes and gives back follows this flag
   * (src/ui/modes/buildOnly.ts). Build's: it ends when another view opens or AI factory is left
   * (store/sync.ts). The tab's: in no document, and a page that is loaded again starts without it.
   */
  buildOnly: boolean
  /**
   * The tab Record of Basic is on: the stage's top right corner holds its button (src/ui/record). The tab's: in
   * no document, kept nowhere, off when a page starts and when Basic is left.
   */
  record: boolean
  /** Who holds "show only": a person (the command, the agent), or a story whose steps bring parts onto the stage (6.6). Null while everything is shown. */
  shownBy: 'person' | 'story' | 'phase' | null
  /** The phase in hand on the bar (src/ui/phases): a way of looking, as "show only" is. Null: all phases at once. Not saved, not undone. */
  phaseAt: ID | null
  /**
   * Set where a phase holds the stage (src/ui/phases/hold.ts names the views), null where the stage shows every phase whatever is in
   * hand: WHERE A PHASE HOLDS is asked of this, never of `phaseAt`. Kept by src/ui/phases/hold.ts alone.
   */
  phaseHolds: PhaseHolds | null
  /**
   * The cut: when not null, only this layer and the layers beneath it are on the stage; every layer above it is
   * not there, as if its eye were closed (scene/layerDive.ts). Pinned by a person (`layer.cut`, the pin of a held
   * layer). A way of looking, like "show only": not in the document, not saved, not undone, gone after a reload.
   */
  layerCutId: ID | null
  /** The layer that is being held (a press on its name tab or its row that lasted): the cut is at it while it lasts, whatever is pinned. */
  layerCutHeldId: ID | null
  /** The dock under the stage, for each view. Remembered in this browser. */
  dock: Record<AnyView, DockState>
  /**
   * What work waits for: the signs a run draws on the stage (what waits, what holds work up and the way between
   * them), in every view of AI factory. On at first. Remembered in this browser.
   */
  waits: boolean
  /**
   * Readable names: where a shape's name would be smaller than 11 px on screen it is drawn once more at 11
   * (src/scene/names), in both interfaces. On at first. Remembered in this browser, under the key a person may
   * have set by hand; not in a document and not undone.
   */
  names: boolean
  /**
   * Spotlight: while someone presents a run that goes in steps, the shapes and connectors of the step in hand are
   * marked and the rest steps back a little (src/factory/playback.ts is the one reader). On at first. Remembered
   * in this browser; not in a document and not undone. Named for what it does: `useRun.spotlight` is another
   * thing, the set a view lights.
   */
  roomLight: boolean
  /**
   * What the card of a wait shows for: the shape, the connector or the piece of work that is pointed at. Set when
   * that card shows and cleared when it goes, so null while none shows. What is lit reads it, never the bare hover.
   */
  waitCard: { node: ID } | { edge: ID } | { item: number } | null
  /** Set while a shape is exploding into its diagram or a diagram is collapsing back into its shape. */
  diagramTransition: 'entering' | 'leaving' | null
  /** Show the 3ds Max-style transform gizmo on the selection in the 3D view. */
  gizmo: boolean
  /** The label currently being edited inline, if any. */
  editing: EditingTarget | null
  /** The layer whose name is being edited inline in the layers panel, if any. */
  renamingLayerId: ID | null
  /** Where the diagram's name is being typed: `true` at the top of the window, `'tab'` in its tab on the strip of open diagrams; `false` while it is not. */
  renamingDocument: boolean | 'tab'
  /**
   * True while the name of the diagram inside a shape, the one that is open, is being edited in the breadcrumb.
   * Ends when another diagram comes onto the stage (store/sync.ts).
   */
  renamingDiagram: boolean
  /** The pointer gesture in progress on the stage, if any. */
  gesture: GestureKind | null
  /** Current zoom as a percentage, published by the camera rig for display. */
  zoomPercent: number
  theme: Theme
  /** False hides all panels and bars, leaving only the stage. */
  showUI: boolean
  panels: { layers: boolean; inspector: boolean }
  dialog: DialogId | null
  /** True while an export is rendering: the scene hides editor-only visuals (grid, handles, gizmos, hover). */
  exporting: boolean
  /** True while the film of a recording that asked for the tools of the canvas is drawn: ./canvasToolsHidden.ts answers what a capture then hides. */
  filmShowsTools: boolean
  /** True while the film of a recording that shows what the pointer did is drawn: ./canvasToolsHidden.ts answers which marks of a hover a capture then draws. */
  filmShowsHover: boolean
  /** What that film shows as selected at the picture it draws: ./canvasToolsHidden.ts answers what the canvas draws as selected. Null at rest. */
  filmSelection: Selection | null
  /** What such a film holds as under the pointer, as the lit loop and as the picked one at the picture it draws, whichever of the two it shows: ./canvasToolsHidden.ts answers what the canvas then draws so. Null at rest. */
  filmHover: Hover | null
  /** The layer that was in hand at the picture that film draws: `layerDrawnInHand` of scene/stage/sheets/surface.ts answers whose sheet is then drawn so. Null at rest, and where the recording does not say. */
  filmLayerId: ID | null
  /** The card that a recording shows at the picture it draws: ui/whatIs/WhatIsCard.tsx shows it, and asks nothing of the person at the page while it is laid. Null at rest. */
  filmCard: FilmCardLaid | null
  toasts: Toast[]

  setTool: (tool: Tool) => void
  /** Switches to the place tool, armed with a shape kind / concept / image. */
  startPlacing: (spec: PlacingSpec) => void
  /** Replaces the selection (or adds to / toggles within it when `additive`). */
  select: (ids: Partial<Selection>, opts?: { additive?: boolean; toggle?: boolean }) => void
  clearSelection: () => void
  /** Picks a loop, which empties the selection; null lets the picked loop go. Every `select` and `clearSelection` lets it go too. */
  pickHomeLoop: (id: ID | null) => void
  /** Lists the findings of the drawing with this id (`findingsListedOf`); null takes the choice back. */
  listFindingsOf: (drawing: ID | null) => void
  setHovered: (hover: { nodeId?: ID | null; edgeId?: ID | null }) => void
  /** Makes a layer the active one because the user asked for it, and pins it for the dive (see `pinnedLayerId`). */
  setActiveLayer: (id: ID) => void
  setPinnedLayer: (id: ID | null) => void
  /**
   * Shows only these shapes (and the connectors between them), held by a person unless `by` says a story.
   * Null or an empty list shows everything, as today, and puts `shownBy` back to null.
   * WHILE A PHASE HOLDS THE STAGE (`phaseHolds`) the phase decides what is there and everyone else chooses among
   * it: only the ids that are there are kept, and null, an empty list and `'phase'` give the set back to the
   * phase, also when the phase's set is empty (nothing is there: never everything).
   */
  showOnly: (nodeIds: readonly ID[] | null, by?: 'person' | 'story' | 'phase') => void
  /** Takes a phase in hand (null: all phases at once). */
  showPhase: (id: ID | null) => void
  /** The ONLY writer of the phase's set. A phase that moves gives up what a person or a story chose among the one before. */
  holdPhase: (holds: PhaseHolds | null) => void
  /** Pins the cut at a layer (see `layerCutId`), or takes it away with null. */
  setLayerCut: (id: ID | null) => void
  /** The cut is at this layer for as long as it is held (see `layerCutHeldId`); null lets go. */
  holdLayerCut: (id: ID | null) => void
  setSidePanel: (tab: SidePanelTab) => void
  setAppMode: (mode: AppMode) => void
  setFactoryView: (view: AnyView) => void
  setScenario: (id: ID | null) => void
  /** For the open view. */
  setLens: (lens: FactoryLens) => void
  setPresenting: (on: boolean) => void
  setBuildOnly: (on: boolean) => void
  /** Turns the tab Record on or off (see `record`). */
  setRecord: (on: boolean) => void
  /** The dock of the open view: open or close it, or make it taller or lower (120 px at least). */
  setDock: (patch: Partial<DockState>) => void
  /**
   * Every view's dock as a window that remembers nothing has it: `starts` says how each view starts its own, and
   * the browser keeps none of them from here, so that a reload starts them the same way.
   */
  putDocksBack: (starts: Record<FactoryView, DockState>) => void
  /** Shows or hides what work waits for (see `waits`). */
  setWaits: (on: boolean) => void
  /** Draws the readable names or leaves the names as the diagram has them (see `names`). */
  setNames: (on: boolean) => void
  /** Turns the spotlight of presenting on or off (see `roomLight`). */
  setRoomLight: (on: boolean) => void
  /** Says what the card of a wait shows for; null when it goes (see `waitCard`). */
  setWaitCard: (at: UIState['waitCard']) => void
  setSoloRestore: (restore: Record<ID, boolean> | null) => void
  setViewMode: (mode: ViewMode) => void
  setProjection: (projection: Projection) => void
  /** Replaces the set of layers in focus (an empty list turns focus off). */
  setFocusLayers: (ids: readonly ID[]) => void
  /** Lets these shapes and connectors stand out and everything else go faint; null ends it. */
  setStandOut: (chosen: { nodeIds: readonly ID[]; edgeIds: readonly ID[]; start?: ID } | null) => void
  /**
   * Replaces the set of layers set aside on this page (an empty list brings them all back, whoever hid them).
   * `byPerson`: those of them that the person hid themselves; the others are taken for an agent's.
   */
  setLayersAside: (ids: readonly ID[], byPerson?: readonly ID[]) => void
  /** Adds the layer to the focus set, or removes it when it is already there. */
  toggleFocusLayer: (id: ID) => void
  setDive: (on: boolean) => void
  setReveal: (on: boolean) => void
  setGhostLayers: (ids: readonly ID[]) => void
  setDiagramTransition: (transition: 'entering' | 'leaving' | null) => void
  setGizmo: (on: boolean) => void
  setEditing: (target: EditingTarget | null) => void
  setRenamingLayer: (id: ID | null) => void
  setRenamingDocument: (where: UIState['renamingDocument']) => void
  setRenamingDiagram: (on: boolean) => void
  setGesture: (gesture: GestureKind | null) => void
  setZoomPercent: (percent: number) => void
  setTheme: (theme: Theme) => void
  setShowUI: (show: boolean) => void
  togglePanel: (panel: 'layers' | 'inspector') => void
  openDialog: (dialog: DialogId | null) => void
  setExporting: (on: boolean) => void
  /**
   * Says a message. One that `stays` says a state that lasts: no timer lets go of it, and whoever said it takes it
   * back (`dismissToast`). `action` is the id of the one command that the message offers.
   */
  toast: (message: string, tone?: Toast['tone'], more?: { stays?: boolean; action?: string }) => void
  dismissToast: (id: number) => void
}

const THEME_KEY = browserKey('theme')

function initialTheme(): Theme {
  const saved = readItem(THEME_KEY)
  return saved === 'dark' || saved === 'light' ? saved : 'dark'
}

/* The viewing switches are remembered across reloads, like the colour theme. */
const DIVE_KEY = browserKey('dive')
const REVEAL_KEY = browserKey('reveal')

/* The interface, the AI factory view and each view's dock are remembered across reloads too. */
const INTERFACE_KEY = browserKey('interface')
const FACTORY_VIEW_KEY = browserKey('factoryView')
/* And whether the stage shows what work waits for: on until a person turns it off. */
const WAITS_KEY = browserKey('waits')
/* And whether a name too small to read is drawn once more at a size that can be: on until a person turns it off. */
const NAMES_KEY = browserKey('names')
/* And whether presenting marks the step in hand and steps the rest back a little: on until a person turns it off. */
const ROOM_LIGHT_KEY = browserKey('roomLight')
/*
 * The docks are kept under a key of this build's own. The first wave's app kept them under a key of its own and
 * wrote all four views there by itself (all closed the moment it loaded in a low window, and each view's start
 * of then as the view was first opened), so nothing under that key is a person's choice: it is never read, and
 * it is left where it is, since that app may still be opened in the same browser. src/ui/factory/lifecycle.ts
 * reads the same key.
 */
const DOCK_KEY = browserKey('dock.2')
export const DOCK_MIN_HEIGHT = 120
const DOCK_HEIGHT = 240

/**
 * What this browser keeps of the docks under this build's key, as it is found: an entry for each view whose
 * dock a person has changed. A view with no entry has had nothing chosen for it: its dock starts as the view
 * itself says (docs/design/ai-factory-spec.md, 2.9), and `setDock` keeps nothing for it until it is the one
 * that is changed, so a start is never frozen as a choice. Empty when nothing is kept there, or storage cannot
 * be read: what the first wave's app kept under a key of its own is not looked at.
 */
function keptDocks(): Partial<Record<FactoryView, object>> {
  const kept: Partial<Record<FactoryView, object>> = {}
  try {
    const saved: unknown = JSON.parse(readItem(DOCK_KEY) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return kept
    for (const view of FACTORY_VIEWS) {
      const dock = (saved as Record<string, unknown>)[view]
      if (typeof dock === 'object' && dock !== null) kept[view] = dock
    }
  } catch {
    /* what was kept is not what this build keeps */
  }
  return kept
}

function savedDocks(): Record<FactoryView, DockState> {
  const docks = Object.fromEntries(FACTORY_VIEWS.map((view) => [view, { open: false, height: DOCK_HEIGHT }])) as Record<FactoryView, DockState>
  for (const [view, dock] of Object.entries(keptDocks()) as Array<[FactoryView, object]>) {
    const { open, height } = dock as { open?: unknown; height?: unknown }
    if (typeof open === 'boolean') docks[view].open = open
    if (typeof height === 'number' && Number.isFinite(height)) docks[view].height = Math.max(DOCK_MIN_HEIGHT, Math.round(height))
  }
  return docks
}

/** True when two cards of a wait are for the same thing: the same shape, connector or piece of work, or none. */
function sameWaitCard(a: UIState['waitCard'], b: UIState['waitCard']): boolean {
  if (a === null || b === null) return a === b
  if ('node' in a) return 'node' in b && a.node === b.node
  if ('edge' in a) return 'edge' in b && a.edge === b.edge
  return 'item' in b && a.item === b.item
}

function uniq(ids: readonly ID[]): ID[] {
  return [...new Set(ids)]
}

/** The layers hidden on this page that the person hid themselves: none of a set that was laid without saying who hid. */
export function hiddenByPerson(ui: Pick<UIState, 'asideLayerIds' | 'asidePerson'>): readonly ID[] {
  return ui.asidePerson.of === ui.asideLayerIds ? ui.asidePerson.ids : []
}

/** The shown set while a phase holds the stage: what was chosen among the shapes that are there, else the phase's own set. */
function shownUnderPhase(holds: PhaseHolds, nodeIds: readonly ID[] | null, by: 'person' | 'story' | 'phase'): Pick<UIState, 'shownNodeIds' | 'shownBy'> {
  const chosen = by === 'phase' || !nodeIds ? [] : uniq(nodeIds).filter((id) => holds.shapes.includes(id))
  return chosen.length > 0 ? { shownNodeIds: chosen, shownBy: by } : { shownNodeIds: holds.shapes, shownBy: 'phase' }
}

let toastSeq = 0
/** The timer that takes each toast down again, by toast id: only a toast on the pile has one. */
const toastTimers = new Map<number, ReturnType<typeof setTimeout>>()
/** Gives the timer of a toast back, where it has one. */
function stopToastTimer(id: number): void {
  clearTimeout(toastTimers.get(id))
  toastTimers.delete(id)
}
/**
 * The toasts whose time is up at this moment: the timer is taking them down. Whoever hears the toasts change
 * tells by it a toast that ran out from one that was taken back (src/ui/chrome/toastList.ts).
 */
export const toastsRunningOut = new Set<number>()

/**
 * How long a message of these words stays, in milliseconds: 3.2 s up to 60 characters, 50 ms more for every
 * character beyond, 12 s at the most, and an error at least 6 s. One that offers a command stays the 12 s
 * however short it is: a person reads it, looks at what was made and only then decides.
 */
export function messageLife(message: string, tone: Toast['tone'] = 'info', offers = false): number {
  return Math.max(offers ? 12000 : 0, tone === 'error' ? 6000 : 3200, Math.min(12000, 200 + 50 * message.trim().length))
}

/** The view this browser kept: one of the five, or an added view's id (it gives way to Build when no such view comes: src/ui/factory/lifecycle.ts). */
function keptFactoryView(): AnyView {
  const saved = readItem(FACTORY_VIEW_KEY)
  return isBuiltInView(saved) || isAddedView(saved) ? saved : 'build'
}

/**
 * The three keys that go into the store together when a view becomes the open one: the view, and `lens` and
 * `dock` with an entry for it. The five have theirs from the start; an added view gets the lens 'none' and a
 * closed dock of the standard height the first time it is admitted, and keeps what it has afterwards.
 */
function admitted(view: AnyView, now: Pick<UIState, 'lens' | 'dock'>): Pick<UIState, 'factoryView' | 'lens' | 'dock'> {
  return {
    factoryView: view,
    lens: Object.hasOwn(now.lens, view) ? now.lens : { ...now.lens, [view]: 'none' },
    dock: Object.hasOwn(now.dock, view) ? now.dock : { ...now.dock, [view]: { open: false, height: DOCK_HEIGHT } },
  }
}

/** The lens each of the five views starts with. */
const START_LENS: Record<AnyView, FactoryLens> = { build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' }

/**
 * A session as a browser that remembers nothing starts it: what a person, a view or a task of a tutorial
 * changes while the app runs, at the value it starts with. The store lays over it what this browser remembers,
 * and a practice session is set back to it before a tutorial opens (src/tutorials/freshStage.ts). Made anew at
 * each call, so nobody shares a list with the store.
 *
 * Not here, and so left as it is in a practice session: which interface and view are open (the store reads
 * what the browser kept, a tutorial says its own), each view's dock (its view says how it starts), the active
 * layer (the drawing's), what the person chose for every drawing (the theme, the readable names) and what the
 * stage reports of itself (the zoom, a gesture, a capture, the toasts).
 */
export function freshSession() {
  return {
    tool: 'select',
    placing: null,
    selection: { nodeIds: [], edgeIds: [] },
    pickedHomeLoopId: null,
    findingsListedOf: null,
    hoveredNodeId: null,
    hoveredEdgeId: null,
    soloRestore: null,
    viewMode: '2d',
    projection: 'perspective',
    focusLayerIds: [],
    standOut: null,
    asideLayerIds: [],
    asidePerson: { of: [], ids: [] },
    dive: true,
    reveal: false,
    ghostLayerIds: [],
    pinnedLayerId: null,
    shownNodeIds: null,
    sidePanel: 'design',
    scenarioId: null,
    lens: { ...START_LENS },
    presenting: false,
    buildOnly: false,
    record: false,
    shownBy: null,
    phaseAt: null,
    phaseHolds: null,
    layerCutId: null,
    layerCutHeldId: null,
    waits: true,
    waitCard: null,
    gizmo: true,
    editing: null,
    renamingLayerId: null,
    renamingDocument: false,
    renamingDiagram: false,
    showUI: true,
    panels: { layers: true, inspector: true },
    dialog: null,
  } satisfies Partial<UIState>
}

const FRESH = freshSession()

/** What the store starts the view with: the kept one, its lens and its dock. */
const START_VIEW = admitted(keptFactoryView(), { lens: FRESH.lens, dock: savedDocks() })

export const useUI = create<UIState>()((set, get) => ({
  ...FRESH,
  dive: savedSwitch(DIVE_KEY, FRESH.dive),
  reveal: savedSwitch(REVEAL_KEY, FRESH.reveal),
  appMode: savedChoice<AppMode>(INTERFACE_KEY, ['factory', 'basic'], 'factory'),
  factoryView: START_VIEW.factoryView,
  lens: START_VIEW.lens,
  dock: START_VIEW.dock,
  waits: savedSwitch(WAITS_KEY, FRESH.waits),
  names: savedSwitch(NAMES_KEY, true),
  roomLight: savedSwitch(ROOM_LIGHT_KEY, true),
  activeLayerId: '',
  diagramTransition: null,
  gesture: null,
  zoomPercent: 100,
  theme: initialTheme(),
  exporting: false,
  filmShowsTools: false,
  filmShowsHover: false,
  filmSelection: null,
  filmHover: null,
  filmLayerId: null,
  filmCard: null,
  toasts: [],

  setTool: (tool) => set({ tool, placing: tool === 'place' ? get().placing : null }),

  startPlacing: (spec) => set({ tool: 'place', placing: spec }),

  select: (ids, opts) => {
    const nodeIds = ids.nodeIds ?? []
    const edgeIds = ids.edgeIds ?? []
    const current = get().selection
    if (opts?.toggle) {
      const flip = (have: ID[], incoming: ID[]) => {
        const out = new Set(have)
        for (const id of incoming) {
          if (out.has(id)) out.delete(id)
          else out.add(id)
        }
        return [...out]
      }
      set({ selection: { nodeIds: flip(current.nodeIds, nodeIds), edgeIds: flip(current.edgeIds, edgeIds) }, pickedHomeLoopId: null })
    } else if (opts?.additive) {
      set({
        selection: {
          nodeIds: uniq([...current.nodeIds, ...nodeIds]),
          edgeIds: uniq([...current.edgeIds, ...edgeIds]),
        },
        pickedHomeLoopId: null,
      })
    } else {
      set({ selection: { nodeIds: uniq(nodeIds), edgeIds: uniq(edgeIds) }, pickedHomeLoopId: null })
    }
  },

  clearSelection: () => {
    const { selection, pickedHomeLoopId } = get()
    if (selection.nodeIds.length || selection.edgeIds.length) set({ selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: null })
    else if (pickedHomeLoopId !== null) set({ pickedHomeLoopId: null })
  },

  pickHomeLoop: (id) => {
    if (id === null) set({ pickedHomeLoopId: null })
    else set({ pickedHomeLoopId: id, selection: { nodeIds: [], edgeIds: [] } })
  },

  listFindingsOf: (drawing) => {
    if (get().findingsListedOf !== drawing) set({ findingsListedOf: drawing })
  },

  setHovered: (hover) =>
    set((s) => ({
      hoveredNodeId: hover.nodeId === undefined ? s.hoveredNodeId : hover.nodeId,
      hoveredEdgeId: hover.edgeId === undefined ? s.hoveredEdgeId : hover.edgeId,
    })),

  setActiveLayer: (id) => set({ activeLayerId: id, pinnedLayerId: id }),
  setPinnedLayer: (pinnedLayerId) => {
    if (get().pinnedLayerId !== pinnedLayerId) set({ pinnedLayerId })
  },
  showOnly: (nodeIds, by = 'person') => {
    const { phaseHolds, shownNodeIds, shownBy } = get()
    if (phaseHolds) {
      const under = shownUnderPhase(phaseHolds, nodeIds, by)
      if (under.shownNodeIds !== shownNodeIds || under.shownBy !== shownBy) set(under)
      return
    }
    const shown = nodeIds && nodeIds.length > 0 ? uniq(nodeIds) : null
    set({ shownNodeIds: shown, shownBy: shown && by !== 'phase' ? by : null })
  },
  showPhase: (phaseAt) => {
    if (get().phaseAt !== phaseAt) set({ phaseAt })
  },
  holdPhase: (holds) => {
    const { phaseHolds: held, shownNodeIds, shownBy } = get()
    if (!holds) {
      if (held) set({ phaseHolds: null, ...(shownBy === 'phase' ? { shownNodeIds: null, shownBy: null } : {}) })
      return
    }
    const chosen = held?.phase === holds.phase && (shownBy === 'person' || shownBy === 'story') ? shownNodeIds : null
    set({ phaseHolds: holds, ...shownUnderPhase(holds, chosen, shownBy ?? 'phase') })
  },
  setLayerCut: (layerCutId) => {
    if (get().layerCutId !== layerCutId) set({ layerCutId })
  },
  holdLayerCut: (layerCutHeldId) => {
    if (get().layerCutHeldId !== layerCutHeldId) set({ layerCutHeldId })
  },
  setSidePanel: (sidePanel) => set({ sidePanel }),
  setAppMode: (appMode) => {
    if (get().appMode === appMode) return
    saveText(INTERFACE_KEY, appMode)
    set(appMode === 'basic' ? { appMode } : { appMode, record: false })
  },
  setFactoryView: (factoryView) => {
    if (get().factoryView === factoryView) return
    // A text that is neither one of the five nor an added view's id is no view: the open view stays as it is.
    if (!isBuiltInView(factoryView) && !isAddedView(factoryView)) return
    saveText(FACTORY_VIEW_KEY, factoryView)
    set(admitted(factoryView, get()))
  },
  setScenario: (scenarioId) => {
    if (get().scenarioId !== scenarioId) set({ scenarioId })
  },
  setLens: (lens) => {
    const { factoryView, lens: all } = get()
    if (all[factoryView] !== lens) set({ lens: { ...all, [factoryView]: lens } })
  },
  setPresenting: (presenting) => {
    if (get().presenting !== presenting) set({ presenting })
  },
  setBuildOnly: (buildOnly) => {
    if (get().buildOnly !== buildOnly) set({ buildOnly })
  },
  setRecord: (record) => {
    if (get().record !== record) set({ record })
  },
  setDock: (patch) => {
    const { factoryView, dock: all } = get()
    const now = all[factoryView]
    const next: DockState = {
      open: patch.open ?? now.open,
      height: patch.height === undefined || !Number.isFinite(patch.height) ? now.height : Math.max(DOCK_MIN_HEIGHT, Math.round(patch.height)),
    }
    if (next.open === now.open && next.height === now.height) return
    const dock = { ...all, [factoryView]: next }
    // Kept in the browser: the docks it keeps already and the one that is changed now, not the other views'. Not
    // in the simple UI (UI-v2), where a dock that is opened is the page's own: what the classic UI keeps stays as it is.
    const kept = keptDocks()
    if (!leanInUse()) saveText(DOCK_KEY, JSON.stringify(Object.fromEntries(FACTORY_VIEWS.filter((view) => view === factoryView || kept[view]).map((view) => [view, dock[view]]))))
    set({ dock })
  },
  putDocksBack: (starts) => {
    // A dock that stands as its view starts it is no choice of the person's: nothing is kept for it (`keptDocks`).
    if (!leanInUse() && Object.keys(keptDocks()).length > 0) saveText(DOCK_KEY, '{}')
    const all = get().dock
    if (FACTORY_VIEWS.some((view) => all[view].open !== starts[view].open || all[view].height !== starts[view].height)) set({ dock: { ...all, ...starts } })
  },
  setWaits: (waits) => {
    if (get().waits === waits) return
    saveSwitch(WAITS_KEY, waits)
    set({ waits })
  },
  setNames: (names) => {
    if (get().names === names) return
    saveSwitch(NAMES_KEY, names)
    set({ names })
  },
  setRoomLight: (roomLight) => {
    if (get().roomLight === roomLight) return
    saveSwitch(ROOM_LIGHT_KEY, roomLight)
    set({ roomLight })
  },
  setWaitCard: (waitCard) => {
    if (!sameWaitCard(get().waitCard, waitCard)) set({ waitCard })
  },
  setSoloRestore: (restore) => set({ soloRestore: restore }),
  setViewMode: (viewMode) => set({ viewMode }),
  setProjection: (projection) => set({ projection }),
  setFocusLayers: (ids) => set({ focusLayerIds: uniq(ids) }),
  setStandOut: (chosen) => {
    if (chosen === null && get().standOut === null) return
    const start = chosen?.start === undefined ? null : { start: chosen.start }
    set({ standOut: chosen && { nodeIds: new Set(chosen.nodeIds), edgeIds: new Set(chosen.edgeIds), ...start } })
  },
  setLayersAside: (ids, byPerson = []) =>
    set((s) => {
      if (ids.length === 0 && s.asideLayerIds.length === 0) return s
      const aside = uniq(ids)
      const theirs = new Set(byPerson)
      return { asideLayerIds: aside, asidePerson: { of: aside, ids: aside.filter((id) => theirs.has(id)) } }
    }),
  toggleFocusLayer: (id) =>
    set((s) => {
      const focusLayerIds = s.focusLayerIds.includes(id) ? s.focusLayerIds.filter((x) => x !== id) : [...s.focusLayerIds, id]
      return { focusLayerIds }
    }),
  // An export switches these for its own pictures and back again: only the user's choice is remembered.
  setDive: (dive) => {
    if (!get().exporting) saveSwitch(DIVE_KEY, dive)
    set({ dive })
  },
  setReveal: (reveal) => {
    if (!get().exporting) saveSwitch(REVEAL_KEY, reveal)
    set({ reveal })
  },
  setGhostLayers: (ids) => {
    const current = get().ghostLayerIds
    if (ids.length !== current.length || ids.some((id) => !current.includes(id))) set({ ghostLayerIds: [...ids] })
  },
  setDiagramTransition: (diagramTransition) => set({ diagramTransition }),
  setGizmo: (gizmo) => set({ gizmo }),
  setEditing: (editing) => set({ editing }),
  setRenamingLayer: (renamingLayerId) => set({ renamingLayerId }),
  setRenamingDocument: (renamingDocument) => set({ renamingDocument }),
  setRenamingDiagram: (renamingDiagram) => set({ renamingDiagram }),
  setGesture: (gesture) => {
    if (get().gesture !== gesture) set({ gesture })
  },
  setZoomPercent: (zoomPercent) => {
    const rounded = Math.round(zoomPercent)
    if (get().zoomPercent !== rounded) set({ zoomPercent: rounded })
  },

  setTheme: (theme) => {
    writeItem(THEME_KEY, theme)
    set({ theme })
  },

  setShowUI: (showUI) => set({ showUI }),
  togglePanel: (panel) => set((s) => ({ panels: { ...s.panels, [panel]: !s.panels[panel] } })),
  openDialog: (dialog) => set({ dialog }),
  setExporting: (exporting) => set({ exporting }),

  toast: (message, tone = 'info', more = {}) => {
    const { stays = false, action } = more
    const life = messageLife(message, tone, action !== undefined)
    // The same thing said again while it is still up is not said twice: it stays up for as long again.
    const up = get().toasts.find((t) => t.message === message && t.tone === tone)
    const id = up ? up.id : ++toastSeq
    if (!up) {
      // A toast that makes way for this one leaves the pile with its timer.
      for (const pushed of get().toasts.slice(0, -3)) stopToastTimer(pushed.id)
      set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone, ...(action !== undefined && { action }), ...(stays && { stays }) }] }))
    }
    stopToastTimer(id)
    if (stays) return
    toastTimers.set(
      id,
      setTimeout(() => {
        toastsRunningOut.add(id)
        get().dismissToast(id)
        toastsRunningOut.delete(id)
      }, life),
    )
  },

  dismissToast: (id) => {
    stopToastTimer(id)
    if (get().toasts.some((t) => t.id === id)) set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  },
}))

/**
 * For the places that set the open view round the setter (the address's `?view=`, which is not remembered):
 * `useUI.setState(withView(view))`. The same three keys the setter lays, so `lens[factoryView]` and
 * `dock[factoryView]` are there for every view the store was ever told to open.
 */
export function withView(view: AnyView): Pick<UIState, 'factoryView' | 'lens' | 'dock'> {
  return admitted(view, useUI.getState())
}
