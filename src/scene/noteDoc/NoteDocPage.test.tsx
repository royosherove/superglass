// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode, Ref } from 'react'
import { Quaternion, Texture, TextureLoader, Vector3 } from 'three'
import type { Mesh, MeshBasicMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HUGE_PHOTO, photoAddress, pngHead } from '../../art/testing/madePhotos'
import { HONEST, svgAddress } from '../../art/testing/madePictures'
import { createNode } from '../../model/defaults'
import { pictureOf } from '../../model/explanationRead'
import { noteDocBlocks } from '../../model/noteDocBlocks'
import { HEADING_SCALES } from '../../model/noteDoc'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { PICTURE_MISSING, PICTURE_TOO_LARGE, PICTURE_UNSIZED, PICTURES_WAIT } from '../../ui/explain/words'
import { stageFrame } from '../factory/frame'
import { labelFont } from '../fonts'
import { faceLabelBox } from '../nodes/labelLayout'
import { followLabelView } from '../nodes/labelView'
import { picturesOnTheirWay } from '../nodes/imageTextures'
import { closeStage, frame, look, mount, node, openStage, shape, state } from '../nodes/ringStage.testkit'
import { LINE_HEIGHT } from '../nodes/textFit'
import { DOTS, LEAST_HIGH, pictureRoom } from './noteDocCut'
import { PLATE_OPACITY } from './NoteDocPicture'
import { picturesLeftBare } from './picturesLeftBare'
import { rowInPieces } from './noteDocPieces'
import { PICTURES_ON_STAGE } from './notePictureShares'
import { BLOCK_GAP, CODE_SCALE, noteDocRows, PAGE_FLOOR, PICTURES_FLOOR } from './noteDocRows'

/** How often the reader of marks was asked. */
const reader = vi.hoisted(() => ({ asked: 0 }))
/** The stand-in text says at once that it is laid out, or keeps it until the row tells: what it has to say waits here. */
const laying = vi.hoisted(() => ({ later: false, waiting: [] as (() => void)[] }))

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
    useLayoutEffect(() => {
      const say = (): void => onSync?.({ textRenderInfo: { blockBounds: [0, -2 * asked.fontSize, asked.maxWidth, 0] } })
      if (laying.later) laying.waiting.push(say)
      else say()
    })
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

/** Where `look` looks: the middle of the picture. */
const inMiddle = (): { x: number; z: number } => node('person').position

/** Puts a sticky note with these words into the diagram: a document where it has the word, else plain. It stands at `place`, away from the other shapes unless told. */
function note(id: string, label: string, document: boolean, place = { x: 0, z: -600 }): NodeItem {
  const made: NodeItem = { ...createNode({ id, kind: 'note', layerId: node('box').layerId, x: place.x, z: place.z, label }), ...(document ? { labelAs: 'markdown' as const } : null) }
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

/** The turn ends: what was let go in it and not asked for again is given back. */
const turn = (): Promise<void> => act(async () => undefined)

/** The reader comes so near that a line of a note is well over the floor, with every note in the picture; the stage has shared its pieces a frame later. */
function near(): void {
  look(0.6)
  frame()
  frame()
}

describe('a sticky note on the stage', () => {
  beforeEach(async () => {
    reader.asked = 0
    laying.later = false
    laying.waiting.length = 0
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

  it('draws a block of code as one text in the monospace font at the size of code, in the bold cut where the note is bold, and the rows about it as before', () => {
    const ticks = '```'
    const held = (count: number): string => String.fromCodePoint(0xa0).repeat(count)
    const typed = `# Stock\n\n${ticks}\ncrates   12\n\tlids 3\n${ticks}\n\nCount them.`
    const made = note('doc', typed, true)
    const bold = note('bold', typed, true, { x: 400, z: -600 })
    act(() => useDoc.getState().updateNode('bold', { style: { ...bold.style, bold: true } }))
    mount(['doc', 'bold'])
    const drawn = texts('doc')
    const size = made.style.fontSize
    const { italic } = made.style
    expect(drawn.map((one) => one.text)).toEqual(['Stock', `crates${held(3)}12\n${held(4)}lids 3`, 'Count them.'])
    expect(drawn.map((one) => one.fontSize)).toEqual([size * HEADING_SCALE, size * CODE_SCALE, size])
    expect(drawn.map((one) => one.font)).toEqual([labelFont(true, italic), labelFont(made.style.bold, italic, 'mono'), labelFont(made.style.bold, italic)])
    expect(labelFont(false, italic, 'mono')).not.toBe(labelFont(false, italic))
    const room = faceLabelBox('note', made.size, size)
    for (const one of drawn) expect(one).toMatchObject({ anchorX: 'left', anchorY: 'top', maxWidth: room.maxWidth })
    expect(texts('bold').map((one) => one.font)).toEqual([labelFont(true, italic), labelFont(true, italic, 'mono'), labelFont(true, italic)])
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

  it('draws the strong, slanted and code words of a line as pieces of their row once the stage gave the page its share: each in its cut, where the layout puts it', () => {
    const typed = '# Plan\n\nShip the **first** cut *today* with `npm test`.'
    const made = note('doc', typed, true, inMiddle())
    const size = made.style.fontSize
    const room = faceLabelBox('note', made.size, size)
    const row = rowInPieces(noteDocRows(noteDocBlocks(typed))[1], made.style, room.maxWidth)
    mount(['doc'])
    // Before the stage gave a share: a text a row, the row with pieces on the lines of its pieces.
    expect(texts('doc').map((one) => one.text)).toEqual(['Plan', row.text])
    near()
    const drawn = texts('doc')
    const pieces = row.pieces ?? []
    expect(pieces.map((piece) => piece.text)).toEqual(['Ship the', 'first', 'cut', 'today', 'with', 'npm', 'test', '.'])
    expect(drawn.map((one) => one.text)).toEqual(['Plan', ...pieces.map((piece) => piece.text)])
    expect(drawn.slice(1).map((one) => one.font)).toEqual(pieces.map((piece) => labelFont(piece.bold, piece.italic, piece.font === 'mono' ? 'mono' : undefined)))
    expect(new Set(drawn.slice(1).map((one) => one.font)).size).toBe(4)
    const top = drawn[1].z
    for (const [at, piece] of pieces.entries()) {
      expect(drawn[at + 1]).toMatchObject({ anchorX: 'left', anchorY: 'top', fontSize: size * piece.size, shown: true })
      expect(drawn[at + 1].x).toBeCloseTo(-room.maxWidth / 2 + piece.x * size)
      expect(drawn[at + 1].z - top).toBeCloseTo((piece.line * LINE_HEIGHT + piece.drop) * size)
    }
  })

  it('draws a page with pieces as one text a row again from so far that a line is under the floor, and where it is out of sight', () => {
    const made = note('doc', 'Ship the **first** cut.', true, inMiddle())
    // The same words on a note that stands outside the picture.
    note('away', 'Ship the **first** cut.', true)
    mount(['doc', 'away'])
    near()
    expect(texts('doc').map((one) => one.text)).toEqual(['Ship the', 'first', 'cut.'])
    expect(texts('away').map((one) => one.text)).toEqual(['Ship the first cut.'])
    look(PAGE_FLOOR / 2 / made.style.fontSize)
    frame()
    frame()
    expect(texts('doc').map((one) => one.text)).toEqual(['Ship the first cut.'])
    near()
    expect(texts('doc')).toHaveLength(3)
  })

  it('keeps the one text of a row in sight until every piece is laid out, and the pieces until the one text is: the row never stands empty', () => {
    const made = note('doc', 'Ship the **first** cut.', true, inMiddle())
    mount(['doc'])
    const seen = (): [string, boolean][] => texts('doc').map((one) => [one.text, one.shown])
    const allSay = (): void => act(() => laying.waiting.splice(0).forEach((say) => say()))
    laying.later = true
    near()
    expect(seen()).toEqual([
      ['Ship the first cut.', true],
      ['Ship the', false],
      ['first', false],
      ['cut.', false],
    ])
    allSay()
    expect(seen()).toEqual([
      ['Ship the', true],
      ['first', true],
      ['cut.', true],
    ])
    // From far the page asks for no pieces: they stay until the one text is laid out.
    look(PAGE_FLOOR / 2 / made.style.fontSize)
    frame()
    frame()
    expect(seen()).toEqual([
      ['Ship the first cut.', false],
      ['Ship the', true],
      ['first', true],
      ['cut.', true],
    ])
    // Near again before the one text has said anything: what the pieces had to say meanwhile changes nothing.
    near()
    allSay()
    expect(seen()).toEqual([
      ['Ship the', true],
      ['first', true],
      ['cut.', true],
    ])
    look(PAGE_FLOOR / 2 / made.style.fontSize)
    frame()
    frame()
    allSay()
    expect(seen()).toEqual([['Ship the first cut.', true]])
  })

  it('lays no text of another note again where the words of one note with pieces change', () => {
    note('doc', 'Ship the **first** cut.', true, inMiddle())
    note('other', 'Keep the **second** one.', true, inMiddle())
    mount(['doc', 'other'])
    near()
    const objects = (id: string): Object3D[] => {
      const found: Object3D[] = []
      shape(id).traverse((object) => {
        if (object.name === 'text') found.push(object)
      })
      return found
    }
    const before = objects('other')
    expect(before).toHaveLength(3)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, doc: { ...s.doc.nodes.doc, label: 'Ship the **third** cut *now*.' } } } })))
    frame()
    frame()
    expect(texts('doc').map((one) => one.text)).toEqual(['Ship the', 'third', 'cut', 'now', '.'])
    const after = objects('other')
    expect(after).toHaveLength(3)
    for (const [at, object] of after.entries()) expect(object).toBe(before[at])
  })

  it('gives the pieces of a note whose words lose their marks to another note', () => {
    const forty = Array.from({ length: 20 }, () => '**a** b').join(' ')
    const ids = Array.from({ length: 8 }, (_, at) => `doc ${at}`)
    for (const id of ids) note(id, forty, true, inMiddle())
    mount(ids)
    near()
    const pieces = (id: string): number => texts(id).filter((one) => one.text === 'a' || one.text === 'b').length
    const without = ids.filter((id) => pieces(id) === 0)
    expect(without).toHaveLength(1)
    const [had] = ids.filter((id) => pieces(id) === 40)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, [had]: { ...s.doc.nodes[had], label: 'No mark is left.' } } } })))
    frame()
    frame()
    expect(texts(had).map((one) => one.text)).toEqual(['No mark is left.'])
    expect(pieces(without[0])).toBe(40)
  })

  it('makes three hundred texts of pieces on the whole stage at the most, and forty a note', () => {
    // Twenty strong words between twenty plain ones: forty pieces a paragraph.
    const forty = Array.from({ length: 20 }, () => '**a** b').join(' ')
    const ids = Array.from({ length: 9 }, (_, at) => `doc ${at}`)
    for (const id of ids) note(id, forty, true, inMiddle())
    note('two', `${forty}\n\n${forty}`, true, inMiddle())
    mount([...ids, 'two'])
    near()
    const pieces = (id: string): number => texts(id).filter((one) => one.text === 'a' || one.text === 'b').length
    const made = [...ids, 'two'].map(pieces)
    expect(made.every((count) => count === 0 || count === 40)).toBe(true)
    expect(made.reduce((sum, count) => sum + count, 0)).toBe(280)
  })

  it('gives the selected note its pieces before the notes that are nearer the reader', () => {
    const forty = Array.from({ length: 20 }, () => '**a** b').join(' ')
    const nearer = Array.from({ length: 8 }, (_, at) => `doc ${at}`)
    const [first] = nearer.map((id) => note(id, forty, true, inMiddle()))
    // With a corner of its room in the middle of the picture: in sight, farther than the eight, with nothing left of the count.
    const room = faceLabelBox('note', first.size, first.style.fontSize)
    note('held', forty, true, { x: inMiddle().x + room.maxWidth / 2, z: inMiddle().z + room.maxHeight / 2 })
    mount([...nearer, 'held'])
    near()
    const pieces = (id: string): number => texts(id).filter((one) => one.text === 'a' || one.text === 'b').length
    expect(pieces('held')).toBe(0)
    act(() => useUI.getState().select({ nodeIds: ['held'], edgeIds: [] }))
    near()
    expect(pieces('held')).toBe(40)
    expect(nearer.map(pieces).reduce((sum, count) => sum + count, 0)).toBe(240)
  })

  it('gives a note that is larger than the picture its pieces, though neither its middle nor a corner of it is in the picture', () => {
    const made = note('wide', '**a** b', true, { x: inMiddle().x + 1000, z: inMiddle().z + 1000 })
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, wide: { ...made, size: { ...made.size, width: 4000, depth: 4000 } } } } })))
    mount(['wide'])
    look(1)
    frame()
    frame()
    expect(texts('wide').map((one) => one.text)).toEqual(['a', 'b'])
  })

  it('draws nothing for a document with no words', () => {
    note('doc', '   ', true)
    mount(['doc'])
    expect(texts('doc')).toEqual([])
  })
})

/** What the loader of textures was handed, and what the browser then says of it. */
interface Asked {
  src: string
  texture: Texture
  /** The browser has read the picture: it is so many pixels. */
  read: (width: number, height: number) => void
  /** The browser cannot read it. */
  unread: () => void
}

interface DrawnPicture {
  /** The picture itself is on the stage; else the plate that keeps its room. */
  drawn: boolean
  opacity: number
  width: number
  height: number
  /** Where its middle stands: east and south of the middle of its note. */
  x: number
  z: number
}

describe('the pictures of a sticky note on the stage', () => {
  const load = vi.spyOn(TextureLoader.prototype, 'load')
  let asked: Asked[]
  /** A picture of the note's own that says so many pixels in its first bytes; each measure is another picture. */
  const png = (width: number, height: number): string => photoAddress(pngHead(width, height))
  const SMALL = png(40, 30)
  const WIDE = png(400, 300)

  /** The textures that were made and not given back. */
  const living = (): number => asked.filter(({ texture }) => vi.mocked(texture.dispose).mock.calls.length === 0).length

  /** A sticky note that is a document and holds these pictures, as a file that was read holds them. */
  function pictured(id: string, label: string, held: string[], place = inMiddle()): NodeItem {
    const made = { ...note(id, label, true, place), pictures: held }
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, [id]: made } } })))
    return made
  }

  /** The pictures of a note on the stage and the plates that keep the room of one, down the page. */
  function pictures(id: string): DrawnPicture[] {
    state().scene.updateMatrixWorld(true)
    const middle = shape(id).getWorldPosition(new Vector3())
    const found: DrawnPicture[] = []
    shape(id).traverse((object: Object3D) => {
      if (object.name !== 'note-picture') return
      const at = object.getWorldPosition(new Vector3())
      const face = (object as Mesh).material as MeshBasicMaterial
      found.push({ drawn: face.map !== null, opacity: face.opacity, width: object.scale.x, height: object.scale.y, x: at.x - middle.x, z: at.z - middle.z })
    })
    return found
  }

  const far = (made: NodeItem): void => {
    look(PAGE_FLOOR / 2 / made.style.fontSize)
    frame()
    frame()
  }

  /** How strong every pixel of a loaded picture is, of 255, on the small copy on which the page looks at it. */
  let strength = 255
  const pen = { drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray(4096).fill(strength) }) }

  beforeEach(async () => {
    asked = []
    strength = 255
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
    load.mockReset().mockImplementation((src, onLoad, _, onError) => {
      const texture = new Texture<HTMLImageElement>()
      vi.spyOn(texture, 'dispose')
      const read: Asked['read'] = (width, height) => {
        texture.image = { width, height } as HTMLImageElement
        act(() => onLoad?.(texture))
      }
      asked.push({ src, texture, read, unread: () => act(() => onError?.(new Error('unread'))) })
      return texture
    })
    await openStage()
    readFrom('south')
  })
  afterEach(() => {
    // Whatever a row did: the loader was handed nothing but a picture that is embedded in the note.
    for (const { src } of asked) expect(pictureOf(src)).toBe(src)
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockRestore()
    closeStage()
  })

  it('load nothing while the page is far, each once when it is near, and give every texture back when it is far again', async () => {
    const made = pictured('doc', '![one](picture 1)\n\n![two](picture 2)', [SMALL, png(24, 16)])
    mount(['doc'])
    far(made)
    expect(load).not.toHaveBeenCalled()
    expect(pictures('doc').map((one) => one.drawn)).toEqual([false, false])
    near()
    expect(asked.map((one) => one.src)).toEqual([SMALL, png(24, 16)])
    asked[0].read(40, 30)
    asked[1].read(24, 16)
    frame()
    expect(pictures('doc').map((one) => one.drawn)).toEqual([true, true])
    expect(living()).toBe(2)
    far(made)
    await turn()
    expect(living()).toBe(0)
    expect(pictures('doc').map((one) => one.drawn)).toEqual([false, false])
    near()
    expect(asked).toHaveLength(4)
    expect(living()).toBe(2)
    // A texture that was given back is never drawn again: the plates stand until the new ones have loaded.
    expect(pictures('doc').map((one) => one.drawn)).toEqual([false, false])
  })

  it('are awaited by whoever keeps a picture of the stage from the commit that lays their note until each has loaded', () => {
    pictured('doc', '![one](picture 1)', [SMALL])
    mount(['doc'], false)
    expect(picturesOnTheirWay(state().scene)).toBe(true)
    near()
    expect([asked.length, picturesOnTheirWay(state().scene)]).toEqual([1, true])
    asked[0].read(40, 30)
    expect([pictures('doc').map((one) => one.drawn), picturesOnTheirWay(state().scene)]).toEqual([[true], false])
  })

  it('are awaited by nobody once their page was drawn far from the reader, where one cannot be read, and when the note is gone', async () => {
    const made = pictured('doc', '![one](picture 1)', [SMALL])
    mount(['doc'])
    far(made)
    await turn()
    expect(picturesOnTheirWay(state().scene)).toBe(false)
    near()
    expect(picturesOnTheirWay(state().scene)).toBe(true)
    asked[0].unread()
    expect(picturesOnTheirWay(state().scene)).toBe(false)
    pictured('other', '![two](picture 1)', [WIDE], { x: 400, z: -600 })
    mount(['doc', 'other'], false)
    expect(picturesOnTheirWay(state().scene)).toBe(true)
    mount(['doc'])
    expect(picturesOnTheirWay(state().scene)).toBe(false)
  })

  it('stay while the reader is so near that neither the middle of the note nor a corner of it is in the picture', () => {
    const made = pictured('doc', '![one](picture 1)', [SMALL])
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, doc: { ...made, position: { x: inMiddle().x + 1000, z: inMiddle().z + 1000 }, size: { ...made.size, width: 4000, depth: 4000 } } } } })))
    mount(['doc'])
    look(1)
    frame()
    frame()
    expect(asked).toHaveLength(1)
  })

  describe('at the edges where a page loads them', () => {
    /** Moves the note so far east of the middle of what the reader sees. */
    const east = (made: NodeItem, by: number): void => {
      act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, doc: { ...made, position: { x: inMiddle().x + by, z: inMiddle().z } } } } })))
      frame()
      frame()
    }
    /** A line of the note so many pixels high. */
    const lineHigh = (made: NodeItem, pixels: number): void => {
      look(pixels / made.style.fontSize)
      frame()
      frame()
    }
    /** How far east the edge of what `near` sees is, and how far the room of the note reaches from its middle. */
    const edges = (made: NodeItem): { edge: number; reach: number } => {
      const room = faceLabelBox('note', made.size, made.style.fontSize)
      return { edge: stageFrame.width / 2 / 0.6, reach: Math.hypot(room.maxWidth, room.maxHeight) / 2 }
    }
    const underTheFloor = (PICTURES_FLOOR + PAGE_FLOOR) / 2

    it('stay a margin under the floor of a line and a margin past the edge of what is seen: a page that crosses an edge and comes back loads nothing again', async () => {
      const made = pictured('doc', 'Head\n\n![one](picture 1)', [SMALL])
      const { edge, reach } = edges(made)
      mount(['doc'])
      near()
      asked[0].read(40, 30)
      lineHigh(made, underTheFloor)
      await turn()
      expect(living()).toBe(1)
      near()
      east(made, edge + reach * 1.25)
      await turn()
      expect(living()).toBe(1)
      east(made, 0)
      expect(asked).toHaveLength(1)
      east(made, edge + reach * 2)
      await turn()
      expect(living()).toBe(0)
    })

    it('are not loaded by a page that comes no nearer than the margins', () => {
      const made = pictured('doc', 'Head\n\n![one](picture 1)', [SMALL])
      const { edge, reach } = edges(made)
      mount(['doc'])
      lineHigh(made, underTheFloor)
      expect(load).not.toHaveBeenCalled()
      east(made, edge + reach * 1.25)
      near()
      expect(load).not.toHaveBeenCalled()
    })
  })

  it('give the texture back when the note is gone', async () => {
    pictured('doc', '![one](picture 1)', [SMALL])
    mount(['doc'])
    near()
    expect(living()).toBe(1)
    mount([])
    await turn()
    expect(living()).toBe(0)
  })

  describe('where a stage shows more of them than hold a texture at once', () => {
    /** Two notes more than the count, each a little farther from the middle of what the reader sees. */
    const ids = Array.from({ length: PICTURES_ON_STAGE + 2 }, (_, at) => `doc ${at}`)
    const others = ids.slice(1)
    const farthest = ids.slice(-2)
    /** The one picture of each note: every one another, and its room wide enough for a sentence. */
    const pictureOfNote = (id: string): string => png(400 + ids.indexOf(id), 300)
    const waiting = (among = ids): string[] => among.filter((id) => texts(id).some((one) => one.text === PICTURES_WAIT))
    const loadedOf = (id: string): boolean => asked.some((one) => one.src === pictureOfNote(id) && vi.mocked(one.texture.dispose).mock.calls.length === 0)

    beforeEach(() => {
      ids.forEach((id, at) => pictured(id, '![one](picture 1)', [pictureOfNote(id)], { x: inMiddle().x + at / 2, z: inMiddle().z }))
      mount(ids)
      near()
      frame()
    })

    it('load the nearest forty-eight alone: each page without its picture keeps the plate and says once to zoom in', () => {
      expect(living()).toBe(PICTURES_ON_STAGE)
      expect(ids.filter((id) => !loadedOf(id))).toEqual(farthest)
      expect(waiting()).toEqual(farthest)
      expect(farthest.map((id) => pictures(id).map((one) => one.drawn))).toEqual([[false], [false]])
    })

    it('count the pictures that wait as bare on their stage, each with its note', () => {
      expect(picturesLeftBare(state().scene)).toBe(2)
      expect(picturesLeftBare(state().scene, (shape) => shape === farthest[0])).toBe(1)
      expect(picturesLeftBare(state().scene, (shape) => shape === ids[0])).toBe(0)
      mount(ids.slice(0, PICTURES_ON_STAGE))
      expect(picturesLeftBare(state().scene)).toBe(0)
    })

    it('keep the plate bare and count on while a picture of the stage is taken: the sentence is for a person at the stage', () => {
      act(() => useUI.setState({ exporting: true }))
      expect(waiting()).toEqual([])
      expect(farthest.map((id) => pictures(id).map((one) => one.drawn))).toEqual([[false], [false]])
      expect(picturesLeftBare(state().scene)).toBe(2)
      act(() => useUI.setState({ exporting: false }))
      expect(waiting()).toEqual(farthest)
    })

    it('load the picture of the note in hand before those of nearer notes', async () => {
      act(() => useUI.getState().select({ nodeIds: [farthest[1]], edgeIds: [] }))
      near()
      frame()
      await turn()
      expect(living()).toBe(PICTURES_ON_STAGE)
      expect(loadedOf(farthest[1])).toBe(true)
      expect(waiting()).toEqual([ids[PICTURES_ON_STAGE - 1], farthest[0]])
    })

    it('load the picture of a farther note when a nearer note is gone', async () => {
      mount(others)
      near()
      frame()
      await turn()
      expect(living()).toBe(PICTURES_ON_STAGE)
      expect(waiting(others)).toEqual([farthest[1]])
    })
  })

  it('say nothing of zooming in on a page that is far: its plates stand alone', () => {
    const made = pictured('doc', '![one](picture 1)', [SMALL])
    mount(['doc'])
    far(made)
    expect(texts('doc').map((one) => one.text)).not.toContain(PICTURES_WAIT)
    near()
    expect(texts('doc').map((one) => one.text)).not.toContain(PICTURES_WAIT)
  })

  it('share one texture where two notes show the same picture', () => {
    pictured('a', '![one](picture 1)', [SMALL])
    pictured('b', '![one](picture 1)', [SMALL])
    mount(['a', 'b'])
    near()
    expect(asked).toHaveLength(1)
  })

  it('stand whole in a room of their own from the top left of the page, never wider than the room of the note, with the next row under it', () => {
    const made = pictured('doc', '![wide](picture 1)\n\nAfter', [WIDE])
    mount(['doc'])
    near()
    const size = made.style.fontSize
    const room = faceLabelBox('note', made.size, size)
    const { width, height } = pictureRoom({ src: WIDE, measure: { width: 400, height: 300 } }, size, room.maxWidth)
    expect(width).toBeLessThanOrEqual(room.maxWidth)
    // The plate keeps the room while the picture loads: nothing moves when it has.
    for (const loaded of [false, true]) {
      if (loaded) asked[0].read(400, 300)
      frame()
      const [one] = pictures('doc')
      expect(one.drawn).toBe(loaded)
      expect(one.opacity).toBeCloseTo(loaded ? 1 : PLATE_OPACITY)
      expect(one.width).toBeCloseTo(width)
      expect(one.height).toBeCloseTo(height)
      expect(one.x).toBeCloseTo(-room.maxWidth / 2 + width / 2)
      expect(one.z).toBeCloseTo(-room.maxHeight / 2 + height / 2)
      expect(texts('doc').find((one) => one.text === 'After')?.z).toBeCloseTo(-room.maxHeight / 2 + height + size * BLOCK_GAP)
    }
  })

  it('are fitted inside their room where the browser reads another proportion than the first bytes said: never stretched, never cut', () => {
    pictured('doc', '![one](picture 1)', [SMALL])
    mount(['doc'])
    near()
    asked[0].read(30, 40)
    frame()
    const [one] = pictures('doc')
    expect(one.height).toBeCloseTo(30)
    expect(one.width).toBeCloseTo(22.5)
  })

  it.each([
    ['is over the bound of an image', HUGE_PHOTO, PICTURE_TOO_LARGE],
    ['says more pixels than a note draws', png(2049, 2048), PICTURE_TOO_LARGE],
    ['is gone', '', PICTURE_MISSING],
  ])('make no texture of one that %s: the loader is handed nothing and its place says why', (_, held, why) => {
    pictured('doc', '![a chart](picture 1)', [held])
    mount(['doc'])
    near()
    expect(load).not.toHaveBeenCalled()
    expect(pictures('doc')).toEqual([])
    expect(texts('doc').map((one) => one.text).join(' ').replace(/\s+/g, ' ')).toContain(why)
  })

  it('hand the loader no JPEG whose first bytes say no size: its plate says what a person can do, not that the picture is missing', () => {
    pictured('doc', '![a chart](picture 1)', [photoAddress(Uint8Array.from([0xff, 0xd8, 0xff, 0xfe, 0, 2, 0x41, 0x42]), 'image/jpeg')])
    mount(['doc'])
    near()
    expect(load).not.toHaveBeenCalled()
    expect(pictures('doc').map((one) => one.drawn)).toEqual([false])
    const said = texts('doc').map((one) => one.text)
    expect(said).toContain(PICTURE_UNSIZED)
    expect(said).not.toContain(PICTURE_MISSING)
  })

  it('say that one is too large to draw where the browser read more pixels than a note draws, whatever its first bytes said: the plate stays', () => {
    pictured('doc', '![wide](picture 1)', [WIDE])
    mount(['doc'])
    near()
    asked[0].read(3000, 3000)
    frame()
    expect(asked[0].texture.image).toBeNull()
    expect(texts('doc').map((one) => one.text)).toContain(PICTURE_TOO_LARGE)
    expect(pictures('doc').map((one) => one.drawn)).toEqual([false])
  })

  // No file that was read holds such an entry; a note in memory that does is handed to no loader either.
  it.each([
    ['an address of a server', 'https://pictures.example/chart.png'],
    ['an SVG picture', svgAddress(HONEST)],
  ])('hand the loader nothing of %s among the pictures of a note', (_, held) => {
    pictured('doc', 'Plan\n\n![a chart](picture 1)', [held])
    mount(['doc'])
    near()
    expect(texts('doc').map((one) => one.text)).toContain('Plan')
    expect(load).not.toHaveBeenCalled()
    expect(pictures('doc')).toEqual([])
  })

  it('say in the room of one that the browser cannot read that it is missing, and keep the plate', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    pictured('doc', '![wide](picture 1)', [WIDE])
    mount(['doc'])
    near()
    expect(texts('doc').map((one) => one.text)).not.toContain(PICTURE_MISSING)
    asked[0].unread()
    frame()
    expect(texts('doc').map((one) => one.text)).toContain(PICTURE_MISSING)
    expect(pictures('doc').map((one) => one.drawn)).toEqual([false])
    expect(said.mock.calls).toEqual([[expect.stringContaining('a sticky note holds a picture that could not be read')]])
    said.mockRestore()
  })

  it.each([
    ['in which nothing can be seen is missing', 400, 300, 0, PICTURE_MISSING],
    ['of which a browser read a hairline, another picture than its first bytes say, is too large', 1, 3000, 255, PICTURE_TOO_LARGE],
  ])('say that one %s, once it has loaded: its room does not stand empty', (_, width, height, seen, says) => {
    strength = seen
    pictured('doc', '![wide](picture 1)', [WIDE])
    mount(['doc'])
    near()
    asked[0].read(width, height)
    frame()
    expect(texts('doc').map((one) => one.text)).toContain(says)
    expect(pictures('doc').map((one) => one.drawn)).toEqual([false])
  })

  /** Two pictures under a line: more than a stock note holds at their own sizes. */
  const TWO = 'Yard\n\n![wide](picture 1)\n\n![small](picture 2)'

  const SQUARE = png(100, 100)

  it('are all drawn where they have no room at their own sizes: smaller by one measure, each in its own proportion, to the foot of the page, and no dots', () => {
    const made = pictured('doc', TWO, [WIDE, SQUARE])
    mount(['doc'])
    near()
    expect(asked.map((one) => one.src)).toEqual([WIDE, SQUARE])
    asked[0].read(400, 300)
    asked[1].read(100, 100)
    frame()
    const size = made.style.fontSize
    const room = faceLabelBox('note', made.size, size)
    const own = pictureRoom({ src: WIDE, measure: { width: 400, height: 300 } }, size, room.maxWidth)
    const [wide, small] = pictures('doc')
    expect([wide.drawn, small.drawn]).toEqual([true, true])
    expect(wide.width / wide.height).toBeCloseTo(4 / 3)
    expect(small.width).toBeCloseTo(small.height)
    expect(wide.height).toBeLessThan(own.height)
    expect(small.height / 100).toBeCloseTo(wide.height / own.height)
    expect(small.height).toBeGreaterThanOrEqual(size * LEAST_HIGH)
    expect(small.z + small.height / 2).toBeCloseTo(room.maxHeight / 2)
    expect(wide.x - wide.width / 2).toBeCloseTo(-room.maxWidth / 2)
    expect(texts('doc').map((one) => one.text)).toEqual(['Yard'])
  })

  it('take one size once the text above them has said how high it is, and keep it however often it says so again', () => {
    laying.later = true
    pictured('doc', TWO, [WIDE, SQUARE])
    mount(['doc'])
    near()
    const heights = (): number[] => pictures('doc').map((one) => one.height)
    const before = heights()
    expect(before).toHaveLength(2)
    const says = laying.waiting.splice(0)
    act(() => says.forEach((say) => say()))
    frame()
    const after = heights()
    // The stand-in text is higher than the tables know: the pictures give it that room.
    expect(after[0]).toBeLessThan(before[0])
    for (let again = 0; again < 3; again++) {
      act(() => [...says, ...laying.waiting.splice(0)].forEach((say) => say()))
      frame()
      expect(heights()).toEqual(after)
    }
  })

  it('are never drawn in part: of four that do not all fit the page ends with the dots before the first that does not, and that one is not loaded', () => {
    const four = [png(400, 300), png(400, 301), png(400, 302), png(400, 303)]
    pictured('doc', four.map((_, at) => `![chart ${at + 1}](picture ${at + 1})`).join('\n\n'), four)
    mount(['doc'])
    near()
    expect(asked.map((one) => one.src)).toEqual(four.slice(0, pictures('doc').length))
    expect(pictures('doc').length).toBeLessThan(4)
    expect(texts('doc').map((one) => one.text)).toEqual([DOTS])
  })
})
