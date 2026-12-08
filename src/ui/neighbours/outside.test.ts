import { describe, expect, it } from 'vitest'
import { fromOutside } from '../../model/neighbours'
import { drawing, wire } from '../../model/testing/drawing'
import { shapeName } from '../wrap/words'
import type { Side } from './map'
import { diagramAbove, outsideRows, outsideShown } from './outside'
import type { OutsideRow } from './outside'
import { openInside, through } from './testing/insideDiagram'

/** Each side's shapes outside, with the connectors of each. */
const short = (rows: Record<Side, readonly OutsideRow[]>) => ({
  in: rows.in.map((row) => `${shapeName(row.other)}: ${row.ways.map((way) => way.connector.id).join(' ')}`),
  out: rows.out.map((row) => `${shapeName(row.other)}: ${row.ways.map((way) => way.connector.id).join(' ')}`),
})

describe('the rows of the shapes outside the open diagram', () => {
  it('stand on the side the connector’s end at the doorway gives: what goes in at the shape comes in, what comes out of it goes out', () => {
    const doc = openInside(['entry'], [], ['before', 'after'], [through('in', 'before', 'door', 'target', 'entry'), through('out', 'door', 'after', 'source', 'entry')])

    expect(short(outsideRows(fromOutside(doc, 'entry')))).toEqual({ in: ['before: in'], out: ['after: out'] })
  })

  it('are one row for two connectors from one shape outside, its connectors in the order they were handed in', () => {
    const doc = openInside(['entry'], [], ['before'], [through('in', 'before', 'door', 'target', 'entry'), through('again', 'before', 'door', 'target', 'entry')])

    const rows = outsideRows(fromOutside(doc, 'entry'))

    expect(short(rows)).toEqual({ in: ['before: in again'], out: [] })
    expect(short(outsideRows([...fromOutside(doc, 'entry')].reverse())).in).toEqual(['before: again in'])
    expect(rows.in[0].side).toBe('in')
  })

  it('take the shape the app chooses where the connector’s end names none', () => {
    const doc = openInside(['entry', 'other'], [], ['before'], [through('said', 'before', 'door', 'target', 'other'), wire('unsaid', 'before', 'door')])

    expect(short(outsideRows(fromOutside(doc, 'entry', (connector) => (connector.id === 'unsaid' ? 'entry' : null)))).in).toEqual(['before: unsaid'])
  })

  it('keep to the doorway the person came through, where several shapes open the diagram', () => {
    const doc = openInside(['entry'], [], ['second door', 'before', 'elsewhere'], [through('in', 'before', 'door', 'target', 'entry'), through('other', 'elsewhere', 'second door', 'target', 'entry')])

    expect(short(outsideRows(fromOutside(doc, 'entry'))).in).toEqual(['before: in'])
  })

  it('are none at the top diagram', () => {
    const doc = drawing(['entry', 'before'], [])

    expect(outsideRows(fromOutside(doc, 'entry'))).toEqual({ in: [], out: [] })
    expect(diagramAbove(doc)).toBeNull()
  })
})

describe('which shapes outside get a tile on a side', () => {
  const rows = (many: number): OutsideRow[] => Array.from({ length: many }, (_, at) => ({ other: drawing([`o${at}`], []).nodes[`o${at}`], ways: [], side: 'in' }))
  /** How many tiles, whether slim, and how many shapes stand behind the line that counts them. */
  const shown = (outside: number, inside: number, sideRows: number) => {
    const { rows: tiles, slim, behind } = outsideShown(rows(outside), inside, sideRows)
    return [tiles.length, slim ? 'slim' : 'full', behind]
  }

  it('gives every row the neighbours inside leave free to one shape outside: three on a side with no neighbour, one beside two', () => {
    expect(shown(1, 0, 3)).toEqual([1, 'full', 0])
    expect(shown(5, 0, 3)).toEqual([3, 'full', 2])
    expect(shown(1, 2, 3)).toEqual([1, 'full', 0])
    expect(shown(5, 2, 3)).toEqual([1, 'full', 4])
  })

  it('stands the first shape outside as a slim tile where no row is free: no neighbour inside gives way, and no shape outside is wholly left out', () => {
    expect(shown(1, 3, 3)).toEqual([1, 'slim', 0])
    expect(shown(5, 3, 3)).toEqual([1, 'slim', 4])
    expect(shown(2, 7, 3)).toEqual([1, 'slim', 1])
    expect(shown(1, 1, 1)).toEqual([1, 'slim', 0])
  })

  it('lists every one in the card that is open, whose rows are without end', () => {
    expect(shown(5, 7, Infinity)).toEqual([5, 'full', 0])
  })

  it('shows nothing where no shape outside leads to the side', () => {
    expect(shown(0, 3, 3)).toEqual([0, 'full', 0])
  })

  it('shows them in their order', () => {
    expect(outsideShown(rows(3), 1, 3).rows.map((row) => shapeName(row.other))).toEqual(['o0', 'o1'])
  })
})

describe('the diagram above the open one', () => {
  it('is the one the person came through, by the name a person knows it by', () => {
    const doc = openInside(['entry'], [], ['before'], [])

    expect(diagramAbove(doc)).toMatchObject({ name: 'Top', frame: { viaNodeId: 'door' } })
  })
})
