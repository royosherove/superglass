import { clampOffset, isCompassSide } from '../geometry/outline'
import { withBarsInHand, withSankeysSettled } from '../geometry/sankeySettle'
import { clamp, END_RISE_BOUNDS } from '../model/geometry'
import { current, freeze, produce } from 'immer'
import { create } from 'zustand'
import type { StateCreator } from 'zustand'
import { conceptById, createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import { loopLogicOf } from '../model/loopLogic'
import { canEnter, contentOf, countLinks, newSubDiagram, subDiagramNameFor, subDiagramsOf, trailOf } from '../model/diagrams'
import { followDecisions } from '../model/decisionsFollow'
import { homeLoopsCopied, layCopies, loopsOfCopies } from '../model/copy'
import type { CopiesLaid } from '../model/copy'
import type { Fragment } from '../model/copy'
import { changeExplanation, explainItems, withoutUnshown } from '../model/explanation'
import { adoptChanges, BUILT_IN_SCENARIOS, createScenario, DEFAULT_FACTORY_DOC, noteDashSaid, relookAtShapes, staysOut, withoutRefs } from '../model/factory'
import { settleGroups } from '../model/group'
import { countedOnce, grewPastABound, holdsNoMore } from '../model/held'
import { createHomeLoop, dropHomeLoops, homeLoopsOf, patchedHomeLoop, putHomeLoop, withoutLostHomeLoops } from '../model/homeLoop'
import { homeLoopsNotCopiedSentence } from '../model/homeLoopTravel'
import { noteHeadsSaid } from '../model/headsSaid'
import type { SaidHeads } from '../model/headsSaid'
import { newId } from '../model/ids'
import { withoutLostInsides } from '../model/insideEnds'
import { applyIsland } from '../model/layerIsland'
import type { Island } from '../model/layerIsland'
import { addLayerAt, moveLayerAt, takeLayerAt } from '../model/layerList'
import { applyLayerMerge, layerIndex, planLayerMerge } from '../model/layers'
import { keepSheetBox } from '../model/layerSheet'
import type { SheetBox } from '../model/layerSheet'
import { dropEmptyLayers, layersLeftEmpty, thingsOnLayers } from '../model/layersLeft'
import { applyLayerSplit, letGoOfSplitBox, planLayerSplit } from '../model/layerSplit'
import { nameTyped } from '../model/line'
import type { Movie } from '../model/movie'
import { diagramIn, ownEntry } from '../model/ownEntry'
import { editFromPhase } from '../model/phaseEdit'
import { earliestOf, layPhases, layRemoval, phaseOfNew, planRemovePhase, planSetPhaseOf, planSetPhases, withoutStrayChanges } from '../model/phases'
import type { MarksPlanned, MergeInto, PhaseInput, PhasesPlanned, RemovalPlanned } from '../model/phases'
import { withPrompt } from '../model/prompt'
import { barsOf, patchedSankey, sankeyOf, sankeysCarried, sankeysHeld, sankeysOf, withSankey } from '../model/sankey'
import { themeDealt } from '../model/sankeyColours'
import type { SankeyPatch } from '../model/sankey'
import { sankeysCopied } from '../model/sankeyTravel'
import type { SankeysLeft } from '../model/sankeyTravel'
import { renameSavedView } from '../model/savedViewNamed'
import { shapesBecome } from '../model/shapesBecome'
import { shapesSettled } from '../model/shapesSettled'
import { kindsSettled } from '../model/wentWithKind'
import { asDrawn, sameInEveryValue, stageGapsOf, withStageGaps } from '../model/stageGaps'
import type { StageGaps } from '../model/stageGaps'
import { markStartView } from '../model/startView'
import { boundMetBy, withShapeTextSize } from '../model/textSize'
import type { TextSizeBound } from '../model/textSize'
import { applyShapeTheme, shapeThemeOf } from '../model/themes'
import { isAlready, takeMeaning } from '../model/become'
import { bodyParts } from '../solid/body'
import { handWins } from '../look/hand'
import { layerIntoBrand } from '../look/brand'
import { blockTurned, connectorJoins, joinsLook } from '../look/joins'
import { keptOf, withKept } from '../look/kept'
import { applyLook, shapeIntoLook, shapeOutOfLook } from '../look/palette'
import type { LookAsked, LookCount } from '../look/palette'
import { applyInsert, isRefusal, landedBy, planInsert } from '../model/block'
import type { Block, InsertAt, InsertHints } from '../model/block'
import { applyWrap, readyWrap } from '../model/wrap'
import type { WrapAs } from '../model/wrap'
import type {
  ArchDocument,
  CameraPose,
  Color,
  DiagramFrame,
  DocSettings,
  EdgeItem,
  EdgePatch,
  Explanation,
  FactoryDoc,
  HomeLoop,
  HomeLoopPatch,
  ID,
  KindChoice,
  LayerPatch,
  NodeItem,
  NodePatch,
  NodeStyle,
  RunSummary,
  Scenario,
  ScenarioChange,
  SimSettings,
  SubDiagram,
  WhatIf,
  WorkKind,
  WorkKindId,
} from '../model/types'
import { drawnApart, editOnStage, goesWhenLetGo, handHolds } from './apartOnStage'
import { LAYERS_APART_SAYS } from './layersApartSays'
import { writesPlaces } from './placesWritten'
import { useUI } from './uiStore'

/**
 * The document store: the single source of truth for the diagram, with undo/redo.
 *
 * Every change goes through `apply(recipe)` (an immer recipe), which records one undo step.
 * With `fromPhaseOn` and a later phase in hand (`phaseForNew`) the recipe runs on the drawing as that phase draws
 * it, and what it changes is written from that phase on (model/phaseEdit.ts); without it, and with no later
 * phase in hand, the recipe runs on the document itself.
 * With `laysLook` the step is the look of the whole drawing being laid: every colour that it writes is the
 * look's, and what the look keeps beside one stays (look/hand.ts).
 * With `byHand` the step is a hand that moves shapes or sets how tall they stand: a step of a drag that is held,
 * an arrow key, a row of the options. A bar of a Sankey that it moves stays where it is put, and as tall as it
 * is made (geometry/sankeySettle.ts); moved by any other step it is laid
 * again, also by a step of the same bracket: the word is of the step.
 * Outside a bracket such a step that leaves the drawing saying what it said records nothing, and with `history`
 * off one that brings the drawing back to what the last step of the history holds takes that step back.
 * While the flat view draws the layers apart (./apartOnStage.ts) a change that writes a place is not kept, and
 * says so; a bracket in which one was not kept ends as a cancelled one. Two words let it be kept: with
 * `placesOfFile` the step takes its places from the document and not from the stage; with `placesOfStage` the
 * recipe runs on the drawing as the stage draws it, and each place that it changes is written at the place that
 * belongs to it in the file (model/apartEdit.ts). In a bracket each layer is drawn where it was at `begin()`, and
 * where it belongs once the bracket is closed.
 * For continuous gestures (dragging, sliders) wrap the changes in `begin()` … `commit()` so the
 * whole gesture becomes a single undo step; `cancel()` restores the state from before `begin()`, the
 * "unsaved changes" mark included. A gesture that ends with the document saying what it said at `begin()`
 * ends as a cancelled one. Undo and redo wait while a gesture is open.
 *
 * A step through the history restores the diagram as it was, and the diagram that was open on the stage with
 * it; the way the data flow is watched (speed, counters) is not part of that. `historyStep()` tells a listener
 * that the change it is called for is such a step.
 */

/** How many undo steps are kept. */
export const HISTORY_LIMIT = 200

export type { Fragment }

/**
 * What `updateSettings` lays. The size of the text on shapes is not among it: that number changes together with
 * the shapes, by `setShapeTextSize` alone. Nor is the look of the drawing with the canvas colour that it
 * replaced: the two are written together with the colours of the look.
 */
export type SettingsPatch = Partial<Omit<DocSettings, 'sim' | 'shapeFontSize' | 'palette' | 'paletteOver'>> & { sim?: Partial<SimSettings> }

/** What `setSankeyLook` changes of a Sankey: the word of its style, the word of its colours, how far each column steps down in 3D. */
export type SankeyLook = Pick<SankeyPatch, 'style' | 'theme' | 'fall'>

/** The settings that `updateSettings` takes off the drawing where a patch says undefined for them. */
const TAKEN_OFF = ['connectorFontSize', 'layerFontSize', 'gridColor', 'gridStyle', 'bundles', 'layersApart'] as const

export interface DocState {
  doc: ArchDocument
  past: ArchDocument[]
  future: ArchDocument[]
  /** Increments on every document change, handy for cheap "did anything change" subscriptions. */
  revision: number
  /** True when there are changes since the document was last saved to a file / loaded. */
  dirty: boolean

  /* history */
  apply: (recipe: (draft: ArchDocument) => void, opts?: { history?: boolean; fromPhaseOn?: boolean; laysLook?: boolean; byHand?: boolean; placesOfFile?: boolean; placesOfStage?: boolean }) => void
  begin: () => void
  commit: () => void
  cancel: () => void
  inGesture: () => boolean
  /**
   * For whoever puts documents on the stage that are not the user's own work (a remote change gliding in shows
   * frames in between two versions): the open gesture now counts as having begun on `doc`, so its undo step, and
   * a cancel, go back to that document instead of to a frame that was only passing through. True when a gesture
   * was open; false, changing nothing, when none is.
   */
  rebaseGesture: (doc: ArchDocument) => boolean
  /** One step back. Does nothing while a gesture is open: the drag or slider that is held stays one step. */
  undo: () => void
  /** One step forward again. Does nothing while a gesture is open. */
  redo: () => void

  /* the room under layers: how the stage stands, no part of the drawing. None of these is a step of Undo or sets the unsaved mark. */
  /** The room that stands under the layers of the diagram on the stage, by the layer's id; a layer with none has no entry. */
  layerGaps: () => StageGaps
  /**
   * Lays room under one layer of the diagram on the stage, as the model reckons it: 0 takes it away, and the
   * lowest layer and an id that is no layer take none.
   */
  setLayerGap: (layerId: ID, gap: number) => void
  /** Takes the room under every layer away. */
  lowerAllLayers: () => void

  /* document */
  setDocument: (doc: ArchDocument) => void
  newDocument: (name?: string) => void
  renameDocument: (name: string) => void
  updateSettings: (patch: SettingsPatch) => void
  /**
   * Draws the whole document (every diagram in it) in another shape theme: one undo step. Concept shapes are
   * re-skinned; nothing else changes. See model/themes.ts.
   */
  setShapeTheme: (themeId: string) => void
  /**
   * Turns the whole drawing (every diagram in it) to a look, or with `none` takes the look off again: the
   * colours and the two settings that keep the way back, as one undo step; no step where nothing changes.
   * Answers what turned, with the colours of a person's own that became automatic and that `none` does not
   * give back. See look/palette.ts.
   */
  setDrawingLook: (look: LookAsked) => LookCount
  /**
   * Sets the size of the text on the shapes of the drawing, as the size of the name on a plain box, and sizes
   * every text on every shape of the document in the same share (model/textSize.ts): one undo step. Nothing is
   * written where the drawing says that number already. Nothing is written either where the change would bring
   * a text that stands inside the bounds of a text size to one of them: the answer then names that bound, and is
   * null otherwise.
   */
  setShapeTextSize: (size: number) => TextSizeBound | null
  markSaved: () => void

  /* layers */
  addLayer: (opts?: { relativeTo?: ID; where?: 'above' | 'below'; name?: string }) => ID
  removeLayer: (id: ID) => void
  updateLayer: (id: ID, patch: LayerPatch) => void
  /**
   * Makes those layers keep that box of their sheet, or none (null): a sheet with none is worked out from its
   * shapes. A locked layer among them keeps what it has: its sheet is sized by no caller.
   */
  keepLayerSheetBox: (ids: readonly ID[], box: SheetBox | null) => void
  /** Moves a layer to a new index in the bottom → top stack. */
  moveLayer: (id: ID, toIndex: number) => void
  /**
   * Merges layers into one, as an image editor does: every shape of the others moves to the layer that stays,
   * where it stood, and the others go. The layer that stays is `into` when it is one of them, else the topmost
   * of them; it keeps its own name, colour, lock and visibility. One undo step. Returns the id of the layer
   * that stays, or null when fewer than two of the ids are layers of the open diagram.
   */
  mergeLayers: (ids: readonly ID[], into?: ID) => ID | null
  /**
   * Splits a layer: the shapes of `selected` that stand on it and are not locked go to a new layer that stands
   * beside it on the same storey, and with none of them the new layer is empty (model/layerSplit.ts). One undo
   * step. Returns the id of the new layer, or null where the layer cannot be split or the diagram holds as
   * many layers as it may.
   */
  splitLayer: (id: ID, selected: readonly ID[]) => ID | null
  /**
   * Makes an island: a new layer beside the layers of a floor, named and coloured as a layer that is added, with
   * the box of its sheet, and the shapes `ids` on it, each where it stood (model/layerIsland.ts). One undo step.
   * Returns the id of the new layer, or null where the diagram took no layer more.
   */
  addIsland: (island: Island, ids: readonly ID[]) => ID | null
  duplicateLayer: (id: ID) => ID | null

  /* nodes */
  addNode: (input: NewNodeInput) => ID
  updateNode: (id: ID, patch: NodePatch) => void
  updateNodes: (ids: readonly ID[], patch: NodePatch | ((node: NodeItem) => NodePatch)) => void
  /**
   * Turns shapes into another shape, a ready-made one (a concept of the catalogue, AWS's services among them) or
   * a plain outline, by the rule a script's `updateShape` follows (model/become.ts): what was still as the old
   * sort made it becomes as the new sort makes it, what a person changed since is kept, and a turned shape that
   * becomes one of AWS's icons stands upright. With a later phase in hand the shapes are that from that phase
   * on and every earlier phase keeps them as they were (`fromPhaseOn`). The act ends as a file is read
   * (model/shapesSettled.ts). One undo step; nothing for a choice that is none.
   */
  becomeShape: (ids: readonly ID[], choice: KindChoice) => void
  /**
   * Says what figures of parts are, by the id of a concept that is no zone, or takes that back with null: each
   * keeps its parts, its size and its colours (`takeMeaning` of model/become.ts). In every phase. One undo step.
   */
  sayWhatItIs: (ids: readonly ID[], concept: ID | null) => void
  /** Removes nodes and every edge attached to them. */
  removeNodes: (ids: readonly ID[]) => void
  moveNodesToLayer: (ids: readonly ID[], layerId: ID) => void

  /* edges */
  /** Returns null when the edge would be invalid (missing node or a self-loop). */
  addEdge: (input: NewEdgeInput) => ID | null
  updateEdge: (id: ID, patch: EdgePatch) => void
  updateEdges: (ids: readonly ID[], patch: EdgePatch) => void
  /** Lays the arrowheads a person picked for these connectors and marks them as said: they stay where the app lays a look anew. */
  sayEdgeHeads: (ids: readonly ID[], heads: SaidHeads) => void
  removeEdges: (ids: readonly ID[]) => void

  /* loops (model/homeLoop.ts has their rules): each of the four is one undo step, and one that is refused changes nothing */
  /** A new loop between two shapes of the open diagram, in the next colour at its home unless one is given. Null: a rule of a loop says no. */
  addHomeLoop: (input: Pick<HomeLoop, 'home' | 'end'> & { color?: Color }) => ID | null
  /** A new shape and a loop from `homeId` to it, in one step. It answers the loop's id; null, and no shape, where a rule of a loop says no. */
  addHomeLoopWithEnd: (node: NodeItem, homeId: ID) => ID | null
  /** Changes a loop's home, end or colour, its texts, its hidden trip or its width. False, and nothing done, where there is no such loop or the changed loop breaks a rule. */
  updateHomeLoop: (id: ID, patch: HomeLoopPatch) => boolean
  removeHomeLoop: (id: ID) => void

  /* Sankeys (model/sankey.ts has their rules) */
  /**
   * Changes the look of these Sankeys of the open diagram: the word of the style, the word of the colours and how
   * far each column steps down in 3D. One undo step for all of them, in which their bars and bands follow. A
   * Sankey that is not there, and one whose changed record breaks a bound, is passed by; no step where none changes.
   *
   * Colours that deal other fills than the ones that stood write them into the bars in the same step, into each
   * bar as it was drawn where the drawing is in a look. Answers how many colours of a person's own they replaced.
   */
  setSankeyLook: (ids: readonly ID[], look: SankeyLook) => number
  /** Writes what a Sankey of the open diagram counts, in one undo step; null says plain numbers again. Whether it changed: not a unit past its bound, nor the one that stands. */
  setSankeyUnit: (id: ID, unit: string | null) => boolean

  /* bulk */
  removeItems: (nodeIds: readonly ID[], edgeIds: readonly ID[]) => void
  /**
   * Inserts copies of a fragment with fresh ids. Edges whose ends are not both in the fragment are dropped.
   * `offset` shifts positions; `layerId` forces every node onto one layer (otherwise nodes keep their layer when
   * it still exists, else fall back to `fallbackLayerId`). A copy is a new thing: it comes in with the phase in
   * hand. Copied bars with the bands between them are a Sankey of their own: by the records that the fragment
   * brings, and where it brings none by those of this drawing, whose shapes they then are. `placesOf` says whose
   * places the fragment has, where the flat view draws the layers apart (`apply`).
   */
  insertFragment: (
    fragment: Fragment,
    opts: { offset?: { x: number; z: number }; layerId?: ID; fallbackLayerId: ID; placesOf?: 'file' | 'stage' },
  ) => CopiesLaid

  /* saved views */
  saveView: (name: string, pose: CameraPose) => ID
  removeView: (id: ID) => void
  renameView: (id: ID, name: string) => void
  /**
   * Says which saved view the drawing opens with (model/startView.ts), in one undo step: a view's id marks that
   * view; a camera is kept as the view named "Start view" and marks it; null takes the mark off. Answers the id of
   * the marked view, or null. Each diagram has its own: inside a shape's diagram it is that diagram's views that are marked.
   */
  setStartView: (to: ID | CameraPose | null) => ID | null

  /* AI factory: scenarios, kinds of work, office hours, kept runs (see model/factory.ts) */
  /** Adds a scenario to the document, at `index` (default: the end), and returns its id. One undo step. */
  addScenario: (input?: Partial<Omit<Scenario, 'id'>>, index?: number) => ID
  /** Changes a scenario of the document: the fields given, or whatever the recipe does to it. One undo step. */
  updateScenario: (id: ID, change: Partial<Omit<Scenario, 'id'>> | ((draft: Scenario) => void)) => void
  removeScenario: (id: ID) => void
  /**
   * Replaces the document's movies (model/movie.ts). Every change of a movie is a pure function of
   * src/factory/movie/edit.ts, laid by this one action. One undo step.
   */
  setMovies: (movies: Movie[]) => void
  moveScenario: (id: ID, toIndex: number) => void
  /** Copies a scenario of the document, or a built-in one, into the document and returns the copy's id; null when there is no such scenario. */
  duplicateScenario: (id: ID) => ID | null
  /*
   * What-ifs (docs/design/ai-factory-spec.md, 3.4). Each is one undo step, and each is about a scenario of the
   * document's own: for a built-in one nothing happens (copy it into the document first).
   */
  setWhatIf: (scenarioId: ID, whatIf: WhatIf) => void          // adds it, or replaces the one with that id
  removeWhatIf: (scenarioId: ID, whatIfId: ID) => void
  /** Writes every change of a what-if into the shapes and connectors it names and removes the what-if. One step. */
  adoptWhatIf: (scenarioId: ID, whatIfId: ID) => void
  /** Adds a kind of work to the document, or replaces the one with that id. */
  setWorkKind: (kind: WorkKind) => void
  /** Removes one of the document's own kinds. Connectors, shapes and scenario starts that named it go back to their default. */
  removeWorkKind: (id: WorkKindId) => void
  /** Sets the office hours of the document: one undo step. */
  updateFactory: (patch: Partial<Pick<FactoryDoc, 'office'>>) => void
  /** Keeps the summary of a run to compare with later. Not an undo step: a record of what was seen, not design. At most 20: the oldest goes. */
  keepRun: (summary: RunSummary) => void
  /** Not an undo step. */
  removeKeptRun: (id: ID) => void

  /* sub-diagrams: a shape "explodes" into a diagram of its own (see model/diagrams.ts) */
  /**
   * Gives a shape of the open diagram an empty diagram of its own and returns that diagram's id (one undo step).
   * When the shape already has one, returns its id and changes nothing. Null when the shape does not exist.
   */
  createSubDiagram: (nodeId: ID, name?: string) => ID | null
  /**
   * Points shapes of the open diagram at a sub-diagram, or at none with `null` (one undo step). Several shapes may
   * share one sub-diagram. Sub-diagrams that no shape points at any more are removed.
   */
  linkSubDiagram: (nodeIds: readonly ID[], diagramId: ID | null) => void
  /**
   * Wraps shapes of the open diagram in one new shape (a concept or a basic kind, with its name), which stands
   * where they stood, on `as.layerId` or the layer that holds most of them: they and the connectors between
   * them become the diagram inside it, the connectors to other shapes end at it, and the scenarios follow
   * (`planWrap` and `applyWrap` in model/wrap.ts). One undo step. Returns the new shape's id, or null, with
   * nothing changed, when fewer than two of the ids are shapes of the open diagram, when `as.layerId` is no
   * layer one of them stands on, and when the document holds as many diagrams as a file may.
   */
  wrapNodes: (ids: readonly ID[], as: WrapAs, sankeysLeft?: (left: SankeysLeft) => void) => ID | null
  /**
   * Inserts a block into the open diagram where `at` says: in free room, wired, its steps in the stories, what
   * lands coming in with the phase in hand (`planInsert` and `applyInsert` in model/block.ts) and in the look of
   * the drawing (`blockTurned` in look/joins.ts). One undo step.
   * Returns the ids of the shapes that landed, or null, with nothing changed, where the block cannot land as asked.
   */
  insertBlock: (block: Block, at: InsertAt, hints?: InsertHints) => ID[] | null
  /**
   * Phases (model/phases.ts). Each of the three actions is one undo step, however many phases or things it
   * changes. `setPhases` makes or changes the phases its inputs name (by id, else by name) and answers their
   * ids; `removePhase` answers what became of the things that named the phase, in counts, and what it deleted
   * (`into`: its changes merged into the phase before or the phase after, and what is then in no phase at all
   * deleted; no way: nothing is deleted); `setPhaseOf` gives shapes and connectors of the open diagram a phase to come in with
   * and one to be gone from (null: none), and answers how many changed. Each answers its plan: where the plan
   * is refused nothing is changed and the answer says why.
   */
  setPhases: (inputs: readonly PhaseInput[]) => PhasesPlanned
  removePhase: (id: ID, into?: MergeInto) => RemovalPlanned
  setPhaseOf: (items: { nodes: readonly ID[]; edges: readonly ID[] }, marks: { phase?: ID | null; until?: ID | null }) => MarksPlanned
  /**
   * The phase a new shape or connector comes in with: the one a person has in hand, null for none (then a new
   * thing is there from the first). Not of the document and never undone.
   */
  phaseForNew: ID | null
  setPhaseForNew: (id: ID | null) => void
  renameSubDiagram: (diagramId: ID, name: string) => void
  /**
   * Opens the shape's sub-diagram on the stage: from now on `doc.layers / nodes / edges / views` are that
   * diagram's. Navigation is not an undo step. False when the shape has no sub-diagram or it is already open.
   * Prefer `openDiagramOf` in scene/diagramTransition.ts, which animates and keeps the editor state tidy.
   */
  enterDiagram: (nodeId: ID) => boolean
  /**
   * Closes the open sub-diagram and returns to the diagram underneath. Returns the id of the shape that was
   * exploded to get in, or null when the root is already open. Prefer `closeDiagram` in scene/diagramTransition.ts.
   */
  exitDiagram: () => ID | null
  /**
   * Takes back a stray explode: when the shape's diagram was created by the latest undo step, nothing has been
   * done since, the diagram is still empty and no other shape opens it, the diagram is removed, the shape no
   * longer explodes and that undo step is dropped, so the document and its history are as they were before
   * (unsaved changes and the steps waiting to be redone included). True when it did; false, changing nothing, in
   * every other case. Not an undo step.
   */
  discardEmptySubDiagram: (nodeId: ID) => boolean

  /* explanations: a person's own words on shapes and connectors (see model/explanation.ts) */
  /**
   * Says which explanation shapes and connectors of the open diagram show (one undo step): an `Explanation` is
   * stored and named on them, an id names one the document has, null takes the name off. An explanation that
   * no item shows any more leaves the document in the same step, as it does with every other edit.
   */
  explain: (nodeIds: readonly ID[], edgeIds: readonly ID[], what: Explanation | ID | null) => void
  /**
   * Changes the explanation of this id for every item that shows it, in any diagram (one undo step). With no
   * block it leaves them all.
   */
  setExplanation: (explanation: Explanation) => void
}

function applyNodePatch(node: NodeItem, patch: NodePatch): void {
  const { style, size, position, sim, factory, ...rest } = patch
  Object.assign(node, rest)
  if (style) Object.assign(node.style, style)
  // A label that a hand changes keeps the prompt of its shape before its first line.
  if (rest.label !== undefined) node.label = withPrompt(rest.label, node.style?.prompt)
  if (size) Object.assign(node.size, size)
  if (position) Object.assign(node.position, position)
  if (sim) node.sim = { ...node.sim, ...sim }
  if (factory) setBag(node, mergeFactory(node.factory, factory))
}

/** What the style of a connector may leave unsaid: the size of its text (its drawing's then), the colour of its text and of the plate under it, the word for its moving line and the word for its plate. */
const UNSAID_IN_EDGE_STYLE = ['fontSize', 'textColor', 'textBackground', 'animate', 'textPlate'] as const

/** Lays the looks that connectors take where these shapes took no part in a run before and take part now (`relookAtShapes`), inside the step that is done. In Basic nothing follows. */
function linesFollow(before: ArchDocument, ids: readonly ID[]): void {
  const { doc, apply } = useDoc.getState()
  if (doc === before || useUI.getState().appMode !== 'factory') return
  const gained = ids.filter((id) => ownEntry(before.nodes, id) && ownEntry(doc.nodes, id) && staysOut(before.nodes[id]) && !staysOut(doc.nodes[id]))
  if (gained.length === 0) return
  const looks = Object.entries(relookAtShapes(before, doc, new Set(gained)).looks)
  if (looks.length > 0) apply((d) => looks.forEach(([id, look]) => Object.assign(d.edges[id], look)), { history: false })
}

function applyEdgePatch(edge: EdgeItem, patch: EdgePatch): void {
  const { style, flow, source, target, factory, ...rest } = patch
  Object.assign(edge, rest)
  // A patch that gives the chosen ends back leaves no key behind.
  if (edge.headsSaid === undefined) delete edge.headsSaid
  // A text that is emptied forgets where a person put it along the line: a text set later stands where the app puts it.
  if (rest.label === '') delete edge.labelAlong
  if (style) Object.assign(edge.style, style)
  // Dots are chosen where they are laid alone: a patch that says the heads too is the look of a role.
  if (style) noteDashSaid(edge, style.arrowEnd === undefined ? style : { dash: 'solid' })
  // A connector that gives one of these back keeps no such property.
  for (const key of UNSAID_IN_EDGE_STYLE) if (edge.style[key] === undefined) delete edge.style[key]
  if (flow) edge.flow = { ...edge.flow, ...flow }
  // An end that is given another shape lets go of the shape inside it said, unless the same patch says one.
  for (const [end, to] of [[edge.source, source], [edge.target, target]] as const) {
    if (!to) continue
    const leaves = to.nodeId !== undefined && to.nodeId !== end.nodeId
    if (leaves && !('inside' in to)) delete end.inside
    // How high the end met its shape was said for the wall of that shape: it goes too, unless the patch says one.
    if (leaves && !('rise' in to)) delete end.rise
    // The place on that shape was said for that shape: with another one, the app chooses it again unless the patch says one.
    if ((leaves || ('inside' in to && to.inside !== end.inside)) && !('insideAt' in to)) delete end.insideAt
    Object.assign(end, to)
  }
  if (factory) setBag(edge, mergeFactory(edge.factory, factory))
  tidyEnd(edge.source)
  tidyEnd(edge.target)
  // Only a loop says a logic: it goes when the ends become two shapes, and one that says nothing keeps no key.
  if (loopLogicOf(edge) === undefined) delete edge.logic
}

/**
 * Run properties are stored only where they differ from the defaults: a patch is merged field by field (a map
 * such as `outcomes` or `facts` is replaced whole), a field given as undefined is removed, so it reads as its
 * default again, and a bag that ends up empty is not kept at all.
 */
function mergeFactory<T extends object>(current: Partial<T> | undefined, patch: Partial<T>): Partial<T> | undefined {
  const next: Record<string, unknown> = { ...current }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return Object.keys(next).length > 0 ? (next as Partial<T>) : undefined
}

function setBag<T extends object>(item: { factory?: Partial<T> }, bag: Partial<T> | undefined): void {
  if (bag) item.factory = bag
  else delete item.factory
}

/** A position along a side only means something on a compass side: anywhere else it is dropped. */
function tidyEnd(end: EdgeItem['source']): void {
  if (!isCompassSide(end.side) || typeof end.offset !== 'number' || !Number.isFinite(end.offset)) delete end.offset
  else end.offset = clampOffset(end.offset)
  // A rise is held to its bounds; what is no number, and no rise at all, leaves no key behind.
  const rise = typeof end.rise === 'number' ? clamp(end.rise, END_RISE_BOUNDS.least, END_RISE_BOUNDS.most) : END_RISE_BOUNDS.least
  if (rise > END_RISE_BOUNDS.least) end.rise = rise
  else delete end.rise
  // A shape inside that was taken off leaves no key behind, and neither does the place on it.
  if (end.inside === undefined) {
    delete end.inside
    delete end.insideAt
  }
}

function uniqueLayerName(doc: ArchDocument, base: string): string {
  const names = new Set(doc.layers.map((l) => l.name))
  if (!names.has(base)) return base
  for (let i = 2; ; i++) {
    const candidate = `${base} ${i}`
    if (!names.has(candidate)) return candidate
  }
}

function nextLayerName(doc: ArchDocument): string {
  for (let i = doc.layers.length + 1; ; i++) {
    const candidate = `Layer ${i}`
    if (!doc.layers.some((l) => l.name === candidate)) return candidate
  }
}

/**
 * Removes sub-diagrams that no shape anywhere in the document points at (repeating, because removing one can
 * orphan the diagrams its own shapes pointed at). The open diagram and the ones on the trail always stay.
 */
function pruneOrphanDiagrams(d: ArchDocument): void {
  if (!d.diagrams) return
  const live = new Set<ID>(d.openDiagramId ? [d.openDiagramId] : [])
  for (const frame of d.trail ?? []) if (frame.diagramId) live.add(frame.diagramId)
  for (;;) {
    const used = new Set<ID>(live)
    const note = (nodes: Record<ID, NodeItem>) => {
      for (const n of Object.values(nodes)) if (n.explodesTo) used.add(n.explodesTo)
    }
    note(d.nodes)
    for (const frame of d.trail ?? []) note(frame.nodes)
    // The entries of the open diagram and of the trail are out of date; their live shapes were counted above.
    for (const sub of Object.values(d.diagrams)) if (!live.has(sub.id)) note(sub.nodes)
    const orphans = Object.keys(d.diagrams).filter((id) => !used.has(id))
    if (orphans.length === 0) break
    for (const id of orphans) delete d.diagrams[id]
  }
  if (Object.keys(d.diagrams).length === 0) delete d.diagrams
}

/** How many runs a document keeps to compare with. */
export const KEPT_RUNS_LIMIT = 20

/** The document's own AI factory part, made (whole) the first time something is put in it. */
function ownFactory(d: ArchDocument): FactoryDoc {
  if (!d.factory) d.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  const own = d.factory
  if (!Array.isArray(own.scenarios)) own.scenarios = []
  if (!Array.isArray(own.kinds)) own.kinds = []
  if (!Array.isArray(own.kept)) own.kept = []
  if (!own.office) own.office = { ...DEFAULT_FACTORY_DOC.office }
  return own
}

/**
 * Scenarios point at the drawing, so what an edit removes from the drawing goes out of them in the same edit,
 * and comes back with the same undo: the shapes and connectors that are gone from the open diagram, and
 * everything in a diagram that no shape opens any more. A step that loses its last hop keeps its caption.
 *
 * A diagram is no longer opened when it left the document (a shape was turned back into a plain one:
 * `linkSubDiagram`), and also when the last shape that opened it was deleted or cut. Then the document keeps the
 * diagram, as it always did (the shape pasted back opens it again), but nothing in it can be reached, so what
 * the scenarios said of it goes with the shape.
 */
function withoutRemoved(prev: ArchDocument, next: ArchDocument): ArchDocument {
  const factory = next.factory
  if (next === prev || !factory || !Array.isArray(factory.scenarios) || factory.scenarios.length === 0 || next.id !== prev.id) return next
  let cleaned = factory
  const everythingIn = (id: ID, diagram: SubDiagram) => ({ nodes: new Set(Object.keys(diagram.nodes)), edges: new Set(Object.keys(diagram.edges)), diagram: id })
  const open = next.openDiagramId ?? null
  if (open === (prev.openDiagramId ?? null) && (next.nodes !== prev.nodes || next.edges !== prev.edges)) {
    const nodes = new Set(Object.keys(prev.nodes).filter((id) => !next.nodes[id]))
    const edges = new Set(Object.keys(prev.edges).filter((id) => !next.edges[id]))
    if (nodes.size > 0 || edges.size > 0) cleaned = withoutRefs(cleaned, { nodes, edges, diagram: open })
    // A shape that opened a diagram is gone, or opens it no longer: was it the last one that did?
    const closed = Object.values(prev.nodes).some((node) => node.explodesTo && next.nodes[node.id]?.explodesTo !== node.explodesTo)
    if (closed) for (const [id, diagram] of unopened(next)) cleaned = withoutRefs(cleaned, everythingIn(id, diagram))
  }
  if (prev.diagrams && prev.diagrams !== next.diagrams) {
    for (const [id, diagram] of Object.entries(prev.diagrams)) {
      if (next.diagrams?.[id]) continue
      cleaned = withoutRefs(cleaned, everythingIn(id, diagram))
    }
  }
  return cleaned === factory ? next : { ...next, factory: cleaned }
}

/**
 * The diagrams a document holds that no shape opens any more, and the ones only their shapes open, by id, as
 * `pruneOrphanDiagrams` would find them: the open diagram and the ones underneath it are never among them.
 */
function unopened(d: ArchDocument): Array<[ID, SubDiagram]> {
  if (!d.diagrams) return []
  const probe: ArchDocument = { ...d, diagrams: { ...d.diagrams } }
  pruneOrphanDiagrams(probe)
  return Object.entries(d.diagrams).filter(([id]) => !probe.diagrams?.[id])
}

/** A copy of a scenario with ids of its own, for the document. */
function copyOfScenario(source: Scenario, name: string): Scenario {
  const copy: Scenario = JSON.parse(JSON.stringify(source))
  copy.id = newId('s')
  copy.name = name
  for (const step of copy.steps) step.id = newId('st')
  return copy
}

/** Takes a what-if out of a scenario. A scenario that has none has no list (the list is optional: absent means none). */
function dropWhatIf(scenario: Scenario, whatIfId: ID): void {
  if (!scenario.whatIfs?.some((one) => one.id === whatIfId)) return
  const left = scenario.whatIfs.filter((one) => one.id !== whatIfId)
  if (left.length > 0) scenario.whatIfs = left
  else delete scenario.whatIfs
}

/** Every diagram's shapes and connectors, wherever the document keeps them: on the stage, in the trail, in `diagrams`. */
function everyContent(d: ArchDocument): Array<Pick<ArchDocument, 'nodes' | 'edges'>> {
  return [d, ...(d.trail ?? []), ...Object.values(d.diagrams ?? {})]
}

/** Snapshot taken by `begin()`; null when no gesture is in progress. */
let gestureBase: ArchDocument | null = null
/** Whether there were unsaved changes when the gesture began: a cancelled gesture leaves that as it was. */
let gestureDirty = false

/**
 * The latest `createSubDiagram`: what the document was before it, whether it had unsaved changes and which steps
 * were waiting to be redone (a new step throws those away), so a stray explode can be taken back exactly.
 */
let created: { diagramId: ID; nodeId: ID; base: ArchDocument; dirty: boolean; future: ArchDocument[] } | null = null

let stepping: 'undo' | 'redo' | null = null

/**
 * 'undo' or 'redo' while the store is being changed by one (that is, inside a `useDoc.subscribe` listener called
 * for that change), null at any other time. Lets a listener tell a step through the history from an edit.
 */
export function historyStep(): 'undo' | 'redo' | null {
  return stepping
}

/**
 * What is not an edit must not be put back by a step through the history: how the data flow is watched (its
 * speed, the counters: the flow bar and the keys change them without an undo step), and the runs that were kept
 * to compare with (records of what was seen, not design: `keepRun` and `removeKeptRun` are no undo steps).
 */
function keepWatching(target: ArchDocument, current: ArchDocument): ArchDocument {
  const now = current.settings.sim
  const then = target.settings.sim
  let out = target
  if (then.speed !== now.speed || then.showCounters !== now.showCounters) {
    out = { ...out, settings: { ...out.settings, sim: { ...then, speed: now.speed, showCounters: now.showCounters } } }
  }
  const kept = current.factory?.kept ?? []
  const was = out.factory?.kept ?? []
  if (kept !== was && (kept.length !== was.length || kept.some((run, i) => run !== was[i]))) {
    // A document with no factory part gets one only when there is a kept run to hold.
    if (out.factory) out = { ...out, factory: { ...out.factory, kept } }
    else if (kept.length > 0) out = { ...out, factory: { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept } }
  }
  return out
}

/** True when a diagram has nothing in it that anyone made: no shapes, no connectors, one layer, no saved views. */
function isEmptyDiagram(diagram: Pick<SubDiagram, 'layers' | 'nodes' | 'edges' | 'views'>): boolean {
  return (
    Object.keys(diagram.nodes).length === 0 &&
    Object.keys(diagram.edges).length === 0 &&
    diagram.layers.length <= 1 &&
    diagram.views.length === 0
  )
}

/**
 * `after` without the layers of the open diagram that the edit from `before` took the last thing off (the
 * owner's eighty-fourth message; model/layersLeft.ts says which), or null when no layer goes. The store lays it
 * as a step of history of its own right after the edit: one Undo brings such a layer back empty, the next its
 * things. Undo, Redo and a document that is opened never ask: it is the loss that deletes, not emptiness.
 */
function withoutLayersLeftEmpty(before: ArchDocument, after: ArchDocument): ArchDocument | null {
  if (before.nodes === after.nodes || before.id !== after.id || (before.openDiagramId ?? null) !== (after.openDiagramId ?? null)) return null
  const { gone } = layersLeftEmpty(thingsOnLayers(before.nodes), after)
  if (gone.length === 0) return null
  // An empty layer takes nothing with it: no shape, no connector, nothing a scenario names.
  return produce(after, (d) => dropEmptyLayers(d, gone.map((layer) => layer.id)))
}

/** The documents that went on the stage with room under their layers: what such a one carries there, this store laid. */
const roomed = new WeakSet<ArchDocument>()

const NO_ROOM: StageGaps = Object.freeze({})

/** Whether two documents show the same diagram: room under layers stays with that diagram and goes with any other. */
function sameDiagram(a: ArchDocument, b: ArchDocument): boolean {
  return a.id === b.id && (a.openDiagramId ?? null) === (b.openDiagramId ?? null)
}

/** Whether a document carries beside its drawing the very values that another does: a copy or an edit of that one. */
function sameLook(a: ArchDocument, b: ArchDocument): boolean {
  const [one, other] = [a, b] as unknown as Record<symbol, unknown>[]
  const keys = Object.getOwnPropertySymbols(one)
  return keys.length === Object.getOwnPropertySymbols(other).length && keys.every((key) => Object.is(one[key], other[key]))
}

/** Whether the room that counts under the layers of a document is exactly what counts of `room` there. */
function carries(doc: ArchDocument, room: StageGaps): boolean {
  const own = stageGapsOf(doc)
  return doc.layers.every((layer, at) => at === 0 || own[layer.id] === room[layer.id])
}

/** For a document that went on the stage in place of another one, with other room and the same drawing: the first that it stands for. */
const standsFor = new WeakMap<ArchDocument, ArchDocument>()
const firstOf = (doc: ArchDocument): ArchDocument => standsFor.get(doc) ?? doc

/**
 * `on` goes on the stage in place of `doc`. To whoever knows `doc` by its identity it is still that document:
 * a gesture that began on it goes on from `on`, and `stillOnStage` says yes of it. Room is no part of what a
 * gesture or anybody else changed.
 */
function inPlaceOf(doc: ArchDocument, on: ArchDocument): ArchDocument {
  if (on !== doc) standsFor.set(on, firstOf(doc))
  if (gestureBase === doc) gestureBase = on
  return on
}

/**
 * Whether the stage still holds `doc`: that object, or one that this store put in its place because room was
 * laid under its layers or taken away. False once anybody has put another document there.
 */
export function stillOnStage(doc: ArchDocument): boolean {
  return firstOf(useDoc.getState().doc) === firstOf(doc)
}

/**
 * The document as it stood when the gesture that is open began (a drag, a slider, an export that changes the
 * drawing for its own frames), or null when none is open.
 */
export function beforeGesture(): ArchDocument | null {
  return gestureBase
}

/** Takes off a document what a capture laid on the drawing for its own frames; null while no capture has it. */
let takeLoanOff: ((doc: ArchDocument) => ArchDocument) | null = null

/**
 * A capture says how what it laid on the drawing comes off a document again, for as long as it has the drawing
 * (`borrowDocument`), and null as it gives it back. A document with nothing of it goes through as the object it is.
 */
export function lendStage(takeOff: typeof takeLoanOff): void {
  takeLoanOff = takeOff
}

/**
 * A document of the stage as it is kept: without what a capture laid on it. Whoever saves such a document, puts it
 * away or holds on to it as a step of Undo asks here, so that the page of a picture or a film is in none of them.
 */
export const asKept = (doc: ArchDocument): ArchDocument => takeLoanOff?.(doc) ?? doc

/** Whether the stage shows what a capture laid on the drawing. */
export function stageIsLent(): boolean {
  const { doc } = useDoc.getState()
  return asKept(doc) !== doc
}

/** The base of the open bracket while it holds a preview alone (`previewHeld`). */
let previewOf: ArchDocument | null = null

/**
 * The shapes that the steps of a hand moved or gave a height in the open bracket (`apply` with `byHand`), none
 * while no step said the word: the bars of a Sankey among them stay where and as tall as they are put, and a bar
 * that another step of the bracket moved is laid again.
 */
let movedByHand: Set<ID> | null = null

/**
 * `moved` with every shape that stands elsewhere in `next` than in `prev`, or taller or less tall. Only a Sankey
 * asks which step moved a shape: the shapes of a drawing without one are not walked.
 */
function withShapesMoved(moved: Set<ID>, prev: ArchDocument, next: ArchDocument): Set<ID> {
  if (sankeysHeld(next) === 0 || prev.nodes === next.nodes) return moved
  for (const [id, shape] of Object.entries(next.nodes)) {
    const stood = Object.hasOwn(prev.nodes, id) ? prev.nodes[id] : undefined
    if (stood && stood !== shape && (stood.position.x !== shape.position.x || stood.position.z !== shape.position.z || stood.size.height !== shape.size.height)) moved.add(id)
  }
  return moved
}

/**
 * The drawing with the copies that the open bracket laid, as they were first laid, where bands among them are a
 * Sankey of their own (`insertFragment`); null where it laid none. The steps of a hand are read against it and
 * not against the base of the bracket, which has no copy: copies that a drag takes away carry their Sankey, as
 * bars that stood before the drag do (geometry/sankeySettle.ts).
 */
let startWithCopies: ArchDocument | null = null

/** The drawing that the steps of a hand in the open bracket are read against: `base`, or the one with the copies of the bracket. */
const handStart = (base: ArchDocument): ArchDocument => startWithCopies ?? base

/** A step of the open bracket wrote a place that the file does not take from the stage now: nothing of the bracket stays. */
let placeRefused = false

/** The bracket is closed, however it ended: what was said of it is said no longer. */
function bracketClosed(): void {
  gestureBase = null
  handHolds(null)
  previewOf = null
  movedByHand = null
  startWithCopies = null
  placeRefused = false
}

/**
 * Says that the bracket that is open holds a preview alone: places that a drag shows before its release decides
 * whether they stay. The drag says so as it opens the bracket, and takes it back as it ends it. The mark ends
 * with its bracket whoever closes it (`commit`, `cancel`, `setDocument`): the next bracket is nobody's preview.
 */
export function previewHeld(held: boolean): void {
  previewOf = held ? gestureBase : null
}

/**
 * The drawing to keep in the browser and to send to its file now, with whether it has unsaved changes: the
 * document of the store, as it stands in mid drag too. While the open bracket holds a preview alone it is the
 * document and the mark of before the bracket: what a preview shows is nobody's work until its release. What a
 * capture laid on the drawing is in neither (`asKept`).
 */
export function keptNow(): { doc: ArchDocument; dirty: boolean } {
  if (gestureBase !== null && gestureBase === previewOf) return { doc: asKept(gestureBase), dirty: gestureDirty }
  const { doc, dirty } = useDoc.getState()
  return { doc: asKept(doc), dirty }
}

/**
 * A document as it goes on the stage, where `stage` stands, with `room` under its layers in place of whatever
 * it brings there. It goes on as the object it is where it already carries just this room and that was laid
 * here (it stood on the stage before, or is a copy or an edit of the document that stands there now): the
 * history, a gesture and a capture know a document by its identity. Any other goes on as one new object, and
 * what it brought is not read.
 */
function withRoom(doc: ArchDocument, room: StageGaps, stage: ArchDocument): ArchDocument {
  if (Object.keys(room).length === 0) return inPlaceOf(doc, asDrawn(doc))
  const laid = withStageGaps(doc, room)
  const itself = laid === doc || ((roomed.has(doc) || sameLook(doc, stage)) && carries(doc, stageGapsOf(laid)))
  const on = itself ? doc : laid
  roomed.add(on)
  return inPlaceOf(doc, on)
}

type Change = Partial<DocState> | ((state: DocState) => Partial<DocState>)
type RoomMethods = 'layerGaps' | 'setLayerGap' | 'lowerAllLayers'

/**
 * Keeps the room under layers on the stage: the store is made with a `set` that lays the room of the document
 * on the stage on every document that comes for the same diagram, and takes off what a document of another
 * diagram brings. The store's own methods and `useDoc.setState` are handed this one function, so a listener is
 * never shown a document of the diagram without its room. A change that names no document passes as it is.
 */
function keepingRoom(make: StateCreator<DocState, [], [], Omit<DocState, RoomMethods>>): StateCreator<DocState> {
  return (set, get, api) => {
    const put = set as (change: Partial<DocState>, replace?: boolean) => void
    const keep = (change: Change, replace?: boolean): void => {
      const { doc: now } = get()
      const next = typeof change === 'function' ? change(get()) : change
      const coming = next.doc
      if (!coming) return put(next, replace)
      // Where code left the stage with no document, the one that comes is of no diagram that stood there:
      // it goes on as it is drawn.
      const doc = withRoom(coming, now && sameDiagram(now, coming) ? stageGapsOf(now) : NO_ROOM, now)
      put(doc === coming ? next : { ...next, doc }, replace)
    }
    /** Lays room on the stage itself, past `keep`: a change where it does not stand so already, and nothing else of the state. */
    const lay = (room: StageGaps): void => {
      const { doc } = get()
      const next = withRoom(doc, room, doc)
      if (next !== doc) set((s) => ({ doc: next, revision: s.revision + 1 }))
    }
    api.setState = keep
    return {
      ...make(keep, get, api),
      layerGaps: () => stageGapsOf(get().doc),
      setLayerGap: (layerId, gap) => lay({ ...stageGapsOf(get().doc), [layerId]: gap }),
      lowerAllLayers: () => lay(NO_ROOM),
    }
  }
}

/** Whether the drawing is held read only (`holdReadOnly`). Never in the app. */
let readOnly = false

/**
 * Holds the drawing read only, or lets it go. While it is held no change enters the store, whoever brings it: a
 * step, a bracket, a step back, another document, room under a layer, `useDoc.setState`. The drawing, its
 * history and its mark of unsaved changes stay as they stand. A page that only shows a drawing puts the
 * drawing on the stage and then holds it.
 *
 * The drawing does not change; the place in it may. Going into the diagram inside a shape and coming out of it
 * (`enterDiagram`, `exitDiagram`) pass while the drawing is held, and nothing else does: they bring another of
 * its diagrams onto the stage, so the document of the store and its revision move with the place, and the
 * file that would be written of it is the same to the byte at every place.
 */
export function holdReadOnly(held: boolean): void {
  readOnly = held
}

/** Whether the change that reaches the door next is a move of place (`movingPlace`). */
let placeMoves = false

/**
 * Makes a move of place: the one change that `move` brings passes the door while the drawing is held read only
 * too. The word is spent on the first change that reaches the door, so whatever a listener of the store brings
 * in answer to the move meets the door as ever.
 */
function movingPlace(move: () => void): void {
  placeMoves = true
  try {
    move()
  } finally {
    placeMoves = false
  }
}

/**
 * The door of the store: the one `set` that every change passes hands nothing on while the drawing is held read
 * only, but a move of place.
 */
function behindTheDoor(make: StateCreator<DocState>): StateCreator<DocState> {
  return (set, get, api) => {
    const enter = set as (change: Change, replace?: boolean) => void
    const door = (change: Change, replace?: boolean): void => {
      const passes = !readOnly || placeMoves
      placeMoves = false
      if (passes) enter(change, replace)
    }
    return make(door as typeof set, get, api)
  }
}

/** A table that stood in the store is never changed, so a change lists only the tables that it made anew. */
const sizeOfTable = countedOnce()

export const useDoc = create<DocState>()(behindTheDoor(keepingRoom((set, get) => ({
  doc: createDocument(),
  past: [],
  future: [],
  revision: 0,
  dirty: false,

  apply: (recipe, opts) => {
    const prev = get().doc
    const edit = (from: ArchDocument): ArchDocument => (opts?.fromPhaseOn ? freeze(editFromPhase(from, get().phaseForNew, (drawn) => produce(drawn, recipe)).doc, true) : produce(from, recipe))
    const made = opts?.placesOfStage ? editOnStage(prev, edit) : edit(prev)
    if (made !== prev && !opts?.placesOfFile && !opts?.placesOfStage && drawnApart(prev) && writesPlaces(prev, made, opts?.byHand === true)) {
      if (!placeRefused) useUI.getState().toast(LAYERS_APART_SAYS)
      placeRefused = gestureBase !== null
      return
    }
    const stepped = followDecisions(prev, handWins(prev, withoutUnshown(settleGroups(prev, withoutLostHomeLoops(prev, withoutLostInsides(prev, withoutStrayChanges(withoutRemoved(prev, made)))))), opts?.laysLook ? [{ before: prev, after: made }] : undefined))
    // A Sankey follows last, so that its places win. Not while a drag is held: it follows once when the drag is
    // let go (`commit`). Until then the record alone says where the bars stand that a hand moves, from the
    // drawing as it stood when the drag began: their bands and their words go with them.
    if (gestureBase && opts?.byHand) movedByHand = withShapesMoved(movedByHand ?? new Set(), prev, stepped)
    const next = gestureBase ? (movedByHand ? withBarsInHand(handStart(gestureBase), stepped, movedByHand) : stepped) : withSankeysSettled(prev, stepped, opts?.byHand)
    if (next === prev) return
    // A hand outside a bracket ends as a bracket does (`commit`): a step that leaves the drawing saying what it
    // said is no step, and one that amends the step before it back to where that one began takes it back.
    if (!gestureBase && opts?.byHand) {
      if (sameInEveryValue(prev, next)) return
      const { past } = get()
      const began = opts.history === false ? past[past.length - 1] : undefined
      // The drawing may have been saved between the presses, so it is marked as changed: a mark that says saved must never stand over a drawing that is not the saved one.
      if (began && sameInEveryValue(began, next)) return set((s) => ({ doc: began, past: past.slice(0, -1), revision: s.revision + 1, dirty: true }))
    }
    // A drawing with more of a thing than its file may hold could not be opened again: such a change is not done.
    const past = grewPastABound(prev, next, sizeOfTable)
    if (past) return useUI.getState().toast(holdsNoMore(past), 'error')
    if (gestureBase || opts?.history === false) {
      set((s) => ({ doc: next, revision: s.revision + 1, dirty: true }))
    } else {
      const left = withoutLayersLeftEmpty(prev, next)
      set((s) => ({
        doc: left ?? next,
        past: [...s.past, asKept(prev), ...(left ? [asKept(next)] : [])].slice(-HISTORY_LIMIT),
        future: [],
        revision: s.revision + 1,
        dirty: true,
      }))
    }
  },

  begin: () => {
    if (gestureBase) return
    gestureBase = get().doc
    handHolds(gestureBase)
    gestureDirty = get().dirty
  },

  commit: () => {
    if (placeRefused) return get().cancel()
    const base = gestureBase
    const held = get().doc
    // The drag is let go: the Sankeys follow what it left, once, from the drawing as it stood when the drag began.
    const doc = base && base !== held ? withSankeysSettled(movedByHand ? handStart(base) : base, held, movedByHand ?? false) : held
    // A gesture that ends with the document saying what it said at `begin()` ends as a cancelled one: no undo
    // step, the steps to redo wait, and the "unsaved changes" mark is what it was.
    if (base && sameInEveryValue(base, doc)) return get().cancel()
    // Whoever draws by the document hears that a layer goes elsewhere now by another object that says the same.
    const on = base && goesWhenLetGo(doc) ? Object.freeze({ ...doc }) : doc
    bracketClosed()
    if (!base || base === doc) return
    const left = withoutLayersLeftEmpty(base, doc)
    set((s) => ({
      ...((left || on !== held) && { doc: left ?? on, revision: s.revision + 1 }),
      past: [...s.past, asKept(base), ...(left ? [asKept(doc)] : [])].slice(-HISTORY_LIMIT),
      future: [],
    }))
  },

  cancel: () => {
    const base = gestureBase
    bracketClosed()
    if (!base || base === get().doc) return
    set((s) => ({ doc: base, revision: s.revision + 1 }))
    // Nothing changed after all, so the diagram is as saved (or as unsaved) as it was when the gesture began.
    settleSaved(gestureDirty)
  },

  inGesture: () => gestureBase !== null,

  rebaseGesture: (doc) => {
    if (!gestureBase) return false
    gestureBase = doc
    return true
  },

  undo: () => {
    // A drag or a slider is still held: the step belongs to it, and whoever holds it will close it. Stepping
    // back now would take the drag and the step before it, and leave the rest of the drag outside any gesture.
    // A step back while a capture has the drawing would take its page off in the middle of the film.
    if (gestureBase || stageIsLent()) return
    const { past, doc, future } = get()
    const prev = past[past.length - 1]
    if (!prev) return
    stepping = 'undo'
    try {
      set((s) => ({
        doc: keepWatching(prev, doc),
        past: past.slice(0, -1),
        future: [doc, ...future].slice(0, HISTORY_LIMIT),
        revision: s.revision + 1,
        dirty: true,
      }))
    } finally {
      stepping = null
    }
  },

  redo: () => {
    if (gestureBase || stageIsLent()) return
    const { past, doc, future } = get()
    const next = future[0]
    if (!next) return
    stepping = 'redo'
    try {
      set((s) => ({
        doc: keepWatching(next, doc),
        past: [...past, doc].slice(-HISTORY_LIMIT),
        future: future.slice(1),
        revision: s.revision + 1,
        dirty: true,
      }))
    } finally {
      stepping = null
    }
  },

  setDocument: (doc) => {
    bracketClosed()
    created = null
    // A drawing that is taken in is settled once here: its file is read without the layout of a Sankey.
    set((s) => ({ doc: freeze(withSankeysSettled(undefined, doc), true), past: [], future: [], revision: s.revision + 1, dirty: false }))
  },

  newDocument: (name) => get().setDocument(createDocument(name)),

  renameDocument: (name) =>
    get().apply((d) => {
      d.name = nameTyped(name) || 'Untitled diagram'
    }),

  updateSettings: (patch) =>
    get().apply((d) => {
      const { sim, ...rest } = patch
      Object.assign(d.settings, rest)
      // A drawing that says no size for the text on its connectors again, or no colour or style of its grid, keeps no such property.
      for (const name of TAKEN_OFF) if (d.settings[name] === undefined) delete d.settings[name]
      if (sim) Object.assign(d.settings.sim, sim)
    }),

  setShapeTheme: (themeId) => {
    const current = get().doc
    const next = applyShapeTheme(current, themeId)
    if (next === current) return
    get().apply((d) => {
      d.settings.shapeTheme = next.settings.shapeTheme
      d.nodes = next.nodes
      if (next.diagrams) d.diagrams = next.diagrams
      if (next.trail) d.trail = next.trail
    })
  },

  setDrawingLook: (look) => {
    const current = get().doc
    const turn = applyLook(current, look, keptOf(current.settings))
    const settings = withKept(turn.doc.settings, turn.kept)
    const keepsTheSame = settings.palette === current.settings.palette && settings.paletteOver === current.settings.paletteOver
    if (turn.doc === current && keepsTheSame) return turn.count
    get().apply((d) => {
      d.settings = settings
      d.nodes = turn.doc.nodes
      d.edges = turn.doc.edges
      if (turn.doc.diagrams) d.diagrams = turn.doc.diagrams
      if (turn.doc.trail) d.trail = turn.doc.trail
    }, { laysLook: true })
    return turn.count
  },

  setShapeTextSize: (size) => {
    const current = get().doc
    const met = boundMetBy(current, size)
    if (met) return met
    const next = withShapeTextSize(current, size)
    if (next === current) return null
    get().apply((d) => {
      if (next.settings.shapeFontSize === undefined) delete d.settings.shapeFontSize
      else d.settings.shapeFontSize = next.settings.shapeFontSize
      d.nodes = next.nodes
      if (next.diagrams) d.diagrams = next.diagrams
      if (next.trail) d.trail = next.trail
    })
    return null
  },

  markSaved: () => {
    // What was saved is the document as it is now: going back to an earlier one leaves unsaved changes.
    if (gestureBase && gestureBase !== get().doc) gestureDirty = true
    if (created) created.dirty = true
    set({ dirty: false })
  },

  /* ------------------------------------------------------------ layers */

  addLayer: (opts) => {
    const id = newId('l')
    get().apply((d) => {
      const where = opts?.where ?? 'above'
      const refIndex = opts?.relativeTo ? layerIndex(d as ArchDocument, opts.relativeTo) : -1
      const anchor = refIndex >= 0 ? refIndex : where === 'above' ? d.layers.length - 1 : 0
      const index = where === 'above' ? anchor + 1 : anchor
      const name = opts?.name ? uniqueLayerName(d as ArchDocument, opts.name) : nextLayerName(d as ArchDocument)
      addLayerAt(d.layers, index, layerIntoBrand(createLayer(name, d.layers.length, id), get().doc.settings))
    })
    return id
  },

  removeLayer: (id) =>
    get().apply((d) => {
      if (d.layers.length <= 1) return
      const index = d.layers.findIndex((l) => l.id === id)
      if (index < 0) return
      const removed = new Set<ID>()
      for (const n of Object.values(d.nodes)) {
        if (n.layerId === id) {
          removed.add(n.id)
          delete d.nodes[n.id]
        }
      }
      for (const e of Object.values(d.edges)) {
        if (removed.has(e.source.nodeId) || removed.has(e.target.nodeId)) delete d.edges[e.id]
      }
      takeLayerAt(d.layers, index)
      if (d.groundLayerId === id) d.groundLayerId = d.layers[Math.min(index, d.layers.length - 1)].id
    }),

  updateLayer: (id, patch) =>
    get().apply((d) => {
      const layer = d.layers.find((l) => l.id === id)
      if (layer) Object.assign(layer, patch)
    }),

  keepLayerSheetBox: (ids, box) =>
    get().apply((d) => {
      for (const layer of d.layers) {
        if (ids.includes(layer.id) && !layer.locked) keepSheetBox(layer, box)
      }
    }),

  moveLayer: (id, toIndex) =>
    get().apply((d) => {
      const from = d.layers.findIndex((l) => l.id === id)
      if (from < 0) return
      const to = Math.max(0, Math.min(d.layers.length - 1, toIndex))
      if (to === from) return
      moveLayerAt(d.layers, from, to)
    }),

  mergeLayers: (ids, into) => {
    const merge = planLayerMerge(get().doc.layers, ids, into)
    if (!merge) return null
    get().apply((d) => {
      letGoOfSplitBox(d, merge.keep, merge.gone)
      applyLayerMerge(d, merge)
    })
    return merge.keep
  },

  splitLayer: (id, selected) => {
    const split = planLayerSplit(get().doc, id, selected)
    if ('refusal' in split) return null
    const half = newId('l')
    get().apply((d) => applyLayerSplit(d, split, half))
    return layerIndex(get().doc, half) >= 0 ? half : null
  },

  addIsland: (island, ids) => {
    const id = newId('l')
    get().apply((d) => applyIsland(d, island, ids, layerIntoBrand(createLayer(nextLayerName(d as ArchDocument), d.layers.length, id), get().doc.settings)))
    return layerIndex(get().doc, id) >= 0 ? id : null
  },

  duplicateLayer: (id) => {
    const before = get().doc
    const source = before.layers.find((l) => l.id === id)
    if (!source) return null
    const newLayerId = newId('l')
    const shapes = Object.values(before.nodes).filter((n) => n.layerId === id)
    const homeLoops = homeLoopsCopied(before, shapes)
    let loopsPast = 0
    get().apply((d) => {
      const index = d.layers.findIndex((l) => l.id === id)
      addLayerAt(d.layers, index + 1, {
        ...source,
        id: newLayerId,
        name: uniqueLayerName(d as ArchDocument, `${source.name} copy`),
      })
      const map = new Map<ID, ID>()
      for (const n of shapes) {
        const copy: NodeItem = JSON.parse(JSON.stringify(n))
        copy.id = newId('n')
        copy.layerId = newLayerId
        map.set(n.id, copy.id)
        d.nodes[copy.id] = copy
      }
      for (const e of Object.values(d.edges)) {
        const a = map.get(e.source.nodeId)
        const b = map.get(e.target.nodeId)
        if (!a || !b) continue
        const copy: EdgeItem = JSON.parse(JSON.stringify(e))
        copy.id = newId('e')
        copy.source.nodeId = a
        copy.target.nodeId = b
        d.edges[copy.id] = copy
      }
      // The loops between the shapes of the layer come between their copies, by the one rule of copied loops.
      loopsPast = loopsOfCopies(d as ArchDocument, d, { nodes: shapes, homeLoops }, map, newId).homeLoopsPast ?? 0
    }, { placesOfFile: true })
    if (layerIndex(get().doc, newLayerId) < 0) return null
    // Said here, once, so that every caller says it: only where the layer was laid, and after it.
    if (loopsPast > 0) useUI.getState().toast(homeLoopsNotCopiedSentence(loopsPast))
    return newLayerId
  },

  /* ------------------------------------------------------------- nodes */

  addNode: (input) => {
    // A new concept shape is drawn the way the diagram's own shape theme draws it.
    const node = joinsLook(createNode({ ...input, theme: input.theme ?? shapeThemeOf(get().doc), drawing: get().doc.settings, phase: phaseOfNew(get().doc, input.phase, get().phaseForNew) }), get().doc.settings)
    get().apply((d) => {
      d.nodes[node.id] = node
    }, { placesOfStage: true })
    return node.id
  },

  updateNode: (id, patch) => get().updateNodes([id], patch),

  updateNodes: (ids, patch) => {
    const before = get().doc
    get().apply((d) => {
      for (const id of ids) {
        const node = ownEntry(d.nodes, id)
        if (node) applyNodePatch(node, typeof patch === 'function' ? patch(node as NodeItem) : patch)
      }
    })
    // A role alone, of what a patch says, lets a shape take part in a run.
    if (typeof patch === 'function' || patch.factory !== undefined) linesFollow(before, ids)
  },

  becomeShape: (asked, choice) => {
    const { doc: before, phaseForNew } = get()
    const ids = asked.filter((id) => ownEntry(before.nodes, id))
    const become = shapesBecome(before, phaseForNew, ids, choice)
    // In a look, with no later phase in hand, a shape becomes that sort as it was drawn and is laid into the look again:
    // "As drawn" then gives what the same change makes with no look.
    const look = before.settings
    const turning = look.palette === undefined || phaseOfNew(before, undefined, phaseForNew) !== undefined ? [] : ids.filter((id) => !isAlready(before.nodes[id], choice))
    const inItsLook = (draft: ArchDocument): void => {
      for (const id of turning) draft.nodes[id].style = shapeOutOfLook(before.nodes[id], look).style
      become(draft)
      for (const id of turning) draft.nodes[id].style = shapeIntoLook(current(draft.nodes[id]), look).style
    }
    get().apply(turning.length > 0 ? inItsLook : become, { fromPhaseOn: true })
    // Written inside the step of the change, so that one Undo takes both. What only a kind has is asked of the
    // shape of the file: one that a later phase alone draws as another kind is the kind that it was, and keeps it.
    const settled = (draft: ArchDocument): void => {
      shapesSettled(ids)(draft)
      kindsSettled(ids)(draft)
    }
    if (get().doc !== before) get().apply(settled, { history: false })
    linesFollow(before, ids)
  },

  sayWhatItIs: (ids, id) => {
    const concept = conceptById(id ?? undefined)
    if (id !== null && (!concept || concept.kind === 'zone')) return
    const figures = ids.filter((one) => {
      const node = ownEntry(get().doc.nodes, one)
      return node !== undefined && bodyParts(node) !== null && node.concept !== (id ?? undefined)
    })
    if (figures.length === 0) return
    const before = get().doc
    get().apply((d) => {
      for (const one of figures) takeMeaning(d.nodes[one], concept)
    })
    linesFollow(before, figures)
  },

  removeNodes: (ids) => get().removeItems(ids, []),

  moveNodesToLayer: (ids, layerId) =>
    get().apply((d) => {
      if (!d.layers.some((l) => l.id === layerId)) return
      for (const id of ids) {
        const node = ownEntry(d.nodes, id)
        if (node) node.layerId = layerId
      }
    }),

  /* ------------------------------------------------------------- edges */

  addEdge: (input) => {
    const { doc } = get()
    if (!ownEntry(doc.nodes, input.source) || !ownEntry(doc.nodes, input.target)) return null
    const edge = connectorJoins(createEdge({ ...input, phase: phaseOfNew(doc, input.phase, get().phaseForNew) }), doc.settings)
    get().apply((d) => {
      d.edges[edge.id] = edge
    })
    return ownEntry(get().doc.edges, edge.id) ? edge.id : null
  },

  updateEdge: (id, patch) => get().updateEdges([id], patch),

  updateEdges: (ids, patch) =>
    get().apply((d) => {
      for (const id of ids) {
        const edge = ownEntry(d.edges, id)
        if (edge) applyEdgePatch(edge, patch)
      }
    }),

  sayEdgeHeads: (ids, heads) =>
    get().apply((d) => {
      for (const id of ids) {
        const edge = ownEntry(d.edges, id)
        if (!edge) continue
        Object.assign(edge.style, heads)
        noteHeadsSaid(edge, heads)
      }
    }),

  removeEdges: (ids) => get().removeItems([], ids),

  /* -------------------------------------------------------------- bulk */

  removeItems: (nodeIds, edgeIds) =>
    get().apply((d) => {
      const gone = new Set(nodeIds)
      for (const id of nodeIds) if (ownEntry(d.nodes, id)) delete d.nodes[id]
      for (const id of edgeIds) if (ownEntry(d.edges, id)) delete d.edges[id]
      if (gone.size === 0) return
      for (const e of Object.values(d.edges)) {
        if (gone.has(e.source.nodeId) || gone.has(e.target.nodeId)) delete d.edges[e.id]
      }
    }),

  addHomeLoop: ({ home, end, color }) => {
    const doc = get().doc
    const loop = createHomeLoop(doc, { id: newId('h'), home, end, color }, doc)
    if (loop) get().apply((d) => putHomeLoop(d, loop))
    return loop?.id ?? null
  },

  addHomeLoopWithEnd: (node, homeId) => {
    const doc = get().doc
    if (ownEntry(doc.nodes, node.id)) return null
    const loop = createHomeLoop({ ...doc, nodes: { ...doc.nodes, [node.id]: node } }, { id: newId('h'), home: homeId, end: node.id }, doc)
    if (loop) {
      get().apply((d) => {
        d.nodes[node.id] = node
        putHomeLoop(d, loop)
      }, { placesOfStage: true })
    }
    return loop && ownEntry(get().doc.nodes, node.id) ? loop.id : null
  },

  updateHomeLoop: (id, patch) => {
    const doc = get().doc
    const loop = patchedHomeLoop(doc, id, patch)
    // A patch that changes nothing hands back the very loop: there is no step to lay.
    if (loop && !homeLoopsOf(doc).includes(loop)) get().apply((d) => putHomeLoop(d, loop))
    return loop !== null
  },

  removeHomeLoop: (id) => get().apply((d) => dropHomeLoops(d, [id])),

  setSankeyLook: (ids, look) => {
    const doc = get().doc
    const held = sankeysOf(doc)
    const changed = ids.flatMap((id) => {
      const sankey = patchedSankey(doc, id, look)
      // A patch that changes nothing hands back the very record.
      return sankey && !held.includes(sankey) ? [sankey] : []
    })
    if (changed.length === 0) return 0
    const laid = sankeysCarried(changed.reduce<ArchDocument>(withSankey, doc))
    const styles = new Map<ID, NodeStyle>()
    let own = 0
    for (const sankey of changed) {
      const bars = barsOf(doc, sankey.id).map((bar) => shapeOutOfLook(bar, doc.settings))
      const dealt = themeDealt(sankeyOf(doc, sankey.id)?.theme, sankey.theme, bars.map((bar) => bar.style.fill))
      own += dealt.own
      bars.forEach((bar, at) => {
        const fill = dealt.fills[at]
        if (fill !== bar.style.fill) styles.set(bar.id, shapeIntoLook({ ...bar, style: { ...bar.style, fill } }, doc.settings).style)
      })
    }
    // In a look the bars were laid into it as the look lays a shape: what it keeps beside a colour stays.
    get().apply(
      (d) => {
        Object.assign(d, laid)
        for (const [id, style] of styles) d.nodes[id].style = style
      },
      { laysLook: doc.settings.palette !== undefined && styles.size > 0, placesOfFile: true },
    )
    return own
  },

  setSankeyUnit: (id, unit) => {
    const doc = get().doc
    const sankey = patchedSankey(doc, id, { unit })
    // A patch that changes nothing hands back the very record.
    if (!sankey || sankeysOf(doc).includes(sankey)) return false
    const laid = sankeysCarried(withSankey(doc, sankey))
    get().apply((d) => {
      Object.assign(d, laid)
    }, { placesOfFile: true })
    return true
  },

  insertFragment: (fragment, { placesOf, ...opts }) => {
    const none: CopiesLaid = { nodeIds: [], edgeIds: [], sankeyIds: [] }
    let created = none
    const before = get().doc
    // A fragment that brings no records is a copy of shapes of this drawing: the Sankeys of its bands are the drawing's.
    const sankeyRecords = fragment.sankeyRecords ?? sankeysCopied(before, fragment.nodes, fragment.edges)
    // Likewise the loops between its shapes; a fragment that says its loops, even none, brings what it says.
    const homeLoops = fragment.homeLoops ?? homeLoopsCopied(before, fragment.nodes)
    get().apply((d) => {
      created = layCopies(d as ArchDocument, d, { ...fragment, sankeyRecords, homeLoops }, { ...opts, inHand: get().phaseForNew, id: newId })
    }, { placesOfFile: placesOf === 'file', placesOfStage: placesOf === 'stage' })
    if (get().doc === before) return none
    if (gestureBase && created.sankeyIds.length > 0) startWithCopies = get().doc
    return created
  },

  /* ------------------------------------------------------- saved views */

  saveView: (name, pose) => {
    const id = newId('v')
    get().apply((d) => {
      d.views.push({ id, name: nameTyped(name) || `View ${d.views.length + 1}`, pose })
    })
    return id
  },

  removeView: (id) =>
    get().apply((d) => {
      d.views = d.views.filter((v) => v.id !== id)
    }),

  renameView: (id, name) =>
    get().apply((d) => {
      renameSavedView(d.views, id, name)
    }),

  setStartView: (to) => {
    let marked: ID | null = null
    get().apply((d) => {
      marked = markStartView(d.views, to)
    })
    return marked
  },

  /* -------------------------------------------------------- AI factory */

  addScenario: (input, index) => {
    const scenario = createScenario(input)
    get().apply((d) => {
      const { scenarios } = ownFactory(d)
      const at = index === undefined || !Number.isFinite(index) ? scenarios.length : Math.max(0, Math.min(scenarios.length, Math.round(index)))
      scenarios.splice(at, 0, scenario)
    })
    return scenario.id
  },

  updateScenario: (id, change) =>
    get().apply((d) => {
      const scenario = d.factory?.scenarios?.find((s) => s.id === id)
      if (!scenario) return
      if (typeof change === 'function') change(scenario)
      else Object.assign(scenario, change)
      // An id is for good: nothing a change does may give a scenario another one.
      scenario.id = id
    }),

  removeScenario: (id) =>
    get().apply((d) => {
      const scenarios = d.factory?.scenarios
      const at = scenarios?.findIndex((s) => s.id === id) ?? -1
      if (scenarios && at >= 0) scenarios.splice(at, 1)
    }),

  setMovies: (movies) =>
    get().apply((d) => {
      // A document with no movie says nothing of movies, and one that never used the AI factory part gets none for it.
      if (movies.length > 0) ownFactory(d).movies = movies
      else if (d.factory) delete d.factory.movies
    }),

  moveScenario: (id, toIndex) =>
    get().apply((d) => {
      const scenarios = d.factory?.scenarios
      const from = scenarios?.findIndex((s) => s.id === id) ?? -1
      if (!scenarios || from < 0 || !Number.isFinite(toIndex)) return
      const to = Math.max(0, Math.min(scenarios.length - 1, Math.round(toIndex)))
      if (to === from) return
      const [moved] = scenarios.splice(from, 1)
      scenarios.splice(to, 0, moved)
    }),

  duplicateScenario: (id) => {
    const own = get().doc.factory?.scenarios ?? []
    const at = own.findIndex((s) => s.id === id)
    const source = at >= 0 ? own[at] : BUILT_IN_SCENARIOS.find((s) => s.id === id)
    if (!source) return null
    const taken = new Set(own.map((s) => s.name))
    let name = at >= 0 ? `${source.name} copy` : source.name
    for (let n = 2; taken.has(name); n++) name = `${source.name} copy ${n}`
    const copy = copyOfScenario(source, name)
    get().apply((d) => {
      const { scenarios } = ownFactory(d)
      scenarios.splice(at >= 0 ? at + 1 : scenarios.length, 0, copy)
    })
    return copy.id
  },

  setWhatIf: (scenarioId, whatIf) =>
    get().apply((d) => {
      const scenario = d.factory?.scenarios?.find((s) => s.id === scenarioId)
      if (!scenario) return
      // The document shares nothing with whoever handed the what-if in.
      const copy: WhatIf = JSON.parse(JSON.stringify(whatIf))
      const list = scenario.whatIfs ?? []
      const at = list.findIndex((one) => one.id === copy.id)
      // The same what-if again changes nothing, and is no undo step.
      if (at >= 0 && JSON.stringify(list[at]) === JSON.stringify(copy)) return
      if (at >= 0) list[at] = copy
      else list.push(copy)
      scenario.whatIfs = list
    }),

  removeWhatIf: (scenarioId, whatIfId) =>
    get().apply((d) => {
      const scenario = d.factory?.scenarios?.find((s) => s.id === scenarioId)
      if (scenario) dropWhatIf(scenario, whatIfId)
    }),

  adoptWhatIf: (scenarioId, whatIfId) =>
    get().apply((d) => {
      const scenario = d.factory?.scenarios?.find((s) => s.id === scenarioId)
      const whatIf = scenario?.whatIfs?.find((one) => one.id === whatIfId)
      if (!scenario || !whatIf) return
      adoptChanges(d, whatIf.changes)
      dropWhatIf(scenario, whatIfId)
    }),

  setWorkKind: (kind) =>
    get().apply((d) => {
      const { kinds } = ownFactory(d)
      const at = kinds.findIndex((k) => k.id === kind.id)
      if (at >= 0) kinds[at] = { ...kind }
      else kinds.push({ ...kind })
    }),

  removeWorkKind: (id) =>
    get().apply((d) => {
      const kinds = d.factory?.kinds
      const at = kinds?.findIndex((k) => k.id === id) ?? -1
      if (!kinds || at < 0) return
      kinds.splice(at, 1)
      // Nothing goes on naming a kind that is gone: what a connector carries and the only kind it takes (one
      // that still asked for it would take no work at all), what a shape makes, a start's kind.
      for (const content of everyContent(d)) {
        for (const edge of Object.values(content.edges)) {
          if (edge.factory?.carries === id) setBag(edge, mergeFactory(edge.factory, { carries: undefined }))
          if (edge.factory?.only === id) setBag(edge, mergeFactory(edge.factory, { only: undefined }))
        }
        for (const node of Object.values(content.nodes)) {
          if (node.factory?.makes === id) setBag(node, mergeFactory(node.factory, { makes: undefined }))
        }
      }
      // And the same three in the changes of every scenario and of each of its what-ifs: a change no longer sets
      // the kind, and one that set nothing else goes. A what-if left with no change stays, under its name.
      const without = (changes: ScenarioChange[]): ScenarioChange[] =>
        changes.filter((change) => {
          const set = change.set as Record<string, unknown>
          let named = false
          for (const field of ['makes', 'carries', 'only']) {
            if (set[field] !== id) continue
            delete set[field]
            named = true
          }
          return !named || Object.keys(set).length > 0
        })
      for (const scenario of d.factory?.scenarios ?? []) {
        for (const start of scenario.starts) if (start.kind === id) delete start.kind
        const left = without(scenario.changes)
        if (left.length !== scenario.changes.length) scenario.changes = left
        for (const whatIf of scenario.whatIfs ?? []) {
          const kept = without(whatIf.changes)
          if (kept.length !== whatIf.changes.length) whatIf.changes = kept
        }
      }
    }),

  updateFactory: (patch) =>
    get().apply((d) => {
      if (patch.office) ownFactory(d).office = { ...patch.office }
    }),

  keepRun: (summary) =>
    get().apply(
      (d) => {
        const own = ownFactory(d)
        own.kept = [...own.kept.filter((run) => run.id !== summary.id), summary].slice(-KEPT_RUNS_LIMIT)
      },
      { history: false },
    ),

  removeKeptRun: (id) =>
    get().apply(
      (d) => {
        const kept = d.factory?.kept
        const at = kept?.findIndex((run) => run.id === id) ?? -1
        if (kept && at >= 0) kept.splice(at, 1)
      },
      { history: false },
    ),

  /* ------------------------------------------------------ sub-diagrams */

  createSubDiagram: (nodeId, name) => {
    const { doc } = get()
    const node = ownEntry(doc.nodes, nodeId)
    if (!node) return null
    if (node.explodesTo && subDiagramsOf(doc)[node.explodesTo]) return node.explodesTo
    const sub = newSubDiagram(name ?? subDiagramNameFor(node))
    const { dirty, future } = get()
    get().apply((d) => {
      d.diagrams = { ...d.diagrams, [sub.id]: sub }
      d.nodes[nodeId].explodesTo = sub.id
    })
    if (!diagramIn(subDiagramsOf(get().doc), sub.id)) return null
    created = { diagramId: sub.id, nodeId, base: doc, dirty, future }
    return sub.id
  },

  linkSubDiagram: (nodeIds, diagramId) =>
    get().apply((d) => {
      if (diagramId !== null && !diagramIn(d.diagrams, diagramId)) return
      for (const id of nodeIds) {
        const node = ownEntry(d.nodes, id)
        if (!node) continue
        if (diagramId === null) delete node.explodesTo
        else node.explodesTo = diagramId
      }
      pruneOrphanDiagrams(d as ArchDocument)
    }),

  wrapNodes: (ids, as, sankeysLeft) => {
    const wrap = readyWrap(get().doc, ids, as)
    if (!wrap) return null
    const comesIn = earliestOf(get().doc, wrap.plan.inside)
    const plan = { ...wrap.plan, shape: joinsLook(wrap.plan.shape, get().doc.settings) }
    get().apply((d) => {
      applyWrap(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, plan, wrap.ids, sankeysLeft)
      // The shape that holds them comes in with the earliest of them, so that none of them leaves a phase it was in.
      if (comesIn) d.nodes[wrap.plan.shape.id].phase = comesIn
    }, { placesOfFile: true })
    return ownEntry(get().doc.nodes, wrap.plan.shape.id) ? wrap.plan.shape.id : null
  },

  insertBlock: (block, at, hints = {}) => {
    const doc = get().doc
    const phase = phaseOfNew(doc, undefined, get().phaseForNew)
    const planned = planInsert(doc, doc, block, at, phase ? { ...hints, phase } : hints)
    if (isRefusal(planned)) return null
    const plan = blockTurned(planned, block.doc.settings.palette, doc.settings)
    get().apply((d) => applyInsert(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, plan), { placesOfFile: true })
    return get().doc === doc ? null : landedBy(plan)
  },

  /* ------------------------------------------------------------ phases */

  setPhases: (inputs) => {
    const plan = planSetPhases(get().doc, inputs)
    if (plan.ok) get().apply((d) => layPhases(d as ArchDocument, plan))
    return plan
  },

  removePhase: (id, into) => {
    const plan = planRemovePhase(get().doc, id, into)
    if (plan.ok) get().apply((d) => layRemoval(d as ArchDocument, plan), { placesOfFile: true })
    return plan
  },

  setPhaseOf: (items, marks) => {
    const plan = planSetPhaseOf(get().doc, items, marks)
    if (plan.ok) get().apply((d) => layPhases(d as ArchDocument, plan))
    return plan
  },

  phaseForNew: null,
  setPhaseForNew: (id) => set({ phaseForNew: id }),

  renameSubDiagram: (diagramId, name) =>
    get().apply((d) => {
      const sub = ownEntry(d.diagrams, diagramId)
      const next = nameTyped(name)
      if (sub && next) sub.name = next
    }),

  explain: (nodeIds, edgeIds, what) => get().apply((d) => explainItems(d as ArchDocument, d as ArchDocument, nodeIds, edgeIds, what)),

  setExplanation: (explanation) => get().apply((d) => changeExplanation(d as ArchDocument, explanation)),

  enterDiagram: (nodeId) => {
    if (gestureBase) get().cancel()
    const { doc } = get()
    const shape = ownEntry(doc.nodes, nodeId)
    if (!shape || !canEnter(doc, nodeId)) return false
    const target = shape.explodesTo as ID
    const sub = subDiagramsOf(doc)[target]
    const frame: DiagramFrame = { ...contentOf(doc), diagramId: doc.openDiagramId ?? null, viaNodeId: nodeId }
    const next: ArchDocument = { ...doc, ...contentOf(sub), openDiagramId: target, trail: [...trailOf(doc), frame] }
    movingPlace(() => set((s) => ({ doc: next, revision: s.revision + 1 })))
    return true
  },

  exitDiagram: () => {
    if (gestureBase) get().commit()
    const { doc } = get()
    const trail = trailOf(doc)
    const frame = trail[trail.length - 1]
    const openId = doc.openDiagramId
    if (!frame || !openId) return null
    // Store the live content back into the sub-diagram's entry, then bring the diagram underneath back up.
    const diagrams: Record<ID, SubDiagram> = { ...subDiagramsOf(doc) }
    if (diagrams[openId]) diagrams[openId] = { ...diagrams[openId], ...contentOf(doc) }
    const next: ArchDocument = {
      ...doc,
      ...contentOf(frame),
      diagrams,
      openDiagramId: frame.diagramId,
      trail: trail.slice(0, -1),
    }
    movingPlace(() => set((s) => ({ doc: next, revision: s.revision + 1 })))
    return frame.viaNodeId
  },

  discardEmptySubDiagram: (nodeId) => {
    const note = created
    const { doc, past, future } = get()
    if (!note || gestureBase || note.nodeId !== nodeId || future.length > 0) return false
    // Its creation has to be the latest step, with nothing done since: then dropping the step loses nothing.
    if (past[past.length - 1] !== note.base) return false
    const sub = subDiagramsOf(doc)[note.diagramId]
    if (!sub || ownEntry(doc.nodes, nodeId)?.explodesTo !== note.diagramId) return false
    if ((doc.openDiagramId ?? null) !== (note.base.openDiagramId ?? null)) return false
    if (!isEmptyDiagram(sub) || countLinks(doc, note.diagramId) !== 1) return false
    const next = produce(doc, (d) => {
      delete d.nodes[nodeId].explodesTo
      if (d.diagrams) {
        delete d.diagrams[note.diagramId]
        if (Object.keys(d.diagrams).length === 0) delete d.diagrams
      }
    })
    created = null
    // The steps that were waiting to be redone when the shape was given its diagram are waiting again.
    set((s) => ({ doc: next, past: past.slice(0, -1), future: note.future, revision: s.revision + 1 }))
    settleSaved(note.dirty)
    return true
  },
}))))

/**
 * Puts the "unsaved changes" mark back to what it was before something that has just been taken back.
 * Always a change of its own, after the document went back: a change that brings different content and leaves
 * the store with no unsaved changes and no history at once is how a newly loaded document is recognised
 * (persistence/replace.ts), and taking something back is not that.
 */
function settleSaved(dirty: boolean): void {
  if (useDoc.getState().dirty !== dirty) useDoc.setState({ dirty })
}

/** Convenience accessor for non-React code. */
export function getDoc(): ArchDocument {
  return useDoc.getState().doc
}
