import { describe, expect, it } from 'vitest'
import { XmlWalk } from '../solid/model/xml'
import { connectorsOf } from './connectors'
import type { Connectors, End } from './connectors'
import { leftOutOf } from './kinds'
import type { LeftOut } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import { Reading } from './read'
import { shapesOf } from './shapes'
import { styleOf } from './style'
import { box, bytesOf, cell, drawn, geometry, holdsOfEveryFixture, opened } from './testing/file'

interface HandedOn extends Connectors {
  /** What was counted of the page before a connector with a free end is left out of it. */
  leftOut: LeftOut[]
}

/** What the reader hands on of the connectors of a file of one page. */
function handedOn(fixture: string): HandedOn {
  const pages: HandedOn[] = []
  const reading: Reading = new Reading(() => pages.push({ ...connectorsOf(reading, shapesOf(reading)), leftOut: leftOutOf(reading.tally) }))
  const walk = new XmlWalk(reading, { valueBytes: Math.max(DRAWIO_LIMITS.labelBytes, DRAWIO_LIMITS.styleBytes), numbered: true })
  expect(walk.take(bytesOf(fixture)) && walk.whole()).toBe(true)
  reading.fileEnds()
  expect(pages.length).toBe(1)
  return pages[0]
}

/** A point of a geometry that is an end of its connector, or what `as` names. */
const point = (as: string, x: number | string, y: number | string): string => `<mxPoint x="${x}" y="${y}" as="${as}"/>`

/** A connector under a parent, tied as its attributes say, with the elements of its geometry. */
const line = (id: string, ties: string, points: string, style = '', label = '', parent = '1'): string =>
  cell(`id="${id}" value="${label}" style="${style}" edge="1" parent="${parent}" ${ties}`, `<mxGeometry relative="1" as="geometry">${points}</mxGeometry>`)

/** An end as a row says it: the label of its shape, or its point. */
const said = (end: End): unknown => ('shape' in end ? end.shape.cell.value : end.at)

const ends = ({ free }: Connectors): unknown[] => free.map(({ source, target, label }) => [said(source), said(target), label])

describe('the connectors of a draw.io file that have a free end', () => {
  it('hands on a connector with a free end with its label: each end is the shape that the file ties it to, or else the point of the page that its geometry names; a connector that is tied at both ends is handed on beside it, and nothing is counted', () => {
    const handed = handedOn(
      drawn(
        box('a', 'Alpha', 0, 0),
        box('b', 'Beta', 300, 0),
        line('p', 'source="a"', point('targetPoint', 400, 30.5), '', 'Rent'),
        line('q', 'target="b"', point('sourcePoint', -20, 16)),
        line('r', '', point('sourcePoint', 10, 20) + point('targetPoint', 300, 40), '', 'Loose'),
        line('s', 'source="a" target="b"', point('sourcePoint', 1, 2) + point('targetPoint', 3, 4), '', 'Tied'),
      ),
    )
    expect(ends(handed)).toEqual([
      ['Alpha', { x: 400, z: 30.5 }, 'Rent'],
      [{ x: -20, z: 16 }, 'Beta', ''],
      [{ x: 10, z: 20 }, { x: 300, z: 40 }, 'Loose'],
    ])
    expect(handed.joined.map(({ source, target, label }) => [source.cell.value, target.cell.value, label])).toEqual([['Alpha', 'Beta', 'Tied']])
    expect(handed.leftOut).toEqual([])
  })

  it('reads the point of an end by the plain numbers of the file: a number that is not written is 0, of two points of one end the last holds, and a point that names no end is none', () => {
    const handed = handedOn(
      drawn(
        box('a', 'Alpha', 0, 0),
        line('p', 'source="a"', '<mxPoint y="7" as="targetPoint"/>'),
        line('q', 'source="a"', '<mxPoint as="targetPoint" x="-12.5"/>'),
        line('r', 'source="a"', point('targetPoint', 1, 1) + point('offset', 9, 9) + point('targetPoint', 2, 3)),
        line('s', 'source="a"', point('offset', 5, 5) + `<Array as="points">${point('targetPoint', 8, 8)}<mxPoint x="1" y="1"/></Array>` + '<mxPoint x="4" y="4"/>'),
      ),
    )
    expect(ends(handed)).toEqual([
      ['Alpha', { x: 0, z: 7 }, ''],
      ['Alpha', { x: -12.5, z: 0 }, ''],
      ['Alpha', { x: 2, z: 3 }, ''],
    ])
    expect(handed.leftOut).toEqual([{ kind: 'looseConnectors', count: 1 }])
  })

  it('takes no point whose number is no plain number of the characters that are read, or that lies farther from the middle than a shape may stand: its connector ends on no shape, and is counted', () => {
    const far = DRAWIO_LIMITS.place + 1
    const notTaken = ['1e3', 'NaN', 'Infinity', '-Infinity', '0x10', '', '5px', '.5', '1,5', '9'.repeat(DRAWIO_LIMITS.numberCharacters + 1), String(far), String(-far)]
    const handed = handedOn(
      drawn(
        box('a', 'Alpha', 0, 0),
        ...notTaken.flatMap((number, at) => [line(`x${at}`, 'source="a"', point('targetPoint', number, 0)), line(`y${at}`, 'source="a"', point('targetPoint', 0, number))]),
        line('edge', 'source="a"', point('targetPoint', DRAWIO_LIMITS.place, -DRAWIO_LIMITS.place)),
        line('none', 'source="a"', ''),
      ),
    )
    expect(ends(handed)).toEqual([['Alpha', { x: DRAWIO_LIMITS.place, z: -DRAWIO_LIMITS.place }, '']])
    expect(handed.leftOut).toEqual([{ kind: 'looseConnectors', count: 2 * notTaken.length + 1 }])
  })

  it('adds to the point of a free end the corner of what its connector lies on, a group or a shape that holds others, as it does to a shape; a point that then lies too far is none', () => {
    const group = cell('id="g" style="group" vertex="1" parent="1"', geometry(100, 200, 400, 300))
    const handed = handedOn(
      drawn(
        group,
        box('a', 'Alpha', 10, 20, '', 'g'),
        box('h', 'Holder', 1000, 500),
        box('b', 'Beta', 5, 5, '', 'h'),
        line('p', 'source="a"', point('targetPoint', 50, 60), '', '', 'g'),
        line('q', 'source="b"', point('targetPoint', 50, 60), '', '', 'h'),
        line('r', 'source="b"', point('targetPoint', DRAWIO_LIMITS.place - 500, 0), '', '', 'h'),
      ),
    )
    expect(handed.joined).toEqual([])
    expect(ends(handed)).toEqual([
      ['Alpha', { x: 150, z: 260 }, ''],
      ['Beta', { x: 1050, z: 560 }, ''],
    ])
    expect(handed.leftOut).toEqual([
      { kind: 'looseConnectors', count: 1 },
      { kind: 'merged', count: 1 },
    ])
  })

  it('takes the point of an end that the file ties to what is no shape, another connector or a cell that is not there, and the shape of an end where the file says a shape and a point', () => {
    const handed = handedOn(
      drawn(
        box('a', 'Alpha', 0, 0),
        box('b', 'Beta', 300, 0),
        line('p', 'source="a" target="b"', ''),
        line('q', 'source="a" target="p"', point('targetPoint', 40, 50)),
        line('r', 'source="gone" target="b"', point('sourcePoint', 60, 70) + point('targetPoint', 1, 1)),
      ),
    )
    expect(ends(handed)).toEqual([
      ['Alpha', { x: 40, z: 50 }, ''],
      [{ x: 60, z: 70 }, 'Beta', ''],
    ])
    expect(handed.joined.length).toBe(1)
  })

  it('hands on no connector that is hidden or lies on what is left out, free end or none: each is counted as not read', () => {
    const handed = handedOn(
      drawn(
        box('a', 'Alpha', 0, 0),
        cell('id="h" value="Hidden" style="" vertex="1" parent="1" visible="0"', geometry(0, 200)),
        cell('id="p" edge="1" parent="1" source="a" visible="0"', `<mxGeometry relative="1" as="geometry">${point('targetPoint', 5, 5)}</mxGeometry>`),
        line('q', 'source="a"', point('targetPoint', 5, 5), '', '', 'h'),
      ),
    )
    expect([handed.joined, handed.free]).toEqual([[], []])
    expect(handed.leftOut).toEqual([{ kind: 'notRead', count: 3 }])
  })

  it('hands on the label that a cell of its own gives a connector with a free end, and counts nothing of that cell', () => {
    const handed = handedOn(
      drawn(
        box('a', 'Alpha', 0, 0),
        line('p', 'source="a"', point('targetPoint', 400, 30)),
        cell('id="p1" value="Groceries" style="edgeLabel;" vertex="1" connectable="0" parent="p"', '<mxGeometry relative="1" as="geometry"/>'),
      ),
    )
    expect(ends(handed)).toEqual([['Alpha', { x: 400, z: 30 }, 'Groceries']])
    expect(handed.leftOut).toEqual([])
  })

  it('leaves a connector with a free end out of a page that is no Sankey and counts it with the connectors that end on no shape, and the label that a cell of its own would have given it as not read', async () => {
    const { edges, leftOut } = await opened(
      drawn(
        box('a', 'Alpha', 0, 0),
        box('b', 'Beta', 300, 0),
        line('p', 'source="a"', point('targetPoint', 400, 30), 'shape=filledEdge;fillColor=#d5e8d4;strokeWidth=30;exitY=0.4;', 'Rent'),
        line('q', '', point('sourcePoint', 10, 20) + point('targetPoint', 300, 40)),
        cell('id="q1" value="Groceries" style="edgeLabel;" vertex="1" connectable="0" parent="q"', '<mxGeometry relative="1" as="geometry"/>'),
        line('r', 'source="a"', ''),
        line('s', 'source="a" target="b"', point('sourcePoint', 1, 2), 'exitY=7;'),
      ),
    )
    expect(edges.map((edge) => [edge.source.nodeId, edge.target.nodeId])).toEqual([['n1', 'n2']])
    expect(leftOut).toEqual([
      { kind: 'looseConnectors', count: 3 },
      { kind: 'notRead', count: 1 },
    ])
  })

  it('reads how far down the side of its shape a connector leaves it and meets it, exitY and entryY, as a plain number from 0 to 1, as each is said last; any other is not taken, and marked', () => {
    const stands = (text: string, whole = true): unknown[] => {
      const { leaves, meets, standCut } = styleOf(text, whole)
      return [leaves, meets, standCut]
    }
    expect(stands('')).toEqual([undefined, undefined, false])
    expect(stands('exitX=1;exitY=0.414;entryX=0;entryY=1;')).toEqual([0.414, 1, false])
    expect(stands('exitY=0;entryY=0.5;entryY=0.904;')).toEqual([0, 0.904, false])
    expect(stands('exitY=;entryY=;')).toEqual([undefined, undefined, false])
    expect(stands('exitY=0.5;exitY=;')).toEqual([undefined, undefined, false])
    for (const one of ['1.01', '-0.5', '2', '1e-1', '0x1', 'NaN', 'Infinity', 'half', '.5', '1.', `0.${'5'.repeat(DRAWIO_LIMITS.numberCharacters)}`]) {
      expect(stands(`exitY=${one};entryY=0.5;`), one).toEqual([undefined, 0.5, true])
      expect(stands(`exitY=0.5;entryY=${one};`), one).toEqual([0.5, undefined, true])
    }
  })

  it('keeps of a style that is not whole no word of where an end stands on its shape, as it keeps no other number of it', () => {
    const { leaves, meets, standCut } = styleOf('exitY=0.5;entryY=0.25;rounded', false)
    expect([leaves, meets, standCut]).toEqual([undefined, undefined, false])
  })

  it('holds two points of a connector at the most, however many points its geometry names', () => {
    const many = Array.from({ length: 5_000 }, (_, at) => point(at % 2 ? 'targetPoint' : 'sourcePoint', at, at)).join('')
    const handed = handedOn(drawn(box('a', 'Alpha', 0, 0), line('p', '', many)))
    expect(ends(handed)).toEqual([[{ x: 4998, z: 4998 }, { x: 4999, z: 4999 }, '']])
    const { sourceAt, targetAt } = handed.free[0].cell
    expect([sourceAt, targetAt]).toEqual([{ x: 4998, y: 4998 }, { x: 4999, y: 4999 }])
  })

  holdsOfEveryFixture()
})
