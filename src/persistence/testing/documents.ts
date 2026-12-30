import { expect } from 'vitest'
import { parseArtwork, serializeArtwork } from '../../art/parse'
import { packArtwork } from '../../art/registry'
import { readParts } from '../../solid/parts'
import { readBrandKept } from '../../look/brandRead'
import { HALO_GONE } from '../../look/glow'
import { DRAWING_LOOKS, RUN_OUTGREW } from '../../model/choices'
import { CONNECTOR_DRAWN, NO_MARK_COLOUR, SHAPE_DRAWN } from '../../model/drawn'
import { conceptById, createDocument, createEdge, createLayer, createNode, DEFAULT_SETTINGS, KINDS } from '../../model/defaults'
import { COVER_LIMITS } from '../../model/cover'
import { TODAY_LIMITS, TODAY_NUMBERS, type Today } from '../../model/today'
import { isState } from '../../model/shapeState'
import { asTextSizeField } from '../../model/textSize'
import { flattenToRoot } from '../../model/diagrams'
import type { ArchDocument, DiagramContent, DocSettings, EdgeFactory, EdgeItem, ExplanationBlock, FactoryDoc, HomeLoop, ID, Layer, NodeFactory, NodeItem, NodeRef, NodeStyle, RunSummary, Sankey, ScenarioStep, ShapeKind, ShapeWas, SubDiagram } from '../../model/types'
import { EXPLAIN_LIMITS, pictureOf, videoIdOf, videoStartOf } from '../../model/explanationRead'
import { DOCUMENT_FORMAT, LIMITS, parseDocument, serializeDocument } from '../../model/validate'
import { isCopiedShapeId } from '../../packs/id'

/**
 * What the tests of `src/model/validate.ts` share: documents to feed it, ways to break them, and an independent
 * check of what comes out. (Those tests sit in this folder because it is the one the persistence module owns.)
 */

/* ------------------------------------------------------------------ fixtures */

export type Raw = Record<string, unknown>

/**
 * T with every optional property made required, all the way down: the type of a fixture that leaves nothing out.
 * Shapes, layers, connectors, diagrams, steps and the heading of an explanation are the exceptions to "every
 * property": see `CompleteShape`, `CompleteLayer`, `CompleteConnector`, `CompleteDiagram`, `CompleteStep` and
 * `CompleteHeading`.
 */
type Complete<T> = T extends NodeItem
  ? CompleteShape
  : T extends Layer
    ? CompleteLayer
    : T extends EdgeItem
      ? CompleteConnector
    : T extends FactoryDoc
      ? CompleteFactory
      : T extends DiagramContent
      ? CompleteDiagram<T>
      : T extends ScenarioStep
      ? CompleteStep
      : T extends ExplanationHeading
      ? CompleteHeading
      : T extends DocSettings
      ? CompleteSettings
      : T extends readonly unknown[]
      ? { [K in keyof T]: Complete<T[K]> }
      : T extends object
        ? CompleteFields<T>
        : T

type CompleteFields<T> = { [K in keyof T]-?: Complete<T[K]> }

type ExplanationHeading = Extract<ExplanationBlock, { block: 'heading' }>
/** A heading of an explanation that leaves nothing out says no level: a file never holds one (model/explanationRead.ts). */
type CompleteHeading = CompleteFields<Omit<ExplanationHeading, 'level'>> & { level?: never }

/**
 * An AI factory part that leaves nothing out but the kept run today may name (`Today.kept`): every case that takes
 * the fixture's kept run away would be told that today names a run the file does not hold. model/today.test.ts
 * holds that field.
 */
type CompleteFactory = CompleteFields<Omit<FactoryDoc, 'today'>> & { today: Required<Omit<Today, 'kept'>> & { kept?: never } }

/**
 * A step that leaves nothing out but `startsAgain`: every hop of the fixture names the diagram inside the first
 * shape, and only a step of one hop in the main diagram says that the work starts again.
 * validate.startsAgain.test.ts holds that field. Its looks are of three forms: one that says a name, a state and a
 * colour, one that says the shape as drawn, and one that says a name and a state for its step alone. Its lights
 * are of both kinds: a shape and a connector.
 */
type CompleteStep = CompleteFields<Omit<ScenarioStep, 'startsAgain' | 'looks'>> & {
  startsAgain?: never
  looks: [
    Required<NodeRef> & { label: string; state: string; style: { fill: string } },
    Required<NodeRef> & { asDrawn: true },
    Required<NodeRef> & { label: string; state: string; forThisStep: true },
  ]
}

/**
 * A shape that leaves nothing out. Artwork (`art`, `artSvg`) belongs to artwork shapes and to no others, so a
 * shape has both when its kind is 'art' and neither otherwise: that is all a file can hold. A shape holds parts or
 * artwork, never both (`partsLook` of the validator), so these shapes, which hold artwork, hold no parts. And none
 * names a file of the document's table (`file`): the fixture has no table, as every drawing made before there was one.
 * The word of a group (`groupId`) is left to each shape: a file holds it only where two shapes of one layer wear the
 * same word, and a shape that stands alone on its layer has no shape to share one with. So is what a shape was before a
 * turn of notation (`was`): only a turned shape says it. And none changes into
 * another shape from a later phase on (`later`): each comes in with the second phase and is gone from the third,
 * so no phase lies between for a change to be from. validate.later.test.ts holds that field. And none says how its
 * label reads (`labelAs`) or has pictures that its lines name (`pictures`): a sticky note alone does, and every
 * shape of the fixture says a concept. validate.notePictures.test.ts holds that list.
 */
type CompleteShape =
  | (CompleteFields<Omit<NodeItem, 'kind' | 'style' | 'art' | 'artSvg' | 'parts' | 'partsLook' | 'file' | 'groupId' | 'was' | 'later' | 'labelAs' | 'pictures'>> & { kind: Exclude<ShapeKind, 'art'>; style: CompleteStyle; art?: never; artSvg?: never; parts?: never; partsLook?: never; file?: never; groupId?: ID; was?: ShapeWas; later?: never; labelAs?: never; pictures?: never })
  | (CompleteFields<Omit<NodeItem, 'kind' | 'style' | 'parts' | 'partsLook' | 'file' | 'groupId' | 'was' | 'later' | 'labelAs' | 'pictures'>> & { kind: 'art'; style: CompleteStyle; parts?: never; partsLook?: never; file?: never; groupId?: ID; was?: ShapeWas; later?: never; labelAs?: never; pictures?: never })

/**
 * The style of a shape that leaves nothing out but what a drawing look kept of it. A shape of the fixture says
 * a concept, so a shape theme draws it, and such a shape holds nothing that a look kept but the wash of a zone;
 * none of the fixture is a zone. drawingLook.test.ts holds those values on plain shapes and on zones. Nor does a
 * shape wear a picture (`picture`, `pictureTile`): the fixture has no table of files to name one of.
 * validate.pictureFill.test.ts holds those two words. Nor does the fill of a shape run from one colour into
 * another (`fillFrom`, `fillTo`, `fillDirection`): the three stand only together, with the fill as the middle of
 * the two colours, and the usual direction is said by no word, so a fixture that says each property once has no
 * shape to say them on. validate.fillRunWords.test.ts holds those three words.
 */
type KeptName = (typeof SHAPE_DRAWN)[keyof typeof SHAPE_DRAWN]
type FillRunName = 'fillFrom' | 'fillTo' | 'fillDirection'
type CompleteStyle = CompleteFields<Omit<NodeStyle, KeptName | 'picture' | 'pictureTile' | FillRunName>> & { [K in KeptName | FillRunName]?: never } & { picture?: never; pictureTile?: never }

type CanvasRunName = 'backgroundFrom' | 'backgroundTo' | 'backgroundDirection'

/**
 * The settings of a drawing that leave nothing out but the picture of the canvas (`backgroundPicture`,
 * `backgroundPictureTile`): the fixture has no table of files to name one of. validate.pictureFill.test.ts
 * holds those two words. And but the three words of a canvas that runs: the canvas of the fixture is one
 * colour, as the fill of each of its shapes is. validate.canvasRunWords.test.ts holds those three. Its brand is
 * a brand that says some of its words: src/look/brandRead.test.ts holds each of them.
 */
type CompleteSettings = CompleteFields<Omit<DocSettings, 'backgroundPicture' | 'backgroundPictureTile' | 'brand' | CanvasRunName>> & Required<Pick<DocSettings, 'brand'>> & { backgroundPicture?: never; backgroundPictureTile?: never } & { [K in CanvasRunName]?: never }

/**
 * A connector that leaves nothing out but what a loop says of itself (`logic`): only a connector from a shape to
 * itself says one, and the fixture's connectors join two shapes. validate.loopLogic.test.ts holds that field.
 * Nor does it say that it goes back (`back`): only a band that closes a ring of its Sankey says so, and a
 * diagram of the fixture has one connector. src/model/validate.sankey.test.ts holds that field.
 */
type CompleteConnector = CompleteFields<Omit<EdgeItem, 'logic' | 'back'>> & { logic?: never; back?: never }

/**
 * A diagram (the document's main one too) that leaves nothing out but, where it cannot hold one, its loops: a
 * loop needs two shapes, and a file has the key `loops` only where a loop exists. The fixture's main diagram and
 * the first of its inner ones hold a loop; validate.homeLoops.test.ts holds that they do. A loop of the fixture
 * leaves out the shapes it passes on its two trips (`out`, `back`): a diagram of the fixture has too few shapes
 * for both. validate.homeLoops.lists.test.ts holds those lists. And it hides no trip (`hidden`), as every loop
 * drawn before a trip could be hidden: validate.homeLoops.hidden.test.ts holds that field. And it says no text
 * (`outLabel`, `backLabel`): validate.homeLoops.labels.test.ts holds those two. And it says no width (`wide`):
 * validate.homeLoops.wide.test.ts holds that one. And no point bends a side of it (`outBends`, `backBends`):
 * validate.homeLoops.bends.test.ts holds those two. A diagram holds the record of a Sankey only where a connector
 * is a band of it: the fixture's main diagram and the first of its inner ones do. A diagram inside a shape is the
 * outermost of a copy or one further in, never both: the first of the inner ones is the one, the second the other.
 */
type CompleteDiagram<T extends DiagramContent> = CompleteFields<Omit<T, 'loops' | 'sankeys' | keyof CopyNote>> & ('format' extends keyof T ? unknown : CopyNoted) & { sankeys?: Record<ID, Required<Sankey>> } & { loops?: Record<ID, Required<Omit<HomeLoop, 'out' | 'back' | 'wide' | 'outBends' | 'backBends' | 'hidden' | 'outLabel' | 'backLabel'>> & { out?: never; back?: never; wide?: never; outBends?: never; backBends?: never; hidden?: never; outLabel?: never; backLabel?: never }> }

type CopyNote = Pick<SubDiagram, 'copyOf' | 'copyPhase' | 'copyLevel' | 'copyPrint' | 'copyLive'>
type CopyNoted = (Required<Omit<CopyNote, 'copyLevel'>> & { copyLevel?: never }) | (Required<Pick<CopyNote, 'copyLevel' | 'copyPrint'>> & { copyOf?: never; copyPhase?: never; copyLive?: never })

/**
 * A layer that leaves nothing out. Its sheet has a number or is outline only, never both (`Layer.outlineOnly`),
 * so a layer has the one or the other: that is all a file can hold. Each keeps a box of its sheet. That it
 * stands beside the layer before it is said by one that is not the lowest of its list, which cannot say it.
 */
type CompleteLayer = (
  | (CompleteFields<Omit<Layer, 'outlineOnly' | 'beside'>> & { outlineOnly?: never })
  | (CompleteFields<Omit<Layer, 'solid' | 'beside'>> & { solid?: never })
) &
  Pick<Layer, 'beside'>

/**
 * Artwork text exactly as the app keeps it (`serializeArtwork`), using everything the artwork format has: a base
 * height, the name on the face, a body, an accent, a raised element, a hole cut with the even-odd rule, a
 * see-through element and a stroke-only mark.
 */
export const ARTWORK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" data-height="18" data-label="face">
  <path d="M12 8 H84 A6 6 0 0 1 90 14 V50 A6 6 0 0 1 84 56 H12 A6 6 0 0 1 6 50 V14 A6 6 0 0 1 12 8 Z" fill="#2fc55e" stroke="#12331f" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" data-role="body"/>
  <rect x="16" y="16" width="64" height="32" rx="4" fill="#f5f7fb" stroke="#12331f" stroke-width="1.5" stroke-linecap="butt" stroke-linejoin="miter" fill-rule="evenodd" opacity="0.8"/>
  <circle cx="30" cy="32" r="7" fill="#ffd23f" data-role="accent" data-raise="3"/>
  <polygon points="52,24 72,32 52,40" fill="#12331f"/>
  <line x1="20" y1="52" x2="76" y2="52" fill="none" stroke="#12331f" stroke-width="3" stroke-linecap="square" stroke-linejoin="bevel"/>
</svg>
`

/** A second piece of artwork, as plain as artwork gets. */
export const SMALL_ARTWORK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <ellipse cx="20" cy="20" rx="16" ry="12" fill="#45b6ff" data-role="body"/>
</svg>
`

/** Run properties of a shape, every one of them set to something other than its default. */
const RUN_SHAPE = {
  role: 'wait',
  by: 'person',
  workers: 3,
  takes: 90,
  varies: 0.4,
  hours: 'office',
  holds: 12,
  patience: 3600,
  gathers: 5,
  joins: true,
  outcomes: { approved: 0.7, changed: 0.3 },
  sends: 'all',
  laps: 2,
  makes: 'pull-request',
  every: 600,
  cost: 0.25,
  costPerHour: 12,
  tokens: 1500,
  fails: 0.05,
  resumes: true,
  flaws: 0.1,
  catches: 0.6,
  budget: 40,
  facts: { owner: 'Platform team', status: 'planned' },
} satisfies Complete<NodeFactory>

/** The same for a connector. */
const RUN_CONNECTOR = { role: 'call', carries: 'model-call', on: 'failed', only: 'pull-request', share: 0.4, times: 3, parks: true } satisfies Complete<EdgeFactory>

/**
 * The fixture's kept run: every field the summary of a run has, and how many of the scenario's starts a person
 * sent while watching (`sent`). A kept run may carry that word though the model's
 * `RunSummary` does not declare it (a run does: `FactoryRun.sent`); the validator reads and writes it, so it
 * stands in the fixture, where the sweeps go through it like any other field.
 */
const KEPT_RUN = {
  id: 'r_1',
  name: 'Before',
  version: 2,
  scenarioId: 's_main',
  scenarioName: 'Ticket to merged pull request',
  part: 'load',
  whatIf: { id: 'w_reviewers', name: 'A second reviewer' },
  sent: 2,
  keptAt: '2026-11-22T10:00:00.000Z',
  seed: 7,
  asDrawn: true,
  basis: 'abc123',
  totals: {
    started: 10,
    done: 7,
    failed: 1,
    dropped: 1,
    open: 1,
    escaped: 1,
    leadTime: { typical: 1200, slow: 5400 },
    time: { working: 700, withPeople: 200, forPeople: 120, closed: 60, inLine: 80, forMachines: 30, held: 10 },
    cost: 12.5,
    tokens: 480000,
    costPerDone: 1.79,
    peopleTime: 600,
    touches: 3,
    laps: 2,
    bottleneck: 'n_b',
  },
  stations: {
    n_b: { arrived: 10, finished: 9, outcomes: { approved: 8, changed: 1 }, waited: 400, waitedClosed: 60, held: 10, longestWait: 120, longestLine: 4, worked: 800, busy: 0.6, cost: 3.2, tokens: 1000, caught: 1 },
  },
  checks: [{ say: 'Done within the hour', value: 1200, passed: true }],
  outgrew: 'alive',
} satisfies Complete<RunSummary> & { sent: number }

/**
 * The AI factory part of a document with nothing left out: a scenario that has a start, a step, a change of each
 * of the three sorts, an expectation and a clock; a kind of the document's own; office hours; a kept run. What
 * it points at is in the diagram inside the first shape (`g_inside`), so every reference names its diagram.
 */
const FACTORY_DOC = {
  scenarios: [
    {
      id: 's_main',
      name: 'Ticket to merged pull request',
      about: 'One ticket, from the board to the main branch.',
      load: 'stream',
      starts: [{ at: { node: 'n_a', diagram: 'g_inside' }, when: 30, count: 2, kind: 'task', label: 'Acme, March close' }],
      steps: [
        {
          id: 'st_1',
          hops: [{ edge: 'e_ab', diagram: 'g_inside', back: true, label: 'tax form' }],
          say: 'The ticket reaches the agent.',
          title: 'Ticket arrives',
          at: { node: 'n_c', diagram: 'g_inside' },
          notes: 'Say why the ticket was opened.',
          shows: [{ node: 'n_a', diagram: 'g_inside' }],
          looks: [
            { node: 'n_a', diagram: 'g_inside', label: 'A: closed', state: 'closed', style: { fill: '#8a8f98' } },
            { node: 'n_a', diagram: 'g_inside', asDrawn: true },
            { node: 'n_a', diagram: 'g_inside', label: 'A: waiting', state: 'waiting', forThisStep: true },
          ],
          lights: [
            { node: 'n_a', diagram: 'g_inside' },
            { edge: 'e_ab', diagram: 'g_inside' },
          ],
          shot: { position: [120, 90, 160], target: [0, 0, 0], projection: 'orthographic', zoom: 1.5 },
        },
      ],
      changes: [
        { target: { node: 'n_a', diagram: 'g_inside' }, set: RUN_SHAPE, from: 60, until: 600, say: 'Reviewers: 2 people, now 6' },
        { target: { edge: 'e_ab', diagram: 'g_inside' }, set: RUN_CONNECTOR, from: 5, until: 50, say: 'The call is made three times' },
        { target: { concept: 'reviewer' }, set: RUN_SHAPE, from: 10, until: 20, say: 'Every reviewer' },
      ],
      expects: [{ measure: 'leadTime', at: { node: 'n_a', diagram: 'g_inside' }, is: 'under', value: 3600, say: 'Done within the hour' }],
      clock: { day: 4, hour: 18, lasts: 86400, seed: 7 },
      whatIfs: [
        {
          id: 'w_reviewers',
          name: 'A second reviewer',
          about: 'Two people review where one did.',
          play: 'oneMore',
          by: 'agent',
          changes: [{ target: { node: 'n_a', diagram: 'g_inside' }, set: RUN_SHAPE, from: 0, until: 86400, say: 'Reviewers: 1 person, now 2' }],
        },
      ],
    },
  ],
  kinds: [{ id: 'tax-form', name: 'tax form', color: '#ffe58a', glyph: 'file-text' }],
  office: { from: 8, to: 18, weekends: true },
  // Two movies with nothing left out: one of a story and one of a run, and a camera mark of each kind of moment
  // (the start, a step, a second, the end) and of each kind of view (the whole, the step, a pose, shapes).
  movies: [
    {
      id: 'mv_story',
      name: 'Launch film',
      plays: { story: 's_main', steps: [1, 1] },
      mode: '3d',
      angle: { heading: 35, tilt: 55 },
      shape: '16:9',
      opening: 6,
      ending: 3,
      captions: false,
      marks: [
        { id: 'mk_start', at: 'start', view: 'whole', way: 'cut', seconds: 2, then: 'orbit', orbit: { about: { node: 'n_a', diagram: 'g_inside' }, degreesPerSecond: 6 } },
        { id: 'mk_step', at: { step: 'st_1', part: 0.5 }, view: { position: [120, 90, 160], target: [0, 0, 0], projection: 'perspective', zoom: 1 }, way: 'cut', seconds: 0.5, then: 'follow', orbit: { about: { node: 'n_a', diagram: 'g_inside' }, degreesPerSecond: -12 } },
        { id: 'mk_end', at: 'end', view: 'step', way: 'cut', seconds: 2, then: 'orbit', orbit: { about: { node: 'n_a', diagram: 'g_inside' }, degreesPerSecond: 6 } },
      ],
    },
    {
      id: 'mv_run',
      name: 'A day of tickets',
      plays: { run: 's_main', whatIf: 'w_more', luck: 7, speed: 2 },
      mode: '2d',
      angle: { heading: 0, tilt: 0 },
      shape: '9:16',
      opening: 0,
      ending: 3,
      captions: false,
      marks: [{ id: 'mk_time', at: { time: 12 }, view: { frame: ['n_a', 'n_b'], viewpoint: 'top' }, way: 'cut', seconds: 2, then: 'orbit', orbit: { about: { node: 'n_a', diagram: 'g_inside' }, degreesPerSecond: 6 } }],
    },
  ],
  kept: [KEPT_RUN],
  today: { leadTime: 777_600, perDay: 3, costPerDone: 410, peopleTime: 21_600, personHour: 80, workingDays: 220, from: 'The delivery lead of Northwind' },
} satisfies Complete<FactoryDoc>

/**
 * A document as a file holds it: the main diagram on top. Which diagram is open on the stage (`openDiagramId`,
 * `trail`) is the one part of the model that is never written and never read.
 */
export type SavedDocument = Omit<ArchDocument, 'openDiagramId' | 'trail'>

/**
 * A document that sets every property the model has, optional ones included, to something other than its default.
 * Typed as `Complete` so that a property added to the model fails to compile here until the fixture has it, and
 * the round-trip tests below then fail until the validator and the serialiser handle it.
 *
 * Its first two shapes explode into diagrams of their own, which use every property as well. Between them those
 * cover what the model allows: a diagram shared by shapes of different diagrams, a diagram nested in another, a
 * shape that explodes into the very diagram it is in, and ids (`n_a`, `e_ab`, `l_base`, `v_1`, `n_art`) that the
 * main diagram uses too, since ids are unique within one diagram only.
 *
 * Every shape and every connector carries run properties, and the document its AI factory part (`FACTORY_DOC`),
 * whose scenario points into the diagram inside the first shape.
 *
 * The shape theme and the built-in artwork the two artwork shapes name are ones no build has ("fixture-theme"):
 * that is the delicate case, a document from a build with more themes than this one. Both shapes carry artwork
 * of their own as well, so they stay artwork shapes whichever themes exist.
 */
export const FULL: Complete<Omit<SavedDocument, 'files' | 'phases' | 'decisions' | 'cover' | 'factoryFolder'>> & Required<Pick<SavedDocument, 'phases'>> = {
  format: 'superglass',
  version: 1,
  id: 'd_full',
  name: 'Everything',
  layers: [
    { id: 'l_base', name: 'Base', visible: true, locked: false, color: '#5b8cff', solid: 0.25, sheetDepth: 2400, sheetWidth: 3200, sheetX: 40, sheetZ: -60, sheetShape: 'rounded', sheetGlow: 0.4, sheetTint: 0.35 },
    { id: 'l_top', name: 'Top', visible: false, locked: true, color: '#abc', solid: 1, sheetDepth: 1, sheetWidth: 100000, sheetX: -1000000, sheetZ: 1000000, sheetShape: 'circle', beside: true, sheetGlow: 1, sheetTint: 1 },
  ],
  groundLayerId: 'l_top',
  nodes: {
    n_a: {
      id: 'n_a',
      layerId: 'l_base',
      groupId: 'u_pair',
      kind: 'image',
      label: 'First line\nSecond line',
      position: { x: -120.5, z: 40 },
      lift: 12,
      size: { width: 220, depth: 150, height: 6 },
      rotation: -45,
      style: {
        fill: '#FFD23F',
        stroke: '#000000',
        strokeWidth: 0,
        dash: 'dashed',
        textColor: '#16181d',
        markColor: '#fefefe',
        fontSize: 13,
        bold: false,
        italic: true,
        opacity: 0.5,
        font: 'mono',
        iconMode: 'mono',
        glow: 0.4,
        labelMode: 'flat',
        prompt: '$',
        inks: 'shell',
        radius: 12,
        corner: 'cut',
        frame: 'brackets',
        titleAs: 'tab',
        fillOpacity: 0.25,
        labelOpacity: 0.75,
        strokeOpacity: 0,
      },
      concept: 'service',
      sim: { role: 'source', rate: 2, delay: 0, routing: 'roundRobin' },
      factory: RUN_SHAPE,
      imageSrc: 'data:image/png;base64,iVBORw0KGgo=',
      locked: true,
      state: 'planned',
      accountId: 'acct-prod-01',
      explodesTo: 'g_inside',
      linkedDiagram: 'payments.superglass.json',
      explainedBy: 'x_shared',
      mark: { color: '#e69f00', glyph: 'rocket', form: 'diamond' },
      startPoint: true,
      endPoint: false,
      phase: 'p_pilot',
      until: 'p_scale',
    },
    n_b: {
      id: 'n_b',
      layerId: 'l_top',
      kind: 'text',
      label: '',
      position: { x: 300, z: -80 },
      lift: -4,
      size: { width: 200, depth: 44, height: 0 },
      rotation: 370,
      style: {
        fill: '#fff',
        stroke: 'auto',
        strokeWidth: 2.5,
        dash: 'dotted',
        textColor: 'auto',
        markColor: 'auto',
        fontSize: 20,
        bold: true,
        italic: false,
        opacity: 1,
        font: 'mono',
        iconMode: 'mono',
        glow: 1,
        labelMode: 'billboard',
        prompt: '>',
        inks: 'by-kind',
        radius: 0.5,
        corner: 'cut',
        frame: 'brackets',
        titleAs: 'tab',
        fillOpacity: 0.6,
        labelOpacity: 0.4,
        strokeOpacity: 1,
      },
      concept: 'database',
      sim: { role: 'sink', rate: 0, delay: 1.5, routing: 'all' },
      factory: RUN_SHAPE,
      imageSrc: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      locked: false,
      state: 'built',
      accountId: 'acct-prod-02',
      explodesTo: 'g_shared',
      linkedDiagram: 'payments.superglass.json',
      explainedBy: 'x_rest',
      mark: { color: '#0072b2', glyph: 'tag', form: 'dot' },
      startPoint: false,
      endPoint: true,
      phase: 'p_pilot',
      until: 'p_scale',
    },
    n_art: {
      id: 'n_art',
      layerId: 'l_base',
      groupId: 'u_pair',
      kind: 'art',
      label: 'Drawn',
      position: { x: 40, z: 260 },
      lift: 2,
      size: { width: 144, depth: 96, height: 30 },
      rotation: 90,
      style: {
        fill: '#ff6b63',
        stroke: '#101010',
        strokeWidth: 1,
        dash: 'dashed',
        textColor: '#fafafa',
        markColor: '#101010',
        fontSize: 12,
        bold: true,
        italic: true,
        opacity: 0.7,
        font: 'mono',
        iconMode: 'mono',
        glow: 0.05,
        labelMode: 'flat',
        prompt: '#',
        inks: 'shell',
        radius: 50_000,
        corner: 'cut',
        frame: 'brackets',
        titleAs: 'tab',
        fillOpacity: 1,
        labelOpacity: 0,
        strokeOpacity: 0.5,
      },
      concept: 'always-on-agent',
      sim: { role: 'process', rate: 3, delay: 0.1, routing: 'random' },
      factory: RUN_SHAPE,
      imageSrc: 'data:image/png;base64,iVBORw0KGgoAAAA=',
      locked: true,
      state: 'tested',
      accountId: 'prod-eu-1',
      explodesTo: 'g_inside',
      linkedDiagram: 'payments.superglass.json',
      art: 'fixture-theme/always-on-agent',
      artSvg: ARTWORK,
      explainedBy: 'x_rest',
      mark: { color: '#f0e442', glyph: 'bug', form: 'diamond' },
      startPoint: true,
      endPoint: true,
      phase: 'p_pilot',
      until: 'p_scale',
    },
  },
  edges: {
    e_ab: {
      id: 'e_ab',
      source: { nodeId: 'n_a', side: 'e', offset: 0.5, rise: 0.5, inside: 'n_c', insideAt: { side: 'n', offset: -0.5 } },
      target: { nodeId: 'n_b', side: 's', offset: -1, rise: 1, inside: 'n_s', insideAt: { side: 'w', offset: 1 } },
      routing: 'curved',
      label: 'calls',
      labelAlong: 0.25,
      means: 'trusts',
      style: { color: '#e5383b', width: 4, dash: 'dotted', arrowStart: 'dot', arrowEnd: 'none', opacity: 0.25, fontSize: 18, textColor: '#fff4d6', textBackground: '#3a2a08', glow: 0.7, colorDrawn: '#101060', font: 'mono', animate: 'march', textPlate: 'none' },
      headsSaid: 'both',
      dashSaid: true,
      flow: { enabled: false, speed: 120, weight: 3, color: 'auto', size: 9 },
      factory: RUN_CONNECTOR,
      waypointsApart: [{ end: 'source', x: 40, z: 12.5 }, { end: 'target', x: 40, z: -8 }],
      waypoints: [
        { x: 1, z: 2 },
        { x: -3.5, z: 4 },
      ],
      explainedBy: 'x_shared',
      phase: 'p_pilot',
      until: 'p_scale',
      value: 12.5,
      sankey: 'sk_ab',
      bow: -37.5,
    },
  },
  sankeys: {
    sk_ab: { id: 'sk_ab', at: { x: -40, z: -20.5 }, along: 320, across: 240, unit: 'TWh', style: 'paper', theme: 'pastel', fall: 40, columns: { n_b: 1 }, hand: { n_b: { x: 12.5, z: -7.25, height: 60, followed: true } } },
  },
  loops: {
    h_ab: { id: 'h_ab', home: 'n_a', end: 'n_b', color: '#41e0ff' },
  },
  settings: {
    background: '#f3f5f9',
    layerSpacing: 0,
    showLayerPlanes: false,
    showGrid: false,
    showShadows: true,
    gridSize: 10,
    snapToGrid: false,
    gridColor: '#3d6dff',
    gridStyle: 'dots',
    labelMode: 'billboard',
    shapeTheme: 'fixture-theme',
    dimLevel: 0.4,
    connectorFontSize: 16,
    shapeFontSize: 20,
    layerFontSize: 32,
    palette: 'dark',
    paletteOver: '#ffffff',
    brand: {
      id: 'crumb',
      name: 'Crumb & Kettle',
      settings: { background: '#f7f1e5', labelMode: 'flat' },
      shapes: [{ where: { kind: ['box'] }, style: { fill: '#4a1d3f', textColor: '#ffffff', stroke: null } }],
      connectors: { color: '#4a1d3f' },
      layers: { color: '#4a1d3f' },
      start: { look: 'iso' },
      font: { name: 'Kettle Sans', regular: 'KettleSans.ttf', bold: 'KettleSans-Bold.ttf' },
    },
    bundles: true,
    layersApart: true,
    explains: true,
    sim: { speed: 2, maxPackets: 50, seed: 42, showCounters: true },
  },
  factory: FACTORY_DOC,
  // Three phases (model/phases.ts), outside `Complete`: a phase's change holds for the whole run, so it has no
  // `from` and no `until`. Every shape and connector below comes in with the second and is gone from the third.
  phases: [
    { id: 'p_today', name: 'Today' },
    { id: 'p_pilot', name: 'Pilot', about: 'The first team tries it.' },
    { id: 'p_scale', name: 'Scale', about: 'Every team.', changes: [{ target: { node: 'n_a' }, set: { workers: 2 }, say: 'Two at once' }] },
  ],
  // One explanation shared by a shape of the main diagram, a shape of `g_inside` and a connector; a second for the rest.
  explanations: {
    x_shared: {
      id: 'x_shared',
      blocks: [
        { block: 'heading', runs: [{ text: 'What it is for', strong: true, em: true, code: true, link: 'https://wiki.example.com/run' }] },
        { block: 'text', runs: [{ text: 'Writes the change.', strong: true, em: true, code: true, link: 'mailto:owner@example.com' }] },
        { block: 'list', ordered: true, items: [[{ text: 'reads the ticket', strong: true, em: true, code: true, link: 'http://example.com/' }]] },
        { block: 'picture', src: 'data:image/png;base64,iVBORw0KGgo=', alt: 'The gate' },
        { block: 'video', id: 'k3_Zq-7Lm0p', name: 'The gate at work', start: 90 },
      ],
    },
    x_rest: {
      id: 'x_rest',
      blocks: [{ block: 'list', ordered: false, items: [[{ text: 'Everything else', strong: true, em: true, code: true, link: 'https://example.com/a?b=c#d' }]] }],
    },
  },
  views: [
    { id: 'v_1', name: 'Overview', pose: { position: [0, 800, 600], target: [0, 0, 0], projection: 'orthographic', zoom: 1.5 }, start: true, slowTurn: true },
  ],
  diagrams: {
    g_inside: {
      id: 'g_inside',
      name: 'Inside the first shape',
      background: '#14202e',
      copyOf: 'corner-bakery',
      copyPhase: 'After the new oven',
      copyPrint: 'n:oven=0f1e2d3c e:loaves=4b5a6978 d:name=8796a5b4',
      copyLive: true,
      layers: [{ id: 'l_base', name: 'Inner', visible: true, locked: true, color: '#2fc5a0', solid: 0.5, sheetDepth: 600.5, sheetWidth: 800, sheetX: 0, sheetZ: 0, sheetShape: 'diamond', sheetGlow: 0.15, sheetTint: 0.05 }],
      groundLayerId: 'l_base',
      nodes: {
        n_a: {
          id: 'n_a',
          layerId: 'l_base',
          groupId: 'u_trio',
          kind: 'hexagon',
          label: 'Inner first',
          position: { x: 10, z: -20 },
          lift: 3,
          size: { width: 140, depth: 90, height: 30 },
          rotation: 15,
          style: {
            fill: '#45b6ff',
            stroke: '#112233',
            strokeWidth: 1,
            dash: 'dotted',
            textColor: '#fff',
            markColor: '#ffd23f',
            fontSize: 11,
            bold: true,
            italic: true,
            opacity: 0.75,
            font: 'mono',
            iconMode: 'mono',
            glow: 0.6,
            labelMode: 'billboard',
            prompt: '%',
            inks: 'by-kind',
            radius: 7.25,
            corner: 'cut',
            frame: 'brackets',
            titleAs: 'tab',
            fillOpacity: 0,
            labelOpacity: 1,
            strokeOpacity: 0.3,
          },
          concept: 'queue',
          sim: { role: 'process', rate: 4, delay: 0.25, routing: 'random' },
          factory: RUN_SHAPE,
          imageSrc: 'data:image/webp;base64,UklGRg==',
          locked: true,
          state: 'open',
          accountId: 'acct-prod-03',
          explodesTo: 'g_shared',
          linkedDiagram: 'payments.superglass.json',
          explainedBy: 'x_rest',
          mark: { color: '#009e73', glyph: 'mail', form: 'triangle' },
          startPoint: false,
          endPoint: false,
          phase: 'p_pilot',
          until: 'p_scale',
        },
        n_c: {
          id: 'n_c',
          layerId: 'l_base',
          groupId: 'u_trio',
          kind: 'cloud',
          label: 'Goes round',
          position: { x: 260, z: 45 },
          lift: 0.5,
          size: { width: 180, depth: 110, height: 12 },
          rotation: -90,
          style: {
            fill: '#9a7df2',
            stroke: 'auto',
            strokeWidth: 3,
            dash: 'dashed',
            textColor: 'auto',
            markColor: '#0b1f4d',
            fontSize: 18,
            bold: false,
            italic: false,
            opacity: 0.9,
            font: 'mono',
            iconMode: 'mono',
            glow: 0.25,
            labelMode: 'flat',
            prompt: '>>>',
            inks: 'shell',
            radius: 180,
            corner: 'Snip-3a',
            frame: 'Posts-2b',
            titleAs: 'Flag-2b',
            fillOpacity: 0.05,
            labelOpacity: 0.9,
            strokeOpacity: 0.75,
          },
          concept: 'cache',
          was: 'database',
          sim: { role: 'auto', rate: 1.5, delay: 2, routing: 'all' },
          factory: RUN_SHAPE,
          imageSrc: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
          locked: false,
          state: 'closed',
          accountId: 'my-project-42',
          explodesTo: 'g_inside',
          linkedDiagram: 'payments.superglass.json',
          explainedBy: 'x_shared',
          mark: { color: '#cc79a7', glyph: 'key-round', form: 'dot' },
          startPoint: true,
          endPoint: false,
          phase: 'p_pilot',
          until: 'p_scale',
        },
        n_art: {
          id: 'n_art',
          layerId: 'l_base',
          groupId: 'u_trio',
          kind: 'art',
          label: 'Drawn inside',
          position: { x: -140, z: 150 },
          lift: 0.25,
          size: { width: 60, depth: 60, height: 9 },
          rotation: -30,
          style: {
            fill: '#1fc8b8',
            stroke: 'auto',
            strokeWidth: 0,
            dash: 'dotted',
            textColor: 'auto',
            markColor: 'auto',
            fontSize: 13,
            bold: false,
            italic: false,
            opacity: 1,
            font: 'mono',
            iconMode: 'mono',
            glow: 0.8,
            labelMode: 'billboard',
            prompt: '$',
            inks: 'by-kind',
            radius: 33,
            corner: 'cut',
            frame: 'brackets',
            titleAs: 'tab',
            fillOpacity: 0.5,
            labelOpacity: 0.5,
            strokeOpacity: 0.5,
          },
          concept: 'unit-tests',
          sim: { role: 'sink', rate: 0.5, delay: 4, routing: 'all' },
          factory: RUN_SHAPE,
          imageSrc: 'data:image/png;base64,iVBORw0KGgoBBBB=',
          locked: false,
          state: 'In review',
          accountId: '9f1c2d3e-0000-4a5b-8c6d-7e8f9a0b1c2d',
          explodesTo: 'g_shared',
          linkedDiagram: 'payments.superglass.json',
          art: 'fixture-theme/unit-tests',
          artSvg: SMALL_ARTWORK,
          explainedBy: 'x_rest',
          mark: { color: '#d55e00', glyph: 'zap', form: 'triangle' },
          startPoint: false,
          endPoint: true,
          phase: 'p_pilot',
          until: 'p_scale',
        },
      },
      edges: {
        e_ab: {
          id: 'e_ab',
          source: { nodeId: 'n_c', side: 'w', offset: 0, rise: 0.25, inside: 'n_a', insideAt: { side: 'e', offset: 0 } },
          target: { nodeId: 'n_a', side: 'n', offset: -0.25, rise: 0.75, inside: 'n_s', insideAt: { side: 's', offset: 0.25 } },
          routing: 'straight',
          label: 'feeds',
          labelAlong: 0.8,
          means: 'trusts',
          style: { color: 'auto', width: 1.5, dash: 'dashed', arrowStart: 'arrow', arrowEnd: 'dot', opacity: 0.6, fontSize: 9.5, textColor: '#102a43', textBackground: '#e6f0ff', glow: 0.15, colorDrawn: 'auto', font: 'mono', animate: 'Sway-2b', textPlate: 'Later-word' },
          headsSaid: 'start',
          dashSaid: true,
          flow: { enabled: true, speed: 60, weight: 0.5, color: '#2fc5a0', size: 3 },
          factory: RUN_CONNECTOR,
          waypoints: [{ x: 130, z: 12.5 }],
          waypointsApart: [{ end: 'target', x: -30, z: 0 }],
          explainedBy: 'x_rest',
          phase: 'p_pilot',
          until: 'p_scale',
          value: 3.5,
          sankey: 'sk_ab',
          bow: 40000,
        },
      },
      sankeys: {
        sk_ab: { id: 'sk_ab', at: { x: 12, z: 0 }, along: 80, across: 40000, unit: '%', style: 'ribbons', theme: 'drawing', fall: 0, columns: { n_a: 63 }, hand: { n_a: { x: -40000, z: 40000, height: 100000, followed: false } } },
      },
      loops: {
        h_ab: { id: 'h_ab', home: 'n_c', end: 'n_a', color: '#ff8fb1' },
      },
      views: [
        { id: 'v_1', name: 'Close up', pose: { position: [50, 300, 120], target: [50, 0, 0], projection: 'perspective', zoom: 2 }, start: true, slowTurn: true },
      ],
    },
    g_shared: {
      id: 'g_shared',
      name: 'Shared by two shapes',
      background: '#efe6d2',
      copyLevel: 'g_cellar',
      copyPrint: 'n:flour=c3d2e1f0',
      layers: [{ id: 'l_only', name: 'Only', visible: false, locked: false, color: '#f6a23c', outlineOnly: true, sheetDepth: 480, sheetWidth: 640, sheetX: -20, sheetZ: 20, sheetShape: 'hexagon', sheetGlow: 0.75, sheetTint: 0.6 }],
      groundLayerId: 'l_only',
      nodes: {
        n_s: {
          id: 'n_s',
          layerId: 'l_only',
          kind: 'note',
          label: 'Leads back in',
          position: { x: -5, z: 5 },
          lift: 1,
          size: { width: 150, depth: 150, height: 4 },
          rotation: 5,
          style: {
            fill: '#ffe066',
            stroke: '#000',
            strokeWidth: 0.5,
            dash: 'dashed',
            textColor: '#111111',
            markColor: '#ffffff',
            fontSize: 14,
            bold: false,
            italic: true,
            opacity: 0.8,
            font: 'mono',
            iconMode: 'mono',
            glow: 0.5,
            labelMode: 'flat',
            prompt: '>',
            inks: 'shell',
            radius: 2400,
            corner: 'cut',
            frame: 'brackets',
            titleAs: 'tab',
            fillOpacity: 0.8,
            labelOpacity: 0.2,
            strokeOpacity: 0.1,
          },
          concept: 'user',
          sim: { role: 'source', rate: 0.2, delay: 5, routing: 'roundRobin' },
          factory: RUN_SHAPE,
          imageSrc: 'data:image/svg+xml;base64,PHN2Zy8+',
          locked: true,
          state: 'planned',
          accountId: '0042',
          explodesTo: 'g_inside',
          linkedDiagram: 'payments.superglass.json',
          explainedBy: 'x_rest',
          mark: { color: '#56b4e9', glyph: 'user', form: 'diamond' },
          startPoint: true,
          endPoint: true,
          phase: 'p_pilot',
          until: 'p_scale',
        },
      },
      edges: {},
      views: [],
    },
  },
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}

/** A fresh, mutable copy of the complete fixture, loosely typed so tests can break it. */
export function full(): Raw {
  return clone(FULL) as unknown as Raw
}

/** The value at a path of keys, as a loosely typed object (for reaching into fixtures to break them). */
export function at(root: unknown, ...path: (string | number)[]): Raw {
  let here = root as Raw
  for (const key of path) here = here[key] as Raw
  return here
}

/** The smallest thing `parseDocument` accepts. */
export function bare(extra: Raw = {}): Raw {
  return { format: 'superglass', version: 1, ...extra }
}

/** Two shapes on one layer, as terse as a person would write them by hand. */
export function handwritten(extra: Raw = {}): Raw {
  return bare({
    id: 'd_1',
    name: 'By hand',
    layers: [{ id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }],
    groundLayerId: 'l_1',
    nodes: {
      a: { layerId: 'l_1', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
      b: { layerId: 'l_1', kind: 'cylinder', label: 'B', position: { x: 300, z: 0 } },
    },
    edges: {},
    settings: clone(DEFAULT_SETTINGS),
    views: [],
    ...extra,
  })
}

/**
 * A document as the app builds one, with diagrams inside its shapes:
 *
 *   main       API → Orders, API → Billing    API explodes into g_api; Orders and Billing share g_store
 *   g_api      Router → Auth                  Router explodes into g_router: a diagram inside a diagram
 *   g_router   Rules
 *   g_store    Table
 *
 * The main diagram is open. Ids are fixed, so that tests can name what they break.
 */
export function nested(): ArchDocument {
  const shape = (id: string, label: string, x: number, explodesTo?: string) => {
    const node = createNode({ id, layerId: 'l_1', label, x, z: 0 })
    if (explodesTo) node.explodesTo = explodesTo
    return node
  }
  const inside = (id: string, name: string, shapes: ReturnType<typeof shape>[], connected = false): SubDiagram => ({
    id,
    name,
    layers: [createLayer('Layer 1', 0, 'l_1')],
    groundLayerId: 'l_1',
    nodes: Object.fromEntries(shapes.map((node) => [node.id, node])),
    edges: connected ? { e_1: createEdge({ id: 'e_1', source: shapes[0].id, target: shapes[1].id }) } : {},
    views: [],
  })

  const doc = createDocument('Shop')
  doc.id = 'd_shop'
  doc.layers = [createLayer('Layer 1', 0, 'l_1')]
  doc.groundLayerId = 'l_1'
  const shapes = [shape('n_api', 'API', 0, 'g_api'), shape('n_orders', 'Orders', 300, 'g_store'), shape('n_billing', 'Billing', 600, 'g_store')]
  doc.nodes = Object.fromEntries(shapes.map((node) => [node.id, node]))
  doc.edges = {
    e_orders: createEdge({ id: 'e_orders', source: 'n_api', target: 'n_orders' }),
    e_billing: createEdge({ id: 'e_billing', source: 'n_api', target: 'n_billing' }),
  }
  doc.diagrams = {
    g_api: inside('g_api', 'Inside API', [shape('n_router', 'Router', 0, 'g_router'), shape('n_auth', 'Auth', 300)], true),
    g_router: inside('g_router', 'Inside Router', [shape('n_rules', 'Rules', 0)]),
    g_store: inside('g_store', 'Storage', [shape('n_table', 'Table', 0)]),
  }
  return doc
}

/**
 * What a file can say of a document: the document with its main diagram open (`flattenToRoot`), as JSON gives it
 * back. A document that has had a diagram opened and closed again still carries `openDiagramId: null` and an
 * empty `trail`, which say "at the main diagram" and are not written.
 */
export function saved(doc: ArchDocument): ArchDocument {
  const { openDiagramId, trail, ...rest } = flattenToRoot(doc)
  expect(openDiagramId ?? null).toBeNull()
  expect(trail ?? []).toEqual([])
  return clone(rest)
}

/**
 * The document as a file gives it back when its shapes carry artwork as the text it was drawn in (which is how
 * `createNode` keeps it): the same artwork, written the one way the app writes it. A copy; the rest is untouched.
 */
export function withPlainArtwork(doc: ArchDocument): ArchDocument {
  const copy = structuredClone(doc)
  const plain = (nodes: Record<string, NodeItem>) => {
    for (const node of Object.values(nodes)) {
      if (node.artSvg === undefined) continue
      const { artwork } = parseArtwork(node.artSvg)
      if (!artwork) throw new Error(`Shape "${node.id}" carries text that is not artwork.`)
      node.artSvg = serializeArtwork(artwork)
    }
  }
  plain(copy.nodes)
  for (const diagram of Object.values(copy.diagrams ?? {})) plain(diagram.nodes)
  for (const frame of copy.trail ?? []) plain(frame.nodes)
  return copy
}

/* ------------------------------------------- an independent idea of "valid" */

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,80}$/
const EMBEDDED_IMAGE = /^data:image\/[a-z0-9.+-]+(;[a-z0-9.+=_-]+)*;base64,[A-Za-z0-9+/]+={0,2}$/i
/** The types of a picture among the entries of the table of files. */
const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
/** Whether a word names a picture of the drawing's table of files. */
function namesPicture(doc: ArchDocument, value: unknown): boolean {
  if (typeof value !== 'string' || !SAFE_ID.test(value) || !Object.hasOwn(doc.files ?? {}, value)) return false
  return PICTURE_TYPES.includes(doc.files?.[value]?.type as string)
}
/** The types an entry of the table of files may say, and its bytes as they are kept inside it. */
const FILE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'model/gltf-binary', 'application/pdf', 'application/zip', 'text/plain', 'application/octet-stream']
const FILE_DATA = /^data:[a-z0-9.+/-]+;base64,[A-Za-z0-9+/]*={0,2}$/
// oxlint-disable-next-line no-control-regex -- looking for the control characters the validator promises to remove
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f\ufffe\uffff]/
/** What a kept text never holds beside those: the later controls, the marks that break a line, and every mark that no eye sees (a format mark, a mark that a reader of text passes over, a mark of private use). */
// oxlint-disable-next-line no-control-regex -- looking for the control characters a kept text may not hold
const HIDDEN = /[\u0080-\u009f\u2028\u2029\p{Cf}\p{Co}\p{Default_Ignorable_Code_Point}]/u
const THEME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,39}$/
/** A prompt as a file holds one: one line of 1 to 12 characters, each of the set that the monospace font draws. */
const PROMPT = /^[\u0020-\u007e\u00a0-\u017f\u2010-\u2023\u2026\u2030-\u2037\u2039\u203a\u20ac\u2122\u2190-\u21ff\u2212\u2215\u2500-\u25ff]{1,12}$/
const ARTWORK_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,39}\/[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/

// The AI factory parts, as docs/design/ai-factory-core.md has them (2.2, 2.4, 2.5).
const OUTCOME_NAME = /^\p{L}[\p{L}\p{M}\p{Nd} ]{0,23}$/u
const GLYPH_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const ISO_MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/
/** A year, as a run counts one: 366 days of seconds. */
const YEAR = 366 * 86_400
const MEASURES = [
  'done', 'failed', 'dropped', 'open', 'leadTime', 'leadTimeSlow', 'waiting', 'line', 'busy', 'cost', 'costPerDone', 'tokens', 'peopleTime', 'touches', 'laps',
  'longestWait', 'doneShare', 'escaped',
]
const RUN_SHAPE_FIELDS = Object.keys(RUN_SHAPE)
const RUN_CONNECTOR_FIELDS = Object.keys(RUN_CONNECTOR)

// Artwork text, line by line, as the app writes it: a number is at most three decimals, a colour six hex digits,
// and geometry nothing but numbers, separators and path letters in plain ASCII.
const N = String.raw`\d+(?:\.\d{1,3})?`
const ARTWORK_ROOT = new RegExp(`^<svg xmlns="http://www\\.w3\\.org/2000/svg" viewBox="0 0 ${N} ${N}"(?: data-height="${N}")?(?: data-label="face")?>$`)
const ARTWORK_ELEMENT = new RegExp(
  '^  <(?:path|rect|circle|ellipse|polygon|polyline|line)' +
    '(?: (?:d|x|y|width|height|rx|ry|cx|cy|r|points|x1|y1|x2|y2)="[ \\tMmLlHhVvCcSsQqTtAaZz,0-9.eE+-]*")*' +
    ' fill="(?:none|#[0-9a-f]{6})"' +
    `(?: stroke="#[0-9a-f]{6}" stroke-width="${N}" stroke-linecap="(?:butt|round|square)" stroke-linejoin="(?:miter|round|bevel)")?` +
    '(?: fill-rule="evenodd")?' +
    `(?: opacity="${N}")?` +
    '(?: data-role="(?:body|accent)")?' +
    '(?: data-raise="[0-5]")?' +
    '/>$',
)

/**
 * True for artwork text in exactly the form the app keeps: the artwork format and nothing else, so no element,
 * attribute or value that could run, load or style anything. Judged without the artwork parser.
 */
export function isPlainArtwork(text: unknown): boolean {
  if (typeof text !== 'string' || text.length > 300_000 || !text.endsWith('\n</svg>\n')) return false
  // Line breaks inside path data are kept as they were written, so an element may run over several lines.
  const lines = text.slice(0, -'\n</svg>\n'.length).split('\n  <')
  const [root, ...elements] = lines
  return (
    ARTWORK_ROOT.test(root) &&
    elements.length >= 1 &&
    elements.length <= 60 &&
    elements.every((element) => ARTWORK_ELEMENT.test(`  <${element.replace(/\n/g, ' ')}`))
  )
}

/**
 * Everything that is wrong with a document, judged without any of the validator's own code: types, ranges,
 * references, and that no object carries a property the model does not define. Empty for a valid document.
 */
export function problems(doc: ArchDocument): string[] {
  const found: string[] = []
  const check = (ok: boolean, what: string) => {
    if (!ok) found.push(what)
  }
  /** The characters of every picture that shares the drawing's one allowance: those of its sticky notes, then those of its explanations. */
  let pictureCharacters = 0
  const num = (value: unknown, min: number, max: number) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
  /** A count: how many work at once, wait, gather, come back or arrive, a day of the week, a seed. */
  const whole = (value: unknown, min: number, max: number) => num(value, min, max) && Number.isInteger(value)
  const bool = (value: unknown) => typeof value === 'boolean'
  const id = (value: unknown) => typeof value === 'string' && SAFE_ID.test(value) && !(value in Object.prototype)
  const hex = (value: unknown) => typeof value === 'string' && HEX.test(value)
  const auto = (value: unknown) => value === 'auto' || hex(value)
  // What a look kept as drawn stands only in a drawing that says its look.
  const inLook = (doc.settings as { palette?: unknown } | undefined)?.palette !== undefined
  /** A concept of the catalogue, as the reader asks it: an AWS tile is one too. */
  const concept = (value: unknown) => typeof value === 'string' && conceptById(value) !== undefined
  /** What a shape was before a turn of notation: another ready-made shape, or a plain outline that is no picture. */
  const isWas = (was: unknown, is: unknown, w: string): boolean => {
    if (typeof was === 'string') return was !== is && concept(was)
    if (!plain(was, `${w} was`, [], ['concept', 'kind', 'set'])) return false
    check(!('set' in was) || (Array.isArray(was.set) && was.set.length > 0 && was.set.every((name) => typeof name === 'string')), `${w} was: what was set`)
    if ('concept' in was) return !('kind' in was) && 'set' in was && was.concept !== is && concept(was.concept)
    return typeof was.kind === 'string' && Object.hasOwn(KINDS, was.kind) && was.kind !== 'art' && was.kind !== 'image'
  }
  const label = (value: unknown) => typeof value === 'string' && value.length <= 10_000 && !CONTROL.test(value)
  const name = (value: unknown) =>
    typeof value === 'string' && value.trim() !== '' && value.length <= 200 && !/[\n\t]/.test(value) && !CONTROL.test(value)
  /**
   * A property the reader does not know, where it keeps one as written: a plain name that no object already has,
   * with true or false, a finite number or a short text of one line.
   */
  const keptLook = (key: string, value: unknown) =>
    /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(key) &&
    !(key in Object.prototype) &&
    key !== 'prototype' &&
    (bool(value) || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= 200 && !/[\n\t]/.test(value) && !CONTROL.test(value) && !HIDDEN.test(value)))
  /** An object with the keys it must have and those it may have; `keeps`: and up to 24 properties the reader does not know. */
  const plain = (value: unknown, where: string, required: string[], optional: string[] = [], keeps = false): value is Raw => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      found.push(`${where} is not an object`)
      return false
    }
    check(Object.getPrototypeOf(value) === Object.prototype, `${where} has a strange prototype`)
    const keys = Object.keys(value)
    for (const key of required) check(keys.includes(key), `${where} lacks "${key}"`)
    const extra = keys.filter((key) => !required.includes(key) && !optional.includes(key))
    for (const key of extra) check(keeps && keptLook(key, (value as Raw)[key]), `${where} has an extra "${key}"`)
    check(extra.length <= 24, `${where} keeps more than 24 properties nobody knows`)
    return true
  }

  // Nothing but "diagrams" is optional at the top: a parsed document never says which diagram is open.
  if (!plain(doc, 'document', ['format', 'version', 'id', 'name', 'layers', 'groundLayerId', 'nodes', 'edges', 'settings', 'views'], ['loops', 'sankeys', 'diagrams', 'factory', 'explanations', 'files', 'phases', 'decisions', 'cover', 'factoryFolder'])) {
    return found
  }
  check(doc.format === DOCUMENT_FORMAT, 'format')
  check(doc.version === 1, 'version')
  check(id(doc.id), 'document id')
  check(name(doc.name), 'document name')

  // The diagrams that shapes may explode into: any diagram of the document, from any diagram of the document.
  const diagramIds = new Set(typeof doc.diagrams === 'object' && doc.diagrams !== null ? Object.keys(doc.diagrams) : [])
  const totals = { shapes: 0, connectors: 0, sankeys: 0 }
  // The phases a shape or a connector may name (model/phases.ts): the one it comes in with, the one it is gone from.
  const phaseIds = new Set<unknown>(Array.isArray(doc.phases) ? doc.phases.map((phase) => phase?.id) : [])
  const phased = (item: Raw, w: string) => {
    if ('phase' in item) check(phaseIds.has(item.phase), `${w} comes in with a phase that exists`)
    if ('until' in item) check(phaseIds.has(item.until), `${w} is gone from a phase that exists`)
  }
  // How a shape differs from a later phase on: 1 to 12 changes, each from a phase after the one before it (the
  // first after the phase the shape comes in with, the last before the phase it is gone from). Each says at least
  // one of four things: a change of shape, into one of a ready-made shape and an outline and into something that
  // the shape is not just before; a place, two numbers within the bounds that are not where the shape stands
  // just before; a name, a text of 10,000 characters at the most, never on a sticky note; and a size, one to
  // three measures, each a number within the bounds of that measure of a shape. A zone says a place and a size
  // alone, and no shape changes into one.
  const phaseOrder: unknown[] = [...phaseIds]
  const changesLater = (node: Raw, w: string) => {
    const later: unknown[] = Array.isArray(node.later) ? node.later : []
    check(later.length >= 1 && later.length <= 12, `${w} changes shape 1 to 12 times`)
    let before = { rank: Math.max(0, phaseOrder.indexOf(node.phase)), concept: node.concept, was: JSON.stringify(node.was), kind: node.kind }
    let stands: unknown = node.position
    const gone = 'until' in node ? phaseOrder.indexOf(node.until) : phaseOrder.length
    for (const [index, change] of later.entries()) {
      const c = `${w} change of shape ${index + 1}`
      if (!plain(change, c, ['from'], ['concept', 'was', 'kind', 'position', 'label', 'size'])) continue
      const rank = phaseOrder.indexOf(change.from)
      check(rank > before.rank && rank < gone, `${c} is from a phase after the one before it and before the shape is gone`)
      check('concept' in change || 'kind' in change || 'position' in change || 'label' in change || 'size' in change, `${c} says something`)
      if ('label' in change) check(typeof change.label === 'string' && change.label.length <= 10_000 && !(node.kind === 'note' && node.concept === undefined), `${c} name`)
      check(!('concept' in change && 'kind' in change), `${c} says at the most one of a ready-made shape and an outline`)
      if (node.kind === 'zone') check(!('concept' in change || 'kind' in change || 'label' in change), `${c} of a zone says a place and a size alone`)
      // As on a shape, the id of a shape of a copied pack stands while its pack is away.
      if ('concept' in change) check((concept(change.concept) || isCopiedShapeId(change.concept as string)) && conceptById(change.concept as string)?.kind !== 'zone' && (change.concept !== before.concept || ('was' in change && JSON.stringify(change.was) !== before.was)), `${c} concept`)
      if ('was' in change) check('concept' in change && isWas(change.was, change.concept, c), `${c} was`)
      if ('kind' in change) check(typeof change.kind === 'string' && Object.hasOwn(KINDS, change.kind) && !['art', 'image', 'zone'].includes(change.kind) && (before.concept !== undefined || change.kind !== before.kind), `${c} kind`)
      before = { rank, concept: 'concept' in change || 'kind' in change ? change.concept : before.concept, was: 'concept' in change || 'kind' in change ? JSON.stringify(change.was) : before.was, kind: 'kind' in change ? change.kind : before.kind }
      if ('size' in change && plain(change.size, `${c} size`, [], ['width', 'depth', 'height'])) {
        const { width, depth, height } = change.size
        check(width !== undefined || depth !== undefined || height !== undefined, `${c} size names a measure`)
        check((width === undefined || num(width, 1, 1e5)) && (depth === undefined || num(depth, 1, 1e5)) && (height === undefined || num(height, 0, 1e5)), `${c} size values`)
      }
      if (!('position' in change) || !plain(change.position, `${c} place`, ['x', 'z'])) continue
      check(num(change.position.x, -1e6, 1e6) && num(change.position.z, -1e6, 1e6), `${c} place values`)
      check(!plain(stands, `${w} position`, ['x', 'z']) || change.position.x !== stands.x || change.position.z !== stands.z, `${c} place is not where the shape stands just before`)
      stands = change.position
    }
  }
  // The explanations a shape or a connector may name, and the ones that are named: each must be shown.
  const explanationIds = new Set(typeof doc.explanations === 'object' && doc.explanations !== null ? Object.keys(doc.explanations) : [])
  const explained = new Set<unknown>()
  const explains = (item: Raw, w: string) => {
    if (!('explainedBy' in item)) return
    check(typeof item.explainedBy === 'string' && explanationIds.has(item.explainedBy), `${w} shows an explanation that exists`)
    explained.add(item.explainedBy)
  }

  // The AI factory parts. A kind of work is named by its id: one of the twenty built-in ones, one of the
  // document's own, or one this document does not have (the lead's ruling 4a: it is kept as written and reads
  // as a task), so what is held is that it is an id.
  const kind = (value: unknown) => id(value)
  const everyHop = { hops: 0, starts: 0 }
  const line = (value: unknown, max: number) => typeof value === 'string' && value.length <= max && !/[\n\t]/.test(value) && !CONTROL.test(value)
  const words = (value: unknown, max: number) => typeof value === 'string' && value.length <= max && !CONTROL.test(value)
  const key = (value: string) => !(value in Object.prototype) && value !== '__proto__'
  const outcome = (value: unknown) => typeof value === 'string' && OUTCOME_NAME.test(value) && key(value)
  /** A map by name: a plain object whose every entry passes. */
  const map = (value: unknown, where: string, most: number, entry: (name: string, held: unknown) => boolean): void => {
    if (!plain(value, where, [], Object.keys((value as Raw | null) ?? {}))) return
    check(Object.keys(value).length <= most, `${where} count`)
    for (const [name, held] of Object.entries(value)) check(entry(name, held), `${where} entry ${name}`)
  }

  /** The run properties of a shape (`Partial<NodeFactory>`): only known fields, each within its limits. */
  function runShape(value: unknown, w: string): void {
    if (!plain(value, w, [], RUN_SHAPE_FIELDS)) return
    const f = value
    if ('role' in f) check(['source', 'work', 'wait', 'none'].includes(f.role as string), `${w} role`)
    if ('by' in f) check(['agent', 'code', 'person', 'system'].includes(f.by as string), `${w} by`)
    if ('workers' in f) check(whole(f.workers, 0, 100_000), `${w} workers`)
    for (const field of ['takes', 'patience', 'every']) if (field in f) check(num(f[field], 0, YEAR), `${w} ${field}`)
    for (const field of ['varies', 'fails', 'flaws', 'catches']) if (field in f) check(num(f[field], 0, 1), `${w} ${field}`)
    if ('hours' in f) check(['always', 'office', 'closed'].includes(f.hours as string), `${w} hours`)
    for (const field of ['holds', 'gathers']) if (field in f) check(whole(f[field], 0, 100_000), `${w} ${field}`)
    for (const field of ['joins', 'resumes']) if (field in f) check(bool(f[field]), `${w} ${field}`)
    if ('outcomes' in f) map(f.outcomes, `${w} outcomes`, 8, (name, held) => outcome(name) && num(held, 0, 1))
    if ('sends' in f) check(['one', 'all'].includes(f.sends as string), `${w} sends`)
    if ('laps' in f) check(whole(f.laps, 0, 1000), `${w} laps`)
    if ('makes' in f) check(f.makes === '' || kind(f.makes), `${w} makes`)
    for (const field of ['cost', 'costPerHour', 'budget', 'tokens']) if (field in f) check(num(f[field], 0, 1e9), `${w} ${field}`)
    if ('facts' in f) map(f.facts, `${w} facts`, 24, (name, held) => key(name) && name.trim() !== '' && line(name, 40) && words(held, 200))
  }

  /** The run properties of a connector (`Partial<EdgeFactory>`). */
  function runConnector(value: unknown, w: string): void {
    if (!plain(value, w, [], RUN_CONNECTOR_FIELDS)) return
    const f = value
    if ('role' in f) check(['flow', 'call', 'uses', 'link'].includes(f.role as string), `${w} role`)
    if ('carries' in f) check(f.carries === '' || kind(f.carries), `${w} carries`)
    if ('on' in f) check(f.on === '' || outcome(f.on), `${w} on`)
    if ('only' in f) check(f.only === '' || kind(f.only), `${w} only`)
    // The share of visits that make a call is 0 to 1; any other share is a weight among hand-offs, 0 to 100.
    if ('share' in f) check(num(f.share, 0, f.role === 'call' ? 1 : 100), `${w} share`)
    if ('times' in f) check(whole(f.times, 0, 1000), `${w} times`)
    if ('parks' in f) check(bool(f.parks), `${w} parks`)
  }

  /** A reference to a shape or a connector: it names one that is there, in a diagram that is there. */
  function pointsAt(value: unknown, w: string, what: 'node' | 'edge', also: string[] = []): void {
    if (!plain(value, w, [what], ['diagram', ...also])) return
    const inside = 'diagram' in value ? (doc.diagrams as Raw | undefined)?.[value.diagram as string] : doc
    check(typeof inside === 'object' && inside !== null && (!('diagram' in value) || Object.hasOwn(doc.diagrams ?? {}, value.diagram as string)), `${w} diagram`)
    const items = (inside as Raw | undefined)?.[what === 'node' ? 'nodes' : 'edges']
    check(typeof value[what] === 'string' && typeof items === 'object' && items !== null && Object.hasOwn(items, value[what] as string), `${w} points at something`)
  }

  /** What a run came to: numbers that are numbers, nothing made up. */
  const tally = (value: unknown) => num(value, 0, 1e15)
  const stationId = (value: unknown) => typeof value === 'string' && value.length <= 800 && value.split('/').every((part) => id(part))
  function runTotals(value: unknown, w: string): void {
    if (!plain(value, w, ['started', 'done', 'failed', 'dropped', 'open', 'escaped', 'leadTime', 'time', 'cost', 'tokens', 'costPerDone', 'peopleTime', 'touches', 'laps', 'bottleneck'])) return
    for (const field of ['started', 'done', 'failed', 'dropped', 'open', 'escaped', 'cost', 'tokens', 'peopleTime', 'touches', 'laps']) check(tally(value[field]), `${w} ${field}`)
    if (value.leadTime !== null && plain(value.leadTime, `${w} lead time`, ['typical', 'slow'])) {
      check(tally(value.leadTime.typical) && tally(value.leadTime.slow), `${w} lead time values`)
    }
    if (plain(value.time, `${w} time`, ['working', 'withPeople', 'forPeople', 'closed', 'inLine', 'forMachines', 'held'])) {
      check(Object.values(value.time).every(tally), `${w} time values`)
    }
    check(value.costPerDone === null || tally(value.costPerDone), `${w} cost for each one done`)
    check(value.bottleneck === null || stationId(value.bottleneck), `${w} bottleneck`)
  }

  function factoryPart(value: unknown): void {
    if (!plain(value, 'factory', ['scenarios', 'kinds', 'office', 'kept'], ['movies', 'today'])) return
    if (plain(value.office, 'office hours', ['from', 'to', 'weekends'])) {
      check(num(value.office.from, 0, 24) && num(value.office.to, 0, 24) && bool(value.office.weekends), 'office hours values')
    }
    const ownIds = new Set<unknown>()
    check(Array.isArray(value.kinds) && value.kinds.length <= 60, 'kind count')
    for (const kind of Array.isArray(value.kinds) ? value.kinds : []) {
      if (!plain(kind, 'kind of work', ['id', 'name', 'color', 'glyph'])) continue
      check(id(kind.id) && !ownIds.has(kind.id), `kind of work id ${String(kind.id)}`)
      ownIds.add(kind.id)
      check(name(kind.name) && hex(kind.color) && typeof kind.glyph === 'string' && GLYPH_ID.test(kind.glyph), `kind of work ${String(kind.id)}`)
    }

    const scenarioIds = new Set<unknown>()
    check(Array.isArray(value.scenarios) && value.scenarios.length <= 100, 'scenario count')
    for (const scenario of Array.isArray(value.scenarios) ? value.scenarios : []) {
      if (!plain(scenario, 'scenario', ['id', 'name', 'about', 'load', 'starts', 'steps', 'changes', 'expects', 'clock'], ['whatIfs'])) continue
      const w = `scenario ${String(scenario.id)}`
      check(id(scenario.id) && !scenarioIds.has(scenario.id) && !String(scenario.id).startsWith('builtin:'), `${w} id`)
      scenarioIds.add(scenario.id)
      check(name(scenario.name) && words(scenario.about, 2000) && ['one', 'stream'].includes(scenario.load as string), `${w} name, about, load`)
      if (plain(scenario.clock, `${w} clock`, ['day', 'hour', 'lasts', 'seed'])) {
        const c = scenario.clock
        check(whole(c.day, 0, 6) && num(c.hour, 0, 24) && num(c.lasts, 0, YEAR) && whole(c.seed, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), `${w} clock values`)
      }
      check(Array.isArray(scenario.starts) && scenario.starts.length <= 10_000, `${w} start count`)
      everyHop.starts += Array.isArray(scenario.starts) ? scenario.starts.length : 0
      for (const start of Array.isArray(scenario.starts) ? scenario.starts : []) {
        if (!plain(start, `${w} start`, ['at', 'when'], ['count', 'kind', 'label'])) continue
        pointsAt(start.at, `${w} start`, 'node')
        check(num(start.when, 0, YEAR), `${w} start time`)
        if ('count' in start) check(whole(start.count, 1, 100_000), `${w} start count`)
        if ('kind' in start) check(kind(start.kind), `${w} start kind`)
        if ('label' in start) check(line(start.label, 80), `${w} start label`)
      }
      const stepIds = new Set<unknown>()
      check(Array.isArray(scenario.steps) && scenario.steps.length <= 400, `${w} step count`)
      for (const step of Array.isArray(scenario.steps) ? scenario.steps : []) {
        if (!plain(step, `${w} step`, ['id', 'hops', 'say'], ['title', 'at', 'notes', 'startsAgain', 'shows', 'looks', 'lights', 'shot'])) continue
        check(id(step.id) && !stepIds.has(step.id), `${w} step id ${String(step.id)}`)
        stepIds.add(step.id)
        check(words(step.say, 2000), `${w} step caption`)
        if ('title' in step) check(line(step.title, 200), `${w} step title`)
        if ('at' in step) pointsAt(step.at, `${w} step`, 'node')
        if ('notes' in step) check(words(step.notes, 2000), `${w} step notes`)
        if ('startsAgain' in step) check(step.startsAgain === true && Array.isArray(step.hops) && step.hops.length === 1 && !('diagram' in step.hops[0]), `${w} step starts again`)
        if ('shows' in step) {
          check(Array.isArray(step.shows) && step.shows.length <= 200, `${w} step shows count`)
          for (const shown of Array.isArray(step.shows) ? step.shows : []) pointsAt(shown, `${w} step shows`, 'node')
        }
        // How shapes look from the step on: one look at least; each points at a shape that is there and holds a
        // name, a state, a fill colour or several of them, with true under forThisStep or without it, or says the
        // shape as drawn and nothing else.
        if ('looks' in step) {
          check(Array.isArray(step.looks) && step.looks.length >= 1 && step.looks.length <= 200, `${w} step looks count`)
          for (const look of Array.isArray(step.looks) ? step.looks : []) {
            pointsAt(look, `${w} step look`, 'node', ['label', 'state', 'style', 'asDrawn', 'forThisStep'])
            if (typeof look !== 'object' || look === null) continue
            const said = look as Raw
            if ('asDrawn' in said) check(said.asDrawn === true && !('label' in said) && !('state' in said) && !('style' in said) && !('forThisStep' in said), `${w} step look as drawn alone`)
            else check('label' in said || 'state' in said || 'style' in said, `${w} step look says something`)
            if ('forThisStep' in said) check(said.forThisStep === true, `${w} step look for this step`)
            if ('label' in said) check(label(said.label), `${w} step look name`)
            if ('state' in said) check(isState(said.state), `${w} step look state`)
            if ('style' in said && plain(said.style, `${w} step look style`, ['fill'])) check(hex(said.style.fill), `${w} step look fill`)
          }
        }
        // What takes part in the step beside the work: a list of 1 to 200; each entry points at a shape or at a
        // connector that is there and holds nothing else.
        if ('lights' in step) {
          check(Array.isArray(step.lights) && step.lights.length >= 1 && step.lights.length <= 200, `${w} step lights count`)
          for (const light of Array.isArray(step.lights) ? step.lights : []) pointsAt(light, `${w} step light`, typeof light === 'object' && light !== null && 'edge' in light ? 'edge' : 'node')
        }
        // The camera of a step: the whole diagram, or a pose as a saved view has one.
        if ('shot' in step && step.shot !== 'whole' && plain(step.shot, `${w} step shot`, ['position', 'target', 'projection', 'zoom'])) {
          const triple = (value: unknown) => Array.isArray(value) && value.length === 3 && value.every((n) => num(n, -1e7, 1e7))
          check(triple(step.shot.position) && triple(step.shot.target), `${w} step shot camera`)
          check(['perspective', 'orthographic'].includes(step.shot.projection as string) && num(step.shot.zoom, 0.0001, 1e6), `${w} step shot lens`)
        }
        check(Array.isArray(step.hops) && step.hops.length <= 100, `${w} hop count`)
        everyHop.hops += Array.isArray(step.hops) ? step.hops.length : 0
        for (const hop of Array.isArray(step.hops) ? step.hops : []) {
          pointsAt(hop, `${w} hop`, 'edge', ['back', 'label'])
          if (typeof hop === 'object' && hop !== null && 'back' in hop) check(bool(hop.back), `${w} hop back`)
          if (typeof hop === 'object' && hop !== null && 'label' in hop) check(line(hop.label, 200), `${w} hop label`)
        }
      }
      const checkChanges = (changes: unknown, of: string, most: number): void => {
        check(Array.isArray(changes) && changes.length <= most, `${of} change count`)
        for (const change of Array.isArray(changes) ? changes : []) {
          if (!plain(change, `${of} change`, ['target', 'set'], ['from', 'until', 'say'])) continue
          const target = change.target as Raw | null
          // What a change sets is fields of a connector when it names one, of a shape otherwise.
          if (typeof target === 'object' && target !== null && 'edge' in target) {
            pointsAt(target, `${of} change`, 'edge')
            runConnector(change.set, `${of} change set`)
          } else {
            if (typeof target === 'object' && target !== null && 'node' in target) pointsAt(target, `${of} change`, 'node')
            else if (plain(target, `${of} change target`, ['concept'])) check(concept(target.concept), `${of} change concept`)
            runShape(change.set, `${of} change set`)
          }
          for (const field of ['from', 'until']) if (field in change) check(num(change[field], 0, YEAR), `${of} change ${field}`)
          if ('say' in change) check(words(change.say, 2000), `${of} change reason`)
        }
      }
      checkChanges(scenario.changes, w, 100)
      // What-ifs are optional; a scenario that has the list has at least one, each a name and its changes.
      if ('whatIfs' in scenario) {
        check(Array.isArray(scenario.whatIfs) && scenario.whatIfs.length > 0 && scenario.whatIfs.length <= 24, `${w} what-if count`)
        const whatIfIds = new Set<unknown>()
        for (const whatIf of Array.isArray(scenario.whatIfs) ? scenario.whatIfs : []) {
          if (!plain(whatIf, `${w} what-if`, ['id', 'name', 'changes'], ['about', 'play', 'by'])) continue
          check(id(whatIf.id) && !whatIfIds.has(whatIf.id), `${w} what-if id`)
          whatIfIds.add(whatIf.id)
          check(line(whatIf.name, 60), `${w} what-if name`)
          if ('about' in whatIf) check(words(whatIf.about, 2000), `${w} what-if words`)
          // The thing to try that made it is any usable id; who made it is an agent, or is not said.
          if ('play' in whatIf) check(id(whatIf.play), `${w} what-if play`)
          if ('by' in whatIf) check(whatIf.by === 'agent', `${w} what-if maker`)
          checkChanges(whatIf.changes, `${w} what-if ${String(whatIf.id)}`, 40)
        }
      }
      check(Array.isArray(scenario.expects) && scenario.expects.length <= 100, `${w} expectation count`)
      for (const expectation of Array.isArray(scenario.expects) ? scenario.expects : []) {
        if (!plain(expectation, `${w} expectation`, ['measure', 'is', 'value'], ['at', 'say'])) continue
        check(MEASURES.includes(expectation.measure as string) && ['under', 'over'].includes(expectation.is as string), `${w} expectation measure`)
        check(tally(expectation.value), `${w} expectation value`)
        if ('at' in expectation) pointsAt(expectation.at, `${w} expectation`, 'node')
        if ('say' in expectation) check(words(expectation.say, 2000), `${w} expectation words`)
      }
    }

    // In all, over every scenario: the totals a document is refused past (the lead's ruling 4b).
    check(everyHop.hops <= 200_000, 'hops in the whole document')
    check(everyHop.starts <= 200_000, 'starts in the whole document')

    // The movies (model/movie.ts). A movie may play a story, and a camera mark may be on a step or turn round a
    // shape, that the document no longer has: they are kept and not played, so what is held is that each is an id.
    const movieIds = new Set<unknown>()
    check(!('movies' in value) || (Array.isArray(value.movies) && value.movies.length >= 1 && value.movies.length <= 50), 'movie count')
    const point = (at: unknown) => Array.isArray(at) && at.length === 3 && at.every((n) => num(n, -1e7, 1e7))
    for (const movie of Array.isArray(value.movies) ? value.movies : []) {
      if (!plain(movie, 'movie', ['id', 'name', 'plays', 'marks'], ['mode', 'angle', 'shape', 'opening', 'ending', 'captions'])) continue
      const w = `movie ${String(movie.id)}`
      check(id(movie.id) && !movieIds.has(movie.id), `${w} id`)
      movieIds.add(movie.id)
      check(name(movie.name) && String(movie.name).length <= 80, `${w} name`)
      if (plain(movie.plays, `${w} plays`, [], ['story', 'steps', 'run', 'whatIf', 'luck', 'speed'])) {
        const plays = movie.plays
        const steps = plays.steps
        // A story with the stops it tells, or a run with what makes it the same run again: never the two.
        if ('story' in plays) check(id(plays.story) && Object.keys(plays).every((key) => key === 'story' || key === 'steps'), `${w} story`)
        else check(id(plays.run) && !('steps' in plays), `${w} run`)
        if ('steps' in plays) check(Array.isArray(steps) && steps.length === 2 && steps.every((n) => whole(n, 1, 400)) && steps[0] <= steps[1], `${w} steps`)
        if ('whatIf' in plays) check(id(plays.whatIf), `${w} what-if`)
        if ('luck' in plays) check(whole(plays.luck, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), `${w} luck`)
        if ('speed' in plays) check([0.25, 0.5, 1, 2, 4, 8, 16].includes(plays.speed as number), `${w} speed`)
      }
      if ('mode' in movie) check(['3d', '2d'].includes(movie.mode as string), `${w} mode`)
      if ('angle' in movie && plain(movie.angle, `${w} angle`, ['heading', 'tilt'])) check(num(movie.angle.heading, -360, 360) && num(movie.angle.tilt, 0, 120), `${w} angle values`)
      if ('shape' in movie) check(['16:9', '1:1', '9:16'].includes(movie.shape as string), `${w} shape`)
      if ('opening' in movie) check(num(movie.opening, 0, 30), `${w} opening`)
      if ('ending' in movie) check(num(movie.ending, 0, 30), `${w} ending`)
      // Kept only when false: a movie that shows its captions says nothing of them.
      if ('captions' in movie) check(movie.captions === false, `${w} captions`)
      const markIds = new Set<unknown>()
      check(Array.isArray(movie.marks) && movie.marks.length <= 200, `${w} camera mark count`)
      for (const mark of Array.isArray(movie.marks) ? movie.marks : []) {
        if (!plain(mark, `${w} camera mark`, ['id', 'at', 'view'], ['way', 'seconds', 'then', 'orbit'])) continue
        const m = `${w} camera mark ${String(mark.id)}`
        check(id(mark.id) && !markIds.has(mark.id), `${m} id`)
        markIds.add(mark.id)
        const at = mark.at
        if (typeof at === 'object' && at !== null && 'step' in at) {
          if (plain(at, `${m} moment`, ['step'], ['part'])) check(id(at.step) && (!('part' in at) || num(at.part, 0, 1)), `${m} step and part`)
        } else if (at !== 'start' && at !== 'end' && plain(at, `${m} moment`, ['time'])) check(num(at.time, 0, YEAR), `${m} time`)
        const view = mark.view
        if (typeof view === 'object' && view !== null && 'frame' in view) {
          if (plain(view, `${m} frame`, ['frame'], ['viewpoint'])) {
            const frame = view.frame
            check(Array.isArray(frame) && frame.length >= 1 && frame.length <= 200 && frame.every(id), `${m} framed shapes`)
            if ('viewpoint' in view) check(['iso', 'top', 'front', 'side'].includes(view.viewpoint as string), `${m} viewpoint`)
          }
        } else if (view !== 'whole' && view !== 'step' && plain(view, `${m} camera`, ['position', 'target', 'projection', 'zoom'])) {
          check(point(view.position) && point(view.target), `${m} camera position`)
          check(['perspective', 'orthographic'].includes(view.projection as string) && num(view.zoom, 0.0001, 1e6), `${m} lens`)
        }
        if ('way' in mark) check(mark.way === 'cut', `${m} way`)
        if ('seconds' in mark) check(num(mark.seconds, 0.2, 60), `${m} seconds`)
        if ('then' in mark) check(['orbit', 'follow'].includes(mark.then as string), `${m} then`)
        if ('orbit' in mark && plain(mark.orbit, `${m} orbit`, [], ['about', 'degreesPerSecond'])) {
          const about = mark.orbit.about
          if ('about' in mark.orbit && plain(about, `${m} orbit shape`, ['node'], ['diagram'])) check(id(about.node) && (!('diagram' in about) || id(about.diagram)), `${m} orbit shape ids`)
          if ('degreesPerSecond' in mark.orbit) check(num(mark.orbit.degreesPerSecond, -30, 30), `${m} orbit speed`)
        }
      }
    }

    const keptIds = new Set<unknown>()
    check(Array.isArray(value.kept) && value.kept.length <= 20, 'kept run count')
    for (const run of Array.isArray(value.kept) ? value.kept : []) {
      if (!plain(run, 'kept run', ['id', 'name', 'version', 'scenarioId', 'scenarioName', 'part', 'keptAt', 'seed', 'asDrawn', 'basis', 'totals', 'stations', 'checks'], ['whatIf', 'sent', 'outgrew'])) continue
      const w = `kept run ${String(run.id)}`
      check(id(run.id) && !keptIds.has(run.id), `${w} id`)
      keptIds.add(run.id)
      check(name(run.name) && id(run.scenarioId) && name(run.scenarioName), `${w} names`)
      check(run.version === 2 && ['lead', 'load'].includes(run.part as string), `${w} version and part`)
      if ('whatIf' in run && plain(run.whatIf, `${w} what-if`, ['id', 'name'])) check(id(run.whatIf.id) && line(run.whatIf.name, 60), `${w} what-if values`)
      // How many of the scenario's starts a person sent while watching: a whole number from 0 up.
      if ('sent' in run) check(whole(run.sent, 0, Number.MAX_SAFE_INTEGER), `${w} sent`)
      // What the run had outgrown when it was kept: one of the words of a run that stopped as too big.
      if ('outgrew' in run) check(RUN_OUTGREW.some((word) => word === run.outgrew), `${w} outgrew`)
      check(typeof run.keptAt === 'string' && ISO_MOMENT.test(run.keptAt) && Number.isFinite(Date.parse(run.keptAt)), `${w} date`)
      check(num(run.seed, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER) && bool(run.asDrawn) && line(run.basis, 200), `${w} seed, as drawn, basis`)
      runTotals(run.totals, `${w} totals`)
      if (plain(run.stations, `${w} stations`, [], Object.keys((run.stations as Raw | null) ?? {}))) {
        for (const [station, row] of Object.entries(run.stations)) {
          const at = `${w} shape ${station}`
          check(stationId(station), `${at} id`)
          if (!plain(row, at, ['arrived', 'finished', 'outcomes', 'waited', 'waitedClosed', 'held', 'longestWait', 'longestLine', 'worked', 'busy', 'cost', 'tokens', 'caught'])) continue
          for (const field of ['arrived', 'finished', 'waited', 'waitedClosed', 'held', 'longestWait', 'longestLine', 'worked', 'cost', 'tokens', 'caught']) check(tally(row[field]), `${at} ${field}`)
          check(row.busy === null || num(row.busy, 0, 1), `${at} busy`)
          map(row.outcomes, `${at} outcomes`, Infinity, (outcomeName, held) => key(outcomeName) && outcomeName !== '' && line(outcomeName, 80) && tally(held))
        }
      }
      check(Array.isArray(run.checks), `${w} checks`)
      for (const made of Array.isArray(run.checks) ? run.checks : []) {
        if (!plain(made, `${w} check`, ['say', 'value', 'passed'])) continue
        check(words(made.say, 2000) && (made.value === null || tally(made.value)) && (made.passed === null || bool(made.passed)), `${w} check values`)
      }
    }
    // The numbers of today (model/today.ts): kept only where something was given, each number over nothing within
    // its limit, and a kept run named as today is one of this file's.
    if ('today' in value && plain(value.today, 'today', [], [...TODAY_NUMBERS, 'from', 'kept'])) {
      const today = value.today
      check(Object.keys(today).length > 0, 'today says nothing')
      for (const field of TODAY_NUMBERS) check(!(field in today) || (num(today[field], 0, TODAY_LIMITS[field]) && today[field] !== 0), `today ${field}`)
      check(!('workingDays' in today) || whole(today.workingDays, 1, TODAY_LIMITS.workingDays), 'today working days')
      check(!('from' in today) || (line(today.from, TODAY_LIMITS.from) && today.from !== ''), 'today from')
      check(!('kept' in today) || keptIds.has(today.kept), 'today kept run')
    }
  }

  /** The content of one diagram: the main one (`of` empty) or one inside a shape. */
  const content = (d: DiagramContent, of: string): void => {
    const layerIds = new Set<string>()
    check(Array.isArray(d.layers) && d.layers.length >= 1 && d.layers.length <= 200, `${of}layer count`)
    for (const layer of Array.isArray(d.layers) ? d.layers : []) {
      if (!plain(layer, `${of}layer`, ['id', 'name', 'visible', 'locked', 'color'], ['solid', 'outlineOnly', 'sheetDepth', 'sheetWidth', 'sheetX', 'sheetZ', 'sheetShape', 'beside', 'sheetGlow', 'sheetTint'], true)) continue
      // The box it keeps of its sheet: four numbers or none, the middle as far as a place goes, each side as a shape's.
      const box = ['sheetDepth', 'sheetWidth', 'sheetX', 'sheetZ'].filter((key) => key in layer)
      check(box.length === 0 || box.length === 4, `${of}layer ${layer.id} sheet box of ${box.length}`)
      for (const key of box) check(key === 'sheetX' || key === 'sheetZ' ? num(layer[key], -1_000_000, 1_000_000) : num(layer[key], 1, 100_000), `${of}layer ${layer.id} ${key}`)
      // The outline of its sheet: one short plain word. A square sheet keeps no word.
      if ('sheetShape' in layer) check(typeof layer.sheetShape === 'string' && THEME_ID.test(layer.sheetShape) && !(layer.sheetShape in Object.prototype) && layer.sheetShape !== 'square', `${of}layer ${layer.id} sheetShape`)
      // That it stands beside the layer before it: kept only when true, and never on the lowest layer.
      if ('beside' in layer) check(layer.beside === true && layer !== d.layers[0], `${of}layer ${layer.id} beside`)
      // How solid its sheet is: above 0 and up to 1. A see-through sheet keeps no number.
      if ('solid' in layer) check(num(layer.solid, 0, 1) && layer.solid !== 0, `${of}layer ${layer.id} solid`)
      // How strongly the edge of its sheet glows: a number that shows, up to 1. A sheet with no glowing edge keeps no number.
      if ('sheetTint' in layer) check(num(layer.sheetTint, 0, 1) && layer.sheetTint !== 0, `${of}layer ${layer.id} sheetTint`)
      if ('sheetGlow' in layer) check(num(layer.sheetGlow, HALO_GONE, 1) && layer.sheetGlow !== HALO_GONE, `${of}layer ${layer.id} sheetGlow`)
      // Outline only: kept only when true, and never beside a number.
      if ('outlineOnly' in layer) check(layer.outlineOnly === true && !('solid' in layer), `${of}layer ${layer.id} outlineOnly`)
      check(id(layer.id) && !layerIds.has(layer.id), `${of}layer id ${layer.id}`)
      layerIds.add(layer.id)
      check(name(layer.name), `${of}layer ${layer.id} name`)
      check(bool(layer.visible) && bool(layer.locked), `${of}layer ${layer.id} flags`)
      check(hex(layer.color), `${of}layer ${layer.id} colour`)
    }
    check(layerIds.has(d.groundLayerId), `${of}ground layer`)

    if (plain(d.nodes, `${of}nodes`, [], Object.keys(d.nodes ?? {}))) {
      totals.shapes += Object.keys(d.nodes).length
      // The word of a group stands only where two shapes of one layer wear it: the reader takes a lone word off.
      const worn = (node: unknown) => (typeof node === 'object' && node !== null && 'groupId' in node ? `${String((node as Raw).layerId)} ${String(node.groupId)}` : null)
      const wearers = new Map<string, number>()
      for (const node of Object.values(d.nodes)) {
        const word = worn(node)
        if (word !== null) wearers.set(word, (wearers.get(word) ?? 0) + 1)
      }
      for (const [key, node] of Object.entries(d.nodes)) {
        const w = `${of}shape ${key}`
        if (
          !plain(
            node,
            w,
            ['id', 'layerId', 'kind', 'label', 'position', 'lift', 'size', 'rotation', 'style'],
            ['labelAs', 'pictures', 'groupId', 'concept', 'was', 'sim', 'factory', 'imageSrc', 'file', 'locked', 'state', 'accountId', 'explodesTo', 'linkedDiagram', 'art', 'artSvg', 'parts', 'partsLook', 'explainedBy', 'mark', 'startPoint', 'endPoint', 'phase', 'until', 'later'],
          )
        ) {
          continue
        }
        check(node.id === key && id(key), `${w} id`)
        check(layerIds.has(node.layerId), `${w} layer`)
        check(Object.hasOwn(KINDS, node.kind), `${w} kind`)
        check(label(node.label), `${w} label`)
        if ('labelAs' in node) check(node.labelAs === 'markdown' && node.kind === 'note' && !('concept' in node), `${w} labelAs`)
        // The pictures of a note that reads as Markdown: one to four, each embedded or gone.
        if ('pictures' in node) {
          const pictures: unknown[] = Array.isArray(node.pictures) ? node.pictures : []
          check(node.labelAs === 'markdown' && pictures.length > 0 && pictures.length <= EXPLAIN_LIMITS.pictures && pictures.every((picture) => picture === '' || pictureOf(picture) !== null), `${w} pictures`)
          for (const picture of pictures) if (typeof picture === 'string') pictureCharacters += picture.length
        }
        if (plain(node.position, `${w} position`, ['x', 'z'])) {
          check(num(node.position.x, -1e6, 1e6) && num(node.position.z, -1e6, 1e6), `${w} position values`)
        }
        check(num(node.lift, -1e5, 1e5), `${w} lift`)
        if (plain(node.size, `${w} size`, ['width', 'depth', 'height'])) {
          check(num(node.size.width, 1, 1e5) && num(node.size.depth, 1, 1e5) && num(node.size.height, 0, 1e5), `${w} size values`)
        }
        check(num(node.rotation, -1e6, 1e6), `${w} rotation`)
        if (plain(node.style, `${w} style`, ['fill', 'stroke', 'strokeWidth', 'textColor', 'fontSize', 'bold', 'italic', 'opacity'], ['dash', 'markColor', 'font', 'iconMode', 'glow', ...Object.values(SHAPE_DRAWN), 'picture', 'pictureTile', 'fillFrom', 'fillTo', 'fillDirection', 'labelMode', 'radius', 'corner', 'frame', 'titleAs', 'prompt', 'inks', 'fillOpacity', 'labelOpacity', 'strokeOpacity'], true)) {
          const s = node.style
          if ('fillFrom' in s || 'fillTo' in s) check(hex(s.fillFrom) && hex(s.fillTo), `${w} two colours of a fill that runs`)
          if ('fillDirection' in s) check('fillFrom' in s && typeof s.fillDirection === 'string' && s.fillDirection !== 'down' && THEME_ID.test(s.fillDirection) && !(s.fillDirection in Object.prototype), `${w} direction of a fill that runs`)
          if ('picture' in s) check(namesPicture(doc, s.picture), `${w} picture`)
          if ('pictureTile' in s) check('picture' in s && num(s.pictureTile, 5, 100_000), `${w} width of a tile of its picture`)
          check(hex(s.fill), `${w} fill`)
          check(auto(s.stroke) && auto(s.textColor), `${w} stroke / text colour`)
          if ('markColor' in s) check(auto(s.markColor), `${w} mark colour`)
          if ('font' in s) check(s.font === 'mono', `${w} font`)
          if ('iconMode' in s) check(s.iconMode === 'mono' || s.iconMode === 'outline', `${w} icon mode`)
          if ('dash' in s) check(s.dash === 'dashed' || s.dash === 'dotted', `${w} dash`)
          if ('glow' in s) check(num(s.glow, 0, 1) && s.glow !== 0, `${w} glow`)
          if ('labelMode' in s) check(s.labelMode === 'flat' || s.labelMode === 'billboard', `${w} label mode`)
          if ('radius' in s) check(num(s.radius, 0, 50_000) && s.radius !== 0, `${w} radius`)
          if ('corner' in s) check(typeof s.corner === 'string' && THEME_ID.test(s.corner) && !(s.corner in Object.prototype), `${w} word for its corners`)
          if ('frame' in s) check(typeof s.frame === 'string' && THEME_ID.test(s.frame) && !(s.frame in Object.prototype), `${w} word for the frame of a zone`)
          if ('titleAs' in s) check(typeof s.titleAs === 'string' && THEME_ID.test(s.titleAs) && !(s.titleAs in Object.prototype), `${w} word for the title of a zone`)
          if ('prompt' in s) check(typeof s.prompt === 'string' && PROMPT.test(s.prompt), `${w} prompt`)
          if ('inks' in s) check(typeof s.inks === 'string' && THEME_ID.test(s.inks) && !(s.inks in Object.prototype), `${w} word for the inks of its label`)
          for (const word of ['fillOpacity', 'labelOpacity', 'strokeOpacity'] as const) if (word in s) check(num(s[word], 0, 1), `${w} ${word}`)
          const kept = s as Record<string, unknown>
          // A shape that a shape theme draws holds no colour from before the look, and only a zone holds a wash.
          const colours = !('concept' in node) && node.kind !== 'art'
          const drawn = (name: string, held: boolean, good: (value: unknown) => boolean) => check(!(name in kept) || (inLook && held && good(kept[name])), `${w} ${name}, kept from before the look`)
          drawn(SHAPE_DRAWN.fill, colours, hex)
          drawn(SHAPE_DRAWN.stroke, colours, auto)
          drawn(SHAPE_DRAWN.textColor, colours, auto)
          drawn(SHAPE_DRAWN.markColor, colours, (value) => value === NO_MARK_COLOUR || auto(value))
          drawn(SHAPE_DRAWN.opacity, node.kind === 'zone', (value) => num(value, 0, 1))
          check(num(s.strokeWidth, 0, 100) && num(s.fontSize, 1, 1000) && num(s.opacity, 0, 1), `${w} style numbers`)
          check(bool(s.bold) && bool(s.italic), `${w} style flags`)
        }
        if ('concept' in node) check(concept(node.concept), `${w} concept`)
        if ('was' in node) check('concept' in node && isWas(node.was, node.concept, w), `${w} was`)
        if ('sim' in node && plain(node.sim, `${w} sim`, [], ['role', 'rate', 'delay', 'routing'])) {
          const s = node.sim
          if ('role' in s) check(['auto', 'source', 'process', 'sink'].includes(s.role as string), `${w} sim role`)
          if ('rate' in s) check(num(s.rate, 0, 1000), `${w} sim rate`)
          if ('delay' in s) check(num(s.delay, 0, 3600), `${w} sim delay`)
          if ('routing' in s) check(['random', 'all', 'roundRobin'].includes(s.routing as string), `${w} sim routing`)
        }
        if ('factory' in node) runShape(node.factory, `${w} run properties`)
        if ('imageSrc' in node) check(typeof node.imageSrc === 'string' && EMBEDDED_IMAGE.test(node.imageSrc), `${w} image`)
        // A file is named by a picture shape or an artwork shape alone, and only one the document's table holds.
        if ('file' in node) check((node.kind === 'image' || node.kind === 'art') && id(node.file) && Object.hasOwn(doc.files ?? {}, node.file as string), `${w} file`)
        if ('locked' in node) check(bool(node.locked), `${w} locked`)
        // A state is a text of 1 to 24 characters on one line, with no space at either end.
        if ('state' in node) check(typeof node.state === 'string' && /^\S(?:[^\n\r\t]{0,22}\S)?$/.test(node.state), `${w} state`)
        // An account id is a text of 1 to 40 characters on one line, with no space at either end.
        if ('accountId' in node) check(typeof node.accountId === 'string' && /^\S(?:[^\n\r\t]{0,38}\S)?$/.test(node.accountId), `${w} account id`)
        if ('groupId' in node) check(id(node.groupId) && wearers.get(worn(node) ?? '') !== 1, `${w} group`)
        if ('startPoint' in node) check(bool(node.startPoint), `${w} start point`)
        if ('endPoint' in node) check(bool(node.endPoint), `${w} end point`)
        phased(node, w)
        if ('later' in node) changesLater(node, w)
        if ('explodesTo' in node) check(typeof node.explodesTo === 'string' && diagramIds.has(node.explodesTo), `${w} explodes into a diagram that exists`)
        explains(node, w)
        // The mark of what leaves the shape: never empty, so it always says its colour; its glyph and its form may go.
        if ('mark' in node && plain(node.mark, `${w} mark`, ['color'], ['glyph', 'form'])) {
          check(hex(node.mark.color), `${w} mark colour`)
          if ('glyph' in node.mark) check(typeof node.mark.glyph === 'string' && GLYPH_ID.test(node.mark.glyph), `${w} mark glyph`)
          if ('form' in node.mark) check(['dot', 'diamond', 'triangle'].includes(node.mark.form as string), `${w} mark form`)
        }
        // Artwork: only on artwork shapes, and an artwork shape always has some that can be drawn.
        if ('art' in node) check(node.kind === 'art' && typeof node.art === 'string' && ARTWORK_ID.test(node.art), `${w} artwork id`)
        if ('artSvg' in node) check(node.kind === 'art' && isPlainArtwork(node.artSvg), `${w} artwork text`)
        // A built-in picture is there when the registry can draw the id: its theme's own file, or what stands in for it.
        if ('parts' in node) check(node.kind === 'art' && !('art' in node) && !('artSvg' in node) && readParts(node.parts).ok, `${w} parts`)
        if ('partsLook' in node) check('parts' in node && Array.isArray(node.partsLook) && node.partsLook.length > 0, `${w} look of its parts`)
        // A stored 3D model is a body as well: the file the shape names says in the table that it is one.
        const model = doc.files?.[node.file as string]?.solid !== undefined
        if (node.kind === 'art') check('parts' in node || 'artSvg' in node || packArtwork(node.art) !== null || model, `${w} has a body to draw`)
      }
    }

    if (plain(d.edges, `${of}edges`, [], Object.keys(d.edges ?? {}))) {
      totals.connectors += Object.keys(d.edges).length
      for (const [key, edge] of Object.entries(d.edges)) {
        const w = `${of}connector ${key}`
        if (!plain(edge, w, ['id', 'source', 'target', 'routing', 'label', 'style'], ['labelAlong', 'logic', 'means', 'headsSaid', 'dashSaid', 'flow', 'factory', 'waypoints', 'waypointsApart', 'explainedBy', 'phase', 'until', 'value', 'sankey', 'back', 'bow'], true)) continue
        check(edge.id === key && id(key), `${w} id`)
        // What a band of a Sankey says: an amount, the id of its Sankey, true where it goes back, and a bend where it has one.
        if ('value' in edge) check(num(edge.value, 0, 1e15), `${w} amount`)
        if ('sankey' in edge) check(id(edge.sankey) && Object.hasOwn(d.sankeys ?? {}, String(edge.sankey)) && 'value' in edge && edge.source?.nodeId !== edge.target?.nodeId, `${w} Sankey`)
        if ('back' in edge) check(edge.back === true, `${w} goes back`)
        if ('bow' in edge) check(num(edge.bow, -40000, 40000) && edge.bow !== 0 && 'sankey' in edge, `${w} bend`)
        explains(edge, w)
        phased(edge, w)
        for (const end of [edge.source, edge.target]) {
          if (!plain(end, `${w} end`, ['nodeId', 'side'], ['offset', 'rise', 'inside', 'insideAt'])) continue
          // The shape inside that the connector goes in at or comes out of: an id, whatever it names.
          if ('inside' in end) check(id(end.inside), `${w} inside`)
          // Where on that shape the end stands: a side and a place along it, only beside the shape.
          if ('insideAt' in end) {
            const at: unknown = end.insideAt
            if (plain(at, `${w} place inside`, ['side', 'offset'])) check('inside' in end && ['n', 's', 'e', 'w'].includes(at.side as string) && num(at.offset, -1, 1), `${w} place inside`)
          }
          check(Object.hasOwn(d.nodes, end.nodeId), `${w} end exists`)
          check(['auto', 'n', 's', 'e', 'w', 'up', 'down'].includes(end.side), `${w} side`)
          // A place along the side: only a compass side has any.
          if ('offset' in end) check(['n', 's', 'e', 'w'].includes(end.side) && num(end.offset, -1, 1), `${w} offset`)
          // How high on its shape the end meets it: over 0 up to 1, beside any side.
          if ('rise' in end) check(num(end.rise, 0, 1) && end.rise !== 0, `${w} rise`)
        }
        check(['straight', 'orthogonal', 'curved'].includes(edge.routing), `${w} routing`)
        check(label(edge.label), `${w} label`)
        // Where the label stands along the line, when a person put it somewhere: a share of the line's length.
        if ('labelAlong' in edge) check(num(edge.labelAlong, 0, 1), `${w} label place`)
        // What a loop says of itself: one of two words, and only on a connector from a shape to itself.
        if ('logic' in edge) check(['while', 'recursive'].includes(edge.logic as string) && edge.source.nodeId === edge.target.nodeId, `${w} logic`)
        // What the connector says of its two shapes: one word.
        if ('means' in edge) check(edge.means === 'trusts', `${w} meaning`)
        // Which of its arrowheads somebody said: one of three words.
        if ('headsSaid' in edge) check(['start', 'end', 'both'].includes(edge.headsSaid as string), `${w} heads said`)
        if ('dashSaid' in edge) check(edge.dashSaid === true, `${w} dash said`)
        if (plain(edge.style, `${w} style`, ['color', 'width', 'dash', 'arrowStart', 'arrowEnd', 'opacity'], ['fontSize', 'textColor', 'textBackground', 'glow', ...Object.values(CONNECTOR_DRAWN), 'font', 'animate', 'textPlate'], true)) {
          const kept = (edge.style as Record<string, unknown>).colorDrawn
          if (kept !== undefined) check(inLook && auto(kept), `${w} colour kept from before the look`)
          const s = edge.style
          check(auto(s.color), `${w} colour`)
          check(num(s.width, 0.1, 100) && num(s.opacity, 0, 1), `${w} style numbers`)
          if ('fontSize' in s) check(num(s.fontSize, 1, 1000), `${w} text size`)
          if ('textColor' in s) check(hex(s.textColor), `${w} text colour`)
          if ('textBackground' in s) check(hex(s.textBackground), `${w} text background`)
          if ('font' in s) check(s.font === 'mono', `${w} font`)
          if ('animate' in s) check(typeof s.animate === 'string' && THEME_ID.test(s.animate) && !(s.animate in Object.prototype), `${w} word for a moving line`)
          if ('textPlate' in s) check(typeof s.textPlate === 'string' && THEME_ID.test(s.textPlate) && !(s.textPlate in Object.prototype), `${w} word for the plate under its text`)
          if ('glow' in s) check(num(s.glow, 0, 1) && s.glow !== 0, `${w} glow`)
          check(['solid', 'dashed', 'dotted'].includes(s.dash), `${w} dash`)
          check(['none', 'arrow', 'dot', 'bar'].includes(s.arrowStart) && ['none', 'arrow', 'dot', 'bar'].includes(s.arrowEnd), `${w} arrows`)
        }
        if ('flow' in edge && plain(edge.flow, `${w} flow`, [], ['enabled', 'speed', 'weight', 'color', 'size'])) {
          const f = edge.flow
          if ('enabled' in f) check(bool(f.enabled), `${w} flow enabled`)
          if ('speed' in f) check(num(f.speed, 1, 1e5), `${w} flow speed`)
          if ('weight' in f) check(num(f.weight, 0, 1e6), `${w} flow weight`)
          if ('color' in f) check(auto(f.color), `${w} flow colour`)
          if ('size' in f) check(num(f.size, 0.1, 1000), `${w} flow size`)
        }
        if ('factory' in edge) runConnector(edge.factory, `${w} run properties`)
        if ('waypoints' in edge) {
          check(Array.isArray(edge.waypoints) && edge.waypoints.length <= 200, `${w} waypoints`)
          for (const point of edge.waypoints ?? []) {
            if (plain(point, `${w} bend point`, ['x', 'z'])) check(num(point.x, -1e6, 1e6) && num(point.z, -1e6, 1e6), `${w} bend point values`)
          }
        }
        if ('waypointsApart' in edge) {
          check(Array.isArray(edge.waypointsApart) && edge.waypointsApart.length >= 1 && edge.waypointsApart.length <= 200, `${w} waypointsApart`)
          for (const bend of edge.waypointsApart ?? []) {
            if (plain(bend, `${w} bend apart`, ['end', 'x', 'z'])) check((bend.end === 'source' || bend.end === 'target') && num(bend.x, -2e6, 2e6) && num(bend.z, -2e6, 2e6), `${w} bend apart values`)
          }
        }
      }
    }

    // Sankeys, only where the diagram has one: each under its own id with every value within its bound, a band
    // for each, and a column and a place by hand only for a shape at an end of one of its bands.
    if ('sankeys' in d && plain(d.sankeys, `${of}Sankeys`, [], Object.keys(d.sankeys ?? {}))) {
      const count = Object.keys(d.sankeys).length
      check(count >= 1 && count <= 200, `${of}Sankey count`)
      totals.sankeys += count
      for (const [key, sankey] of Object.entries(d.sankeys)) {
        const w = `${of}Sankey ${key}`
        if (!plain(sankey, w, ['id', 'at', 'along', 'across'], ['unit', 'style', 'theme', 'fall', 'columns', 'hand'])) continue
        check(sankey.id === key && id(key), `${w} id`)
        const corner: unknown = sankey.at
        if (plain(corner, `${w} corner`, ['x', 'z'])) check(num(corner.x, -100_000, 100_000) && num(corner.z, -100_000, 100_000), `${w} corner`)
        check(num(sankey.along, 80, 40_000) && num(sankey.across, 80, 40_000), `${w} frame`)
        if ('unit' in sankey) check(line(sankey.unit, 12) && sankey.unit !== '', `${w} unit`)
        for (const word of [sankey.style, sankey.theme]) check(word === undefined || (typeof word === 'string' && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(word)), `${w} word`)
        if ('fall' in sankey) check(num(sankey.fall, 0, 200), `${w} fall`)
        const bands = Object.values(d.edges ?? {}).filter((edge) => edge?.sankey === key)
        check(bands.length >= 1 && bands.length <= 2000, `${w} bands`)
        const bars = new Set(bands.flatMap((band) => [band.source?.nodeId, band.target?.nodeId]))
        const columns: unknown = sankey.columns
        if ('columns' in sankey && plain(columns, `${w} columns`, [], Object.keys(sankey.columns ?? {}))) {
          check(Object.keys(columns).length >= 1, `${w} columns are none`)
          for (const [shape, column] of Object.entries(columns)) check(bars.has(shape) && whole(column, 0, 63), `${w} column of ${shape}`)
        }
        // A bar by hand: never an empty record or entry, never nought along or across the flow, and whether
        // its place is followed only beside a place.
        const hand: unknown = sankey.hand
        if ('hand' in sankey && plain(hand, `${w} hand`, [], Object.keys(sankey.hand ?? {}))) {
          check(Object.keys(hand).length >= 1, `${w} hand is none`)
          for (const [shape, one] of Object.entries(hand)) {
            const h = `${w} hand of ${shape}`
            if (!plain(one, h, [], ['x', 'z', 'height', 'followed'])) continue
            check(bars.has(shape) && Object.keys(one).length >= 1, h)
            for (const step of [one.x, one.z]) check(step === undefined || (step !== 0 && num(step, -40_000, 40_000)), `${h} place`)
            check(one.height === undefined || num(one.height, 2, 100_000), `${h} height`)
            check(one.followed === undefined || (typeof one.followed === 'boolean' && (one.x !== undefined || one.z !== undefined)), `${h} followed`)
          }
        }
      }
    }

    // Loops, only where the diagram has one: each from a shape of the diagram to another, and a pair only once.
    if ('loops' in d && plain(d.loops, `${of}loops`, [], Object.keys(d.loops ?? {}))) {
      const count = Object.keys(d.loops).length
      check(count >= 1 && count <= 2000, `${of}loop count`)
      const pairs = new Set<string>()
      for (const [key, loop] of Object.entries(d.loops)) {
        const w = `${of}loop ${key}`
        if (!plain(loop, w, ['id', 'home', 'end', 'color'], ['out', 'back', 'wide', 'outBends', 'backBends', 'outLabel', 'backLabel', 'hidden'], true)) continue
        check(loop.wide === undefined || (typeof loop.wide === 'number' && loop.wide > 0 && loop.wide <= 1), `${w} is as wide as no loop is`)
        for (const [name, bends] of [['outBends', loop.outBends], ['backBends', loop.backBends]] as const) {
          if (bends === undefined) continue
          const at = `${w} ${name}`
          const points: unknown[] = Array.isArray(bends) ? bends : []
          check(points.length >= 1 && points.length <= 6, `${at} is no list of one to six points`)
          // Where each point stands, as the angle that the side has turned through: in their order and a twelfth of a half turn apart.
          const turned = points.map((point, place) => {
            if (!plain(point, `${at} ${place}`, ['at', 'by'])) return Number.NaN
            const { at: share, by } = point
            check(typeof share === 'number' && share >= 0.1464 && share <= 0.8536, `${at} holds a point off the side`)
            check(typeof by === 'number' && Number.isFinite(by) && by > 0, `${at} holds a point that lies on no side`)
            return typeof share === 'number' ? Math.acos(1 - 2 * share) : Number.NaN
          })
          check(turned.every((angle, place) => place === 0 || angle - turned[place - 1] >= Math.PI / 12), `${at} is out of order or holds two points too near each other`)
        }
        for (const said of [loop.outLabel, loop.backLabel]) check(said === undefined || (typeof said === 'string' && said.trim() !== '' && said.length <= 10_000), `${w} says what is no text`)
        check(loop.hidden === undefined || loop.hidden === 'out' || loop.hidden === 'back', `${w} hides what is no trip`)
        check(loop.id === key && id(key), `${w} id`)
        check(hex(loop.color), `${w} colour`)
        check(loop.home !== loop.end && [loop.home, loop.end].every((shape) => typeof shape === 'string' && Object.hasOwn(d.nodes ?? {}, shape)), `${w} shapes`)
        const pair = `${String(loop.home)} ${String(loop.end)}`
        check(!pairs.has(pair), `${w} runs where another loop runs`)
        pairs.add(pair)
        // The shapes it passes on its two trips: a list is never empty; six shapes at the most, each once, each a
        // shape of the diagram that is no zone and neither the home nor the end.
        const lists = [loop.out, loop.back].filter((list) => list !== undefined)
        check(lists.every((list) => Array.isArray(list) && list.length > 0), `${w} lists`)
        const passed = lists.flat()
        check(passed.length <= 6 && new Set(passed).size === passed.length, `${w} passes more than six shapes or one twice`)
        const fits = (shape: unknown) => typeof shape === 'string' && Object.hasOwn(d.nodes ?? {}, shape) && shape !== loop.home && shape !== loop.end && d.nodes[shape].kind !== 'zone'
        check(passed.every(fits), `${w} passes a shape that it may not`)
      }
    }

    const viewIds = new Set<string>()
    check(Array.isArray(d.views) && d.views.length <= 200, `${of}view count`)
    check(!Array.isArray(d.views) || d.views.filter((view) => view?.start !== undefined).length <= 1, `${of}start view count`)
    for (const view of Array.isArray(d.views) ? d.views : []) {
      if (!plain(view, `${of}view`, ['id', 'name', 'pose'], ['start', 'slowTurn'], true)) continue
      check(view.start === undefined || view.start === true, `${of}view ${view.id} start`)
      check(view.slowTurn === undefined || (view.slowTurn === true && view.start === true), `${of}view ${view.id} slow turn`)
      check(id(view.id) && !viewIds.has(view.id), `${of}view id ${view.id}`)
      viewIds.add(view.id)
      check(name(view.name), `${of}view ${view.id} name`)
      if (plain(view.pose, `${of}view ${view.id} pose`, ['position', 'target', 'projection', 'zoom'])) {
        for (const triple of [view.pose.position, view.pose.target]) {
          check(Array.isArray(triple) && triple.length === 3 && triple.every((n) => num(n, -1e7, 1e7)), `${of}view ${view.id} camera`)
        }
        check(['perspective', 'orthographic'].includes(view.pose.projection), `${of}view ${view.id} projection`)
        check(num(view.pose.zoom, 0.0001, 1e6), `${of}view ${view.id} zoom`)
      }
    }
  }

  content(doc, '')

  if (plain(doc.settings, 'settings', ['background', 'layerSpacing', 'showLayerPlanes', 'showGrid', 'showShadows', 'gridSize', 'snapToGrid', 'labelMode', 'shapeTheme', 'sim'], ['gridColor', 'gridStyle', 'dimLevel', 'connectorFontSize', 'shapeFontSize', 'layerFontSize', 'palette', 'paletteOver', 'brand', 'bundles', 'layersApart', 'explains', 'backgroundPicture', 'backgroundPictureTile', 'backgroundFrom', 'backgroundTo', 'backgroundDirection'], true)) {
    const s = doc.settings
    if ('backgroundFrom' in s || 'backgroundTo' in s) check(hex(s.backgroundFrom) && hex(s.backgroundTo), 'two colours of a canvas that runs')
    if ('backgroundDirection' in s) check('backgroundFrom' in s && typeof s.backgroundDirection === 'string' && s.backgroundDirection !== 'down' && THEME_ID.test(s.backgroundDirection) && !(s.backgroundDirection in Object.prototype), 'direction of a canvas that runs')
    if ('backgroundPicture' in s) check(namesPicture(doc, s.backgroundPicture), 'the picture of the canvas')
    if ('backgroundPictureTile' in s) check('backgroundPicture' in s && num(s.backgroundPictureTile, 5, 100_000), 'the width of a tile of the picture of the canvas')
    if ('gridColor' in s) check(hex(s.gridColor), 'the colour of the grid')
    if ('gridStyle' in s) check(typeof s.gridStyle === 'string' && THEME_ID.test(s.gridStyle) && !(s.gridStyle in Object.prototype), 'the style of the grid')
    if ('dimLevel' in s) check(num(s.dimLevel, 0.1, 0.9), 'the level of the step back')
    if ('connectorFontSize' in s) check(num(s.connectorFontSize, 1, 1000), 'the size of the text on connectors')
    if ('shapeFontSize' in s) check(typeof s.shapeFontSize === 'number' && asTextSizeField(s.shapeFontSize) === s.shapeFontSize, 'the size of the text on shapes, as the field of that size writes it')
    if ('layerFontSize' in s) check(num(s.layerFontSize, 1, 1000), 'the size of the names of the layers')
    if ('palette' in s) check((DRAWING_LOOKS as readonly unknown[]).includes(s.palette), 'the look of the drawing')
    if ('paletteOver' in s) check('palette' in s && hex(s.paletteOver), 'the canvas colour that the look replaced')
    if ('brand' in s) check(readBrandKept(s.brand).faults.length === 0, 'the brand of the drawing')
    if ('bundles' in s) check(s.bundles === true, 'bundles, which is said only as true')
    if ('layersApart' in s) check(s.layersApart === true, 'layers apart, which is said only as true')
    if ('explains' in s) check(s.explains === true, 'a drawing that only explains, which is said only as true')
    check(typeof s.shapeTheme === 'string' && THEME_ID.test(s.shapeTheme) && !(s.shapeTheme in Object.prototype), 'shape theme')
    check(hex(s.background), 'background')
    check(num(s.layerSpacing, 0, 2000), 'layer spacing')
    check(num(s.gridSize, 1, 200), 'grid size')
    check(bool(s.showLayerPlanes) && bool(s.showGrid) && bool(s.showShadows) && bool(s.snapToGrid), 'settings flags')
    check(['flat', 'billboard'].includes(s.labelMode), 'label mode')
    if (plain(s.sim, 'sim settings', ['speed', 'maxPackets', 'seed', 'showCounters'])) {
      check(num(s.sim.speed, 0.01, 100), 'sim speed')
      check(num(s.sim.maxPackets, 0, 100_000), 'sim max packets')
      check(num(s.sim.seed, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), 'sim seed')
      check(bool(s.sim.showCounters), 'sim counters')
    }
  }

  // Each diagram inside a shape is a diagram in full, held to everything the main one is held to.
  if ('diagrams' in doc && plain(doc.diagrams, 'diagrams', [], Object.keys(doc.diagrams ?? {}))) {
    check(Object.keys(doc.diagrams).length <= 1000, 'diagram count')
    for (const [key, diagram] of Object.entries(doc.diagrams)) {
      const w = `diagram ${key}`
      if (!plain(diagram, w, ['id', 'name', 'layers', 'groundLayerId', 'nodes', 'edges', 'views'], ['background', 'loops', 'sankeys', 'copyOf', 'copyPhase', 'copyLevel', 'copyPrint', 'copyLive'], true)) continue
      const { copyOf, copyPhase, copyLevel, copyPrint, copyLive } = diagram as Raw
      check(copyOf === undefined || (name(copyOf) && !HIDDEN.test(copyOf as string) && !/[\\/:]/.test(copyOf as string)), `${w} copyOf`)
      check(copyPhase === undefined || (copyOf !== undefined && name(copyPhase)), `${w} copyPhase`)
      check(copyLevel === undefined || (copyOf === undefined && /^[A-Za-z0-9_.:-]{1,80}$/.test(String(copyLevel))), `${w} copyLevel`)
      check(copyPrint === undefined || ((copyOf ?? copyLevel) !== undefined && /^([neoklvd]:[A-Za-z0-9_.:-]{1,80}=[0-9a-f]{8}( (?=[a-z])|$))*$/.test(String(copyPrint))), `${w} copyPrint`)
      check(copyLive === undefined || (copyLive === true && copyOf !== undefined), `${w} copyLive`)
      if (diagram.background !== undefined) check(hex(diagram.background), `${w} has a background that is no colour`)
      check(diagram.id === key && id(key), `${w} id`)
      check(name(diagram.name), `${w} name`)
      content(diagram, `${w}: `)
    }
  }
  // The phases, in order: one to twelve, each an id and a name; what a phase is about and its changes may be left out.
  if ('phases' in doc) {
    const phases: unknown[] = Array.isArray(doc.phases) ? doc.phases : []
    check(Array.isArray(doc.phases) && phases.length >= 1 && phases.length <= 12, 'phases')
    phases.forEach((phase, at) => {
      if (plain(phase, `phase ${at + 1}`, ['id', 'name'], ['about', 'changes'])) check(id(phase.id) && name(phase.name) && String(phase.name).length <= 40, `phase ${at + 1} id and name`)
    })
  }
  // Each file of the table: a plain name, a type of the short list, a size, a hash, and bytes only as base64.
  if ('files' in doc && plain(doc.files, 'files', [], Object.keys(doc.files ?? {}))) {
    for (const [key, file] of Object.entries(doc.files)) {
      const w = `file ${key}`
      if (!plain(file, w, ['name', 'type', 'bytes', 'hash'], ['data', 'preview', 'solid'])) continue
      check(id(key), `${w} id`)
      check(line(file.name, 120) && file.name !== '' && !/[\\/]/.test(file.name as string), `${w} name`)
      check(FILE_TYPES.includes(file.type as string), `${w} type`)
      check(Number.isInteger(file.bytes) && (file.bytes as number) >= 0, `${w} size`)
      check(typeof file.hash === 'string' && /^[0-9a-f]{64}$/.test(file.hash), `${w} hash`)
      if ('data' in file) check(typeof file.data === 'string' && FILE_DATA.test(file.data), `${w} data`)
      if ('preview' in file) check(typeof file.preview === 'string' && file.preview.length <= 24000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(file.preview), `${w} preview`)
      if ('solid' in file && plain(file.solid, `${w} solid`, ['triangles', 'box'], ['plain'])) {
        const box = file.solid.box
        check(Number.isInteger(file.solid.triangles) && (file.solid.triangles as number) >= 1, `${w} triangles`)
        check(Array.isArray(box) && box.length === 3 && box.every((side) => num(side, 0, 1_000_000) && side !== 0), `${w} box`)
        if ('plain' in file.solid) check(file.solid.plain === true, `${w} plain`)
      }
    }
  }
  // The table of decisions: the highest number given, and the records in the order of their numbers.
  if ('decisions' in doc && plain(doc.decisions, 'decisions', ['given', 'records'])) {
    const given = doc.decisions.given
    const records: unknown[] = Array.isArray(doc.decisions.records) ? doc.decisions.records : []
    check(whole(given, 1, Number.MAX_SAFE_INTEGER) && Array.isArray(doc.decisions.records) && records.length <= 200, 'decisions table')
    let last = 0
    for (const record of records) {
      const w = `decision ${records.indexOf(record) + 1}`
      if (!plain(record, w, ['id', 'number', 'title', 'state', 'about'], ['replacedBy', 'why', 'considered', 'follows', 'by', 'on'])) continue
      check(id(record.id), `${w} id`)
      check(whole(record.number, last + 1, given as number), `${w} number`)
      last = typeof record.number === 'number' ? record.number : last
      check(name(record.title) && (record.title as string).length <= 140, `${w} title`)
      check(['proposed', 'decided', 'replaced'].includes(String(record.state)), `${w} state`)
      check(Array.isArray(record.about) && record.about.length <= 24, `${w} about`)
    }
  }
  // The cover of the design document: three fields of plain words, each within its limit and none empty.
  if ('cover' in doc && plain(doc.cover, 'cover', [], ['for', 'by', 'intro'])) {
    for (const [field, most] of Object.entries(COVER_LIMITS)) {
      const words = doc.cover[field]
      if (field in doc.cover) check(typeof words === 'string' && words.trim() !== '' && words.length <= most, `cover ${field}`)
    }
  }
  // The kept files of a factory folder: its fixed line, and each file a path with its bytes in one form.
  if ('factoryFolder' in doc && plain(doc.factoryFolder, 'factoryFolder', ['about', 'files'])) {
    const files: unknown[] = Array.isArray(doc.factoryFolder.files) ? doc.factoryFolder.files : []
    check(files.length > 0 && files.length <= 400, 'kept file count')
    for (const file of files) {
      if (plain(file, 'kept file', ['path'], ['program', 'text', 'base64'])) check(typeof file.path === 'string' && 'text' in file !== 'base64' in file, `kept file ${String(file.path).slice(0, 40)}`)
    }
  }
  // Each explanation: blocks of the five known kinds, and shown by a shape or a connector of some diagram.
  if ('explanations' in doc && plain(doc.explanations, 'explanations', [], Object.keys(doc.explanations ?? {}))) {
    check(Object.keys(doc.explanations).length <= LIMITS.explanations, 'explanation count')
    for (const [key, explanation] of Object.entries(doc.explanations)) {
      const w = `explanation ${key}`
      if (!plain(explanation, w, ['id', 'blocks'])) continue
      check(explanation.id === key && id(key), `${w} id`)
      check(explained.has(key), `${w} is shown by a shape or a connector`)
      const blocks: unknown[] = Array.isArray(explanation.blocks) ? explanation.blocks : []
      check(blocks.length > 0 && blocks.every((block) => plain(block, `${w} block`, ['block'], ['runs', 'ordered', 'items', 'src', 'alt', 'id', 'name', 'start']) && ['text', 'heading', 'list', 'picture', 'video'].includes(String(block.block))), `${w} blocks`)
      // A picture says what it shows and is embedded, or is not there: four an explanation at the most.
      const pictures = blocks.filter((block): block is Raw => typeof block === 'object' && block !== null && (block as Raw).block === 'picture')
      check(pictures.length <= EXPLAIN_LIMITS.pictures, `${w} picture count`)
      for (const picture of pictures) {
        check(typeof picture.alt === 'string' && picture.alt.length <= EXPLAIN_LIMITS.alt && !CONTROL.test(picture.alt), `${w} picture's words`)
        check(!('src' in picture) || pictureOf(picture.src) !== null, `${w} picture is embedded`)
        if (typeof picture.src === 'string') pictureCharacters += picture.src.length
      }
      // A video is the eleven letters that name it, a name and a start, and never an address: two an explanation at the most.
      const videos = blocks.filter((block): block is Raw => typeof block === 'object' && block !== null && (block as Raw).block === 'video')
      check(videos.length <= EXPLAIN_LIMITS.videos, `${w} video count`)
      for (const video of videos) {
        check(videoIdOf(video.id) !== null, `${w} video's letters`)
        check(typeof video.name === 'string' && video.name.length <= EXPLAIN_LIMITS.videoName && !CONTROL.test(video.name), `${w} video's name`)
        check(!('start' in video) || videoStartOf(video.start) !== null, `${w} video's start`)
      }
    }
  }
  check(pictureCharacters <= LIMITS.explanationPictures, 'characters of the pictures of all explanations and sticky notes')
  check(totals.shapes <= 20_000, 'shapes in the whole document')
  check(totals.connectors <= 40_000, 'connectors in the whole document')
  check(totals.sankeys <= 2000, 'Sankeys in the whole document')
  if ('factory' in doc) factoryPart(doc.factory)
  return found
}

/**
 * The properties every successful parse must have, whatever went in: the result is valid, the warnings are
 * presentable, and the result is a fixed point (saving it and reading it back changes nothing and needs no repairs).
 */
export function expectSound(input: unknown): ReturnType<typeof parseDocument> {
  const result = parseDocument(input)
  expect(problems(result.doc)).toEqual([])
  // A file writes negative zero as "0": none may stay in memory, or the document would not be the one its own
  // file gives back. (`clone` below goes through JSON and would not show it.)
  expect(negativeZeros(result.doc)).toEqual([])
  expect(result.repairs).toBeGreaterThanOrEqual(result.warnings.length)
  expect(result.warnings.length).toBeLessThanOrEqual(LIMITS.warnings)
  for (const warning of result.warnings) {
    expect(typeof warning).toBe('string')
    expect(warning.length).toBeLessThan(400)
    expect(warning).not.toMatch(/[\n\r]/)
  }
  const again = parseDocument(serializeDocument(result.doc))
  expect(again.warnings).toEqual([])
  expect(again.doc).toEqual(clone(result.doc))
  return result
}

/* ------------------------------------------------------------ test helpers */

/**
 * The places of a value where negative zero stands, each as a path joined by dots: none, in anything that was
 * read from a file. `toEqual` tells -0 from 0 and JSON does not, so a reader that kept -0 would hand out a
 * document, or a record of a run, that differs from the one its own file gives back.
 */
export function negativeZeros(value: unknown, path: string[] = [], found: string[] = []): string[] {
  if (Object.is(value, -0)) found.push(path.join('.'))
  else if (typeof value === 'object' && value !== null) {
    for (const key of Object.keys(value)) {
      path.push(key)
      negativeZeros((value as Raw)[key], path, found)
      path.pop()
    }
  }
  return found
}

/** Paths of every leaf value (and every container) in a JSON value. */
export function paths(value: unknown, prefix: (string | number)[] = []): (string | number)[][] {
  if (typeof value !== 'object' || value === null) return [prefix]
  const keys: (string | number)[] = Array.isArray(value) ? value.map((_, i) => i) : Object.keys(value)
  return [prefix, ...keys.flatMap((key) => paths((value as Raw)[key], [...prefix, key]))].filter((p) => p.length > 0)
}

/** A small seeded generator (mulberry32): the fuzz tests must fail the same way every time they fail. */
export function random(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (n: number) => Math.floor(next() * n)
  const pick = <T>(items: readonly T[]): T => items[int(items.length)]
  return { next, int, pick }
}
export type Random = ReturnType<typeof random>
