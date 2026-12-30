import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { FILL_DIRECTIONS, shapeFillRun } from '../model/fillRun'
import type { ArchDocument, NodeStyle } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'

/**
 * An operation lays a gradient on a shape and takes it off by three words of its style: `fillFrom`, `fillTo` and
 * `fillDirection`. The fill is then the middle of the two colours and is written by the app.
 */

type Op = Record<string, unknown>

/** Two unlike ends, the fill of every shape of the yard, and a third colour. */
const MOSS = '#4a6b3c'
const FOAM = '#cfe8dc'
const PEAT = '#5b4636'
const RUST = '#a4502c'
const ENDS = { fillFrom: MOSS, fillTo: FOAM }
const WORDS = ['fillFrom', 'fillTo', 'fillDirection'] as const

/** The kinds of the yard that draw no gradient, each under its id. */
const DRAWS_NONE = { drum: 'cylinder', slip: 'note' } as const
/** Every shape of the yard that is no box and no icon: the kinds that draw no gradient, and a zone, whose floor draws one. */
const BESIDE_THE_CRATE = { ...DRAWS_NONE, pen: 'zone' } as const

/** A yard: a box `crate`, a can `drum`, a sticky note `slip`, a zone `pen` and an icon `belt`, each in one fill. */
function yard(): ArchDocument {
  const plain = { style: { fill: PEAT } }
  return applyOps(createDocument('Yard'), [
    { op: 'addShape', id: 'crate', kind: 'box', label: 'Crate', ...plain },
    ...Object.entries(BESIDE_THE_CRATE).map(([id, kind]) => ({ op: 'addShape', id, kind, label: id, ...plain })),
    { op: 'addShape', id: 'belt', concept: 'queue', label: 'Belt', ...plain },
  ]).doc
}

/** A yard of this many boxes more, `b0` and so on, each in a fill that no other has. */
function yardOf(boxes: number): ArchDocument {
  const fillOf = (at: number): string => `#${(0x202020 + at * 37).toString(16)}`
  return applyOps(yard(), Array.from({ length: boxes }, (_, at) => ({ op: 'addShape', id: `b${at}`, kind: 'box', label: `Box ${at}`, style: { fill: fillOf(at) } }))).doc
}

/** The rule that finds the boxes of `yardOf` and not the crate. */
const BOXES = { kind: 'box', not: { among: ['crate'] } }

const styled = (doc: ArchDocument, style: Op, shape = 'crate') => applyOps(doc, [{ op: 'updateShape', shape, style }])
const styleOf = (doc: ArchDocument, id = 'crate'): NodeStyle => doc.nodes[id].style
const wordsOf = (doc: ArchDocument, id = 'crate'): string[] => WORDS.filter((word) => word in styleOf(doc, id))

/** The lines of an answer that speak of a gradient. */
const ofGradient = (warnings: string[]): string[] => warnings.filter((line) => /gradient/.test(line))

/** What a batch is refused with; nothing where it is taken. */
function refusal(doc: ArchDocument, ...ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

const refusedStyle = (doc: ArchDocument, style: Op, shape = 'crate'): string => refusal(doc, { op: 'updateShape', shape, style })

/** The yard with a gradient on the crate, from moss into foam. */
const running = (more: Op = {}): ArchDocument => styled(yard(), { ...ENDS, ...more }).doc

/** The fill that the app writes for moss into foam. */
const BETWEEN = styleOf(running()).fill

describe('both ends by updateShape on a plain box', () => {
  it('lay the gradient: the fill is their middle and the answer names the fill that was written', () => {
    const { doc, warnings } = styled(yard(), { ...ENDS, fillDirection: 'right' })
    expect(styleOf(doc)).toMatchObject({ ...ENDS, fillDirection: 'right' })
    expect(shapeFillRun(doc.nodes.crate)).toMatchObject({ direction: 'right', stops: [{ offset: 0, color: MOSS }, { offset: 1, color: FOAM }] })
    expect([MOSS, FOAM, PEAT]).not.toContain(BETWEEN)
    expect(warnings).toEqual([`ops[0] (updateShape): A gradient was laid on 1 shape: its "fill" is now the middle of the two colours, ${BETWEEN}, written by the app.`])
  })

  it('on many shapes are said in one line that counts them', () => {
    const { doc, warnings } = applyOps(yardOf(3), [{ op: 'updateShape', shapes: ['b0', 'b1', 'b2'], style: ENDS }])
    expect(['b0', 'b1', 'b2'].map((id) => styleOf(doc, id).fill)).toEqual([BETWEEN, BETWEEN, BETWEEN])
    expect(warnings).toEqual([`ops[0] (updateShape): A gradient was laid on 3 shapes: the "fill" of each is now the middle of its two colours, written by the app (${BETWEEN} on the first).`])
  })

  it('stay in a file: the three words come back as they were written', () => {
    const doc = running({ fillDirection: 'up' })
    expect(parseDocument(serializeDocument(doc)).doc.nodes.crate.style).toEqual(styleOf(doc))
    expect(wordsOf(doc)).toEqual([...WORDS])
  })
})

describe('fillDirection', () => {
  it.each(['right', 'up', 'left'] as const)('%s is kept', (direction) => {
    const doc = running({ fillDirection: direction })
    expect(styleOf(doc).fillDirection).toBe(direction)
    expect(shapeFillRun(doc.nodes.crate)?.direction).toBe(direction)
  })

  it('down takes the word off', () => {
    const doc = styled(running({ fillDirection: 'left' }), { fillDirection: 'down' }).doc
    expect(wordsOf(doc)).toEqual(['fillFrom', 'fillTo'])
    expect(shapeFillRun(doc.nodes.crate)?.direction).toBe('down')
  })

  it('any other word is refused with the four', () => {
    expect(refusedStyle(yard(), { ...ENDS, fillDirection: 'slant' })).toContain(`"style.fillDirection" must be one of ${FILL_DIRECTIONS.map((word) => `"${word}"`).join(', ')}`)
  })

  it('a word that a file brought and this build does not know stays on the shape and is in no sentence', () => {
    const brought = running()
    brought.nodes.crate.style.fillDirection = 'spiral'
    const turned = styled(brought, { fillTo: RUST })
    expect(styleOf(turned.doc)).toMatchObject({ fillFrom: MOSS, fillTo: RUST, fillDirection: 'spiral' })
    const said = [
      ...turned.warnings,
      ...styled(brought, { fill: RUST }).warnings,
      ...styled(brought, { fillTo: null }).warnings,
      ...styled(brought, ENDS, 'drum').warnings,
      refusedStyle(brought, { fillFrom: null }),
      refusedStyle(brought, { fill: RUST, fillTo: FOAM }),
    ]
    expect(said.filter((line) => line.includes('spiral'))).toEqual([])
    expect(said.every((line) => line !== '')).toBe(true)
  })
})

describe('fillTo alone', () => {
  it('starts at the colour that the shape has where nothing runs', () => {
    const doc = styled(yard(), { fillTo: FOAM }).doc
    expect(styleOf(doc)).toMatchObject({ fillFrom: PEAT, fillTo: FOAM })
    expect(shapeFillRun(doc.nodes.crate)?.stops.map((stop) => stop.color)).toEqual([PEAT, FOAM])
  })

  it('leaves the first colour of a gradient that stands', () => {
    const doc = styled(running(), { fillTo: RUST }).doc
    expect(styleOf(doc)).toMatchObject({ fillFrom: MOSS, fillTo: RUST })
    expect(styleOf(doc).fill).not.toBe(BETWEEN)
    expect(shapeFillRun(doc.nodes.crate)?.stops.map((stop) => stop.color)).toEqual([MOSS, RUST])
  })
})

describe('fillFrom alone and fillDirection alone', () => {
  it.each([{ fillFrom: MOSS }, { fillDirection: 'right' }, { fillFrom: MOSS, fillDirection: 'up' }])('%j is refused on a shape with no gradient, and the sentence says what to send', (style) => {
    expect(refusedStyle(yard(), style)).toBe('ops[0] (updateShape): "Crate" (crate) shows no gradient to change: send "style.fillTo" to lay one (with "style.fillFrom", or it starts at the colour that the shape has).')
  })

  it('fillFrom changes the start of a gradient that stands, and the middle is written again', () => {
    const doc = styled(running(), { fillFrom: RUST }).doc
    expect(styleOf(doc)).toMatchObject({ fillFrom: RUST, fillTo: FOAM })
    expect(styleOf(doc).fill).not.toBe(BETWEEN)
    expect(shapeFillRun(doc.nodes.crate)?.stops.map((stop) => stop.color)).toEqual([RUST, FOAM])
  })

  it('fillDirection turns a gradient that stands: both ends and the middle stay, and nothing is said', () => {
    const { doc, warnings } = styled(running(), { fillDirection: 'left' })
    expect(styleOf(doc)).toMatchObject({ ...ENDS, fill: BETWEEN, fillDirection: 'left' })
    expect(shapeFillRun(doc.nodes.crate)?.direction).toBe('left')
    expect(warnings).toEqual([])
  })
})

describe('fill beside a word of a gradient', () => {
  it.each([{ fillTo: FOAM }, { fillFrom: MOSS, fillTo: FOAM }, { fillDirection: 'right' }])('is refused beside %j with the one sentence', (words) => {
    expect(refusedStyle(running(), { fill: RUST, ...words })).toBe('ops[0] (updateShape): "style.fill" is not sent beside "fillFrom", "fillTo" or "fillDirection": the fill of a gradient is the middle of its two colours and is written by the app. Leave "style.fill" out.')
  })
})

describe('fill alone on a shape that has a gradient', () => {
  it('makes one colour, takes the three words off and says so in one line', () => {
    const { doc, warnings } = styled(running({ fillDirection: 'up' }), { fill: 'teal' })
    expect(styleOf(doc).fill).toBe('#1fc8b8')
    expect(wordsOf(doc)).toEqual([])
    expect(warnings).toEqual(['ops[0] (updateShape): "fill" made 1 shape one colour: the gradient that it had was taken off.'])
  })

  it('by a rule over 1,000 shapes is still one line, with the count', () => {
    const laid = applyOps(yardOf(1000), [{ op: 'updateWhere', shapes: BOXES, set: { style: ENDS } }]).doc
    const { doc, warnings } = applyOps(laid, [{ op: 'updateWhere', shapes: BOXES, set: { style: { fill: RUST } } }])
    expect(Object.values(doc.nodes).filter((node) => node.style.fill === RUST && !('fillTo' in node.style))).toHaveLength(1000)
    expect(ofGradient(warnings)).toEqual(['ops[0] (updateWhere): "fill" made 1000 shapes one colour: the gradient that they had was taken off.'])
  })

  it('says nothing on a shape that has none', () => {
    expect(styled(yard(), { fill: RUST }).warnings).toEqual([])
  })
})

describe('fillTo null', () => {
  it('gives the first colour as it was written and takes the three words off', () => {
    const { doc, warnings } = styled(running({ fillDirection: 'right' }), { fillTo: null })
    expect(styleOf(doc).fill).toBe(MOSS)
    expect(wordsOf(doc)).toEqual([])
    expect(warnings).toEqual([])
  })

  it('after a gradient was laid in the same batch leaves the document to the byte', () => {
    const before = yard()
    const set = { op: 'updateShape', shape: 'crate', style: { fillTo: FOAM, fillDirection: 'left' } }
    const { doc } = applyOps(before, [set, { op: 'updateShape', shape: 'crate', style: { fillTo: null } }])
    expect(serializeDocument(doc)).toBe(serializeDocument(before))
  })

  it('changes nothing where no gradient stands, and is no refusal', () => {
    const before = yard()
    const { doc, warnings } = styled(before, { fillTo: null })
    expect(serializeDocument(doc)).toBe(serializeDocument(before))
    expect(warnings).toEqual([])
  })

  it.each(['fillFrom', 'fillDirection'])('null at %s is refused and names fillTo null', (word) => {
    expect(refusedStyle(running(), { [word]: null })).toBe(`ops[0] (updateShape): "style.${word}" takes no null: "style.fillTo": null takes the gradient off, and "fillFrom" and "fillDirection" go with it.`)
  })

  it.each([{ fillFrom: MOSS }, { fillDirection: 'up' }])('is refused beside %j', (words) => {
    expect(refusedStyle(running(), { fillTo: null, ...words })).toBe('ops[0] (updateShape): "style.fillTo": null takes the gradient off: leave "fillFrom" and "fillDirection" out with it.')
  })
})

describe('each end', () => {
  it.each([
    ['a stock colour name', 'sky', '#45b6ff'],
    ['a hex colour of three digits', '#9CF', '#9cf'],
    ['a hex colour of six digits', '#2B4C6F', '#2b4c6f'],
  ])('as %s is a hex colour in the file', (_what, sent, kept) => {
    const first = styled(yard(), { fillFrom: sent, fillTo: FOAM }).doc
    const last = styled(yard(), { fillFrom: MOSS, fillTo: sent }).doc
    expect([styleOf(first).fillFrom, styleOf(last).fillTo]).toEqual([kept, kept])
    expect(shapeFillRun(first.nodes.crate)).toBeDefined()
    expect(parseDocument(serializeDocument(last)).doc.nodes.crate.style.fillTo).toBe(kept)
  })
})

describe('a kind that draws no gradient', () => {
  const NOT_DRAWN = 'of a kind that draws no gradient: "fillFrom", "fillTo" and "fillDirection" were not set, and the "fill" is the middle of the two colours.'

  it('is an icon in the yard', () => {
    expect(yard().nodes.belt.kind).toBe('art')
  })

  it.each([...Object.keys(DRAWS_NONE), 'belt'])('%s loses the words, shows the middle and is said in one line', (id) => {
    const { doc, warnings } = styled(yard(), { ...ENDS, fillDirection: 'right' }, id)
    expect(wordsOf(doc, id)).toEqual([])
    expect(styleOf(doc, id).fill).toBe(BETWEEN)
    expect(ofGradient(warnings)).toEqual([`ops[0] (updateShape): 1 shape is ${NOT_DRAWN}`])
  })

  it('lays a gradient on a zone as on a box: its floor draws one', () => {
    const { doc, warnings } = styled(yard(), { ...ENDS, fillDirection: 'right' }, 'pen')
    expect(wordsOf(doc, 'pen')).toEqual(['fillFrom', 'fillTo', 'fillDirection'])
    expect(ofGradient(warnings).join(' ')).not.toContain(NOT_DRAWN)
  })

  it('counts its shapes in that one line, beside the line of the shapes that draw one', () => {
    const { doc, warnings } = applyOps(yard(), [{ op: 'updateShape', shapes: ['crate', 'drum', 'slip', 'pen'], style: ENDS }])
    expect(wordsOf(doc)).toEqual(['fillFrom', 'fillTo'])
    expect(ofGradient(warnings)).toEqual([
      `ops[0] (updateShape): A gradient was laid on 2 shapes: the "fill" of each is now the middle of its two colours, written by the app (${BETWEEN} on the first).`,
      `ops[0] (updateShape): 2 shapes are ${NOT_DRAWN}`,
    ])
  })
})

describe('addShape', () => {
  const added = (shape: Op) => applyOps(yard(), [{ op: 'addShape', id: 'fresh', label: 'Fresh', ...shape }])

  it('lays both ends as updateShape does', () => {
    const { doc, warnings } = added({ kind: 'roundedBox', style: { ...ENDS, fillDirection: 'up' } })
    expect(styleOf(doc, 'fresh')).toMatchObject({ ...ENDS, fill: BETWEEN, fillDirection: 'up' })
    expect(shapeFillRun(doc.nodes.fresh)?.direction).toBe('up')
    expect(ofGradient(warnings)).toEqual([`ops[0] (addShape): A gradient was laid on 1 shape: its "fill" is now the middle of the two colours, ${BETWEEN}, written by the app.`])
  })

  it('starts fillTo alone at the fill that the new shape comes in', () => {
    const plain = styleOf(added({ kind: 'box' }).doc, 'fresh').fill
    const { doc } = added({ kind: 'box', style: { fillTo: FOAM } })
    expect(styleOf(doc, 'fresh')).toMatchObject({ fillFrom: plain, fillTo: FOAM })
    expect(shapeFillRun(doc.nodes.fresh)).toBeDefined()
  })

  it('refuses fillFrom alone', () => {
    expect(refusal(yard(), { op: 'addShape', id: 'fresh', label: 'Fresh', style: { fillFrom: MOSS } })).toContain('shows no gradient to change')
  })

  it('takes the words off a concept that the shape theme draws as an icon, and says so', () => {
    const { doc, warnings } = added({ concept: 'queue', style: ENDS })
    expect(doc.nodes.fresh.kind).toBe('art')
    expect(wordsOf(doc, 'fresh')).toEqual([])
    expect(styleOf(doc, 'fresh').fill).toBe(BETWEEN)
    expect(ofGradient(warnings)).toHaveLength(1)
    expect(ofGradient(warnings)[0]).toContain('1 shape is of a kind that draws no gradient')
  })
})

describe('updateWhere by a rule over many shapes whose fills are all unlike', () => {
  const MANY = 2000

  it('lays fillTo alone on each from its own colour, and the answer is one line', () => {
    const before = yardOf(MANY)
    const { doc, warnings } = applyOps(before, [{ op: 'updateWhere', shapes: BOXES, set: { style: { fillTo: FOAM } } }])
    const boxes = Array.from({ length: MANY }, (_, at) => `b${at}`)
    expect(boxes.filter((id) => styleOf(doc, id).fillFrom === styleOf(before, id).fill && shapeFillRun(doc.nodes[id]) !== undefined)).toHaveLength(MANY)
    expect(new Set(boxes.map((id) => styleOf(doc, id).fill)).size).toBeGreaterThan(MANY / 2)
    expect(warnings).toEqual([`ops[0] (updateWhere): A gradient was laid on ${MANY} shapes: the "fill" of each is now the middle of its two colours, written by the app (${styleOf(doc, 'b0').fill} on the first).`])
  })
})

describe('under a look that coloured the fill', () => {
  it.each(['dark', 'neon'])('fillTo alone is refused in the %s look with the two ways out', (look) => {
    const drawn = applyOps(createDocument('Dock'), [{ op: 'addShape', id: 'hull', kind: 'box', label: 'Hull', style: { fill: 'white' } }]).doc
    const turned = applyOps(drawn, [{ op: 'setSettings', palette: look }]).doc
    expect(styleOf(turned, 'hull').fill).not.toBe(styleOf(drawn, 'hull').fill)
    expect(refusedStyle(turned, { fillTo: FOAM }, 'hull')).toBe(
      `ops[0] (updateShape): the ${look} look coloured the fill of "Hull" (hull), so no gradient starts at it: send "style.fillFrom" with "style.fillTo", or set the drawing as drawn first (setSettings "palette": "none").`,
    )
  })
})

describe('any other word under style', () => {
  /** Names that an object answers to by itself, each written in two halves. */
  const INBORN = [`__${'proto'}__`, `con${'structor'}`]

  it.each([...INBORN, 'fillVia'])('%s is refused as an unknown field', (word) => {
    const style = JSON.parse(`{ "${word}": "${MOSS}" }`) as Op
    expect(refusedStyle(yard(), style)).toContain(`unknown field "style.${word}".`)
  })
})
