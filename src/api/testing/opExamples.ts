import { markWritten } from '../../model/formatMarks'
import type { OpName } from '../ops'

/**
 * The examples that two walks through every operation send: what an operation says of a text
 * (src/api/saidByEveryOperation.test.ts) and what it keeps of one (src/persistence/validate.operations.test.ts).
 *
 * A new operation or a new field of one gets its example in FIELD_EXAMPLES. Both walks apply that table, each to
 * a drawing of its own (PLAIN in the first file, DRAWING in the second), so both drawings must take the example.
 *
 * An example goes to NAME_EXAMPLES when it names a thing that only the larger drawing, PLAIN, holds (a zone, a
 * shape of a diagram inside), or when it is only there for a sentence that says a name back. The smaller drawing
 * never meets that table.
 */

type Example = Record<string, unknown>

/** A figure of one part, with a name of its own. */
export const FIGURE: Example = { superglass: 'shape/1', name: 'Kiosk', parts: [{ is: 'box', at: [0, 0.5, 0], size: [1, 1, 1] }] }

/** A small drawing sent whole: two shapes on one layer with a line between them, and one later phase. */
export const SENT_DRAWING: Example = {
  format: markWritten('drawing'),
  version: 1,
  id: 'stall',
  name: 'Stall',
  layers: [{ id: 'l1', name: 'Ground', visible: true, locked: false, opacity: 1 }],
  groundLayerId: 'l1',
  phases: [{ id: 'p1', name: 'Today' }, { id: 'p2', name: 'Summer' }],
  nodes: { till: { id: 'till', layerId: 'l1', kind: 'box', label: 'Till', position: { x: 0, z: 0 } }, shelf: { id: 'shelf', layerId: 'l1', kind: 'box', label: 'Shelf', position: { x: 200, z: 0 } } },
  edges: { fills: { id: 'fills', source: { nodeId: 'till' }, target: { nodeId: 'shelf' }, label: 'fills' } },
}

/** What each operation of the app's list is sent here: together the examples of an operation give every field of it that holds fields of its own. */
export const FIELD_EXAMPLES: Record<OpName, Example[]> = {
  addLayer: [{ id: 'l9', name: 'Nine' }],
  updateLayer: [{ layer: 'top', name: 'Roof' }, { layer: 'top', moveBy: { x: 40, z: -20 } }, { layer: 'top', sheet: { x: 0, z: 0, width: 20000, depth: 20000 }, sheetShape: 'circle' }],
  removeLayer: [{ layer: 'top' }],
  mergeLayers: [{ layers: ['top', 'Layer 1'], into: 'Layer 1' }],
  splitLayer: [{ layer: 'Layer 1', shapes: ['a'], name: 'Wing', id: 'l8' }],
  addShape: [
    { label: 'Comes later', phase: 'Scale' }, { label: 'Leaves', until: 'Scale' },
    { id: 'd', label: 'D', factory: { facts: { model: 'small' }, outcomes: { passed: 0.9, failed: 0.1 } }, style: {}, flow: {}, mark: { color: '#cc79a7' }, position: { x: 1, z: 1 }, size: {} },
    // No label: the figure's name is the shape's label.
    { id: 'p', parts: FIGURE },
    // An account zone: the one shape that takes an account id.
    { id: 'acct', concept: 'cloud-account', label: 'Account' },
    // A Diagram shape: the one shape that takes a link.
    { id: 'link', concept: 'linked-diagram', label: 'Link', linkedDiagram: 'payments' },
  ],
  updateShape: [
    { shape: 'a', phase: 'Scale' }, { shape: 'b', until: 'Scale' }, { shape: 'b', fromPhase: 'Pilot', position: { x: 5, z: 5 } },
    { shape: 'a', label: 'Again', factory: { facts: { model: 'small' }, outcomes: { passed: 0.9, failed: 0.1 } }, style: {}, flow: {}, mark: { color: '#cc79a7' }, position: { x: 1, z: 1 }, size: {} },
    { shape: 'g', parts: FIGURE },
    { shape: 'c', concept: 'cloud-account' },
    { shape: 'c', concept: 'linked-diagram', linkedDiagram: 'payments' },
  ],
  updateWhere: [{ shapes: { label: 'A', among: ['a', 'b'], not: { among: ['b'], not: { among: ['c'] } } }, set: { phase: 'Scale', locked: true, concept: 'cloud-account', factory: { facts: { model: 'small' }, outcomes: { passed: 0.9, failed: 0.1 } }, flow: {}, mark: { color: '#cc79a7' }, size: {}, style: {} } }],
  removeShape: [{ shape: 'a' }],
  moveToLayer: [{ shapes: ['a'], layer: 'top' }],
  connect: [{ from: 'b', to: 'a', phase: 'Scale' }, { id: 'ba', from: 'b', to: 'a', label: 'back', factory: {}, flow: {}, style: {}, waypoints: [{ x: 1, z: 1 }] }],
  updateConnector: [{ connector: 'ab', until: 'Scale' }, { connector: 'ab', label: 'on', factory: {}, flow: {}, style: {}, waypoints: [{ x: 1, z: 1 }] }],
  removeConnector: [{ connector: 'ab' }],
  addLegend: [{ layer: 'top', at: { x: 1, z: 1 } }, { rows: [{ connector: 'ab', words: 'By hand' }, { shape: 'a', words: 'A shop' }] }, { colours: { teal: 'We bake it', '#2f7d5b': 'We buy it' }, connectors: false, everywhere: true }],
  addLoop: [{ id: 'hba', home: 'b', end: 'a', color: '#cc79a7', outLabel: 'out', backLabel: 'back', wide: 1 }, { id: 'hbga', home: 'b', end: 'a', out: ['g'], back: [] }, { id: 'hbab', home: 'b', end: 'a', outBends: [{ at: 0.3, by: 1.5 }], backBends: null }, { id: 'hbak', home: 'b', end: 'a', backBends: [{ at: 0.6, by: 2 }] }],
  updateLoop: [{ loop: 'hab', color: '#cc79a7', outLabel: 'on', backLabel: null, wide: 0.5 }, { loop: { home: 'a', end: 'b' }, reverse: true }, { loop: 'hab', out: [], back: ['g'] }, { loop: 'hab', outBends: [{ at: 0.3, by: 1.5 }], backBends: null }, { loop: 'hab', backBends: [{ at: 0.6, by: 2 }] }],
  removeLoop: [{ loop: 'hab' }, { loop: { home: 'a', end: 'b' } }],
  setSankey: [
    { id: 'made', links: [{ from: 'Well', to: 'Tank', value: 2, label: 'through', color: '#cc79a7' }], unit: 'kg', style: 'paper', theme: 'pastel', fall: 0, at: { x: 1, z: 1 }, size: { width: 400, depth: 300 }, layer: 'top' },
    { sankey: 'flows', links: [{ from: 'In', to: 'Out', value: 3 }], layer: 'top' },
    { sankey: 'flows', columns: { Out: 1 }, order: ['In'] },
  ],
  removeSankey: [{ sankey: 'flows', keepShapes: true }],
  setSettings: [{ showGrid: true, sim: {} }],
  setNotation: [{ to: 'c4', map: { 'cloud-account': 'c4-boundary' } }, { to: 'threat' }, { to: 'none' }],
  rename: [{ name: 'Renamed' }],
  createSubDiagram: [{ shape: 'a', name: 'Inside A' }],
  insertDiagram: [{ shape: 'b', document: SENT_DRAWING, name: 'Inside B', id: 'g8', replace: true, phase: 'Summer', with: ['stories', 'decisions'] }],
  updateFromOriginal: [{ overwrite: true, looks: 'original' }],
  linkSubDiagram: [{ shape: 'b', to: 'Inside C' }],
  wrapShapes: [{ shapes: ['a', 'b'], label: 'Both' }],
  unwrapShape: [{ shape: 'E and F' }],
  moveInto: [{ shapes: ['a'], into: 'c' }, { shapes: ['a', 'g'], into: 'b' }],
  copyShapes: [{ shapes: ['a', 'b'], layer: 'Top', position: { x: 400, z: 400 } }, { shapes: ['a', 'c'], into: 'Inside C' }],
  groupShapes: [{ shapes: ['a', 'b'], id: 'team' }],
  ungroupShapes: [{ shape: 'g' }],
  saveView: [{ name: 'Second' }, { view: 'Front door', name: 'Back door' }],
  removeView: [{ view: 'Front door' }],
  layout: [{ spacing: {} }, { shapes: ['a', 'b'] }, { connectorsOnly: true }, { connectorsOnly: true, connectors: ['ab'] }],
  fix: [{}, { everywhere: true, kinds: ['through', 'empty-layer'] }],
  alignShapes: [{ shapes: ['a', 'b'], how: 'left' }],
  setScenario: [
    {
      scenario: 'A day',
      name: 'A night',
      about: 'About',
      steps: [{ hop: 'ab', say: 'one', title: 'One', notes: 'aside', at: { node: 'a' }, shot: { position: [5, 5, 5], target: [0, 0, 0] }, shows: [{ node: 'b' }], looks: [{ node: 'b', label: 'B: busy', style: { fill: '#8a8f98' } }, { node: 'a', asDrawn: true }], lights: [{ node: 'b' }, { connector: 'a -> b' }, { connector: { from: 'a', to: 'b' } }, { edge: 'ab' }] }, { hops: [{ from: 'a', to: 'b', label: 'by hand' }], say: 'two' }],
      starts: [{ at: 'a', label: 'Morning' }],
      changes: [{ shape: 'b', set: { workers: 2, facts: { model: 'small' }, outcomes: { passed: 0.9, failed: 0.1 } }, say: 'more hands' }],
      clock: {},
      expects: [{ measure: 'leadTime', is: 'under', value: 5, say: 'fast', at: { node: 'b' } }],
      whatIfs: [{ name: 'Three at B', about: 'why', changes: [{ shape: 'b', set: { workers: 3, facts: { model: 'small' }, outcomes: { passed: 0.9, failed: 0.1 } } }] }],
    },
    { scenario: 'A day', addStep: { say: 'last', hops: [{ from: 'a', to: 'b' }], at: { node: 'a' }, shot: { position: [5, 5, 5], target: [0, 0, 0] }, shows: [{ node: 'b' }], looks: [{ node: 'b', label: 'B: busy', style: { fill: '#8a8f98' } }, { node: 'a', asDrawn: true }], lights: [{ node: 'b' }, { connector: 'a -> b' }, { connector: { from: 'a', to: 'b' } }, { edge: 'ab' }] } },
    { scenario: 'A day', setStep: { step: 1, say: 'first', hops: [{ from: 'a', to: 'b' }], at: { node: 'a' }, shot: { position: [5, 5, 5], target: [0, 0, 0] }, shows: [{ node: 'b' }], looks: [{ node: 'b', label: 'B: busy', style: { fill: '#8a8f98' } }, { node: 'a', asDrawn: true }], lights: [{ node: 'b' }, { connector: 'a -> b' }, { connector: { from: 'a', to: 'b' } }, { edge: 'ab' }] } },
    { scenario: 'A day', addWhatIf: { name: 'Four at B', changes: [{ shape: 'b', set: { workers: 4, facts: { model: 'small' }, outcomes: { passed: 0.9, failed: 0.1 } } }] } },
    { scenario: 'A new day', steps: [{ hop: 'ab', say: 'one' }] },
    { scenario: 'A day', removeSteps: [1] },
  ],
  removeScenario: [{ scenario: 'A day' }],
  setMovie: [
    { movie: 'Film', name: 'Film again' },
    { movie: 'A new film', run: 'A day', make: 'auto' },
    { movie: 'Film', addMark: { at: { time: 1 }, view: { saved: 'Front door' } } },
    { movie: 'Film', addMark: { at: 'end', view: { frame: ['a'], viewpoint: 'front' }, orbit: {} } },
    { movie: 'Film', setMark: { mark: 1, at: { time: 1 }, orbit: {} } },
    { movie: 'Film', removeMarks: [1] },
  ],
  removeMovie: [{ movie: 'Film' }],
  adoptWhatIf: [{ scenario: 'A day', whatIf: 'Two at B' }],
  setWorkKind: [{ id: 'claim', name: 'Claim' }],
  removeWorkKind: [{ id: 'tax-form' }],
  setFactory: [{ office: { from: 9, to: 17 } }, { cover: { for: 'The harbour board', by: 'The yard', intro: 'What we build first.' } }],
  // No field of its own: the operation alone.
  markIntended: [{}],
  setDecision: [
    { title: 'One way in', state: 'proposed', why: 'So that it is one place.', considered: ['Two ways in', { what: 'None', why: 'Nobody gets in.' }], follows: 'A second door is a change.', by: 'The team', on: '2026-11-27', shapes: ['a'], connectors: ['ab'] },
    { decision: 'D1', state: 'replaced', replacedBy: 'D2' },
  ],
  removeDecision: [{ decision: 'D1' }],
  setPhase: [{ name: 'Trial', about: 'Ten customers try it.', index: 0 }, { phase: 'Pilot', name: 'First customers' }, { name: 'pilot' }],
  removePhase: [{ phase: 'Pilot' }, { phase: 'Scale', into: 'before' }],
}

/** What the walk of what an operation says is sent beside the examples above: after those of the same operation. */
export const NAME_EXAMPLES: Partial<Record<OpName, Example[]>> = {
  addShape: [
    // A label that a shape of the drawing has already.
    { id: 'd', label: 'A' },
    { id: 'd', label: 'D', in: 'Zone' },
  ],
  updateShape: [{ shape: 'b', in: 'Zone' }],
  removeShape: [{ shape: 'c' }],
  rename: [{ name: 'Inside again', diagram: 'Inside C' }],
  createSubDiagram: [{ shape: 'c', name: 'Inside C again' }],
  linkSubDiagram: [{ shape: 'c', to: null }],
  copyShapes: [{ shapes: ['c'] }, { shapes: ['deep'], diagram: 'Inside C', into: 'root' }, { shapes: ['a'], position: { x: 0, z: 0 } }],
  saveView: [{ name: 'Front door' }, { name: 'Front door', start: true }],
  setScenario: [
    { scenario: 'A day', removeWhatIf: ['Two at B'] },
    // A start at a shape of a diagram inside: the warning says which diagram.
    { scenario: 'A day', starts: [{ at: 'deep' }] },
  ],
  setWorkKind: [{ id: 'tax-form', name: 'Tax return' }],
}
