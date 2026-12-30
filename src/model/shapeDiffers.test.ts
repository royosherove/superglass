import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import { asOne, choiceOf, DIFFER_COLOURS, DIFFER_THINGS, differing, differsGiven, LATER_KEYS, LATER_LETS_IN, laterEntry, laterLetsIn, laterWritten, laterWrittenOf, laysOn, emptyName, LOOK_LETS_IN, lookWritten, placeMoved, placesMoved, readDiffers, withDiffers, saysPlace } from './shapeDiffers'
import type { DifferFields, ShapeDiffers } from './shapeDiffers'
import { STATE_MAX_LENGTH } from './shapeState'
import type { LaterShape, NodeItem } from './types'

/**
 * What of a shape may differ: a place, a name, a size and three colours. One reader builds it from whatever is
 * written or held, and one function lays it on a shape.
 */

const shape = (): NodeItem => createNode({ id: 'n_a', concept: 'reviewer', label: 'Review', layerId: 'l_a', x: 120, z: 120 })

/** A shape that throws where anything is written into it or into what it holds. */
function frozen(): NodeItem {
  const made = shape()
  Object.freeze(made.position)
  Object.freeze(made.size)
  Object.freeze(made.style)
  return Object.freeze(made)
}

const ALL: ShapeDiffers = { position: { x: 5, z: 7 }, label: 'Read', size: { height: 90 }, style: { fill: '#112233', textColor: '#445566' } }

describe('withDiffers', () => {
  it('answers the shape itself where nothing is said', () => {
    const a = frozen()
    expect(withDiffers(a, {})).toBe(a)
  })

  it('answers the shape itself where every value said is what the shape has already', () => {
    const a = frozen()
    const { position, label, size, style } = a
    expect(withDiffers(a, { position: { ...position }, label, size: { width: size.width, height: size.height }, style: { fill: style.fill, stroke: style.stroke } })).toBe(a)
  })

  it('lays each of the four things on a copy and never writes the shape it is handed', () => {
    const a = frozen()
    const kept = structuredClone(a)
    const made = withDiffers(a, ALL)
    expect(made).not.toBe(a)
    expect(a).toEqual(kept)
    expect(made).toEqual({ ...kept, position: { x: 5, z: 7 }, label: 'Read', size: { ...kept.size, height: 90 }, style: { ...kept.style, fill: '#112233', textColor: '#445566' } })
  })

  it('leaves of a size and of the colours what is not said', () => {
    const a = shape()
    const made = withDiffers(a, { size: { width: 300 }, style: { stroke: '#000000' } })
    expect(made.size).toEqual({ ...a.size, width: 300 })
    expect(made.style).toEqual({ ...a.style, stroke: '#000000' })
    expect(made.position).toBe(a.position)
  })

  it('hands back a place of its own: writing it does not write what was said', () => {
    const said = { position: { x: 5, z: 7 } }
    const made = withDiffers(shape(), said)
    made.position.x = 99
    expect(said.position.x).toBe(5)
  })

  it('passes over what is no such value, whatever is held in the place of a key, and never throws', () => {
    const a = frozen()
    const held: unknown[] = [null, undefined, 7, 'text', true, [], [[1, 2]], { position: null }, { position: 'here' }, { position: [1, 2] }, { position: { x: 1 } }, { position: { x: 1, z: Number.NaN } }, { position: { x: '1', z: 2 } }, { position: { x: Infinity, z: 0 } }, { label: 7 }, { size: 9 }, { size: { width: 'wide' } }, { style: 'red' }, { style: { fill: 7 } }, { style: { opacity: 0.5, bold: true } }, JSON.parse('{"__proto__": {"position": {"x": 1, "z": 2}}}')]
    for (const said of held) expect(withDiffers(a, said as ShapeDiffers)).toBe(a)
  })

  it('lays a value that stands beside one that is no such value', () => {
    const a = shape()
    const made = withDiffers(a, { position: { x: 1, z: 2 }, label: 7, size: { width: 'wide', depth: 44 } } as unknown as ShapeDiffers)
    expect(made).toEqual({ ...a, position: { x: 1, z: 2 }, size: { ...a.size, depth: 44 } })
  })

  it('lays no key that is not one of the four', () => {
    const a = shape()
    const made = withDiffers(a, { position: { x: 1, z: 2 }, id: 'n_other', kind: 'zone', lift: 9, style: { opacity: 0.1 } } as unknown as ShapeDiffers)
    expect(made).toEqual({ ...a, position: { x: 1, z: 2 } })
  })
})

describe('differing', () => {
  it('answers what is said without what the shape has already, and how many values went', () => {
    const a = shape()
    expect(differing(a, { position: { ...a.position }, label: 'Read', size: { width: a.size.width, height: 90 }, style: { fill: a.style.fill } })).toEqual({ differs: { label: 'Read', size: { height: 90 } }, went: 3 })
  })

  it('keeps a place of which one of the two numbers differs', () => {
    const a = shape()
    expect(differing(a, { position: { x: a.position.x, z: 0 } })).toEqual({ differs: { position: { x: a.position.x, z: 0 } }, went: 0 })
  })

  it('counts a value that is no such value as gone', () => {
    expect(differing(shape(), { position: { x: 1 } } as unknown as ShapeDiffers)).toEqual({ differs: {}, went: 1 })
  })
})

describe('readDiffers', () => {
  /** Readers that take a number from 0 to 10 and a text of at most three letters. */
  const small = (value: unknown): number | undefined => (typeof value === 'number' && value >= 0 && value <= 10 ? value : undefined)
  const short = (value: unknown): string | undefined => (typeof value === 'string' && value.length <= 3 ? value : undefined)
  const AS: DifferFields = { place: small, label: short, size: { width: small, depth: small, height: small }, colour: short }

  it('reads each thing by the reader it is handed, in one order of keys', () => {
    const read = readDiffers({ style: { textColor: 'c', fill: 'a' }, size: { height: 3, width: 1 }, label: 'abc', position: { z: 2, x: 1 } }, DIFFER_THINGS, AS)
    expect(JSON.stringify(read)).toBe('{"differs":{"position":{"x":1,"z":2},"label":"abc","size":{"width":1,"height":3},"style":{"fill":"a","textColor":"c"}},"fell":[]}')
  })

  it('reads only the things it is asked for and says nothing of the others', () => {
    expect(readDiffers({ position: { x: 1, z: 2 }, label: 'abc', size: { width: 99 }, style: { fill: 'a', stroke: 'long' } }, ['label', 'fill'], AS)).toEqual({ differs: { label: 'abc', style: { fill: 'a' } }, fell: [] })
  })

  it('lets a place stand only whole and names each thing that fell', () => {
    expect(readDiffers({ position: { x: 1, z: 11 }, label: 'long', size: { width: 1, depth: 11 }, style: { fill: 'long', stroke: 'b' } }, DIFFER_THINGS, AS)).toEqual({ differs: { size: { width: 1 }, style: { stroke: 'b' } }, fell: ['position', 'label', 'size', 'fill'] })
  })

  it('reads own keys alone', () => {
    const written = JSON.parse('{"__proto__": {"position": {"x": 1, "z": 2}}, "position": {"__proto__": {"x": 1, "z": 2}}}')
    expect(readDiffers(written, DIFFER_THINGS, AS)).toEqual({ differs: {}, fell: ['position'] })
    expect(readDiffers(Object.create({ label: 'abc' }), DIFFER_THINGS, AS)).toEqual({ differs: {}, fell: [] })
  })

  it('names the three colours in one list', () => {
    expect(DIFFER_COLOURS).toEqual(['fill', 'stroke', 'textColor'])
    expect(DIFFER_THINGS).toEqual(['position', 'label', 'state', 'size', 'fill', 'stroke', 'textColor'])
  })
})

describe('an entry taken apart and put together', () => {
  it('says its change of shape: a ready-made shape or an outline, and none where it says neither or both', () => {
    expect(choiceOf({ from: 'p', concept: 'database', position: { x: 1, z: 2 } })).toEqual({ concept: 'database' })
    expect(choiceOf({ from: 'p', kind: 'box' })).toEqual({ kind: 'box' })
    expect(choiceOf({ from: 'p', position: { x: 1, z: 2 } })).toBeUndefined()
    expect(choiceOf({ from: 'p', concept: 'database', kind: 'box' } as unknown as LaterShape)).toBeUndefined()
    expect(choiceOf({ from: 'p', concept: 7 } as unknown as LaterShape)).toBeUndefined()
  })

  it('is written by its keys in one order, and is nothing where it would say nothing', () => {
    expect(JSON.stringify(laterEntry('p', { concept: 'database' }, { position: { x: 1, z: 2 } }))).toBe('{"from":"p","concept":"database","position":{"x":1,"z":2}}')
    expect(laterEntry('p', undefined, { position: { x: 1, z: 2 } })).toEqual({ from: 'p', position: { x: 1, z: 2 } })
    expect(laterEntry('p', undefined, {})).toBeUndefined()
  })

  it('two become one, key by key: what both say is as the one says that wins', () => {
    const wins: LaterShape = { from: 'p_a', concept: 'database', size: { width: 300 } }
    const loses: LaterShape = { from: 'p_b', kind: 'box', position: { x: 1, z: 2 }, size: { width: 100, height: 50 } }
    expect(asOne(wins, loses)).toEqual({ from: 'p_a', concept: 'database', position: { x: 1, z: 2 }, size: { width: 300, height: 50 } })
    expect(asOne({ from: 'p_a', position: { x: 9, z: 9 } }, loses)).toEqual({ from: 'p_a', kind: 'box', position: { x: 9, z: 9 }, size: { width: 100, height: 50 } })
  })
})

describe('what a shape says of a later phase', () => {
  it('lets in a place, a name and a size and nothing else of what may differ', () => {
    expect(LATER_LETS_IN).toEqual(['position', 'label', 'size'])
    expect(LATER_KEYS).toEqual(['from', 'concept', 'was', 'kind', 'position', 'label', 'size'])
  })

  it('is written by its own keys in one order and by nothing else that is held there', () => {
    const held = { more: 1, size: { height: 3, girth: 4, width: 9 }, position: { z: 2, y: 9, x: 1 }, label: 'Read', style: { fill: '#112233' }, kind: 'box', from: 'p' }
    expect(JSON.stringify(laterWritten(held))).toBe('{"from":"p","kind":"box","position":{"x":1,"z":2},"label":"Read","size":{"width":9,"height":3}}')
    expect(JSON.stringify(laterWritten({ label: '', from: 'p' }))).toBe('{"from":"p","label":""}')
    expect(JSON.stringify(laterWrittenOf({ kind: 'note' }, held))).toBe('{"from":"p","kind":"box","position":{"x":1,"z":2},"size":{"width":9,"height":3}}')
    expect(laterWrittenOf({ kind: 'note', concept: 'database' }, held)).toEqual(laterWritten(held))
  })

  it('lays a name on every shape but a sticky note: the entry itself, or the entry without its name', () => {
    const entry: LaterShape = { from: 'p', position: { x: 1, z: 2 }, label: 'Read' }
    expect(laysOn({ kind: 'box' }, entry)).toBe(entry)
    expect(laysOn({ kind: 'note', concept: 'database' }, entry)).toBe(entry)
    expect(laysOn({ kind: 'note' }, entry)).toEqual({ from: 'p', position: { x: 1, z: 2 } })
    const noName: LaterShape = { from: 'p', position: { x: 1, z: 2 } }
    expect(laysOn({ kind: 'note' }, noName)).toBe(noName)
    expect(laterLetsIn({ kind: 'note' })).toEqual(['position', 'size'])
    expect(laterLetsIn({ kind: 'box' })).toBe(LATER_LETS_IN)
  })

  it('is not written where it names no phase or would say nothing beside it', () => {
    const held: unknown[] = [null, 7, 'x', [], {}, { from: 'p' }, { from: 7, kind: 'box' }, { from: 'p', concept: 7 }, { from: 'p', concept: 'database', kind: 'box' }, { from: 'p', position: { x: 1 } }, { from: 'p', position: { x: 1, z: Number.NaN } }, { from: 'p', label: 7 }, { from: 'p', state: 'Read' }]
    for (const entry of held) expect(laterWritten(entry)).toBeUndefined()
  })

  it('moves every place by a distance, and hands back the entry itself where it says none', () => {
    const later: LaterShape[] = [{ from: 'p_a', concept: 'database' }, { from: 'p_b', position: { x: 1, z: 2 } }, { from: 'p_c', kind: 'box', position: { x: -5, z: 0 } }]
    const moved = placesMoved(later, { x: 10, z: -20 }, 1000)
    expect(moved).toEqual([{ from: 'p_a', concept: 'database' }, { from: 'p_b', position: { x: 11, z: -18 } }, { from: 'p_c', kind: 'box', position: { x: 5, z: -20 } }])
    expect(moved[0]).toBe(later[0])
    expect(later[1].position).toEqual({ x: 1, z: 2 })
  })

  it('moves no place past the bound that it is handed: each number stays within it', () => {
    const later: LaterShape[] = [{ from: 'p_a', position: { x: 995, z: -995 } }, { from: 'p_b', position: { x: 0, z: 0 } }]
    expect(placesMoved(later, { x: 10, z: -10 }, 1000)).toEqual([{ from: 'p_a', position: { x: 1000, z: -1000 } }, { from: 'p_b', position: { x: 10, z: -10 } }])
    expect(placeMoved({ x: -995, z: 995 }, { x: -10, z: 10 }, 1000)).toEqual({ x: -1000, z: 1000 })
    expect(saysPlace(later[0])).toBe(true)
    for (const held of [null, 'a text', { from: 'p_a' }, { from: 'p_a', position: { x: 1 } }, { from: 'p_a', position: { x: Number.NaN, z: 0 } }]) expect(saysPlace(held)).toBe(false)
  })
})

describe('a look of a story step', () => {
  it('lets in the name, the state and the fill colour and nothing else of what may differ', () => {
    expect(LOOK_LETS_IN).toEqual(['label', 'state', 'fill'])
  })

  it('writes a state between the name and the style, and alone: only a state that a shape keeps as it is written', () => {
    const held = { style: { fill: '#112233' }, state: 'closed', label: 'A', node: 'n' }
    expect(JSON.stringify(lookWritten(held))).toBe('{"node":"n","label":"A","state":"closed","style":{"fill":"#112233"}}')
    expect(JSON.stringify(lookWritten({ state: 'closed', node: 'n' }))).toBe('{"node":"n","state":"closed"}')
    const lineBreak = String.fromCharCode(10)
    for (const state of [7, null, '', ' ', ' closed', `in${lineBreak}review`, 'x'.repeat(STATE_MAX_LENGTH + 1), String.fromCodePoint(0x200b), ['closed']]) {
      expect(lookWritten({ node: 'n', state })).toBeUndefined()
      expect(lookWritten({ node: 'n', label: 'A', state })).toEqual({ node: 'n', label: 'A' })
    }
    expect(lookWritten({ node: 'n', state: 'x'.repeat(STATE_MAX_LENGTH) })?.state).toHaveLength(STATE_MAX_LENGTH)
    expect(lookWritten({ node: 'n', asDrawn: true, state: 'closed' })).toBeUndefined()
  })

  it('a state is laid on a shape as a name is: the shape itself where it has that state to the letter', () => {
    const open: NodeItem = { ...shape(), state: 'open' }
    expect(withDiffers(open, { state: 'open' })).toBe(open)
    expect(differing(open, { state: 'open', label: open.label })).toEqual({ differs: {}, went: 2 })
    expect(withDiffers(open, { state: 'closed' })).toEqual({ ...open, state: 'closed' })
    expect(withDiffers(shape(), { state: 'closed' }).state).toBe('closed')
    expect(open.state).toBe('open')
  })

  it('no phase lets a state in: an entry is written without it and two entries become one without it', () => {
    expect(LATER_LETS_IN).not.toContain('state')
    expect(LATER_KEYS).not.toContain('state')
    expect(laterWritten({ from: 'p_a', position: { x: 1, z: 2 }, state: 'closed' })).toEqual({ from: 'p_a', position: { x: 1, z: 2 } })
    expect(laterWritten({ from: 'p_a', state: 'closed' })).toBeUndefined()
  })

  it('is written by its own keys in one order and by nothing else that is held there', () => {
    const held = { more: 1, style: { textColor: '#445566', stroke: '#000000', fill: '#112233' }, size: { width: 9 }, label: 'A: closed', position: { x: 1, z: 2 }, diagram: 'g', node: 'n' }
    expect(JSON.stringify(lookWritten(held))).toBe('{"node":"n","diagram":"g","label":"A: closed","style":{"fill":"#112233"}}')
    expect(JSON.stringify(lookWritten({ label: 'A: closed', node: 'n' }))).toBe('{"node":"n","label":"A: closed"}')
    expect(JSON.stringify(lookWritten({ style: { fill: '#112233' }, node: 'n' }))).toBe('{"node":"n","style":{"fill":"#112233"}}')
  })

  it('says no name where the name has no letter: the colour beside it stands, and alone it is no look', () => {
    for (const empty of ['', ' ', '\n', ' \t\n ']) {
      expect(emptyName(empty)).toBe(true)
      expect(lookWritten({ node: 'n', label: empty })).toBeUndefined()
      expect(JSON.stringify(lookWritten({ node: 'n', label: empty, style: { fill: '#112233' } }))).toBe('{"node":"n","style":{"fill":"#112233"}}')
    }
    for (const name of ['A', ' A ', '0', '-']) expect(emptyName(name)).toBe(false)
    expect(JSON.stringify(lookWritten({ node: 'n', label: ' A ' }))).toBe('{"node":"n","label":" A "}')
  })

  it('is written as drawn by that key alone, and only where the key is true', () => {
    expect(JSON.stringify(lookWritten({ asDrawn: true, more: 1, diagram: 'g', node: 'n' }))).toBe('{"node":"n","diagram":"g","asDrawn":true}')
    expect(JSON.stringify(lookWritten({ node: 'n', asDrawn: 1, label: 'A: closed' }))).toBe('{"node":"n","label":"A: closed"}')
  })

  it('is not written where it names no shape, says nothing, or says that it is as drawn beside a name or a colour', () => {
    const held: unknown[] = [null, 7, 'x', [], {}, { node: 'n' }, { node: 7, label: 'A: closed' }, { label: 'A: closed' }, { node: 'n', diagram: 7, label: 'A: closed' }, { node: 'n', label: 7 }, { node: 'n', style: { fill: 7 } }, { node: 'n', style: { stroke: '#000000' } }, { node: 'n', style: [] }]
    const both: unknown[] = [{ node: 'n', asDrawn: true, label: 'A: closed' }, { node: 'n', asDrawn: true, style: { fill: '#112233' } }, { node: 'n', asDrawn: 'yes' }, Object.create({ node: 'n', label: 'A: closed' })]
    for (const look of [...held, ...both]) expect(lookWritten(look)).toBeUndefined()
  })
})

describe('differsGiven', () => {
  const drawn = { position: { x: 120, z: 240 } }

  it('builds each of the four things from what a door has read', () => {
    expect(differsGiven({ position: { x: 5, z: 7 }, label: 'Read', size: { height: 90 }, style: { fill: '#112233', textColor: '#445566' } }, DIFFER_THINGS, drawn)).toEqual({ differs: ALL, takenBack: [] })
  })

  it('makes a place whole from where the shape is drawn, and says no place where neither number is given', () => {
    expect(differsGiven({ position: { x: 5 } }, DIFFER_THINGS, drawn).differs).toEqual({ position: { x: 5, z: 240 } })
    expect(differsGiven({ position: { z: 0 } }, DIFFER_THINGS, drawn).differs).toEqual({ position: { x: 120, z: 0 } })
    expect(differsGiven({ position: {} }, DIFFER_THINGS, drawn).differs).toEqual({})
  })

  it('reads a thing given as null as taken back, each colour alone or the three together', () => {
    expect(differsGiven({ position: null, label: null, state: null, size: null, style: null }, DIFFER_THINGS, drawn)).toEqual({ differs: {}, takenBack: [...DIFFER_THINGS] })
    expect(differsGiven({ label: 'Read', style: { fill: null, stroke: '#000000' } }, DIFFER_THINGS, drawn)).toEqual({ differs: { label: 'Read', style: { stroke: '#000000' } }, takenBack: ['fill'] })
  })

  it('reads and takes back only the things that it is asked for', () => {
    expect(differsGiven({ position: { x: 5 }, label: null, size: { width: 9 }, style: { fill: null, stroke: null } }, ['position', 'fill'], drawn)).toEqual({ differs: { position: { x: 5, z: 240 } }, takenBack: ['fill'] })
  })

  it('passes over what is no such value', () => {
    const given = { position: { x: Number.NaN, z: 7 }, label: 7, size: { width: Infinity, depth: 4 }, style: { fill: 7 } } as unknown as Parameters<typeof differsGiven>[0]
    expect(differsGiven(given, DIFFER_THINGS, drawn).differs).toEqual({ size: { depth: 4 } })
  })
})
