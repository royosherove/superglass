// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Object3D, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** How often the weight of the names of a drawing was asked. */
const asked = vi.hoisted(() => ({ weights: 0 }))
vi.mock('@react-three/drei', async () => ({ ...(await import('../nodes/ringLooks.testkit')).drei }))
vi.mock('../../freehand/on', async (original) => {
  const real = await original<typeof import('../../freehand/on')>()
  return { ...real, freehandNames: (...call: Parameters<typeof real.freehandNames>) => (asked.weights++, real.freehandNames(...call)) }
})

import { FREEHAND_NAMES, freehandNames, freehandSet } from '../../freehand/on'
import { settledInto } from '../../geometry/testing/sankeys'
import { createNode } from '../../model/defaults'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { smallName } from '../names'
import { bundledAdvance } from '../nodes/fontMetrics'
import { PEN_TEXT } from '../nodes/penText'
import { penWords } from '../../freehand/penWords'
import { barWords } from './labelPlace'
import { SankeyView } from './SankeyView'

/**
 * The words beside the bars of a Sankey under the set by hand: the real painters on a stage with no graphics
 * card behind it, the text renderer apart, which a stand-in takes the place of.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const BY_HAND = freehandSet() as string
const HEBREW = String.fromCharCode(1488)

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

const wordsOf = (bar: ID): Object3D => store.getState().scene.getObjectByName(`sankey-words-of:${bar}`)!
const strokesOf = (bar: ID): Object3D[] => wordsOf(bar).getObjectsByProperty('name', PEN_TEXT)

/** The budget as it lies, under a set, its bars named otherwise where `names` says so. */
function budgetUnder(set: string, names: Readonly<Record<ID, string>> = {}): ArchDocument {
  const doc = settledInto(budget())
  doc.settings = { ...doc.settings, shapeTheme: set }
  for (const [id, label] of Object.entries(names)) doc.nodes[id] = { ...doc.nodes[id], label }
  return doc
}

async function open(doc: ArchDocument): Promise<void> {
  await act(async () => useDoc.getState().setDocument(doc))
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('words')
  useUI.setState({ viewMode: '2d', focusLayerIds: [], names: true })
  asked.weights = 0
  root = createRoot(document.createElement('canvas'))
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true })
  act(() => {
    store = root.render(<SankeyView />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the words beside the bars of a Sankey by the pen', () => {
  it('under the set by hand every line of every bar is strokes of the pen, where the line stood', async () => {
    const doc = budgetUnder(BY_HAND)
    await open(doc)
    const bars = barWords(doc, 'sk1')
    expect(bars.map((bar) => strokesOf(bar.id).length)).toEqual(bars.map((bar) => bar.lines.length))
    for (const bar of bars) {
      const places = strokesOf(bar.id).map((strokes) => strokes.getWorldPosition(new THREE.Vector3()))
      expect(places.map(({ x, z }) => [x, z])).toEqual(bar.lines.map((line) => [line.x, line.z]))
    }
  })

  it('under another set none is, and what the names weigh is not asked', async () => {
    const doc = budgetUnder('default')
    await open(doc)
    expect(barWords(doc, 'sk1').flatMap((bar) => strokesOf(bar.id))).toEqual([])
    expect(asked.weights).toBe(0)
    expect(smallName('Rent')?.besideByPen).toBe(false)
  })

  it('a bar whose name the pen does not write keeps its amount in the usual letters too, and the others are by the pen', async () => {
    const doc = budgetUnder(BY_HAND, { Budget: `Budget ${HEBREW}` })
    await open(doc)
    expect(barWords(doc, 'sk1').find((bar) => bar.id === 'Budget')?.lines).toHaveLength(2)
    expect(strokesOf('Budget')).toEqual([])
    expect(strokesOf('Rent').length).toBeGreaterThan(0)
  })

  it('are all in the usual letters once the names of the drawing weigh too much with the amounts, which no name weighs alone', async () => {
    const doc = budgetUnder(BY_HAND)
    const shapesAlone = (): number => freehandNames({ nodes: { ...doc.nodes }, edges: doc.edges })
    const beside = freehandNames({ ...doc, nodes: { ...doc.nodes } }) - shapesAlone()
    expect(beside).toBeGreaterThan(0)
    // Shapes named by dots: with them the names alone weigh the most that they may, or leave just the room that the amounts take.
    const filled = (most: number): ArchDocument => {
      const nodes = { ...doc.nodes }
      const dots = '.'.repeat(100)
      const each = freehandNames({ nodes: { dots: createNode({ id: 'dots', layerId: doc.layers[0].id, x: 0, z: 0, label: dots }) }, edges: {} })
      for (let room = most - shapesAlone(), k = 0; room > 0; k++) {
        const label = dots.slice(0, Math.min(100, Math.floor((room * 100) / each)))
        if (label === '') break
        nodes[`dots-${k}`] = createNode({ id: `dots-${k}`, layerId: doc.layers[0].id, x: 0, z: 9000, label })
        room -= (label.length * each) / 100
      }
      return { ...doc, nodes }
    }
    await open(filled(FREEHAND_NAMES))
    expect(freehandNames({ nodes: { ...useDoc.getState().doc.nodes }, edges: doc.edges })).toBeLessThanOrEqual(FREEHAND_NAMES)
    expect(barWords(doc, 'sk1').flatMap((bar) => strokesOf(bar.id))).toEqual([])
    await open(filled(FREEHAND_NAMES - beside))
    expect(strokesOf('Rent').length).toBeGreaterThan(0)
  })

  it('tell the larger copy of the name of each bar whether they are by the pen', async () => {
    await open(budgetUnder(BY_HAND, { Budget: `Budget ${HEBREW}` }))
    expect([smallName('Budget')?.besideByPen, smallName('Rent')?.besideByPen]).toEqual([false, true])
  })

  it('stand in the room of their usual letters: no line by the pen is wider than the line is placed', () => {
    const names = { Salary: `Caf${String.fromCharCode(233)} AVATAR To Yo`, Rent: 'A name that goes on for much longer than the room beside a bar', Fun: '"Wi-Fi" @ 5 & 6' }
    const doc = budgetUnder(BY_HAND, names)
    doc.sankeys = { sk1: { ...doc.sankeys!.sk1, unit: 'kWh' } }
    const lines = barWords(doc, 'sk1').flatMap((bar) => bar.lines)
    expect(lines.length).toBeGreaterThan(8)
    for (const { text, bold, width } of lines) {
      const laid = penWords([text], 14, bold ? 'bold' : 'regular', 'bar|name', bundledAdvance)
      expect(laid?.[0].width).toBeCloseTo(width, 9)
    }
  })
})
