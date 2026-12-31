import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { registerShapeTheme } from '../../art'
import { sendShapes } from '../../commands/layerSend'
import { registerCommands } from '../../commands/registry'
import { stepFontSize } from '../../commands/styleOps'
import { getRoutes } from '../../geometry/routing'
import { ACCOUNT_ID_MAX_LENGTH, accountZoneConcepts } from '../../model/accountId'
import { createDocument, createEdge, createLayer, createNode, KINDS } from '../../model/defaults'
import { homeLoopsOf } from '../../model/homeLoop'
import { movableIds as movableIn } from '../../model/lineUp'
import { ABC_WITH_MARKS_THAT_GO, TEXT_THAT_STAYS } from '../../model/testing/unseenMarks'
import { READY_STATES, STATE_MAX_LENGTH } from '../../model/shapeState'
import type { ArchDocument, CameraPose } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadSample } from '../../samples'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { BENDS, BENT, bentFixture, BESIDE, PILOT, showPhase, TODAY } from '../../scene/handles/bentTestkit'
import { resetDive, stepDive, unrevealedLayerIds } from '../../scene/layerDive'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import {
  attachEndsAutomatically,
  beginGesture,
  clearBends,
  endGesture,
  hasPlacedEnds,
  moveToLayer,
  movableIds,
  normalizeRotation,
  patchEdges,
  patchNodes,
  resized,
  reverseEdges,
  setEdgeLabel,
  setEdgeRouting,
  setEndPosition,
  setEndSide,
  setFlowSpeed,
  setLift,
  setLocked,
  setNodeAccountId,
  setNodeLabel,
  setNodeState,
  setPosition,
  setRotation,
  setShowCounters,
  setSize,
  stateTyped,
  storedLabel,
} from './edits'
import { loopsOf } from '../connectors/handling/loops'
import { NO_ACCOUNT_ID } from './accountIdWords'
import { turnsBack } from '../connectors/look/kindOfLine'
import { EXTENT_LIMIT, LABEL_LIMIT, POSITION_LIMIT } from './limits'
import { NO_STATE } from './stateWords'
import { canArrange, quick, runOr } from './quickActions'
import { goToView, nextViewName, poseViewMode, saveCurrentView } from './views'

/** Artwork that is wider than it is deep (96 × 64), with a green body. */
const TOKEN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" data-height="20">' +
  '<rect x="4" y="4" width="88" height="56" rx="8" fill="#2fc55e" data-role="body"/>' +
  '<circle cx="48" cy="32" r="10" fill="#ffd23f"/></svg>'

registerShapeTheme({ id: 'edits-test', name: 'Edits test', description: '' }, { slack: TOKEN, 'unit-tests': TOKEN })

function sample(): ArchDocument {
  const doc = createDocument('Edits')
  // New documents start in the first theme that has pictures; these tests start from the basic shapes.
  doc.settings.shapeTheme = 'classic'
  const base = doc.layers[0]
  const upper = createLayer('Upper', 1, 'l_upper')
  doc.layers.push(upper)
  const nodes = [
    createNode({ id: 'a', layerId: base.id, kind: 'box', x: 0, z: 0, label: 'A' }),
    createNode({ id: 'b', layerId: base.id, kind: 'roundedBox', x: 300, z: 40, label: 'B', style: { bold: false } }),
    createNode({ id: 'c', layerId: upper.id, kind: 'diamond', x: 600, z: -40, label: 'C' }),
    createNode({ id: 'pic', layerId: base.id, kind: 'image', x: 0, z: 300, imageSrc: 'data:image/png;base64,AA==' }),
    // Two shapes made of artwork: one drawn by a shape theme, one that carries a picture of its own.
    createNode({ id: 'themed', layerId: base.id, concept: 'slack', theme: 'edits-test', x: 300, z: 300 }),
    createNode({ id: 'own', layerId: base.id, artSvg: TOKEN, x: 600, z: 300, label: 'Token' }),
  ]
  for (const n of nodes) doc.nodes[n.id] = n
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', waypoints: [{ x: 100, z: 0 }, { x: 200, z: 40 }] })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c', sourceSide: 'e', targetSide: 'n' })
  return doc
}

const doc = () => useDoc.getState().doc
const undo = () => useDoc.getState().undo()
const pastLength = () => useDoc.getState().past.length
/** What the first three shapes say of where they stand. */
const states = () => ({ a: doc().nodes.a.state, b: doc().nodes.b.state, c: doc().nodes.c.state })

beforeEach(() => {
  useDoc.getState().setDocument(sample())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, activeLayerId: doc().layers[0].id, viewMode: '2d', projection: 'perspective' })
})

describe('shape edits', () => {
  it('applies a patch to every id as one undo step', () => {
    patchNodes(['a', 'b'], { style: { fill: '#ff0000' } })
    expect(doc().nodes.a.style.fill).toBe('#ff0000')
    expect(doc().nodes.b.style.fill).toBe('#ff0000')
    expect(pastLength()).toBe(1)
    undo()
    expect(doc().nodes.a.style.fill).toBe(KINDS.box.style.fill)
    expect(doc().nodes.b.style.fill).toBe('#ffffff')
  })

  it('does nothing for an empty id list', () => {
    patchNodes([], { label: 'x' })
    patchEdges([], { label: 'x' })
    expect(pastLength()).toBe(0)
  })

  it('makes a slider drag one undo step', () => {
    beginGesture()
    for (const opacity of [0.9, 0.7, 0.5, 0.3]) patchNodes(['a'], { style: { opacity } })
    endGesture()
    expect(doc().nodes.a.style.opacity).toBe(0.3)
    expect(pastLength()).toBe(1)
    undo()
    expect(doc().nodes.a.style.opacity).toBe(1)
  })

  it('a slider taken away and back in one drag leaves no undo step, and the steps to redo wait', () => {
    patchNodes(['b'], { label: 'Later' })
    undo()
    const before = doc()
    beginGesture()
    for (const opacity of [0.9, 0.7, 0.9, 1]) patchNodes(['a'], { style: { opacity } })
    endGesture()
    expect(doc()).toBe(before)
    expect([pastLength(), useDoc.getState().future.length]).toEqual([0, 1])
  })

  it('tolerates an unbalanced end, and a drag that changed nothing leaves no undo step', () => {
    endGesture()
    beginGesture()
    beginGesture()
    endGesture()
    expect(pastLength()).toBe(0)
    expect(useDoc.getState().inGesture()).toBe(false)
  })

  it('sets position per axis, leaving the other axis alone', () => {
    setPosition(['a', 'b'], 'x', 120)
    expect(doc().nodes.a.position).toEqual({ x: 120, z: 0 })
    expect(doc().nodes.b.position).toEqual({ x: 120, z: 40 })
    setPosition(['b'], 'z', -8)
    expect(doc().nodes.b.position).toEqual({ x: 120, z: -8 })
  })

  it('clamps sizes to what the kind allows', () => {
    setSize(['a', 'c'], 'width', 5)
    expect(doc().nodes.a.size.width).toBe(KINDS.box.minSize.width)
    expect(doc().nodes.c.size.width).toBe(KINDS.diamond.minSize.width)
    setSize(['a'], 'depth', 222)
    expect(doc().nodes.a.size.depth).toBe(222)
    setSize(['a'], 'height', -10)
    expect(doc().nodes.a.size.height).toBe(2)
    setSize(['a'], 'height', 0)
    expect(doc().nodes.a.size.height).toBe(2)
    setSize(['a'], 'height', 2.5)
    expect(doc().nodes.a.size.height).toBe(2.5)
  })

  it('sets a height on the shapes that have one: free text lies flat and keeps the height it has', () => {
    useDoc.getState().addNode({ id: 'words', layerId: doc().layers[0].id, kind: 'text', x: 0, z: 600 })
    const flat = doc().nodes.words.size.height
    setSize(['a', 'words'], 'height', 64)
    expect(doc().nodes.a.size.height).toBe(64)
    expect(doc().nodes.words.size.height).toBe(flat)
  })

  it('keeps rotation within one turn and lift above the sheet', () => {
    expect(normalizeRotation(370)).toBe(10)
    expect(normalizeRotation(-90)).toBe(270)
    expect(Object.is(normalizeRotation(-360), 0)).toBe(true)
    setRotation(['a'], -45)
    expect(doc().nodes.a.rotation).toBe(315)
    setLift(['a'], -20)
    expect(doc().nodes.a.lift).toBe(0)
    setLift(['a'], 64)
    expect(doc().nodes.a.lift).toBe(64)
  })

  it('ignores values that are not numbers', () => {
    setPosition(['a'], 'x', Number.NaN)
    setSize(['a'], 'width', Number.POSITIVE_INFINITY)
    setRotation(['a'], Number.NaN)
    setLift(['a'], Number.NaN)
    expect(pastLength()).toBe(0)
  })

  it('does not move, resize or rotate locked shapes, or shapes on locked layers', () => {
    setLocked(['a'], true)
    expect(doc().nodes.a.locked).toBe(true)
    useDoc.getState().updateLayer('l_upper', { locked: true })
    expect(movableIds(['a', 'b', 'c', 'gone'])).toEqual(['b'])
    setPosition(['a', 'b', 'c'], 'x', 999)
    setSize(['a', 'b', 'c'], 'width', 333)
    setRotation(['a', 'b', 'c'], 30)
    expect(doc().nodes.a.position.x).toBe(0)
    expect(doc().nodes.c.position.x).toBe(600)
    expect(doc().nodes.b.position.x).toBe(999)
    expect(doc().nodes.a.size.width).toBe(160)
    expect(doc().nodes.b.size.width).toBe(333)
    expect(doc().nodes.a.rotation).toBe(0)
    // Looks are still editable: a lock protects where a shape is, not how it is painted.
    patchNodes(['a'], { style: { fill: '#00ff00' } })
    expect(doc().nodes.a.style.fill).toBe('#00ff00')
  })

  it('lists what may move as the model does for the drawing that is open, in the order asked', () => {
    setLocked(['a'], true)
    const asked = ['c', 'gone', 'b', 'a', 'b']
    expect(movableIds(asked)).toEqual(['c', 'b', 'b'])
    useDoc.getState().updateLayer('l_upper', { visible: false })
    expect(movableIds(asked)).toEqual(['b', 'b'])
    expect(movableIds(asked)).toEqual(movableIn(doc(), asked))
  })

  it('scales the width and depth of artwork together', () => {
    setSize(['own', 'a'], 'width', 144)
    expect(doc().nodes.own.size).toEqual({ width: 144, depth: 96, height: 20 })
    // A basic shape in the same selection only gets what was typed.
    expect(doc().nodes.a.size).toMatchObject({ width: 144, depth: 80 })
    setSize(['own'], 'depth', 32)
    expect(doc().nodes.own.size).toMatchObject({ width: 48, depth: 32 })
    // Never smaller than artwork may be, on either side.
    setSize(['own'], 'width', 1)
    expect(doc().nodes.own.size).toMatchObject({ width: 36, depth: KINDS.art.minSize.depth })
    // The height of the base is its own.
    setSize(['own'], 'height', 50)
    expect(doc().nodes.own.size).toMatchObject({ width: 36, depth: 24, height: 50 })
  })

  it('keeps the proportions artwork has, exactly, however often it is resized', () => {
    for (let width = 97; width <= 300; width++) setSize(['own'], 'width', width)
    expect(doc().nodes.own.size).toMatchObject({ width: 300, depth: 200 })
    // A shape that was stretched on purpose keeps the proportions it was given.
    const stretched = { ...doc().nodes.own, size: { width: 100, depth: 100, height: 20 } }
    expect(resized(stretched, 'width', 150)).toEqual({ width: 150, depth: 150 })
    expect(resized(stretched, 'depth', 60)).toEqual({ depth: 60, width: 60 })
  })

  it('moves shapes to another layer in one step', () => {
    moveToLayer(['a', 'b'], 'l_upper')
    expect(doc().nodes.a.layerId).toBe('l_upper')
    expect(doc().nodes.b.layerId).toBe('l_upper')
    expect(useUI.getState().toasts.at(-1)?.message).toBe('Moved 2 shapes to “Upper”.')
    undo()
    expect(doc().nodes.a.layerId).toBe(doc().layers[0].id)
  })

  it('puts nothing on a locked layer, and says why', () => {
    useDoc.getState().updateLayer('l_upper', { locked: true })
    const before = pastLength()
    moveToLayer(['a', 'b'], 'l_upper')
    expect(doc().nodes.a.layerId).toBe(doc().layers[0].id)
    expect(doc().nodes.b.layerId).toBe(doc().layers[0].id)
    expect(pastLength()).toBe(before)
    expect(useUI.getState().activeLayerId).toBe(doc().layers[0].id)
    const toast = useUI.getState().toasts.at(-1)
    expect(toast?.message).toBe('“Upper” is locked. Unlock it to move shapes onto it.')
    expect(toast?.tone).toBe('error')
  })

  /** What Move to layer says of the upper layer under a name: after a move, and in red once the layer is locked. */
  function saidOfUpper(name: string): { moved: string | undefined; locked: string | undefined } {
    useDoc.getState().updateLayer('l_upper', { name })
    moveToLayer(['a'], 'l_upper')
    const moved = useUI.getState().toasts.at(-1)?.message
    useDoc.getState().updateLayer('l_upper', { locked: true })
    moveToLayer(['b'], 'l_upper')
    return { moved, locked: useUI.getState().toasts.at(-1)?.message }
  }

  it.each([
    ['a name of 300 letters by its first thirty-nine and the ellipsis', 'w'.repeat(300), `${'w'.repeat(39)}…`],
    ['a name of forty letters whole', 'w'.repeat(40), 'w'.repeat(40)],
    ['a name of blanks alone as Unnamed layer', '   ', 'Unnamed layer'],
    ['a name with a blank at each end without them', ' Vault ', 'Vault'],
  ])('says %s in both messages of a move to a layer', (_what, name, said) => {
    expect(saidOfUpper(name)).toEqual({ moved: `Moved 1 shape to “${said}”.`, locked: `“${said}” is locked. Unlock it to move shapes onto it.` })
  })

  it('cuts a name of sixty signs after its thirty-ninth in both messages, as the keys of a move do', () => {
    // The mark that turns the words after it is said by its number, and counts as one sign.
    const cut = `Depot\\u202e${'k'.repeat(33)}…`
    const said = saidOfUpper(`Depot\u202E${'k'.repeat(54)}`)
    expect(said).toEqual({ moved: `Moved 1 shape to “${cut}”.`, locked: `“${cut}” is locked. Unlock it to move shapes onto it.` })
    useUI.setState({ toasts: [] })
    sendShapes(['b'], 1)
    expect(useUI.getState().toasts.at(-1)?.message).toBe(said.locked)
  })

  it('shows a hidden layer as shapes are moved onto it, in the same undo step', () => {
    useDoc.getState().updateLayer('l_upper', { visible: false })
    const before = pastLength()
    moveToLayer(['a'], 'l_upper')
    expect(doc().nodes.a.layerId).toBe('l_upper')
    expect(doc().layers.find((l) => l.id === 'l_upper')?.visible).toBe(true)
    expect(useUI.getState().activeLayerId).toBe('l_upper')
    expect(pastLength()).toBe(before + 1)
    expect(useUI.getState().toasts.at(-1)?.message).toBe('Moved 1 shape to “Upper”. It was hidden, so it is shown again.')
    // The shape is still editable where it landed, so it can be sent back.
    expect(movableIds(['a'])).toEqual(['a'])
    undo()
    expect(doc().nodes.a.layerId).toBe(doc().layers[0].id)
    expect(doc().layers.find((l) => l.id === 'l_upper')?.visible).toBe(false)
  })

  it('holds positions, sizes and lift to what a file can keep', () => {
    setPosition(['a'], 'x', 5_000_000)
    setPosition(['a'], 'z', -5_000_000)
    expect(doc().nodes.a.position).toEqual({ x: POSITION_LIMIT, z: -POSITION_LIMIT })
    setSize(['a'], 'width', 1e23)
    setSize(['a'], 'depth', 250_000)
    setSize(['a'], 'height', 250_000)
    expect(doc().nodes.a.size).toEqual({ width: EXTENT_LIMIT, depth: EXTENT_LIMIT, height: EXTENT_LIMIT })
    setLift(['a'], 250_000)
    expect(doc().nodes.a.lift).toBe(EXTENT_LIMIT)
    // Artwork keeps its proportions (96 × 64), so the longer side stops at the limit and the other follows.
    setSize(['own'], 'depth', 1e9)
    expect(doc().nodes.own.size.width).toBe(EXTENT_LIMIT)
    expect(doc().nodes.own.size.depth).toBeCloseTo((EXTENT_LIMIT * 64) / 96, 1)
    setSize(['own'], 'width', 1e9)
    expect(doc().nodes.own.size.width).toBe(EXTENT_LIMIT)
  })

  it('sets the width and depth of artwork apart when asked to: the picture is fitted, never stretched', () => {
    const before = { ...doc().nodes.own.size }
    expect(resized(doc().nodes.own, 'width', 300, true)).toEqual({ width: 300 })
    setSize(['own'], 'width', 300, true)
    expect(doc().nodes.own.size).toEqual({ ...before, width: 300 })
    setSize(['own'], 'depth', 40, true)
    expect(doc().nodes.own.size.width).toBe(300)
    expect(doc().nodes.own.size.depth).toBe(Math.max(40, KINDS.art.minSize.depth))
    // Tied again, the two keep the proportions the shape has by now.
    setSize(['own'], 'width', 600)
    expect(doc().nodes.own.size.depth).toBeCloseTo(doc().nodes.own.size.width * (Math.max(40, KINDS.art.minSize.depth) / 300), 1)
  })

  it('stores a text without the marks that nobody sees', () => {
    expect(storedLabel(ABC_WITH_MARKS_THAT_GO)).toBe('abc')
    setNodeLabel(['a'], ABC_WITH_MARKS_THAT_GO)
    expect(doc().nodes.a.label).toBe('abc')
  })

  it('stores a text that a person wrote letter for letter', () => {
    expect(storedLabel(TEXT_THAT_STAYS)).toBe(TEXT_THAT_STAYS)
  })

  it('stores a text tidied, as the editor on the stage does, and never longer than a file can keep', () => {
    expect(storedLabel('Order service\n')).toBe('Order service')
    expect(storedLabel('  Padded  \n\n')).toBe('Padded')
    expect(storedLabel('one  \r\ntwo')).toBe('one\ntwo')
    expect(storedLabel('x'.repeat(LABEL_LIMIT + 500))).toHaveLength(LABEL_LIMIT)
    setNodeLabel(['a', 'b'], 'Order service\n')
    expect(doc().nodes.a.label).toBe('Order service')
    expect(doc().nodes.b.label).toBe('Order service')
    expect(pastLength()).toBe(1)
    // Committing the same text again (Enter, then leaving the field) changes nothing and files nothing.
    setNodeLabel(['a', 'b'], 'Order service')
    setNodeLabel(['a'], 'Order service  \n')
    expect(pastLength()).toBe(1)
    setEdgeLabel(['ab'], 'calls\n')
    expect(doc().edges.ab.label).toBe('calls')
    setEdgeLabel(['ab'], 'calls')
    expect(pastLength()).toBe(2)
  })

  it('gives every shape the state in one undo step, and one undo gives each its own word back', () => {
    useDoc.getState().updateNodes(['a'], { state: 'planned' })
    useDoc.getState().updateNodes(['b'], { state: 'In review' })
    const steps = pastLength()
    setNodeState(['a', 'b', 'c'], 'tested')
    expect(states()).toEqual({ a: 'tested', b: 'tested', c: 'tested' })
    expect(pastLength()).toBe(steps + 1)
    undo()
    expect(states()).toEqual({ a: 'planned', b: 'In review', c: undefined })
    expect('state' in doc().nodes.c).toBe(false)
  })

  it('keeps a state as a drawing keeps one: on one line, with no space around it, capitals and all', () => {
    setNodeState(['a'], '  In review \n')
    expect(doc().nodes.a.state).toBe('In review')
    for (const ready of READY_STATES) {
      setNodeState(['a'], ready)
      expect(doc().nodes.a.state).toBe(ready)
    }
  })

  it('keeps no half of a pair of surrogates that stands without its other half in a state, as a saved drawing reads it again; a whole pair is kept', () => {
    const letter = String.fromCodePoint(0x1f600)
    const [first, second] = letter.split('')
    setNodeState(['a'], `re${first}ady`)
    expect(doc().nodes.a.state).toBe('ready')
    setNodeState(['b'], `${second}re${letter}ady${first}`)
    expect(doc().nodes.b.state).toBe(`re${letter}ady`)
    const file = parseDocument(JSON.parse(serializeDocument(doc())))
    expect([file.doc.nodes.a.state, file.doc.nodes.b.state]).toEqual(['ready', `re${letter}ady`])
    expect(file.warnings).toEqual([])
    setNodeState(['c'], first)
    expect('state' in doc().nodes.c).toBe(false)
  })

  it('reads a typed state in one place: the state as a drawing keeps one, none for a text that says nothing and for the word "None" in any capitals, and nothing to write for a longer one', () => {
    expect(stateTyped('  In review \n')).toEqual({ state: 'In review' })
    for (const none of ['', '   ', NO_STATE, NO_STATE.toLowerCase(), NO_STATE.toUpperCase()]) expect(stateTyped(none), none).toEqual({ state: undefined })
    expect(stateTyped('W'.repeat(STATE_MAX_LENGTH))).toEqual({ state: 'W'.repeat(STATE_MAX_LENGTH) })
    expect(stateTyped('W'.repeat(STATE_MAX_LENGTH + 1))).toBeUndefined()
  })

  it('files no undo step where no shape changes: the same word again, or none for shapes that have none', () => {
    setNodeState(['a', 'b'], 'built')
    expect(pastLength()).toBe(1)
    setNodeState(['a', 'b'], 'built')
    setNodeState(['a'], ' built ')
    setNodeState(['c'], '')
    setNodeState(['c'], NO_STATE)
    setNodeState([], 'open')
    expect(pastLength()).toBe(1)
    // The one shape that does not say it yet is the step; the capitals of a word are a change.
    setNodeState(['a', 'c'], 'built')
    setNodeState(['a'], 'Built')
    expect(states()).toEqual({ a: 'Built', b: 'built', c: 'built' })
    expect(pastLength()).toBe(3)
  })

  it('takes a state off for a text that says nothing and for the word "None" in any capitals, and the shape keeps no property of it', () => {
    for (const off of ['', '   ', NO_STATE, NO_STATE.toUpperCase(), ` ${NO_STATE.toLowerCase()} `]) {
      setNodeState(['a', 'b'], 'closed')
      const steps = pastLength()
      setNodeState(['a', 'b'], off)
      expect(Object.keys(doc().nodes.a)).not.toContain('state')
      expect(Object.keys(doc().nodes.b)).not.toContain('state')
      expect(pastLength()).toBe(steps + 1)
      undo()
      expect(states()).toMatchObject({ a: 'closed', b: 'closed' })
    }
  })

  it('writes a state of 24 characters that ends in a pair of surrogates as a saved drawing reads it again, and no longer text', () => {
    const longest = `${'x'.repeat(STATE_MAX_LENGTH - 2)}${String.fromCodePoint(0x1f600)}`
    setNodeState(['a'], longest)
    expect(doc().nodes.a.state).toBe(longest)
    const file = parseDocument(JSON.parse(serializeDocument(doc())))
    expect(file.doc.nodes.a.state).toBe(longest)
    expect(file.warnings).toEqual([])
    setNodeState(['a'], 'x'.repeat(STATE_MAX_LENGTH + 1))
    expect(doc().nodes.a.state).toBe(longest)
    expect(pastLength()).toBe(1)
  })

  it('gives a locked shape and a shape of a locked layer a state, as they take a name', () => {
    setLocked(['a'], true)
    useDoc.getState().updateLayer('l_upper', { locked: true })
    setNodeState(['a', 'c'], 'open')
    expect(states()).toMatchObject({ a: 'open', c: 'open' })
  })

  it.each(['__proto__', 'constructor', 'toString'])('names no shape by "%s", a name that every table inherits: nothing is written and no step is filed', (name) => {
    const steps = useDoc.getState().past.length
    setNodeState([name], 'open')
    expect(Object.prototype).not.toHaveProperty('state')
    expect(Object.hasOwn(Function.prototype, 'state')).toBe(false)
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  it('writes the state on the shape itself with a later phase in hand: it is one in every phase', () => {
    useDoc.getState().setDocument(bentFixture())
    onTestFinished(() => showPhase(null))
    const [id] = Object.keys(doc().nodes)
    showPhase(PILOT)
    setNodeState([id], 'built')
    expect(doc().nodes[id].state).toBe('built')
    expect(JSON.stringify(doc()).split('"built"')).toHaveLength(2)
    showPhase(TODAY)
    expect(doc().nodes[id].state).toBe('built')
  })

  describe('the account id of an account zone', () => {
    const [PLAIN, OF_AWS] = accountZoneConcepts()
    const zone = (id: string, concept: string, x: number) => useDoc.getState().addNode({ id, layerId: doc().layers[0].id, concept, x, z: 900 })
    const accountIds = () => ({ home: doc().nodes.home.accountId, cloud: doc().nodes.cloud.accountId })

    beforeEach(() => {
      zone('home', PLAIN, 0)
      zone('cloud', OF_AWS, 600)
    })

    it('gives every account zone the id in one undo step, and one undo gives each its own back', () => {
      setNodeAccountId(['home'], 'team-a')
      const steps = pastLength()
      setNodeAccountId(['home', 'cloud'], '0042-prod')
      expect(accountIds()).toEqual({ home: '0042-prod', cloud: '0042-prod' })
      expect(pastLength()).toBe(steps + 1)
      undo()
      expect(accountIds()).toEqual({ home: 'team-a', cloud: undefined })
      expect('accountId' in doc().nodes.cloud).toBe(false)
    })

    it('keeps an id as a drawing keeps one: on one line, with no space around it and the zero at its start, and a saved drawing reads it again', () => {
      setNodeAccountId(['cloud'], '  0042\n7 ')
      expect(doc().nodes.cloud.accountId).toBe('0042 7')
      const file = parseDocument(JSON.parse(serializeDocument(doc())))
      expect(file.doc.nodes.cloud.accountId).toBe('0042 7')
      expect(file.warnings).toEqual([])
    })

    it('takes the id off for a text that says nothing, and the zone keeps no property of it; the word "None" is an id as any other', () => {
      for (const off of ['', '   ', '\n']) {
        setNodeAccountId(['home', 'cloud'], 'team-a')
        const steps = pastLength()
        setNodeAccountId(['home', 'cloud'], off)
        expect(Object.keys(doc().nodes.home)).not.toContain('accountId')
        expect(Object.keys(doc().nodes.cloud)).not.toContain('accountId')
        expect(pastLength()).toBe(steps + 1)
        undo()
        expect(accountIds()).toEqual({ home: 'team-a', cloud: 'team-a' })
      }
      setNodeAccountId(['home'], NO_ACCOUNT_ID)
      expect(doc().nodes.home.accountId).toBe(NO_ACCOUNT_ID)
    })

    it('files no undo step where no zone changes: the same id again, or none for zones that have none', () => {
      setNodeAccountId(['home'], 'team-a')
      const steps = pastLength()
      setNodeAccountId(['home'], 'team-a')
      setNodeAccountId(['home'], ' team-a ')
      setNodeAccountId(['cloud'], '')
      setNodeAccountId([], 'team-b')
      expect(pastLength()).toBe(steps)
      // The one zone that does not say it yet is the step; the capitals of an id are a change.
      setNodeAccountId(['home', 'cloud'], 'team-a')
      setNodeAccountId(['home'], 'Team-a')
      expect(accountIds()).toEqual({ home: 'Team-a', cloud: 'team-a' })
      expect(pastLength()).toBe(steps + 2)
    })

    it('writes an id as long as an account id can be, and no longer text', () => {
      const longest = 'x'.repeat(ACCOUNT_ID_MAX_LENGTH)
      setNodeAccountId(['cloud'], longest)
      expect(doc().nodes.cloud.accountId).toBe(longest)
      const steps = pastLength()
      setNodeAccountId(['cloud'], `${longest}x`)
      expect(doc().nodes.cloud.accountId).toBe(longest)
      expect(pastLength()).toBe(steps)
    })

    it('writes no id on a shape that is no account zone, nor by a name that every table inherits', () => {
      const steps = pastLength()
      setNodeAccountId(['a', 'c', '__proto__', 'constructor'], 'team-a')
      expect([doc().nodes.a.accountId, doc().nodes.c.accountId]).toEqual([undefined, undefined])
      expect(Object.prototype).not.toHaveProperty('accountId')
      expect(pastLength()).toBe(steps)
      setNodeAccountId(['a', 'home'], 'team-a')
      expect([doc().nodes.a.accountId, doc().nodes.home.accountId]).toEqual([undefined, 'team-a'])
      expect(pastLength()).toBe(steps + 1)
    })

    it('writes the id on the zone itself with a later phase in hand: it is one in every phase', () => {
      useDoc.getState().setDocument(bentFixture())
      onTestFinished(() => showPhase(null))
      zone('home', PLAIN, 0)
      showPhase(PILOT)
      setNodeAccountId(['home'], 'team-a')
      expect(doc().nodes.home.accountId).toBe('team-a')
      expect(JSON.stringify(doc()).split('"team-a"')).toHaveLength(2)
      showPhase(TODAY)
      expect(doc().nodes.home.accountId).toBe('team-a')
    })
  })

  it('says how to get to shapes that were moved to a layer that is not revealed yet', () => {
    // "Reveal" is on and the camera looks down from far above: only the top layer is on the stage.
    stepDive(doc(), { y: 20_000, forwardY: -1 }, { dive: false, reveal: true }, 10)
    try {
      const lower = doc().layers[0]
      expect(unrevealedLayerIds()).toEqual([lower.id])
      moveToLayer(['c'], lower.id)
      expect(doc().nodes.c.layerId).toBe(lower.id)
      expect(useUI.getState().toasts.at(-1)?.message).toBe(
        `Moved 1 shape to “${lower.name}”. That layer is not on the stage yet: it appears as you zoom in.`,
      )
    } finally {
      resetDive()
    }
  })
})

describe('connector edits', () => {
  it('reverses direction, each connector on the line it was drawn along', () => {
    const drawn = (id: string) => getRoutes(doc()).get(id)!.points.map(({ x, y, z }) => [x, y, z].map((n) => Math.round(n * 10) / 10))
    const stood = { ab: drawn('ab'), bc: drawn('bc') }
    reverseEdges(['ab', 'bc'])
    expect(doc().edges.ab.source.nodeId).toBe('b')
    expect(doc().edges.ab.target.nodeId).toBe('a')
    expect(drawn('ab')).toEqual(stood.ab.toReversed())
    expect(drawn('bc')).toEqual(stood.bc.toReversed())
    expect(doc().edges.bc.source).toEqual({ nodeId: 'c', side: 'n' })
    expect(doc().edges.bc.target).toEqual({ nodeId: 'b', side: 'e' })
    expect(pastLength()).toBe(1)
    undo()
    expect(doc().edges.ab.source.nodeId).toBe('a')
    expect(doc().edges.ab.waypoints).toEqual([{ x: 100, z: 0 }, { x: 200, z: 40 }])
  })

  it('clears bends', () => {
    clearBends(['ab', 'bc'])
    expect(doc().edges.ab.waypoints).toBeUndefined()
    undo()
    expect(doc().edges.ab.waypoints).toHaveLength(2)
  })

  it('clears the bends that are seen: a connector that the phase shown draws without its bend points keeps them', () => {
    useDoc.getState().setDocument(bentFixture([BESIDE]))
    onTestFinished(() => showPhase(null))
    showPhase(PILOT)
    clearBends([BENT, BESIDE])
    expect(doc().edges[BESIDE].waypoints).toBeUndefined()
    expect(doc().edges[BENT].waypoints).toEqual(BENDS)
    showPhase(TODAY)
    clearBends([BENT])
    expect(doc().edges[BENT].waypoints).toBeUndefined()
  })

  it('gives connectors another kind of line in one undo step, and files nothing where nothing changes', () => {
    const before = doc()
    setEdgeRouting(['ab', 'bc'], 'curved')
    expect([doc().edges.ab.routing, doc().edges.bc.routing]).toEqual(['curved', 'curved'])
    // The bend points stay through a change of kind.
    expect(doc().edges.ab.waypoints).toEqual(before.edges.ab.waypoints)
    expect(pastLength()).toBe(1)
    setEdgeRouting(['ab', 'bc'], 'curved')
    setEdgeRouting([], 'straight')
    setEdgeRouting(['gone'], 'straight')
    expect(pastLength()).toBe(1)
    undo()
    expect(doc()).toBe(before)
  })

  it('gives back the bend points that would make a right-angled line loop, and no others', () => {
    // A straight connector pulled once near its end; another whose two corners make a clean detour.
    patchEdges(['ab'], { routing: 'straight', waypoints: [{ x: 200, z: 44 }] })
    patchEdges(['bc'], { routing: 'curved', waypoints: [{ x: 450, z: -160 }, { x: 600, z: -160 }] })
    const before = doc()
    const steps = pastLength()
    setEdgeRouting(['ab', 'bc'], 'orthogonal')
    expect([doc().edges.ab.routing, doc().edges.bc.routing]).toEqual(['orthogonal', 'orthogonal'])
    const looped = (id: 'ab' | 'bc') =>
      loopsOf({ ...before, edges: { ...before.edges, [id]: { ...before.edges[id], routing: 'orthogonal' as const } } }, id)
    // What would have looped is given back; what would not keeps every bend point.
    expect(looped('ab')).toBeGreaterThan(0)
    expect(doc().edges.ab.waypoints).toBeUndefined()
    expect(looped('bc')).toBe(0)
    expect(doc().edges.bc.waypoints).toEqual(before.edges.bc.waypoints)
    expect([loopsOf(doc(), 'ab'), loopsOf(doc(), 'bc')]).toEqual([0, 0])
    expect(pastLength()).toBe(steps + 1)
    undo()
    expect(doc()).toBe(before)
    // Straight and curved lines keep theirs whatever they are.
    setEdgeRouting(['ab'], 'curved')
    expect(doc().edges.ab.waypoints).toEqual(before.edges.ab.waypoints)
  })

  it('gives back a bend point that stands where the far end turns anyway: no spur hangs off the right-angled line', () => {
    // "Dev workflow", Decision model to On call person, made straight and pulled once, one stub before its far end:
    // the right-angled line through that bend point runs out to it and back 0.06 units beside itself.
    useDoc.getState().setDocument(loadSample('dev-workflow') as ArchDocument)
    const id = 'e_decide_on_call_to_on_call_person'
    patchEdges([id], { routing: 'straight', waypoints: [{ x: -760, z: -280 }] })
    const before = doc()
    const steps = pastLength()
    const through = { ...before, edges: { ...before.edges, [id]: { ...before.edges[id], routing: 'orthogonal' as const } } }
    expect(turnsBack(getRoutes(through).get(id)!.points)).toHaveLength(1)
    // The picker's and the panel's writer.
    setEdgeRouting([id], 'orthogonal')
    expect(doc().edges[id].routing).toBe('orthogonal')
    expect(doc().edges[id].waypoints).toBeUndefined()
    expect(turnsBack(getRoutes(doc()).get(id)!.points)).toEqual([])
    expect(pastLength()).toBe(steps + 1)
    undo()
    expect(doc()).toBe(before)
    // The same pull one grid step nearer the start makes a hairpin 20 units across: given back as before.
    patchEdges([id], { waypoints: [{ x: -780, z: -280 }] })
    setEdgeRouting([id], 'orthogonal')
    expect(doc().edges[id].waypoints).toBeUndefined()
    expect(turnsBack(getRoutes(doc()).get(id)!.points)).toEqual([])
  })

  it('patches style, flow and attach sides without touching the rest', () => {
    patchEdges(['ab', 'bc'], { style: { dash: 'dotted' }, flow: { enabled: false }, source: { side: 'up' } })
    expect(doc().edges.ab.style.dash).toBe('dotted')
    expect(doc().edges.ab.style.arrowEnd).toBe('arrow')
    expect(doc().edges.bc.flow).toEqual({ enabled: false })
    expect(doc().edges.bc.source).toEqual({ nodeId: 'b', side: 'up' })
  })
})

describe('where a connector attaches', () => {
  it('attaches an end to a side, in the middle of it', () => {
    setEndSide(['ab'], 'source', 'n')
    expect(doc().edges.ab.source).toEqual({ nodeId: 'a', side: 'n' })
    expect(doc().edges.ab.target).toEqual({ nodeId: 'b', side: 'auto' })
    expect(pastLength()).toBe(1)
    // Choosing the side it already has, with no position to clear, is not an edit.
    setEndSide(['ab'], 'source', 'n')
    expect(pastLength()).toBe(1)
  })

  it('moves an end along its side, between the two ends of it', () => {
    setEndSide(['ab'], 'target', 'w')
    setEndPosition(['ab'], 'target', 0.4)
    expect(doc().edges.ab.target).toEqual({ nodeId: 'b', side: 'w', offset: 0.4 })
    setEndPosition(['ab'], 'target', 7)
    expect(doc().edges.ab.target.offset).toBe(1)
    setEndPosition(['ab'], 'target', -7)
    expect(doc().edges.ab.target.offset).toBe(-1)
    setEndPosition(['ab'], 'target', Number.NaN)
    expect(doc().edges.ab.target.offset).toBe(-1)
    // The middle is a position like any other: the end is pinned there.
    setEndPosition(['ab'], 'target', 0)
    expect(doc().edges.ab.target).toEqual({ nodeId: 'b', side: 'w', offset: 0 })
  })

  it('keeps no position on an automatic end or on a face', () => {
    setEndPosition(['ab'], 'source', 0.5)
    expect(doc().edges.ab.source).toEqual({ nodeId: 'a', side: 'auto' })
    setEndSide(['ab'], 'source', 'up')
    setEndPosition(['ab'], 'source', 0.5)
    expect(doc().edges.ab.source).toEqual({ nodeId: 'a', side: 'up' })
  })

  it('starts in the middle of a newly chosen side, and "Automatic" clears the position', () => {
    setEndSide(['bc'], 'source', 'e')
    setEndPosition(['bc'], 'source', -0.6)
    setEndSide(['bc'], 'source', 's')
    expect(doc().edges.bc.source).toEqual({ nodeId: 'b', side: 's' })
    setEndPosition(['bc'], 'source', 0.25)
    setEndSide(['bc'], 'source', 'auto')
    expect(doc().edges.bc.source).toEqual({ nodeId: 'b', side: 'auto' })
  })

  it('gives a side to the same end of several connectors at once, as one undo step', () => {
    setEndSide(['ab', 'bc'], 'target', 'n')
    expect(doc().edges.ab.target.side).toBe('n')
    expect(doc().edges.bc.target.side).toBe('n')
    expect(pastLength()).toBe(1)
    undo()
    expect(doc().edges.ab.target.side).toBe('auto')
  })

  it('makes one undo step of a whole slider drag', () => {
    setEndSide(['ab'], 'source', 'n')
    const before = pastLength()
    beginGesture()
    for (const offset of [0.05, 0.1, 0.15, 0.2]) setEndPosition(['ab'], 'source', offset)
    endGesture()
    expect(doc().edges.ab.source.offset).toBe(0.2)
    expect(pastLength()).toBe(before + 1)
    undo()
    expect(doc().edges.ab.source).toEqual({ nodeId: 'a', side: 'n' })
  })

  it('attaches both ends automatically again, in one undo step, and only where there is something to reset', () => {
    expect(hasPlacedEnds(doc().edges.ab)).toBe(false)
    expect(hasPlacedEnds(doc().edges.bc)).toBe(true)
    setEndPosition(['bc'], 'source', 0.5)
    const before = pastLength()
    attachEndsAutomatically(['ab', 'bc'])
    expect(doc().edges.bc.source).toEqual({ nodeId: 'b', side: 'auto' })
    expect(doc().edges.bc.target).toEqual({ nodeId: 'c', side: 'auto' })
    expect(pastLength()).toBe(before + 1)
    attachEndsAutomatically(['ab', 'bc'])
    expect(pastLength()).toBe(before + 1)
    undo()
    expect(doc().edges.bc.source).toEqual({ nodeId: 'b', side: 'e', offset: 0.5 })
    expect(doc().edges.bc.target).toEqual({ nodeId: 'c', side: 'n' })
  })

  it('runs the command for it when there is one', () => {
    useUI.getState().select({ nodeIds: [], edgeIds: ['bc'] })
    quick.endsAuto()
    expect(doc().edges.bc.source.side).toBe('auto')
    const ran = vi.fn()
    registerCommands([{ id: 'edge.endsAuto', title: 'Attach ends automatically', group: 'Style', run: ran }])
    quick.endsAuto()
    expect(ran).toHaveBeenCalledTimes(1)
  })
})

describe('ways of watching the data flow', () => {
  it('sets the speed and the counters without filing an undo step', () => {
    patchNodes(['a'], { label: 'Edited' })
    const before = pastLength()
    setFlowSpeed(4)
    setShowCounters(true)
    expect(doc().settings.sim.speed).toBe(4)
    expect(doc().settings.sim.showCounters).toBe(true)
    expect(pastLength()).toBe(before)
    setFlowSpeed(0)
    setFlowSpeed(Number.NaN)
    expect(doc().settings.sim.speed).toBe(4)
    // Undo takes back the last drawing edit, not the speed.
    undo()
    expect(doc().nodes.a.label).toBe('A')
  })
})

describe('toolbar actions', () => {
  const select = (nodeIds: string[], edgeIds: string[] = []) => useUI.getState().select({ nodeIds, edgeIds })

  it('steps text size along the ladder', () => {
    expect(stepFontSize(15, 1)).toBe(16)
    expect(stepFontSize(16, 1)).toBe(18)
    expect(stepFontSize(17, -1)).toBe(16)
    expect(stepFontSize(8, -1)).toBe(8)
    expect(stepFontSize(128, 1)).toBe(128)
    expect(stepFontSize(150, 1)).toBe(150)
    select(['a', 'b'])
    patchNodes(['b'], { style: { fontSize: 24 } })
    quick.fontLarger()
    expect(doc().nodes.a.style.fontSize).toBe(16)
    expect(doc().nodes.b.style.fontSize).toBe(28)
    quick.fontSmaller()
    quick.fontSmaller()
    expect(doc().nodes.a.style.fontSize).toBe(14)
  })

  it('turns bold on for everything unless everything is already bold', () => {
    select(['a', 'b'])
    quick.bold()
    expect(doc().nodes.a.style.bold && doc().nodes.b.style.bold).toBe(true)
    quick.bold()
    expect(doc().nodes.a.style.bold || doc().nodes.b.style.bold).toBe(false)
    quick.italic()
    expect(doc().nodes.a.style.italic && doc().nodes.b.style.italic).toBe(true)
  })

  it('fills the selected shapes', () => {
    select(['a', 'c'])
    quick.fill('red', '#ff6b63')
    expect(doc().nodes.a.style.fill).toBe('#ff6b63')
    expect(doc().nodes.c.style.fill).toBe('#ff6b63')
    expect(doc().nodes.b.style.fill).toBe('#ffffff')
  })

  it('duplicates two shapes with the loop between them', () => {
    useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    select(['a', 'b'])
    quick.duplicate()
    expect(homeLoopsOf(doc()).map(({ home, end }) => [home, end])).toEqual([['a', 'b'], useUI.getState().selection.nodeIds])
  })

  it('duplicates shapes with the connectors between them and selects the copies', () => {
    select(['a', 'b'])
    quick.duplicate()
    const { nodeIds, edgeIds } = useUI.getState().selection
    expect(nodeIds).toHaveLength(2)
    expect(edgeIds).toHaveLength(1)
    expect(nodeIds.every((id) => !['a', 'b'].includes(id))).toBe(true)
    const copy = doc().nodes[nodeIds[0]]
    expect(copy.position).toEqual({ x: 0, z: -160 })
    expect(Object.keys(doc().nodes)).toHaveLength(8)
    expect(pastLength()).toBe(1)
  })

  it('deletes the selection but keeps locked shapes', () => {
    setLocked(['a'], true)
    select(['a', 'b'], ['bc'])
    quick.remove()
    expect(doc().nodes.a).toBeDefined()
    expect(doc().nodes.b).toBeUndefined()
    expect(doc().edges.bc).toBeUndefined()
    // ab went with b
    expect(doc().edges.ab).toBeUndefined()
  })

  it('locks everything unless everything is already locked', () => {
    setLocked(['a'], true)
    select(['a', 'b'])
    quick.lock()
    expect(doc().nodes.a.locked && doc().nodes.b.locked).toBe(true)
    quick.lock()
    expect(doc().nodes.a.locked || doc().nodes.b.locked).toBe(false)
  })

  it('reverses the selected connectors', () => {
    select([], ['ab', 'bc'])
    quick.reverse()
    expect(doc().edges.ab.source.nodeId).toBe('b')
  })

  it('removes the bend points of the selected connectors and opens the text of the one selected connector', () => {
    select([], ['ab', 'bc'])
    quick.clearBends()
    expect(doc().edges.ab.waypoints).toBeUndefined()
    expect(pastLength()).toBe(1)
    // Typing needs one connector: with two nothing opens.
    quick.editText()
    expect(useUI.getState().editing).toBeNull()
    select([], ['bc'])
    quick.editText()
    expect(useUI.getState().editing).toEqual({ type: 'edge', id: 'bc' })
    useUI.getState().setEditing(null)
    // A shape selected with it: the bar for both offers no text, and the action does nothing.
    select(['a'], ['bc'])
    quick.editText()
    expect(useUI.getState().editing).toBeNull()
  })

  it('aligns the selection, skipping locked shapes', () => {
    setLocked(['c'], true)
    select(['a', 'b', 'c'])
    quick.arrange('alignTop')
    // top edge of the selection is c's (−40 − 55 = −95); c is locked and already there
    expect(doc().nodes.a.position.z).toBe(-95 + 40)
    expect(doc().nodes.b.position.z).toBe(-95 + 40)
    expect(doc().nodes.c.position.z).toBe(-40)
    expect(canArrange('alignLeft', 1)).toBe(false)
    expect(canArrange('alignLeft', 2)).toBe(true)
    expect(canArrange('distributeX', 2)).toBe(false)
    expect(canArrange('distributeX', 3)).toBe(true)
  })

  it('draws the diagram in another shape theme and back with one undo', () => {
    useDoc.getState().addNode({ id: 'tests', layerId: doc().layers[0].id, concept: 'unit-tests' })
    expect(doc().nodes.tests.kind).toBe('roundedBox')
    quick.shapeTheme('edits-test')
    expect(doc().settings.shapeTheme).toBe('edits-test')
    expect(doc().nodes.tests).toMatchObject({ kind: 'art', art: 'edits-test/unit-tests' })
    // "b" is a plain rounded box, not a concept: a theme has nothing to say about it.
    expect(doc().nodes.b.kind).toBe('roundedBox')
    expect(pastLength()).toBe(2)
    undo()
    expect(doc().settings.shapeTheme).toBe('classic')
    expect(doc().nodes.tests.kind).toBe('roundedBox')
    expect('art' in doc().nodes.tests).toBe(false)
  })

  it('prefers a registered command over the fallback', () => {
    const ran = vi.fn()
    const fallback = vi.fn()
    registerCommands([{ id: 'test.inspector.probe', title: 'Probe', group: 'Edit', run: ran }])
    runOr('test.inspector.probe', fallback)
    expect(ran).toHaveBeenCalledTimes(1)
    expect(fallback).not.toHaveBeenCalled()
    runOr('test.inspector.missing', fallback)
    expect(fallback).toHaveBeenCalledTimes(1)
    // A registered but disabled command declines; the fallback must not sneak the edit in behind its back.
    registerCommands([{ id: 'test.inspector.off', title: 'Off', group: 'Edit', run: ran, enabled: () => false }])
    runOr('test.inspector.off', fallback)
    expect(ran).toHaveBeenCalledTimes(1)
    expect(fallback).toHaveBeenCalledTimes(1)
  })
})

describe('saved views', () => {
  const flat: CameraPose = { position: [10, 800, 20], target: [10, 0, 20], projection: 'orthographic', zoom: 1.5 }
  const iso: CameraPose = { position: [500, 600, 800], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

  let pose: CameraPose
  const setPose = vi.fn(async (next: CameraPose) => {
    pose = next
  })

  beforeEach(() => {
    pose = iso
    setPose.mockClear()
    bridge.camera = { getPose: () => pose, setPose } as unknown as CameraApi
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0))
  })

  afterEach(() => {
    bridge.camera = null
    vi.unstubAllGlobals()
  })

  it('tells a 2D camera from a 3D one', () => {
    expect(poseViewMode(flat)).toBe('2d')
    expect(poseViewMode(iso)).toBe('3d')
    // Looking straight down with perspective is the 3D top view, not the 2D view.
    expect(poseViewMode({ ...flat, projection: 'perspective' })).toBe('3d')
    // Orthographic but tilted is 3D too.
    expect(poseViewMode({ ...flat, position: [10, 800, 300] })).toBe('3d')
    // From underneath is not the 2D view.
    expect(poseViewMode({ ...flat, position: [10, -800, 20] })).toBe('3d')
  })

  it('names new views with the lowest free number', () => {
    expect(nextViewName([])).toBe('View 1')
    expect(nextViewName([{ id: '1', name: 'View 1', pose: iso }])).toBe('View 2')
    expect(nextViewName([{ id: '1', name: 'Overview', pose: iso }, { id: '2', name: 'view 3', pose: iso }])).toBe('View 4')
  })

  it('saves the current camera as an undoable step', () => {
    const id = saveCurrentView()
    expect(id).toBeTruthy()
    expect(doc().views).toEqual([{ id, name: 'View 1', pose: iso }])
    undo()
    expect(doc().views).toEqual([])
  })

  it('reports that it cannot save before the scene is ready', () => {
    bridge.camera = null
    expect(saveCurrentView()).toBeNull()
    expect(doc().views).toEqual([])
  })

  it('goes to a view, switching to the view mode it was saved in', async () => {
    useUI.setState({ viewMode: '2d', projection: 'orthographic' })
    expect(await goToView({ id: 'v', name: 'Iso', pose: iso })).toBe(true)
    expect(useUI.getState().viewMode).toBe('3d')
    expect(setPose).toHaveBeenCalledWith(iso, { animate: true })

    expect(await goToView({ id: 'v2', name: 'Flat', pose: flat })).toBe(true)
    expect(useUI.getState().viewMode).toBe('2d')
    expect(setPose).toHaveBeenLastCalledWith(flat, { animate: true })
    // The projection of the 3D view is the camera's to change, as part of the move.
    expect(useUI.getState().projection).toBe('orthographic')
  })

  it('does nothing before the scene is ready', async () => {
    bridge.camera = null
    expect(await goToView({ id: 'v', name: 'Iso', pose: iso })).toBe(false)
    expect(useUI.getState().viewMode).toBe('2d')
  })
})
