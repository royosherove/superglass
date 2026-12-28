import { describe, expect, it } from 'vitest'
import { shapeAsOf } from '../model/phases'
import type { ArchDocument, LaterShape, NodeItem } from '../model/types'
import { serializeDocument } from '../model/validate'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { applyOps } from './ops'
import { orchardYard, orchardYardThatDiffers, SEASONS } from './testing/orchardYard'

/*
 * "fromPhase" of updateShape on a shape that says things of its own of this phase and of later ones: what a later
 * phase names stays named, the phase that is named draws what was sent, and the answer says what became of the rest.
 */

type Sent = Record<string, unknown>

const { summer, autumn } = SEASONS
const update = (sent: Sent): Sent => ({ op: 'updateShape', ...sent })
const fromSummer = (sent: Sent): Sent => update({ fromPhase: 'Summer', ...sent })

/** The yard with these words of later phases on one of its shapes. */
function yardWhere(id: string, later: LaterShape[], more: Partial<NodeItem> = {}): ArchDocument {
  const doc = orchardYard()
  Object.assign(doc.nodes[id], more, { later })
  return doc
}

const did = (doc: ArchDocument, op: Sent): { doc: ArchDocument; say: string } => {
  const { doc: after, results } = applyOps(doc, [op])
  return { doc: after, say: results[0].say ?? '' }
}

/** Why the operation is refused, with the drawing as it was. */
function refusal(doc: ArchDocument, op: Sent): string {
  const before = serializeDocument(doc)
  let why = 'not refused'
  try {
    applyOps(doc, [op])
  } catch (error) {
    why = (error as Error).message.replace('ops[0] (updateShape): ', '')
  }
  expect(serializeDocument(doc)).toBe(before)
  return why
}

describe('a name that a later phase gives', () => {
  const lamp = (): ArchDocument => yardWhere('lamp', [{ from: autumn, label: 'Big lamp' }])

  it.each([
    ['alone', { kind: 'note' }, '"kind"'],
    ['with a name', { kind: 'note', label: 'Night lamp' }, '"label" and "kind"'],
  ])('is not taken by a sticky note made of a shape that comes in with the phase: %s', (_, sent, fields) => {
    expect(refusal(lamp(), fromSummer({ shape: 'lamp', ...sent }))).toBe(
      `"Lamp" (lamp) has another name from p3 “Autumn” on, and a sticky note has one text in every phase: send ${fields} in an operation without "fromPhase". It is then a sticky note all the same, and the later name goes.`,
    )
    // The way that it names: every phase that draws the shape then draws the note.
    const { doc } = did(lamp(), update({ shape: 'lamp', ...sent }))
    const { doc: again } = readAgain(doc)
    for (const phase of [summer, autumn]) expect(shapeAsOf(again, again.nodes.lamp, phase)).toMatchObject({ kind: 'note', label: 'label' in sent ? sent.label : 'Lamp' })
    expect(again.nodes.lamp.later).toBeUndefined()
  })

  it('stays on a shape that has a concept: the way that the refusal names keeps both', () => {
    const doc = yardWhere('vat', [{ from: autumn, label: 'Big vat' }], { phase: summer })
    expect(refusal(doc, fromSummer({ shape: 'vat', kind: 'note' }))).toBe('"Vat" (vat) has another name from p3 “Autumn” on, and a sticky note has one text in every phase: send "kind" in an operation without "fromPhase". It then has that outline and keeps its concept and its names.')
    const { doc: again } = readAgain(did(doc, update({ shape: 'vat', kind: 'note' })).doc)
    expect(shapeAsOf(again, again.nodes.vat, summer)).toMatchObject({ kind: 'note', concept: 'database', label: 'Vat' })
    expect(shapeAsOf(again, again.nodes.vat, autumn)).toMatchObject({ kind: 'note', concept: 'database', label: 'Big vat' })
  })

  it('stays where an earlier phase draws the shape, and where the later phase says something else', () => {
    const doc = yardWhere('press', [{ from: autumn, label: 'Late press' }])
    const { doc: after } = did(doc, fromSummer({ shape: 'press', kind: 'note' }))
    expect(shapeAsOf(after, after.nodes.press, autumn)).toMatchObject({ kind: 'note', label: 'Late press' })
    const { doc: sized } = did(yardWhere('lamp', [{ from: autumn, size: { height: 66 } }]), fromSummer({ shape: 'lamp', kind: 'note' }))
    expect(sized.nodes.lamp).toMatchObject({ kind: 'note', later: [{ from: autumn, size: { height: 66 } }] })
    expect(readAgain(sized)).toMatchObject(READ_AS_WRITTEN)
  })

  it('stays on artwork that bears the concept of a zone: that concept makes it one, and is refused', () => {
    const doc = yardWhere('lamp', [{ from: autumn, label: 'Big lamp' }], { kind: 'art', concept: 'cloud-account', artSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="#123456"/></svg>' })
    const sent = { shape: 'lamp', concept: 'cloud-account' }
    expect(refusal(doc, fromSummer(sent))).toBe('no shape becomes a zone or a picture from a later phase on, and "concept" "cloud-account" would make "Lamp" (lamp) one: send "concept" in an operation without "fromPhase".')
    expect(did(doc, update(sent)).doc.nodes.lamp).toMatchObject({ kind: 'zone', concept: 'cloud-account' })
    // What is a picture already is asked for nothing.
    expect(did(doc, fromSummer({ shape: 'field', kind: 'zone' })).say).toContain('so already')
  })
})

describe('a later phase that says a kind of its own', () => {
  /** "Vat" is an ellipse: "Autumn" says a depth that a box has by itself, and "Winter" makes it a user. */
  const vat = (): ArchDocument =>
    applyOps(yardWhere('vat', [], { kind: 'ellipse', concept: undefined }), [{ op: 'setPhase', name: 'Winter' }, fromSummer({ shape: 'vat', size: { depth: 80 }, fromPhase: 'Autumn' }), update({ shape: 'vat', fromPhase: 'Winter', concept: 'user' })]).doc
  const sizeIn = (doc: ArchDocument, phase: string) => shapeAsOf(doc, doc.nodes.vat, phase).size

  it('is said with the size that it then has, where the change of kind gives it another', () => {
    const was = vat()
    const { doc, say } = did(was, fromSummer({ shape: 'vat', kind: 'box' }))
    const [before, after] = [was, doc].map((drawing) => sizeIn(drawing, 'p4'))
    expect(after).not.toEqual(before)
    expect(say).toContain(`It is now ${after.width} wide, ${after.depth} deep and ${after.height} high from p4 “Winter” on.`)
  })

  it('is said with no size where that is what it was, and where the size is the one that was sent', () => {
    expect(did(vat(), fromSummer({ shape: 'vat', label: 'Copper vat' })).say).not.toContain(' wide, ')
    expect(did(vat(), fromSummer({ shape: 'vat', size: { width: 310 } })).say).not.toContain(' wide, ')
  })
})

describe('a kind that takes the place of the one that this phase gave', () => {
  const queue = (more: Partial<LaterShape>): LaterShape[] => [{ from: summer, concept: 'queue', ...more }]
  const sizeOf = ({ size }: NodeItem): string => `${size.width} wide, ${size.depth} deep and ${size.height} high`

  it.each([['that an earlier phase draws', 'press', 'Press'], ['of a diagram that comes in with it', 'wick', 'Wick']])('takes the name with it, and the answer says so: a shape %s', (_, id, name) => {
    const yard = orchardYard()
    const [diagram, nodes] = id === 'wick' ? [{ diagram: 'Inside Lamp' }, (doc: ArchDocument) => doc.diagrams![doc.nodes.lamp.explodesTo!].nodes] : [{}, (doc: ArchDocument) => doc.nodes]
    nodes(yard)[id].later = queue({ label: 'Inner two' })
    const { doc, say } = did(yard, fromSummer({ shape: id, ...diagram, concept: 'agent' }))
    expect(shapeAsOf(doc, nodes(doc)[id], summer)).toMatchObject({ concept: 'agent', label: name })
    expect(say).toContain(` The name "Inner two" that p2 “Summer” gave it went with its old kind: it is called "${name}" there now. To have it back, send "label" with "fromPhase".`)
    // The way that it names.
    const back = did(doc, fromSummer({ shape: id, ...diagram, label: 'Inner two' }))
    expect(shapeAsOf(back.doc, nodes(back.doc)[id], summer)).toMatchObject({ concept: 'agent', label: 'Inner two' })
  })

  it('takes the size with it, alone or beside the name', () => {
    const sized = did(yardWhere('press', queue({ size: { width: 333 } })), fromSummer({ shape: 'press', concept: 'agent' }))
    const drawn = shapeAsOf(sized.doc, sized.doc.nodes.press, summer)
    expect(drawn.size.width).not.toBe(333)
    expect(sized.say).toContain(` The size that p2 “Summer” gave it went with its old kind: it is ${sizeOf(drawn)} there now. To have it back, send "size" with "fromPhase".`)
    const both = did(yardWhere('press', queue({ label: 'Inner two', size: { width: 333 } })), fromSummer({ shape: 'press', concept: 'agent' })).say
    expect(both).toContain(`it is called "Press" there now. The size that p2 “Summer” gave it went too: it is ${sizeOf(drawn)} there now. To have it back, send "label" and "size" with "fromPhase".`)
  })

  it('says it of several for the first with a count', () => {
    const doc = yardWhere('press', queue({ label: 'Inner two' }))
    doc.nodes.cart.later = queue({ label: 'Hand cart' })
    expect(did(doc, fromSummer({ shapes: ['press', 'cart'], concept: 'agent' })).say).toContain(' The name "Inner two" that p2 “Summer” gave "Press" (press) went with its old kind: it is called "Press" there now. So it is for 1 more shape. To have it back, ')
  })

  it.each<[string, LaterShape[], Sent]>([
    ['a name that is sent beside the kind', queue({ label: 'Inner two' }), { concept: 'agent', label: 'Third' }],
    ['a size that is sent beside the kind', queue({ size: { width: 333 } }), { concept: 'agent', size: { width: 400 } }],
    ['a name that the phase gave beside no kind, which stays', [{ from: summer, label: 'Inner two' }], { concept: 'agent' }],
    ['a phase that gave the kind alone', queue({}), { concept: 'agent' }],
    ['a change of the name alone', queue({ label: 'Inner two' }), { label: 'Third' }],
  ])('says nothing of %s', (_, later, sent) => {
    expect(did(yardWhere('press', later), fromSummer({ shape: 'press', ...sent })).say).not.toMatch(/old kind|there now/)
  })
})

describe('the size that a later phase then has, by the phases that are drawn in it', () => {
  /** The yard with two phases more, in which "Vat" says a depth in Autumn and is a user from Winter on; `next` is what the last phase says. */
  const vat = (next: Sent | undefined, ...phases: string[]): ArchDocument =>
    applyOps(yardWhere('vat', [], { kind: 'ellipse', concept: undefined }), [
      ...['Winter', ...phases].map((name) => ({ op: 'setPhase', name })),
      update({ shape: 'vat', fromPhase: 'Autumn', size: { depth: 80 } }),
      update({ shape: 'vat', fromPhase: 'Winter', concept: 'user' }),
      ...(next ? [update({ shape: 'vat', fromPhase: phases.at(-1), ...next })] : []),
    ]).doc

  it.each<[string, Sent | undefined, string[], string]>([
    ['to the last one', undefined, ['Thaw'], 'from p4 “Winter” on.'],
    ['in the one phase, where the next has a size of its own', { size: { width: 321 } }, ['Thaw'], 'in p4 “Winter”.'],
    ['to the phase before the one that has a size of its own', { size: { width: 321 } }, ['Thaw', 'May'], 'from p4 “Winter” to p5 “Thaw”.'],
    ['to the last one, where the next has another name alone', { label: 'Copper vat' }, ['Thaw'], 'from p4 “Winter” on.'],
  ])('is said %s', (_, next, phases, ends) => {
    const { say } = did(vat(next, ...phases), fromSummer({ shape: 'vat', kind: 'box' }))
    expect(say.match(/It is now .*? high (.*?\.)(?= |$)/)?.[1]).toBe(ends)
  })
})

describe('a shape that no earlier phase draws and that says something from this phase on', () => {
  /** The yard in which "Wick", in the diagram inside "Lamp", which comes in with Summer, says this of later phases. */
  function wickWhere(later: LaterShape[], ops: Sent[] = []): ArchDocument {
    const doc = orchardYard()
    inLamp(doc).wick.later = later
    return applyOps(doc, [{ op: 'rename', name: 'Yard' }, ...ops]).doc
  }
  const inLamp = (doc: ArchDocument): Record<string, NodeItem> => doc.diagrams![doc.nodes.lamp.explodesTo!].nodes
  const ofWick = (sent: Sent): Sent => fromSummer({ shape: 'wick', diagram: 'Inside Lamp', ...sent })
  const drawn = (doc: ArchDocument, phase: string, id = 'wick'): NodeItem => shapeAsOf(doc, inLamp(doc)[id], phase)

  it.each<[string, LaterShape[], Sent, Partial<NodeItem>]>([
    ['a name', [{ from: summer, label: 'Long wick' }], { label: 'Third' }, { label: 'Third' }],
    ['the name that the shape has beneath', [{ from: summer, label: 'Long wick' }], { label: 'Wick' }, { label: 'Wick' }],
    ['a place and a size', [{ from: summer, position: { x: 9, z: 9 }, size: { width: 222 } }], { position: { x: 60 }, size: { width: 300 } }, { position: { x: 60, z: 9 } }],
    ['a kind', [{ from: summer, kind: 'cylinder' }], { kind: 'ellipse' }, { kind: 'ellipse' }],
    ['a kind beside a name of its own', [{ from: summer, label: 'Long wick' }], { kind: 'note' }, { kind: 'note', label: 'Long wick' }],
  ])('draws what was sent, and its own fields stay: %s', (_, later, sent, draws) => {
    const doc = wickWhere(later)
    const { doc: after, say } = did(doc, ofWick(sent))
    expect(drawn(after, summer)).toMatchObject(draws)
    expect({ ...inLamp(after).wick, later: undefined }).toEqual({ ...inLamp(doc).wick, later: undefined })
    expect(say).toContain('from p2 “Summer” on. No earlier phase draws it.')
    expect(readAgain(after)).toMatchObject(READ_AS_WRITTEN)
  })

  it('is said to be so already only where the phase draws what was sent', () => {
    const doc = wickWhere([{ from: summer, label: 'Long wick' }])
    const { doc: after, say } = did(doc, ofWick({ label: 'Long wick' }))
    expect(say).toBe('p2 “Summer” draws "Long wick" (wick) so already: nothing was to change.')
    expect(serializeDocument(after)).toBe(serializeDocument(doc))
  })

  it('beside one that says nothing: each is drawn as sent, and that one takes it into its own fields', () => {
    const doc = wickWhere([{ from: summer, size: { width: 222 } }], [{ op: 'addShape', id: 'glass', label: 'Glass', kind: 'box', diagram: 'Inside Lamp', position: { x: 400, z: 0 } }])
    const { doc: after } = did(doc, fromSummer({ shapes: ['wick', 'glass'], diagram: 'Inside Lamp', size: { width: 310 } }))
    for (const id of ['wick', 'glass']) expect(drawn(after, summer, id).size.width).toBe(310)
    expect(inLamp(after).glass).toMatchObject({ size: { width: 310 } })
    expect(inLamp(after).glass.later).toBeUndefined()
    expect(inLamp(after).wick.later).toEqual([{ from: summer, size: { width: 310 } }])
  })

  it('says it from a phase before the one its diagram comes in with: the later phase draws what was sent', () => {
    const doc = wickWhere([{ from: summer, label: 'Long wick' }], [update({ shape: 'lamp', phase: 'Autumn' })])
    const { doc: after } = did(doc, { ...ofWick({ label: 'Third' }), fromPhase: 'Autumn' })
    expect(drawn(after, autumn).label).toBe('Third')
    expect(inLamp(after).wick.later).toEqual([{ from: summer, label: 'Long wick' }, { from: autumn, label: 'Third' }])
  })
})

it('a kind that the shape has already takes nothing from it beside another field: a zone keeps the account id that it bears', () => {
  const doc = orchardYard()
  doc.nodes.field.accountId = 'acct-prod-0042'
  const { doc: after } = did(doc, fromSummer({ shape: 'field', kind: 'zone', position: { x: 5 } }))
  expect(after.nodes.field).toEqual({ ...doc.nodes.field, later: [{ from: summer, position: { x: 5, z: 1200 } }] })
})

it('a shape that bears the concept with another outline is refused, and the way that the refusal names leaves every phase as it was sent', () => {
  const doc = did(orchardYardThatDiffers(), update({ shape: 'vat', kind: 'hexagon' })).doc
  const op = fromSummer({ shape: 'vat', concept: 'database', label: 'Grain', size: { width: 300 } })
  expect(refusal(doc, op)).toBe('"Vat" (vat) cannot be kept so from p2 “Summer” on, and nothing was changed: send "concept" in an operation without "fromPhase", and then this one again.')
  const { doc: after } = did(did(doc, update({ shape: 'vat', concept: 'database' })).doc, op)
  const { vat } = orchardYard().nodes
  expect(after.nodes.vat).toMatchObject({ kind: vat.kind, concept: 'database', label: 'Vat', size: vat.size })
  for (const phase of [summer, autumn]) expect(shapeAsOf(after, after.nodes.vat, phase)).toMatchObject({ kind: vat.kind, concept: 'database', label: 'Grain', size: { ...vat.size, width: 300 } })
})

describe('a figure of parts, which keeps its proportions', () => {
  const figure = { superglass: 'shape/1', name: 'Kiosk', parts: [{ is: 'box', at: [0, 0.5, 0], size: [1, 1, 1] }] }
  const kiosks = (): ArchDocument => applyOps(orchardYard(), ['kiosk', 'booth'].map((id, at) => ({ op: 'addShape', id, label: id, parts: figure, position: { x: 4000 + 400 * at, z: 0 } }))).doc
  const proportions = (doc: ArchDocument, id = 'kiosk'): string => {
    const { width, depth, height } = shapeAsOf(doc, doc.nodes[id], summer).size
    return `"${id}" (${id}) keeps its proportions: it is ${width} wide, ${depth} deep and ${height} high from p2 “Summer” on, not the size that was sent.`
  }

  it('says the size that it has where the one that was sent changes nothing', () => {
    const doc = kiosks()
    const { doc: after, say } = did(doc, fromSummer({ shape: 'kiosk', size: { width: 300 } }))
    expect(after.nodes.kiosk).toEqual(doc.nodes.kiosk)
    expect(say).toContain(`${proportions(doc)} Nothing was to change.`)
    expect(say).not.toContain('already')
    // The size that it has, sent again, is so already.
    expect(did(doc, fromSummer({ shape: 'kiosk', size: doc.nodes.kiosk.size })).say).toContain('so already: nothing was to change.')
  })

  it('says it too where it grows as far as its proportions let it, and of several the first with a count', () => {
    const { doc: after, say } = did(kiosks(), fromSummer({ shapes: ['press', 'kiosk', 'booth'], size: { width: 500, depth: 500, height: 200 } }))
    expect(after.nodes.press.later).toMatchObject([{ size: { width: 500, height: 200 } }])
    expect(shapeAsOf(after, after.nodes.kiosk, summer).size).toEqual({ width: 200, depth: 200, height: 200 })
    expect(say).toBe(`The size of 3 shapes counts from p2 “Summer” on. Earlier phases keep the shapes as they were. ${proportions(after)} So it is for 1 more shape.`)
  })
})

describe('what a later phase said that is the same now', () => {
  const HEAD = 'of "Still" (press) counts from p2 “Summer” on. Earlier phases keep the shape as it was.'

  it('goes, and the answer names the phase and the field; the next edit then moves that phase too', () => {
    const { doc, say } = did(yardWhere('press', [{ from: autumn, label: 'Still' }]), fromSummer({ shape: 'press', label: 'Still' }))
    expect(say).toBe(`The name ${HEAD} It no longer has its own from p3 “Autumn” (name), since it said the same: from now on that phase follows the one before it in this.`)
    expect(doc.nodes.press.later).toEqual([{ from: summer, label: 'Still' }])
    const { doc: next } = did(doc, fromSummer({ shape: 'press', label: 'Mill' }))
    expect(shapeAsOf(next, next.nodes.press, autumn).label).toBe('Mill')
  })

  it.each<[string, LaterShape, Sent, string]>([
    ['a kind and a place', { from: autumn, kind: 'ellipse', position: { x: 80, z: 0 } }, { kind: 'ellipse', position: { x: 80 } }, 'It no longer has its own from p3 “Autumn” (kind and place), since'],
    ['one measure of a size of which another stays', { from: autumn, size: { width: 310, height: 77 } }, { size: { width: 310 } }, 'It still has its own from p3 “Autumn” (size). It no longer has its own from p3 “Autumn” (width), since'],
    ['a name beside a size that stays', { from: autumn, label: 'Still', size: { height: 77 } }, { label: 'Still' }, 'It no longer has its own from p3 “Autumn” (name), since'],
  ])('is said by its field: %s', (_, later, sent, says) => {
    expect(did(yardWhere('press', [later]), fromSummer({ shape: 'press', ...sent })).say).toContain(says)
  })

  it('is said of several phases at once, and of several shapes for the first with a count', () => {
    const four = applyOps(yardWhere('press', [{ from: autumn, label: 'Still' }]), [{ op: 'setPhase', name: 'Winter' }]).doc
    four.nodes.press.later!.push({ from: four.phases![3].id, size: { width: 310 } })
    expect(did(four, fromSummer({ shape: 'press', label: 'Still', size: { width: 310 } })).say).toMatch(/It no longer has its own from p3 “Autumn” \(name\) and p4 “Winter” \(size\), since it said the same: from now on those phases follow the ones before them in this\.$/)
    const doc = yardWhere('press', [{ from: autumn, size: { width: 310 } }])
    doc.nodes.vat.later = [{ from: autumn, size: { width: 310 } }]
    expect(did(doc, fromSummer({ shapes: ['cart', 'press', 'vat'], size: { width: 310 } })).say).toMatch(/"Press" \(press\) no longer has its own from p3 “Autumn” \(size\), since it said the same: from now on that phase follows the one before it in this\. So it is for 1 more shape\.$/)
  })

  it('is not said where every word of a later phase stays', () => {
    expect(did(orchardYardThatDiffers(), fromSummer({ shape: 'cart', size: { width: 340 } })).say).not.toContain('no longer')
  })
})
