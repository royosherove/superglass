import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { Box } from '../factory/plateLayout'
import { connectorLines } from './behindOnStage'
import { layOutNames, NAME_RIM, namePlaces } from './nameRules'
import type { NameAsk, NamePlace, NameStage } from './nameRules'

/** Names of a bakery in a flat picture, and the lines of the connectors that run between its shapes. */
const BENCH: Box = { x: 400, y: 300, width: 120, height: 90 }
const ask = (over: Partial<NameAsk> = {}): NameAsk => ({ id: 'bench', width: 60, height: 20, lies: 'under', shape: BENCH, ...over })
const at = (place: NamePlace): Box => namePlaces(ask()).find((one) => one.place === place)!.box
/** A level line through the middle of a place of the name, as long as it, of a connector that joins two shapes. */
const through = (place: NamePlace, ...joins: string[]) => ({ x: at(place).x, y: at(place).y + at(place).height / 2 - 1, width: at(place).width, height: 2, joins })
const place = (words: NameStage['words'], over: Partial<NameAsk> = {}, before: Box[] = []) =>
  layOutNames([ask(over)], { frame: { width: 1000, height: 800 }, before, signs: [], tabs: [], lines: [], shapes: [{ id: 'bench', box: BENCH }], words }).names.get('bench')?.place

describe('a name of a flat picture and the lines of the connectors', () => {
  it('takes no place on the line of another shape’s connector while another side is free', () => {
    expect(place([])).toBe('under')
    expect(place([through('under', 'oven', 'shop')])).toBe('over')
    expect(place([through('under', 'oven', 'shop'), through('over', 'oven', 'shop')])).toBe('right')
  })

  it('stands where it stood where a line only touches its rim', () => {
    const { x, y, width, height } = at('under')
    const below = (by: number) => ({ x, y: y + height - by, width, height: 2, joins: ['oven', 'shop'] })
    expect(place([below(NAME_RIM)])).toBe('under')
    expect(place([below(NAME_RIM + 1)])).toBe('over')
  })

  it('stays where only a connector of its own shape runs', () => {
    expect(place([through('under', 'bench', 'shop')])).toBe('under')
    expect(place([through('right', 'bench', 'shop')], {}, [at('under'), at('over')])).toBe('right')
  })

  it('leaves the line of another’s for a side without its own first, and for its own before it stays', () => {
    const taken = [through('under', 'oven', 'shop'), through('over', 'oven', 'shop')]
    expect(place([...taken, through('right', 'bench', 'shop')])).toBe('left')
    expect(place([...taken, through('left', 'oven', 'shop'), through('right', 'bench', 'shop')])).toBe('right')
  })

  it('is drawn on a line where every side has one', () => {
    expect(place((['under', 'over', 'right', 'left'] as const).map((side) => through(side, 'oven', 'shop')))).toBeDefined()
  })
})

describe('where the lines of the connectors are seen', () => {
  it('is a box for each level or upright stretch and a row of small ones for any other, each with the shapes that it joins', () => {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    for (const [id, x, z] of [['oven', 0, 0], ['shop', 600, 0], ['store', 600, 700]] as const) doc.nodes[id] = createNode({ id, layerId, x, z })
    doc.edges.level = createEdge({ id: 'level', source: 'oven', target: 'shop', routing: 'straight' })
    const seen = ({ x, z }: { x: number; z: number }) => ({ x, y: z })
    const level = connectorLines(doc, seen)
    expect(level.length).toBeGreaterThan(0)
    for (const box of level) expect(box).toMatchObject({ height: 2, joins: ['oven', 'shop'] })
    doc.edges = { slant: createEdge({ id: 'slant', source: 'oven', target: 'store', routing: 'straight' }) }
    const slant = connectorLines({ ...doc }, seen)
    expect(slant.length).toBeGreaterThan(40)
    for (const { width, height } of slant) expect(Math.max(width, height)).toBeLessThanOrEqual(10.01)
    expect(connectorLines(doc, () => null)).toEqual([])
  })
})
