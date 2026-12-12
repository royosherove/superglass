import { CLASSIC_THEME } from '../../art'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, CameraPose } from '../../model/types'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { useDiagramTransition } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { endBurst } from '../burst'
import { clearClipboard } from '../clipboard'
import { CLEARANCE } from '../connected'
import { clearRecentCommands } from '../palette/recent'
import { IS_MAC } from '../registry'
import { clearHeldStyle } from '../styleOps'

/**
 * Shared fixtures for the command tests: a small document on three layers, a recording stand-in for the
 * camera, and helpers to press keys the way a keyboard would.
 */

/**
 * Three layers (base, mid, top). On base: a row of three boxes a → b → c and a zone around the first two;
 * on mid: one shape directly above `a`.
 *
 *   base   [a: Client] ──▶ [b: Route ◇] ──▶ [c: Store ⛁]        (x = 0, 240, 480; z = 0)
 *   mid    [m: Cache]                                            (x = 0, z = 0)
 *
 * It is drawn in the classic shape theme, so that shapes added from the concept library are their basic shapes
 * whichever themes the app has; tests about themes switch to the one they are about.
 */
export function sampleDocument(): ArchDocument {
  const doc = createDocument('Test diagram')
  doc.settings.shapeTheme = CLASSIC_THEME
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  const nodes = [
    createNode({ id: 'a', layerId: 'base', x: 0, z: 0, label: 'Client', style: { fill: '#45b6ff' } }),
    createNode({ id: 'b', layerId: 'base', kind: 'diamond', x: 240, z: 0, label: 'Route' }),
    createNode({ id: 'c', layerId: 'base', kind: 'cylinder', x: 480, z: 0, label: 'Store' }),
    createNode({ id: 'm', layerId: 'mid', x: 0, z: 0, label: 'Cache' }),
  ]
  for (const node of nodes) doc.nodes[node.id] = node
  for (const edge of [
    createEdge({ id: 'ab', source: 'a', target: 'b', style: { dash: 'dashed', color: '#2f5fd0' }, routing: 'curved' }),
    createEdge({ id: 'bc', source: 'b', target: 'c' }),
  ]) {
    doc.edges[edge.id] = edge
  }
  return doc
}

export interface FakeCamera extends CameraApi {
  calls: Array<[name: string, ...args: unknown[]]>
}

/** A camera that only writes down what it was asked to do. */
export function fakeCamera(): FakeCamera {
  const calls: FakeCamera['calls'] = []
  const pose: CameraPose = { position: [100, 200, 300], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
  const note =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args])
    }
  return {
    calls,
    setView: note('setView'),
    fit: note('fit'),
    zoomBy: note('zoomBy'),
    zoomTo: note('zoomTo'),
    panBy: note('panBy'),
    orbitBy: note('orbitBy'),
    getPose: () => pose,
    setPose: async (...args: unknown[]) => {
      calls.push(['setPose', ...args])
    },
    setInputEnabled: note('setInputEnabled'),
    getZoomPercent: () => 50,
  }
}

let stopSync: (() => void) | null = null

/**
 * Puts the stores back to a known state: the sample document, base as the active layer, nothing selected,
 * the Select tool, the 2D view, no layer in focus or ghosted, lower layers not held back, no dialog, the AI
 * factory interface in its Build view with the Design tab showing (as the app opens), and a fresh fake camera on
 * the bridge (returned).
 */
export function resetApp(doc: ArchDocument = sampleDocument()): FakeCamera {
  stopSync?.()
  endBurst()
  clearClipboard()
  clearHeldStyle()
  clearRecentCommands()
  useDoc.getState().setDocument(doc)
  useUI.setState({
    tool: 'select',
    placing: null,
    selection: { nodeIds: [], edgeIds: [] },
    pickedHomeLoopId: null,
    hoveredNodeId: null,
    hoveredEdgeId: null,
    activeLayerId: doc.layers[0].id,
    soloRestore: null,
    viewMode: '2d',
    projection: 'perspective',
    focusLayerIds: [],
    dive: true,
    reveal: false,
    ghostLayerIds: [],
    diagramTransition: null,
    gizmo: true,
    editing: null,
    renamingLayerId: null,
    renamingDocument: false,
    gesture: null,
    theme: 'dark',
    showUI: true,
    panels: { layers: true, inspector: true },
    dialog: null,
    exporting: false,
    toasts: [],
    appMode: 'factory',
    factoryView: 'build',
    scenarioId: null,
    sidePanel: 'design',
    // As the app starts: each view on its own lens, nothing presented.
    lens: { build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' },
    presenting: false,
  })
  stopSync = startStoreSync()
  const camera = fakeCamera()
  bridge.camera = camera
  bridge.store = null
  bridge.pointer.overStage = false
  return camera
}

/** A name of 300 letters, and what a message of the page that says one name makes of it: its first thirty-nine letters and the ellipsis. */
export const LONG_NAME = `${'L'.repeat(150)} ${'M'.repeat(149)}`
export const LONG_NAME_CUT = `${'L'.repeat(39)}…`

export const doc = () => useDoc.getState().doc
export const ui = () => useUI.getState()
export const node = (id: string) => useDoc.getState().doc.nodes[id]
export const edge = (id: string) => useDoc.getState().doc.edges[id]
/** The connectors that lead from one shape to another, in the order they were made: none, one, or a second by mistake. */
export const connectorsFrom = (source: string, target: string) =>
  Object.values(useDoc.getState().doc.edges).filter((e) => e.source.nodeId === source && e.target.nodeId === target)
export const position = (id: string) => useDoc.getState().doc.nodes[id]?.position
export const toasts = () => useUI.getState().toasts.map((t) => t.message)

/**
 * Packs the drawing round a shape: copies of it with no name stand round it on a grid, `rings` deep, as near to
 * it and to each other as two shapes may stand (`CLEARANCE`). One ring takes every side and every corner of it.
 */
export function packRound(id: string, rings: number): void {
  const { kind, layerId, position: middle, size } = node(id)
  const steps = Array.from({ length: 2 * rings + 1 }, (_, at) => at - rings)
  useDoc.getState().apply((draft) => {
    for (const column of steps) {
      for (const row of steps) {
        if (column === 0 && row === 0) continue
        const beside = createNode({ id: `ring${column}${row}`, layerId, kind, x: middle.x + column * (size.width + CLEARANCE), z: middle.z + row * (size.depth + CLEARANCE), label: '' })
        draft.nodes[beside.id] = { ...beside, size: { ...beside.size, width: size.width, depth: size.depth } }
      }
    }
  })
}

export function select(nodeIds: string[], edgeIds: string[] = []): void {
  useUI.getState().select({ nodeIds, edgeIds })
}

/**
 * Selects a shape the way the stage does when it closes the diagram inside it: with nothing selected, as the
 * last thing of the swap, before the stage is steady again (`closeTo` in scene/diagramTransition.ts).
 */
export function stageSelects(nodeId: string): void {
  useUI.getState().clearSelection()
  useDiagramTransition.setState({ steady: false })
  useUI.getState().select({ nodeIds: [nodeId] })
  useDiagramTransition.setState({ steady: true })
}

const KEY_CODES: Record<string, string> = {
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '/': 'Slash',
  ',': 'Comma',
  '.': 'Period',
  '-': 'Minus',
  '=': 'Equal',
  '`': 'Backquote',
  '\\': 'Backslash',
}

/**
 * Dispatches the keydown a real keyboard would send for a registry chord ('Shift+Mod+Z', 'ArrowLeft', 'R').
 * @returns the event, so a test can see whether it was swallowed (`defaultPrevented`)
 */
export function press(chord: string, target: EventTarget = document.body, init: KeyboardEventInit = {}): KeyboardEvent {
  const parts = chord.split('+')
  const key = parts.pop() ?? ''
  const mods = new Set(parts)
  const code = /^[A-Za-z]$/.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : (KEY_CODES[key] ?? key)
  const event = new KeyboardEvent('keydown', {
    key: key.length === 1 ? key.toLowerCase() : key,
    code,
    shiftKey: mods.has('Shift'),
    altKey: mods.has('Alt'),
    metaKey: mods.has('Mod') && IS_MAC,
    ctrlKey: (mods.has('Mod') && !IS_MAC) || mods.has('Ctrl'),
    bubbles: true,
    cancelable: true,
    ...init,
  })
  target.dispatchEvent(event)
  return event
}
