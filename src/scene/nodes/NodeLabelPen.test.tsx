// @vitest-environment jsdom
import { act, createElement } from 'react'
import type { Mesh, MeshBasicMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Which painter writes the name of a shape, on the stage of the rings' tests: the real shape components on the
 * real stores, each of the three painters of words counted where it is asked, by the words that it is asked
 * with. Names are no part by hand in the one place, so every name keeps the usual letters; the rows that hold
 * the way to the pen take the part as yes for themselves and keep every other reason of the one place.
 */

/** The words that each painter was asked with, how often the weight of the names of a drawing was asked, and how often the one place was asked about a name. */
const asked = vi.hoisted(() => ({ pen: [] as string[], renderer: [] as string[], system: [] as string[], weights: 0, onePlace: 0 }))
/** What a row takes in the place of the one place: the part as yes, and a weight of the names of every drawing. */
const taken = vi.hoisted(() => ({ part: false, weight: null as number | null }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => {
  const { drei } = await import('./ringLooks.testkit')
  const Text = (props: Parameters<typeof drei.Text>[0]) => {
    asked.renderer.push(String(props.children))
    return createElement(drei.Text, props)
  }
  return { ...drei, Text }
})
vi.mock('./systemText', async (original) => {
  const real = await original<typeof import('./systemText')>()
  const SystemText = (props: Parameters<typeof real.SystemText>[0]) => {
    asked.system.push(props.text)
    return createElement(real.SystemText, props)
  }
  return { ...real, SystemText }
})
vi.mock('./penText', async (original) => {
  const real = await original<typeof import('./penText')>()
  const PenText = (props: Parameters<typeof real.PenText>[0]) => {
    asked.pen.push(props.text)
    return createElement(real.PenText, props)
  }
  return { ...real, PenText }
})
vi.mock('../../freehand/on', async (original) => {
  const real = await original<typeof import('../../freehand/on')>()
  return {
    ...real,
    namesByHand: (...call: Parameters<typeof real.namesByHand>) => (asked.onePlace++, taken.part || real.namesByHand(...call)),
    nameByHand: (...call: Parameters<typeof real.nameByHand>) => (asked.onePlace++, taken.part ? real.usualLetters(true, ...call) === null : real.nameByHand(...call)),
    freehandNames: (...call: Parameters<typeof real.freehandNames>) => (asked.weights++, taken.weight ?? real.freehandNames(...call)),
  }
})

import { FREEHAND_SETS, SHIPPED_SETS } from '../../art/shippedSets'
import { FREEHAND_NAMES, freehandSet } from '../../freehand/on'
import { CODE_INKS } from '../../look/labelInks'
import { createDocument, createNode, nodeLabelPlacement } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LeavingNodeMesh } from './NodeMesh'
import { PEN_TEXT } from './penText'
import { closeStage, frame, mount, openStage, shape, show } from './ringStage.testkit'

const sign = (code: number): string => String.fromCharCode(code)
const byHand = freehandSet()!

/** The names that the pen writes where names are a part by hand: on a face, under a figure, the bold title of a zone, a text shape. */
const BY_PEN: Readonly<Record<string, Partial<NodeItem>>> = {
  face: { kind: 'box', label: 'Proof box' },
  under: { kind: 'person', label: 'Night baker' },
  title: { kind: 'zone', label: 'Bakery', size: { width: 440, depth: 300, height: 4 }, style: { bold: true } as NodeItem['style'] },
  text: { kind: 'text', label: 'Weigh and pack' },
}

/** The names that keep the usual letters, whole, each for one reason of the one place. */
const USUAL: Readonly<Record<string, Partial<NodeItem>>> = {
  note: { kind: 'note', label: 'Call the miller' },
  mono: { kind: 'box', label: 'oven 3', style: { font: 'mono' } as NodeItem['style'] },
  inks: { kind: 'box', label: 'const trays = 12', style: { inks: CODE_INKS } as NodeItem['style'] },
  past: { kind: 'box', label: `Caf${sign(233)}` },
  small: { kind: 'box', label: 'Timer', style: { fontSize: 9 } as NodeItem['style'] },
  long: { kind: 'text', label: 'w'.repeat(201) },
  document: { kind: 'note', label: '# Plan\n\n- knead\n- proof', labelAs: 'markdown' },
}

function diagram(shapes: Readonly<Record<string, Partial<NodeItem>>>): ArchDocument {
  const doc = createDocument('Names')
  const layerId = doc.layers[0].id
  Object.entries(shapes).forEach(([id, { style, ...given }], column) => {
    const made = createNode({ id, layerId, x: column * 500, z: 0, ...given })
    doc.nodes[id] = { ...made, ...(given.labelAs ? { labelAs: given.labelAs } : {}), style: { ...made.style, ...style } }
  })
  return doc
}

/** The shapes on the stores under a set, in a view, and on an empty stage with nothing counted yet. */
function staged(shapes: Readonly<Record<string, Partial<NodeItem>>>, set: string, viewMode: '2d' | '3d' = '2d'): void {
  act(() => {
    useUI.setState({ viewMode })
    useDoc.getState().setDocument(diagram(shapes))
    useDoc.getState().setShapeTheme(set)
  })
  forget()
  mount(Object.keys(shapes))
}

function forget(): void {
  show(null)
  asked.pen = []
  asked.renderer = []
  asked.system = []
  asked.weights = 0
  asked.onePlace = 0
}

const labels = (shapes: Readonly<Record<string, Partial<NodeItem>>>): string[] => Object.values(shapes).map(({ label }) => label!)
const sorted = (words: readonly string[]): string[] => [...new Set(words)].sort()
const usualLetters = (): string[] => sorted([...asked.renderer, ...asked.system])

beforeEach(openStage)
afterEach(() => {
  taken.part = false
  taken.weight = null
  closeStage()
})

describe('names are no part by hand: every name keeps the usual letters', () => {
  it.each(SAMPLES.map(({ id }) => id))(
    'for the example %s the pen painter is asked 0 times, as it stands and under the set by hand, and no label is walked for the weight of the names',
    (id) => {
      for (const set of [undefined, byHand]) {
        act(() => {
          useDoc.getState().setDocument(loadSample(id)!)
          if (set) useDoc.getState().setShapeTheme(set)
        })
        forget()
        mount(Object.keys(useDoc.getState().doc.nodes))
        expect([asked.pen, asked.weights]).toEqual([[], 0])
      }
    },
    240_000,
  )

  it('the names that the pen would write keep the usual letters under the set by hand', () => {
    staged(BY_PEN, byHand)
    expect(asked.pen).toEqual([])
    expect(usualLetters()).toEqual(sorted(labels(BY_PEN)))
  })
})

describe('with names taken as a part by hand', () => {
  beforeEach(() => {
    taken.part = true
  })

  it('the shapes of the rows are named where the rows expect them: under a figure, in the corner of a zone', () => {
    const { nodes } = diagram(BY_PEN)
    expect([nodeLabelPlacement(nodes.under), nodeLabelPlacement(nodes.title)]).toEqual(['below', 'corner'])
  })

  it('under the set by hand a name on a face, a name under a figure, the bold title of a zone and a text shape go to the pen painter and to no usual painter', () => {
    staged(BY_PEN, byHand)
    expect(sorted(asked.pen)).toEqual(sorted(labels(BY_PEN)))
    expect(usualLetters()).toEqual([])
    for (const id of Object.keys(BY_PEN)) expect(shape(id).getObjectsByProperty('name', PEN_TEXT)).toHaveLength(1)
  })

  it('a plain note, a name in the monospace font, a name of two inks, a name with a sign past ASCII, a name drawn under the least size, a name of 201 inked signs and a note that is a document keep the painters of today, whole', () => {
    staged(USUAL, byHand)
    for (const id of Object.keys(USUAL)) expect(shape(id).getObjectsByProperty('name', PEN_TEXT)).toHaveLength(0)
    const { document: _document, ...names } = USUAL
    expect(usualLetters()).toEqual(expect.arrayContaining(sorted(labels(names))))
    expect(usualLetters().length).toBeGreaterThan(Object.keys(names).length)
  })

  it('the tag and the standing text keep the painters of today: names that face the camera in 3D', () => {
    const facing = Object.fromEntries(Object.entries(BY_PEN).map(([id, given]) => [id, { ...given, style: { ...given.style, labelMode: 'billboard' } as NodeItem['style'] }]))
    staged(facing, byHand, '3d')
    expect(asked.pen).toEqual(['Night baker'])
    expect(usualLetters()).toEqual(sorted(['Proof box', 'Bakery', 'Weigh and pack']))
  })

  it('under two sets with exact lines the pen painter is asked 0 times', () => {
    const exact = SHIPPED_SETS.map((set) => set.id).filter((id) => !FREEHAND_SETS.has(id)).slice(0, 2)
    expect(exact).toHaveLength(2)
    for (const set of exact) {
      staged(BY_PEN, set)
      expect([set, asked.pen]).toEqual([set, []])
      expect(usualLetters()).toEqual(sorted(labels(BY_PEN)))
    }
  })

  it('in a drawing whose names weigh one cubic over the most every name keeps the painters of today, and at the most the pen writes them', () => {
    taken.weight = FREEHAND_NAMES + 1
    staged(BY_PEN, byHand)
    expect(asked.pen).toEqual([])
    expect(usualLetters()).toEqual(sorted(labels(BY_PEN)))
    taken.weight = FREEHAND_NAMES
    staged(BY_PEN, byHand)
    expect(sorted(asked.pen)).toEqual(sorted(labels(BY_PEN)))
  })

  it('the pen title of a zone stands at its opacity times the share of its words', () => {
    staged({ title: { ...BY_PEN.title, style: { bold: true, labelOpacity: 0.4 } as NodeItem['style'] } }, byHand)
    frame()
    const [title] = shape('title').getObjectsByProperty('name', PEN_TEXT) as Mesh[]
    expect((title.material as MeshBasicMaterial).opacity).toBeCloseTo(0.4, 6)
  })

  it('a shape that was removed and fades keeps the pen for its name', () => {
    staged(BY_PEN, byHand)
    const doc = useDoc.getState().doc
    forget()
    show(<LeavingNodeMesh node={doc.nodes.face} doc={doc} leaving={{ progress: 0.2 }} />)
    frame()
    expect(asked.pen).toEqual(['Proof box'])
    expect(usualLetters()).toEqual([])
  })

  it('a text that hands no id asks the one place nothing: a note of fifty blocks, under the part and without it; a name asks it', () => {
    const blocks = Array.from({ length: 50 }, (_, at) => `Step ${at + 1}`).join('\n\n')
    const note = { document: { kind: 'note' as const, label: blocks, labelAs: 'markdown' as const } }
    staged(note, byHand)
    expect(asked.renderer.length).toBeGreaterThan(1)
    expect([asked.onePlace, asked.weights, asked.pen]).toEqual([0, 0, []])
    taken.part = false
    staged(note, byHand)
    expect([asked.onePlace, asked.weights, asked.pen]).toEqual([0, 0, []])
    taken.part = true
    staged({ face: BY_PEN.face }, byHand)
    expect(asked.onePlace).toBeGreaterThan(0)
  })
})
