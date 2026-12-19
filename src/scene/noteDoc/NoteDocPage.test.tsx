// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode, Ref } from 'react'
import { Quaternion, Vector3 } from 'three'
import type { Mesh, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import { HEADING_SCALES } from '../../model/noteDoc'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { labelFont } from '../fonts'
import { faceLabelBox } from '../nodes/labelLayout'
import { followLabelView } from '../nodes/labelView'
import { closeStage, frame, look, mount, node, openStage, shape, state } from '../nodes/ringStage.testkit'
import { DOTS } from './noteDocCut'
import { BLOCK_GAP, PAGE_FLOOR } from './noteDocRows'

/** How often the reader of marks was asked. */
const reader = vi.hoisted(() => ({ asked: 0 }))

vi.mock('../../factory/stage', async () => (await import('../nodes/ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('../nodes/ringLooks.testkit')).pulse)
vi.mock('../../model/explanationMarks', async (original) => {
  const real = await original<typeof import('../../model/explanationMarks')>()
  const blocksOfMarks: typeof real.blocksOfMarks = (...asked) => {
    reader.asked++
    return real.blocksOfMarks(...asked)
  }
  return { ...real, blocksOfMarks }
})
vi.mock('@react-three/drei', async () => {
  const { drei } = await import('../nodes/ringLooks.testkit')
  const { useLayoutEffect } = await import('react')
  interface Asked {
    ref?: Ref<Mesh>
    children?: ReactNode
    fontSize: number
    maxWidth: number
    onSync?: (text: { textRenderInfo: { blockBounds: [number, number, number, number] } }) => void
  }
  /** The stage's text, which says how large it came out: here every text is two of its font sizes high, whatever its words. */
  function Text({ ref, children, onSync, ...asked }: Asked) {
    useLayoutEffect(() => onSync?.({ textRenderInfo: { blockBounds: [0, -2 * asked.fontSize, asked.maxWidth, 0] } }))
    return (
      <mesh ref={ref} name="text" userData={{ text: children, ...asked }}>
        <meshBasicMaterial transparent />
      </mesh>
    )
  }
  return { ...drei, Text }
})

/** The first of the three sizes of a heading: that of one hash. */
const HEADING_SCALE = HEADING_SCALES[0]
const MARKED = '# Plan\n\nShip the **first** cut.\n\n- one\n- two'
/** A document of forty short paragraphs: far more than a stock note holds. */
const PARAGRAPHS = Array.from({ length: 40 }, (_, index) => `Part ${index} said.`)
const LONG = PARAGRAPHS.join('\n\n')

/** Puts a sticky note with these words into the diagram: a document where it has the word, else plain. */
function note(id: string, label: string, document: boolean): NodeItem {
  const made: NodeItem = { ...createNode({ id, kind: 'note', layerId: node('box').layerId, x: 0, z: -600, label }), ...(document ? { labelAs: 'markdown' as const } : null) }
  act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, [id]: made } } })))
  return made
}

interface Drawn {
  text: string
  fontSize: number
  font: string
  anchorX: string
  anchorY: string
  maxWidth: number
  /** Drawn: neither the text nor anything it stands in is out of sight. */
  shown: boolean
  /** Where the text begins on the stage: east and south of the middle of its note. */
  x: number
  z: number
}

/** The texts of a shape on the stage, in their order. */
function texts(id: string): Drawn[] {
  state().scene.updateMatrixWorld(true)
  const middle = shape(id).getWorldPosition(new Vector3())
  const found: Drawn[] = []
  shape(id).traverse((object: Object3D) => {
    if (object.name !== 'text') return
    const at = object.getWorldPosition(new Vector3())
    let shown = true
    object.traverseAncestors((above) => {
      shown &&= above.visible
    })
    found.push({ ...(object.userData as Omit<Drawn, 'x' | 'z' | 'shown'>), shown: shown && object.visible, x: at.x - middle.x, z: at.z - middle.z })
  })
  return found
}

/** The reader stands on this side of the stage and looks down at it: from the south as a drawing is opened, or from the north. */
function readFrom(side: 'south' | 'north'): void {
  const lean = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 3)
  const round = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), side === 'south' ? 0 : Math.PI)
  followLabelView({ quaternion: round.multiply(lean) })
}

describe('a sticky note on the stage', () => {
  beforeEach(async () => {
    reader.asked = 0
    await openStage()
    readFrom('south')
  })
  afterEach(closeStage)

  it('that is plain is one text of its words as typed, marks and all, and asks no reader', () => {
    note('plain', MARKED, false)
    mount(['plain'])
    const drawn = texts('plain')
    expect(drawn.map((one) => one.text)).toEqual([MARKED])
    expect(drawn[0]).toMatchObject({ anchorX: 'center', anchorY: 'middle' })
    expect(reader.asked).toBe(0)
  })

  it('that is a document is a text a block, without marks: a heading larger and bold, then its paragraph and its list, set from the top left of its room', () => {
    const made = note('doc', MARKED, true)
    mount(['doc'])
    const drawn = texts('doc')
    expect(drawn.map((one) => one.text)).toEqual(['Plan', 'Ship the first cut.', '• one\n• two'])
    const size = made.style.fontSize
    expect(drawn.map((one) => one.fontSize)).toEqual([size * HEADING_SCALE, size, size])
    expect(drawn.map((one) => one.font)).toEqual([labelFont(true, made.style.italic), labelFont(made.style.bold, made.style.italic), labelFont(made.style.bold, made.style.italic)])
    const room = faceLabelBox('note', made.size, size)
    for (const one of drawn) expect(one).toMatchObject({ anchorX: 'left', anchorY: 'top', maxWidth: room.maxWidth })
    expect(drawn[0].x).toBeCloseTo(-room.maxWidth / 2)
    expect(drawn[0].z).toBeCloseTo(-room.maxHeight / 2)
  })

  it('draws a heading of two hashes smaller than one of one hash, one of three smaller still, and a deeper one as the third, each bold', () => {
    const made = note('doc', '## Two\n\n### Three\n\n##### Five', true)
    mount(['doc'])
    const drawn = texts('doc')
    expect(drawn.map((one) => one.text)).toEqual(['Two', 'Three', 'Five'])
    const size = made.style.fontSize
    expect(drawn.map((one) => one.fontSize)).toEqual([size * 1.3, size * 1.15, size * 1.15])
    expect(new Set(drawn.map((one) => one.font))).toEqual(new Set([labelFont(true, made.style.italic)]))
  })

  it('stacks the blocks by what each drawn text says of its size', () => {
    const made = note('doc', MARKED, true)
    mount(['doc'])
    const drawn = texts('doc')
    const size = made.style.fontSize
    // The stand-in text says two of its font sizes, whatever its words: no table of widths gives that.
    expect(drawn[1].z - drawn[0].z).toBeCloseTo(2 * size * HEADING_SCALE + size * BLOCK_GAP)
    expect(drawn[2].z - drawn[1].z).toBeCloseTo(2 * size + size * BLOCK_GAP)
    expect(new Set(drawn.map((one) => one.x.toFixed(3))).size).toBe(1)
  })

  it('asks the reader once a text: three renders more ask nothing, a change of the words asks once', () => {
    // A text of this row's own: the model reads a text once for all who ask, an earlier row too.
    note('doc', `${MARKED}\n\nRead once`, true)
    mount(['doc'])
    expect(reader.asked).toBe(1)
    for (const fill of ['#aaccee', '#ccee88', '#eeaacc']) {
      act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, doc: { ...s.doc.nodes.doc, style: { ...s.doc.nodes.doc.style, fill } } } } })))
      frame()
    }
    expect(reader.asked).toBe(1)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, doc: { ...s.doc.nodes.doc, label: '# Other words' } } } })))
    expect(reader.asked).toBe(2)
    expect(texts('doc').map((one) => one.text)).toEqual(['Other words'])
  })

  it('lays only the note that changed again where two documents stand side by side', () => {
    note('doc', `${MARKED}\n\nSide by side`, true)
    note('other', '# Second\n\nwords', true)
    mount(['doc', 'other'])
    expect(reader.asked).toBe(2)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, doc: { ...s.doc.nodes.doc, label: '# Changed' } } } })))
    expect(reader.asked).toBe(3)
  })

  it('turns as one page where it is read from its far side: the blocks keep their order down the page', () => {
    note('doc', MARKED, true)
    mount(['doc'])
    const near = texts('doc')
    readFrom('north')
    frame()
    const far = texts('doc')
    expect(far.map((one) => one.text)).toEqual(near.map((one) => one.text))
    // Half a turn about the middle of the room: every block lies where it lay, mirrored through that middle.
    far.forEach((one, i) => {
      expect(one.x).toBeCloseTo(-near[i].x)
      expect(one.z).toBeCloseTo(-near[i].z)
    })
    readFrom('south')
    frame()
    expect(texts('doc')[0].z).toBeCloseTo(near[0].z)
  })

  it('carries its first line without marks on the tag where names stand up, and lies as a page again when they lie', () => {
    note('doc', MARKED, true)
    const names = (labelMode: 'billboard' | 'flat') => act(() => useDoc.setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, labelMode } } })))
    names('billboard')
    mount(['doc'])
    expect(texts('doc').map((one) => one.text)).toEqual(['Plan'])
    names('flat')
    expect(texts('doc')).toHaveLength(3)
  })

  it('draws its first block alone from so far that a line is under the floor, and every block again from nearer', () => {
    const made = note('doc', MARKED, true)
    mount(['doc'])
    const size = made.style.fontSize
    // Straight down through a parallel camera a unit is `zoom` pixels: the lines are half the floor high, then twice.
    look(PAGE_FLOOR / 2 / size)
    frame()
    expect(texts('doc').map((one) => one.shown)).toEqual([true, false, false])
    look((PAGE_FLOOR * 2) / size)
    frame()
    expect(texts('doc').map((one) => one.shown)).toEqual([true, true, true])
  })

  it('that is longer than its note lays its rows that fit, the last ending with the three dots, and no text for what is left out', () => {
    note('doc', LONG, true)
    mount(['doc'])
    const drawn = texts('doc').map((one) => one.text)
    // The stand-in text says two of its font sizes: four rows with their gaps stand in the room of a stock note.
    expect(drawn).toEqual([...PARAGRAPHS.slice(0, 3), `Part 3 said${DOTS}`])
  })

  it('shows more rows where the note is made larger, and every row without dots where all fit', () => {
    const made = note('doc', LONG, true)
    mount(['doc'])
    const deep = (depth: number) => act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, doc: { ...made, size: { ...made.size, depth } } } } })))
    deep(made.size.depth * 2)
    const larger = texts('doc').map((one) => one.text)
    expect(larger.length).toBeGreaterThan(4)
    expect(larger.length).toBeLessThan(PARAGRAPHS.length)
    expect(larger.at(-1)?.endsWith(DOTS)).toBe(true)
    deep(made.size.depth * 20)
    expect(texts('doc').map((one) => one.text)).toEqual(PARAGRAPHS)
  })

  it('is cut the same where it is read from its far side', () => {
    note('doc', LONG, true)
    mount(['doc'])
    const near = texts('doc').map((one) => one.text)
    readFrom('north')
    frame()
    expect(texts('doc').map((one) => one.text)).toEqual(near)
    expect(near.at(-1)?.endsWith(DOTS)).toBe(true)
  })

  it('carries a first line that is longer than the lines of a tag cut with the three dots', () => {
    const words = Array.from({ length: 80 }, (_, index) => `word${index}`).join(' ')
    note('doc', `${words}\n\nmore`, true)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, labelMode: 'billboard' } } })))
    mount(['doc'])
    const [tag] = texts('doc').map((one) => one.text)
    expect(tag.endsWith(DOTS)).toBe(true)
    expect(words.startsWith(`${tag.slice(0, -DOTS.length)} `)).toBe(true)
    expect(tag.length).toBeLessThan(words.length / 4)
  })

  it('draws nothing for a document with no words', () => {
    note('doc', '   ', true)
    mount(['doc'])
    expect(texts('doc')).toEqual([])
  })
})
