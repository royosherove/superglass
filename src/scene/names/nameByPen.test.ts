import { describe, expect, it } from 'vitest'
import { FREEHAND_NAME_LINES, FREEHAND_NAMES, freehandLoad, freehandNames, freehandPlan, freehandSet, nameByHand } from '../../freehand/on'
import { nameSeed, penWidth, penWords } from '../../freehand/penWords'
import { createDocument, createNode } from '../../model/defaults'
import { CODE_INKS } from '../../look/labelInks'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import type { ArchDocument, NodeItem } from '../../model/types'
import type { Plate } from '../factory/plate'
import { bundledAdvance } from '../nodes/fontMetrics'
import { nameLoadOf } from '../nodes/nameLoad'
import { penSeedOfName, strokePenName } from './nameByPen'
import { NAME_BLEED, paintName } from './namePaint'
import type { NameWords } from './namePaint'
import { NAME_LINE, NAME_PAD, NAME_RIM } from './nameRules'

const BY_HAND = freehandSet() ?? ''
const INK = '#1c2430'
const GROUND = '#f4f1ea'

/** A drawing under a set, with one shape as told. */
function drawing(more: Omit<Partial<NodeItem>, 'style'> & { style?: Partial<NodeItem['style']> } = {}, set = BY_HAND): { doc: ArchDocument; node: NodeItem } {
  const doc = createDocument('Bakery')
  doc.settings.shapeTheme = set
  const made = createNode({ id: 'oven', kind: more.kind ?? 'box', x: 0, z: 0, layerId: doc.layers[0].id, label: 'Oven no. 3' })
  const node = { ...made, ...more, style: { ...made.style, fontSize: 15, ...more.style } } as NodeItem
  doc.nodes[node.id] = node
  return { doc, node }
}
const seedIn = ({ doc, node }: { doc: ArchDocument; node: NodeItem }, drawnAt = node.style.fontSize, wrapAt = 400) => penSeedOfName(nameLoadOf(doc), { node, drawnAt, wrapAt, ink: INK, ground: GROUND })

describe('which readable names the pen writes', () => {
  it('are those whose name in the drawing it writes: a box, a zone, a name of several lines, one with an accent', () => {
    const cases = [drawing(), drawing({ kind: 'zone' }), drawing({ label: 'Oven\nthree\nfour doors' }), drawing({ label: `Caf${String.fromCharCode(233)}` })]
    for (const one of cases) expect(seedIn(one), one.node.label).toBe(nameSeed('oven'))
  })

  it('are none under another set, of a note, in code letters, in several inks, over a line of a link or an id, or with a letter that the pen lacks', () => {
    const cases: Record<string, ReturnType<typeof drawing>> = {
      'another set': drawing({}, 'default'),
      note: drawing({ kind: 'note' }),
      mono: drawing({ style: { font: 'mono' } }),
      inks: drawing({ style: { inks: CODE_INKS } }),
      link: drawing({ concept: LINKED_DIAGRAM_CONCEPT, linkedDiagram: 'mill.superglass.json' }),
      hebrew: drawing({ label: `Oven ${String.fromCharCode(1488)}` }),
    }
    for (const [what, one] of Object.entries(cases)) expect(seedIn(one), what).toBeUndefined()
  })

  it('are asked at the size that the drawing draws the name at, not at the size that it is read at', () => {
    expect(seedIn(drawing(), 12)).toBe(nameSeed('oven'))
    expect(seedIn(drawing(), 11.9)).toBeUndefined()
  })

  it('of a bar of a Sankey are those of the words beside it: by the pen where these are, whatever the bar says of its own name', () => {
    const { doc, node } = drawing({ style: { font: 'mono' } })
    const beside = (besideByPen: boolean, one = node) => penSeedOfName(nameLoadOf(doc), { node: one, drawnAt: 14, wrapAt: 400, ink: INK, ground: GROUND, besideByPen })
    expect([beside(true), beside(false), beside(false, drawing().node)]).toEqual([nameSeed('oven'), undefined, undefined])
  })

  it('are asked of the whole label: a label that the pen does not write has no readable first line by the pen', () => {
    expect(seedIn(drawing({ label: `Oven\nthree\n${String.fromCharCode(1488)}` }))).toBeUndefined()
  })

  it('are none of a name that its room breaks into more lines than the pen lays', () => {
    const label = Array.from({ length: FREEHAND_NAME_LINES + 1 }, () => 'by').join(' ')
    expect(seedIn(drawing({ label }), 15, 400)).toBe(nameSeed('oven'))
    expect(seedIn(drawing({ label }), 15, 16)).toBeUndefined()
  })

  it('are none in a drawing whose names weigh too much for the pen', () => {
    const { doc, node } = drawing()
    for (let k = 0; freehandNames({ nodes: { ...doc.nodes }, edges: doc.edges }) <= FREEHAND_NAMES; k += 100) {
      for (let at = k; at < k + 100; at++) doc.nodes[`n${at}`] = { ...node, id: `n${at}`, label: 'Cooling tunnel number eighty eight' }
      doc.nodes = { ...doc.nodes }
    }
    expect(freehandPlan(doc.settings, freehandLoad(doc))).not.toBeNull()
    expect(seedIn({ doc, node })).toBeUndefined()
  })

  it('get the answer of the one place for the name of the drawing', () => {
    for (const one of [drawing(), drawing({ kind: 'note' }), drawing({ kind: 'person' }), drawing({}, 'default')]) {
      const { doc, node } = one
      const plan = freehandPlan(doc.settings, freehandLoad(doc))
      expect(seedIn(one) !== undefined).toBe(nameByHand(plan, freehandNames(doc), { words: node.label, kind: node.kind, inks: false, size: 15 }))
    }
  })

  it('are asked by the very same load while nothing of it changed', () => {
    const { doc, node } = drawing()
    const first = nameLoadOf(doc)
    expect(nameLoadOf({ ...doc, nodes: { ...doc.nodes } }, first)).toBe(first)
    expect(nameLoadOf({ ...doc, nodes: { ...doc.nodes, more: { ...node, id: 'more' } } }, first)).not.toBe(first)
    expect(nameLoadOf({ ...doc, settings: { ...doc.settings, shapeTheme: 'default' } }, first)).toEqual({ plan: null, names: 0 })
  })
})

/** One stroke of the path on the canvas, with the pen that was set then. */
interface Stroked {
  path: number[][]
  colour: string
  width: number
  blur: number
  cap: string
  join: string
}

/** A plate whose canvas notes each stroke with its path, and each printed line. */
function notingPlate(): { plate: Plate; strokes: Stroked[]; printed: string[]; size: { x: number; y: number } } {
  const strokes: Stroked[] = []
  const printed: string[] = []
  const size = { x: 0, y: 0 }
  let path: number[][] = []
  const context = {
    strokeStyle: '',
    fillStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    lineWidth: 1,
    lineJoin: '',
    lineCap: '',
    font: '',
    globalAlpha: 1,
    setTransform: () => undefined,
    clearRect: () => undefined,
    fillRect: () => undefined,
    beginPath: () => {
      path = []
    },
    moveTo: (...to: number[]) => path.push(to),
    bezierCurveTo: (...to: number[]) => path.push(to),
    stroke() {
      strokes.push({ path, colour: this.strokeStyle, width: this.lineWidth, blur: this.shadowBlur, cap: this.lineCap, join: this.lineJoin })
    },
    strokeText: (text: string) => printed.push(`rim ${text}`),
    fillText: (text: string) => printed.push(text),
  }
  const plate = {
    canvas: { width: 0, height: 0, getContext: () => context },
    texture: { needsUpdate: false, dispose: () => undefined },
    uniforms: { size: { value: { set: (x: number, y: number) => Object.assign(size, { x, y }) } }, uvScale: { value: { set: () => undefined } } },
    painted: '',
  } as unknown as Plate
  return { plate, strokes, printed, size }
}

const name = (more: Partial<NameWords> = {}): NameWords => ({ lines: ['Proof', 'box 2'], size: 11, bold: false, italic: false, ink: INK, rim: GROUND, align: 'left', resolution: 2, pen: nameSeed('oven'), ...more })

describe('a readable name by the pen on its plate', () => {
  it('is the same curves twice, wide in the colour behind the words and then in the ink, with round ends, and no printed letter', () => {
    for (const bold of [false, true]) {
      const { plate, strokes, printed } = notingPlate()
      paintName(plate, name({ bold }))
      expect(printed).toEqual([])
      expect(strokes).toHaveLength(2)
      const [rim, ink] = strokes
      expect(rim.path).toEqual(ink.path)
      expect(rim).toMatchObject({ colour: GROUND, blur: 1.5, cap: 'round', join: 'round' })
      expect(ink).toMatchObject({ colour: INK, blur: 0, width: penWidth(11, bold), cap: 'round', join: 'round' })
      // As far past the line of the pen as the rim of a printed name goes past its letters.
      expect(rim.width - ink.width).toBeCloseTo(NAME_RIM * 2 - 1.5, 9)
    }
  })

  it('has the strokes of the name of the drawing, smaller, each line on the base line of the printed one', () => {
    const { plate, strokes } = notingPlate()
    paintName(plate, name())
    const own = penWords(['Proof', 'box 2'], 15, 'regular', nameSeed('oven'), bundledAdvance)
    if (!own) throw new Error('the pen lays no such name')
    const curves = strokes[1].path.filter((step) => step.length === 6)
    const expected = own.flatMap(({ cubics }, index) =>
      Array.from({ length: cubics.length / 8 }, (_, at) =>
        [...cubics.subarray(at * 8 + 2, at * 8 + 8)].map((value, k) => (k % 2 === 0 ? NAME_BLEED + NAME_PAD + (value * 11) / 15 : NAME_BLEED + NAME_PAD + index * 11 * NAME_LINE + 11 * 0.93 - (value * 11) / 15)),
      ),
    )
    expect(curves).toHaveLength(expected.length)
    curves.forEach((step, at) => step.forEach((value, k) => expect(value).toBeCloseTo(expected[at][k], 6)))
  })

  it('takes the block and the plate of the printed name', () => {
    for (const more of [{}, { bold: true }, { align: 'center' }, { tie: 'left' }] as Partial<NameWords>[]) {
      const pen = notingPlate()
      const print = notingPlate()
      expect(paintName(pen.plate, name(more))).toEqual(paintName(print.plate, name({ ...more, pen: undefined })))
      expect(pen.size).toEqual(print.size)
      expect(print.printed).toHaveLength(4)
      expect(print.strokes).toHaveLength(0)
    }
  })

  it('is painted once for the same words, and anew when it changes to the usual letters and back', () => {
    const { plate, strokes, printed } = notingPlate()
    paintName(plate, name())
    paintName(plate, name())
    expect(strokes).toHaveLength(2)
    paintName(plate, name({ pen: undefined }))
    expect(printed).toEqual(['rim Proof', 'rim box 2', 'Proof', 'box 2'])
    paintName(plate, name())
    expect(strokes).toHaveLength(4)
  })

  it('is printed whole where the pen does not lay its words', () => {
    const { plate, strokes, printed } = notingPlate()
    paintName(plate, name({ lines: [`Oven ${String.fromCharCode(1488)}`] }))
    expect(strokes).toHaveLength(0)
    expect(printed).toHaveLength(2)
  })
})

describe('a line that the pen would lay wider than its usual letters', () => {
  /** The curves of one line of a width on a canvas that notes the numbers of its path. */
  function laid(room: number, align: 'left' | 'center'): { xs: number[]; width: number } {
    const lines = ['Oven door']
    const [own] = penWords(lines, 11, 'regular', nameSeed('oven'), bundledAdvance) ?? []
    const xs: number[] = []
    const context = { beginPath: () => undefined, moveTo: (x: number) => xs.push(x), bezierCurveTo: (x1: number, _y1: number, x2: number, _y2: number, x: number) => xs.push(x1, x2, x), stroke: () => undefined }
    strokePenName(context as unknown as CanvasRenderingContext2D, { seed: nameSeed('oven'), lines, size: 11, bold: false, italic: false, ink: INK, rim: GROUND, widths: [room], leftOf: (width) => (align === 'left' ? 0 : -width / 2), baseline: () => 0 })
    return { xs, width: own.width }
  }

  it('is drawn narrower to the width of those, from the same left end or about the same middle', () => {
    const whole = laid(0, 'left')
    const room = whole.width * 0.9
    laid(room, 'left').xs.forEach((x, at) => expect(x).toBeCloseTo(whole.xs[at] * 0.9, 9))
    laid(room, 'center').xs.forEach((x, at) => expect(x).toBeCloseTo((whole.xs[at] - whole.width / 2) * 0.9, 9))
  })

  it('is left as it is where it has the room', () => {
    const whole = laid(0, 'left')
    expect(laid(whole.width + 5, 'left').xs).toEqual(whole.xs)
  })
})
