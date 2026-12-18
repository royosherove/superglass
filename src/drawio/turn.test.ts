import { describe, expect, it } from 'vitest'
import { styleOf } from './style'
import { arrow, box, cell, drawn, geometry, holdsOfEveryFixture, opened } from './testing/file'

/** A shape of 120 by 60 whose corner is the corner of the page, in a style: what a diagram keeps of it. */
async function stood(style: string) {
  const { nodes, count } = await opened(drawn(cell(`id="a" value="Alpha" style="${style}" vertex="1" parent="1"`, geometry(0, 0, 120, 60))))
  const [{ kind, rotation, size, position }] = nodes
  return { kind, rotation, sides: [size.width, size.depth], middle: [position.x, position.z], counted: count('styles') }
}

const LEANING = 'shape=parallelogram;'
const AS_WRITTEN = [120, 60]
const SWAPPED = [60, 120]
const MIDDLE = [60, 30]

describe('which way a shape of a draw.io file points', () => {
  it('carries a quarter turn of rotation as the rotation of the shape, whose sides stay as written', async () => {
    const turns: Array<[style: string, rotation: number]> = [
      ['rotation=90;', 90],
      ['rotation=180;', 180],
      ['rotation=270;', 270],
      ['rotation=-90;', 270],
      ['rotation=-180;', 180],
      ['rotation=450;', 90],
      ['rotation=360;', 0],
      ['rotation=90.0;', 90],
      ['rotation=45;rotation=180;', 180],
    ]
    for (const [style, rotation] of turns) {
      expect(await stood(LEANING + style), style).toEqual({ kind: 'parallelogram', rotation, sides: AS_WRITTEN, middle: MIDDLE, counted: 0 })
    }
  })

  it('carries direction as a turn of a shape that stands, turned, in the box of the file', async () => {
    const ways: Array<[style: string, rotation: number, sides: number[]]> = [
      ['direction=east;', 0, AS_WRITTEN],
      ['direction=south;', 90, SWAPPED],
      ['direction=west;', 180, AS_WRITTEN],
      ['direction=north;', 270, SWAPPED],
      ['direction=up;', 0, AS_WRITTEN],
      ['direction=;', 0, AS_WRITTEN],
      ['direction=north;direction=west;', 180, AS_WRITTEN],
    ]
    for (const [style, rotation, sides] of ways) {
      expect(await stood(LEANING + style), style).toEqual({ kind: 'parallelogram', rotation, sides, middle: MIDDLE, counted: 0 })
    }
  })

  it('adds rotation and direction, within one turn', async () => {
    const both: Array<[style: string, rotation: number, sides: number[]]> = [
      ['rotation=90;direction=north;', 0, SWAPPED],
      ['rotation=180;direction=south;', 270, SWAPPED],
      ['direction=west;rotation=270;', 90, AS_WRITTEN],
      ['direction=south;rotation=-90;', 0, SWAPPED],
    ]
    for (const [style, rotation, sides] of both) {
      expect(await stood(LEANING + style), style).toEqual({ kind: 'parallelogram', rotation, sides, middle: MIDDLE, counted: 0 })
    }
  })

  it('counts a rotation that is no quarter turn, as before, and turns nothing by it', async () => {
    for (const style of ['rotation=45;', 'rotation=-30;', 'rotation=89.99;', 'rotation=90.5;', 'rotation=90;rotation=45;']) {
      expect(await stood(LEANING + style), style).toEqual({ kind: 'parallelogram', rotation: 0, sides: AS_WRITTEN, middle: MIDDLE, counted: 1 })
    }
    expect(await stood(`${LEANING}rotation=45;direction=north;`)).toEqual({ kind: 'parallelogram', rotation: 270, sides: SWAPPED, middle: MIDDLE, counted: 1 })
  })

  it('turns nothing by a rotation that is no plain number, or has four digits or more, and counts it', async () => {
    const long = `1${'0'.repeat(40)}`
    for (const value of ['abc', '9e1', '0x5a', '+90', '90deg', '9 0', '.90', '90.', '3600', '-1080', long, `0.${long}`]) {
      expect(await stood(`${LEANING}rotation=${value};`), value).toEqual({ kind: 'parallelogram', rotation: 0, sides: AS_WRITTEN, middle: MIDDLE, counted: 1 })
    }
  })

  it('counts no rotation that says it is off', async () => {
    for (const value of ['', '0', 'none', '-0', '0.0', '000']) {
      expect(await stood(`${LEANING}rotation=${value};`), value).toEqual({ kind: 'parallelogram', rotation: 0, sides: AS_WRITTEN, middle: MIDDLE, counted: 0 })
    }
  })

  it('reads no turn from a style that was cut, and counts its rotation', () => {
    expect(styleOf('rotation=90;direction=north;', true)).toMatchObject({ rotated: 90, pointing: 270, looksNotCarried: false })
    expect(styleOf('rotation=90;direction=north;', false)).toMatchObject({ rotated: 0, pointing: 0, looksNotCarried: true })
    expect(styleOf('direction=north;', false)).toMatchObject({ rotated: 0, pointing: 0, looksNotCarried: false })
  })

  it('keeps a zone square to its layer: it has the sides that the turn leaves it on the page, and no rotation', async () => {
    const zones: Array<[style: string, sides: number[]]> = [
      ['rotation=90;', SWAPPED],
      ['rotation=270;', SWAPPED],
      ['rotation=180;', AS_WRITTEN],
      ['direction=north;', AS_WRITTEN],
      ['direction=south;rotation=90;', SWAPPED],
    ]
    for (const [style, sides] of zones) {
      expect(await stood(`swimlane;${style}`), style).toEqual({ kind: 'zone', rotation: 0, sides, middle: MIDDLE, counted: 0 })
    }
  })

  it('leaves a shape under a turned shape where the file says it stands', async () => {
    const { nodes } = await opened(drawn(cell('id="a" value="Outer" style="rotation=90;" vertex="1" parent="1"', geometry(100, 200, 400, 200)), box('b', 'Inner', 10, 20, '', 'a')))
    expect(nodes.map(({ kind, rotation, position }) => [kind, rotation, position.x, position.z])).toEqual([
      ['zone', 0, 300, 300],
      ['box', 0, 170, 250],
    ])
  })

  it('leaves free text level: its rotation is counted as before and its direction, which shows nothing, is not', async () => {
    expect(await stood('text;rotation=-90;')).toEqual({ kind: 'text', rotation: 0, sides: AS_WRITTEN, middle: MIDDLE, counted: 1 })
    expect(await stood('text;direction=north;')).toEqual({ kind: 'text', rotation: 0, sides: AS_WRITTEN, middle: MIDDLE, counted: 0 })
  })

  it('leaves a shape of the catalogue as the catalogue draws it, and counts its rotation as before', async () => {
    const lambda = 'shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.lambda;'
    const [plain, turned, pointed] = [await stood(lambda), await stood(`${lambda}rotation=90;`), await stood(`${lambda}direction=north;`)]
    expect(turned).toEqual({ ...plain, counted: plain.counted + 1 })
    expect(pointed).toEqual(plain)
    expect(plain.rotation).toBe(0)
  })

  it('counts any rotation of a connector, as before, and no direction of one', async () => {
    const between = async (style: string): Promise<number> => (await opened(drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 300, 0), arrow('c', 'a', 'b', style)))).count('styles')
    expect([await between(''), await between('rotation=90;'), await between('rotation=45;'), await between('direction=north;')]).toEqual([0, 1, 1, 0])
  })

  holdsOfEveryFixture()
})
