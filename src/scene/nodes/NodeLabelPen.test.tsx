// @vitest-environment jsdom
import { act, createElement } from 'react'
import { OrthographicCamera } from 'three'
import type { Mesh, MeshBasicMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Which painter writes the name of a shape, on the stage of the rings' tests: the real shape components on the
 * real stores, each of the three painters of words counted where it is asked, by the words that it is asked
 * with. The one place answers for each name; a row takes no more than the weight of the names for itself.
 */

/** The words that each painter was asked with, how often the weight of the names of a drawing was asked, and how often the one place was asked about a name. */
const asked = vi.hoisted(() => ({ pen: [] as string[], renderer: [] as string[], system: [] as string[], weights: 0, onePlace: 0 }))
/** What a row takes in the place of the one place: a weight of the names of every drawing. */
const taken = vi.hoisted(() => ({ weight: null as number | null, weightOf: null as ((content: { nodes: unknown }) => number) | null, line: null as string | null }))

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
vi.mock('../../ui/linkedDiagram/workspaceNames', async (original) => {
  const real = await original<typeof import('../../ui/linkedDiagram/workspaceNames')>()
  // A shape of a row says a line under its name, or in its place where it has no name, as a Diagram shape says its link.
  const useLabelWithLink: typeof real.useLabelWithLink = (node) => {
    const drawn = real.useLabelWithLink(node)
    return taken.line === null ? drawn : node.label.trim() === '' ? taken.line : `${node.label}\n${taken.line}`
  }
  return { ...real, useLabelWithLink }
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
    namesByHand: (...call: Parameters<typeof real.namesByHand>) => (asked.onePlace++, real.namesByHand(...call)),
    nameByHand: (...call: Parameters<typeof real.nameByHand>) => (asked.onePlace++, real.nameByHand(...call)),
    freehandNames: (...call: Parameters<typeof real.freehandNames>) => (asked.weights++, taken.weightOf?.(call[0]) ?? taken.weight ?? real.freehandNames(...call)),
  }
})

import { FREEHAND_SETS, SHIPPED_SETS } from '../../art/shippedSets'
import { FREEHAND_NAME_LINES, FREEHAND_NAME_SIZE, FREEHAND_NAMES, freehandSet } from '../../freehand/on'
import { CODE_INKS } from '../../look/labelInks'
import { createDocument, createNode, nodeLabelPlacement } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LeavingNodeMesh } from './NodeMesh'
import { TAG_PAD_X, TAG_PAD_Y } from './labelLayout'
import { followLabelView } from './labelView'
import { NAME_PLATE } from './NodeLabel'
import { PEN_TEXT } from './penText'
import { closeStage, frame, mount, openStage, shape, show, state } from './ringStage.testkit'

const sign = (code: number): string => String.fromCharCode(code)
const byHand = freehandSet()!

/** Names that the pen writes: on a face, under a figure, the bold title of a zone, a text shape, a name with signs beyond ASCII. */
const BY_PEN: Readonly<Record<string, Partial<NodeItem>>> = {
  face: { kind: 'box', label: 'Proof box' },
  under: { kind: 'person', label: 'Night baker' },
  title: { kind: 'zone', label: 'Bakery', size: { width: 440, depth: 300, height: 4 }, style: { bold: true } as NodeItem['style'] },
  text: { kind: 'text', label: 'Weigh and pack' },
  accents: { kind: 'box', label: `Caf${sign(233)} ${sign(8211)} 180 ${sign(176)}` },
}

/** The names that keep the usual letters, whole, each for one reason of the one place. */
const USUAL: Readonly<Record<string, Partial<NodeItem>>> = {
  note: { kind: 'note', label: 'Call the miller' },
  mono: { kind: 'box', label: 'oven 3', style: { font: 'mono' } as NodeItem['style'] },
  inks: { kind: 'box', label: 'const trays = 12', style: { inks: CODE_INKS } as NodeItem['style'] },
  past: { kind: 'box', label: `Caf${sign(1488)}` },
  small: { kind: 'box', label: 'Timer', style: { fontSize: 11 } as NodeItem['style'] },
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

/** The stage in 3D through a parallel camera that stands 50 degrees above the ground, to the south of the drawing or to its north. */
function seenFrom(side: 'south' | 'north'): void {
  const camera = new OrthographicCamera(-400, 400, 300, -300, 0.1, 10_000)
  camera.position.set(0, 1500, side === 'south' ? 1260 : -1260)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  act(() => state().set({ camera }))
  // The stage tells the names where the reader stands before its shapes draw (NodesView.tsx); every name settles in the frame after.
  followLabelView(camera)
  frame()
  frame()
}

/** The strokes of the pen name of a shape with the block that its painter told, as the unseen piece for the pointer stands in it. */
function penName(id: string): { strokes: Object3D; middle: { x: number; y: number }; width: number; height: number } {
  const [strokes] = shape(id).getObjectsByProperty('name', PEN_TEXT)
  const piece = strokes.parent!.children.find((child) => child !== strokes && !child.visible)!
  return { strokes, middle: { x: piece.position.x, y: piece.position.y }, width: piece.scale.x, height: piece.scale.y }
}

const labels = (shapes: Readonly<Record<string, Partial<NodeItem>>>): string[] => Object.values(shapes).map(({ label }) => label!)
const sorted = (words: readonly string[]): string[] => [...new Set(words)].sort()
const usualLetters = (): string[] => sorted([...asked.renderer, ...asked.system])

beforeEach(openStage)
afterEach(() => {
  taken.weight = null
  taken.weightOf = null
  taken.line = null
  closeStage()
})

describe('the shipped examples', () => {
  it.each(SAMPLES.map(({ id }) => id))(
    'for the example %s the pen painter is asked 0 times and no label is walked as it stands, and under the set by hand the pen writes names and no note',
    (id) => {
      const example = (set?: string): void => {
        act(() => {
          useDoc.getState().setDocument(loadSample(id)!)
          if (set) useDoc.getState().setShapeTheme(set)
        })
        forget()
        mount(Object.keys(useDoc.getState().doc.nodes))
      }
      example()
      expect([asked.pen, asked.weights]).toEqual([[], 0])
      const printed = [...asked.renderer, ...asked.system]
      example(byHand)
      const nodes = Object.values(useDoc.getState().doc.nodes)
      const strokes = (which: (node: NodeItem) => boolean): number => nodes.filter(which).reduce((sum, node) => sum + shape(node.id).getObjectsByProperty('name', PEN_TEXT).length, 0)
      expect(strokes((node) => node.kind === 'note')).toBe(0)
      // The bars of a Sankey draw no name of their own: their words stand beside them, printed (../sankey/SankeyLabels.tsx).
      const large = nodes.some(({ kind, label, style }) => kind !== 'note' && style.fontSize >= FREEHAND_NAME_SIZE && printed.includes(label))
      expect(strokes((node) => node.kind !== 'note') > 0).toBe(large)
    },
    240_000,
  )
})

describe('names by hand', () => {
  it('the shapes of the rows are named where the rows expect them: under a figure, in the corner of a zone', () => {
    const { nodes } = diagram(BY_PEN)
    expect([nodeLabelPlacement(nodes.under), nodeLabelPlacement(nodes.title)]).toEqual(['below', 'corner'])
  })

  it('under the set by hand a name on a face, a name under a figure, the bold title of a zone, a text shape and a name with accents go to the pen painter and to no usual painter', () => {
    staged(BY_PEN, byHand)
    expect(sorted(asked.pen)).toEqual(sorted(labels(BY_PEN)))
    expect(usualLetters()).toEqual([])
    for (const id of Object.keys(BY_PEN)) expect(shape(id).getObjectsByProperty('name', PEN_TEXT)).toHaveLength(1)
  })

  it('a plain note, a name in the monospace font, a name of two inks, a name with a sign of another writing, a name drawn under the least size, a name of 201 inked signs and a note that is a document keep the painters of today, whole', () => {
    staged(USUAL, byHand)
    for (const id of Object.keys(USUAL)) expect(shape(id).getObjectsByProperty('name', PEN_TEXT)).toHaveLength(0)
    const { document: _document, ...names } = USUAL
    expect(usualLetters()).toEqual(expect.arrayContaining(sorted(labels(names))))
    expect(usualLetters().length).toBeGreaterThan(Object.keys(names).length)
  })

  it('a label of 100,000 line feeds and a label of 41 short lines keep the painters of today, whole: the pen painter is asked 0 times', () => {
    const long = { feeds: { kind: 'text' as const, label: `a${'\n'.repeat(100_000)}b` }, lines: { kind: 'box' as const, label: Array.from({ length: FREEHAND_NAME_LINES + 1 }, () => 'ab').join('\n') } }
    staged(long, byHand)
    expect(asked.pen).toEqual([])
    for (const id of Object.keys(long)) expect(shape(id).getObjectsByProperty('name', PEN_TEXT)).toHaveLength(0)
    expect(usualLetters()).toHaveLength(2)
  })

  it('in 3D a pen name that lies flat turns half round about the middle of its block while the reader stands on its far side, and lies as it is drawn from the near side', () => {
    staged({ title: BY_PEN.title, under: BY_PEN.under }, byHand, '3d')
    for (const id of ['title', 'under']) {
      seenFrom('south')
      const { strokes, middle } = penName(id)
      const turner = strokes.parent!
      expect([id, turner.rotation.z, turner.position.x, turner.position.y]).toEqual([id, 0, 0, 0])
      seenFrom('north')
      expect([id, turner.rotation.z]).toEqual([id, Math.PI])
      expect([turner.position.x, turner.position.y]).toEqual([2 * middle.x, 2 * middle.y])
      expect(Math.abs(middle.y)).toBeGreaterThan(1)
      seenFrom('south')
      expect([id, turner.rotation.z, turner.position.x, turner.position.y]).toEqual([id, 0, 0, 0])
    }
    expect(usualLetters()).toEqual([])
  })

  /** The names of the rows as shapes whose names face the camera in 3D. */
  const FACING = Object.fromEntries(Object.entries(BY_PEN).map(([id, given]) => [id, { ...given, style: { ...given.style, labelMode: 'billboard' } as NodeItem['style'] }]))

  it('a name that faces the camera in 3D stands on its tag in the letters of the pen, and the tag is as large as the block of the pen with its padding', () => {
    staged(FACING, byHand, '3d')
    expect(asked.pen).toContain('Proof box')
    const { strokes, middle, width, height } = penName('face')
    const [plate] = shape('face').getObjectsByProperty('name', NAME_PLATE) as Mesh[]
    plate.geometry.computeBoundingBox()
    const box = plate.geometry.boundingBox!
    const { fontSize } = useDoc.getState().doc.nodes.face.style
    // The corners of the plate are kept as single floats: to a thousandth of a unit.
    expect(box.max.x - box.min.x).toBeCloseTo(width + fontSize * TAG_PAD_X * 2, 3)
    expect(box.max.y - box.min.y).toBeCloseTo(height + fontSize * TAG_PAD_Y * 2, 3)
    // The words stand on the foot of the block, centred, and the plate is behind them in the same group.
    expect(middle.x).toBe(0)
    expect(middle.y).toBeCloseTo(height / 2, 9)
    expect([plate.parent === strokes.parent, plate.position.z < 0]).toEqual([true, true])
    expect(plate.position.y).toBeCloseTo(height / 2, 9)
  })

  it('standing text is in the letters of the pen: a title that faces the camera in 3D stands on its foot from its left, a text shape on its foot about its middle', () => {
    staged(FACING, byHand, '3d')
    expect(sorted(asked.pen)).toEqual(sorted(labels(BY_PEN)))
    expect(usualLetters()).toEqual([])
    const title = penName('title')
    const text = penName('text')
    expect([title.middle.x, title.middle.y]).toEqual([title.width / 2, title.height / 2])
    expect([text.middle.x, text.middle.y]).toEqual([0, text.height / 2])
    expect(Math.min(title.width, text.width)).toBeGreaterThan(20)
  })

  it('the standing title of a zone in the letters of the pen stands at its opacity times the share of its words', () => {
    staged({ title: { ...FACING.title, style: { ...FACING.title.style, labelOpacity: 0.4 } as NodeItem['style'] } }, byHand, '3d')
    frame()
    const { strokes } = penName('title')
    expect(((strokes as Mesh).material as MeshBasicMaterial).opacity).toBeCloseTo(0.4, 6)
  })

  it('a tag whose words the pen does not write keeps the painters of today, whole: a plain note that faces the camera in 3D', () => {
    staged({ note: { ...USUAL.note, style: { labelMode: 'billboard' } as NodeItem['style'] }, past: { ...USUAL.past, style: { labelMode: 'billboard' } as NodeItem['style'] } }, byHand, '3d')
    expect(asked.pen).toEqual([])
    expect(usualLetters()).toEqual(sorted([USUAL.note.label!, USUAL.past.label!]))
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

  it.each<[string, number, readonly string[]]>([
    ['one cubic over the most keeps the painters of today, though the drawing without it weighs nothing', FREEHAND_NAMES + 1, []],
    ['at the most keeps the pen, though the drawing without it has no plan', FREEHAND_NAMES, ['Proof box']],
  ])('a shape that was removed from a drawing whose names weigh %s', (_, weight, byPen) => {
    staged(BY_PEN, byHand)
    const doc = useDoc.getState().doc
    act(() => {
      useDoc.getState().setDocument(createDocument('Emptied'))
      if (byPen.length === 0) useDoc.getState().setShapeTheme(byHand)
    })
    forget()
    taken.weightOf = ({ nodes }) => (nodes === doc.nodes ? weight : 0)
    show(<LeavingNodeMesh node={doc.nodes.face} doc={doc} leaving={{ progress: 0.2 }} />)
    frame()
    expect(sorted(asked.pen)).toEqual(byPen)
    expect(usualLetters()).toEqual(byPen.length > 0 ? [] : ['Proof box'])
  })

  it('a shape that is drawn with a line under its name, or named by that line alone, keeps the painters of today and asks the one place nothing', () => {
    taken.line = 'w'.repeat(200)
    staged({ named: { kind: 'box', label: 'Mixer' }, bare: { kind: 'box', label: '' } }, byHand)
    expect([asked.pen, asked.onePlace, asked.weights]).toEqual([[], 0, 0])
    expect(usualLetters()).toEqual(sorted([taken.line, `Mixer\n${taken.line}`]))
    taken.line = null
    staged({ named: { kind: 'box', label: 'Mixer' } }, byHand)
    expect(asked.pen).toEqual(['Mixer'])
  })

  it('a text that hands no id asks the one place nothing: a note of fifty blocks; a name asks it', () => {
    const blocks = Array.from({ length: 50 }, (_, at) => `Step ${at + 1}`).join('\n\n')
    const note = { document: { kind: 'note' as const, label: blocks, labelAs: 'markdown' as const } }
    staged(note, byHand)
    expect(asked.renderer.length).toBeGreaterThan(1)
    expect([asked.onePlace, asked.weights, asked.pen]).toEqual([0, 0, []])
    staged({ face: BY_PEN.face }, byHand)
    expect(asked.onePlace).toBeGreaterThan(0)
  })
})
