import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, shapeThemes } from '../../../art/registry'
import { conceptById, conceptLook } from '../../../model/defaults'
import type { ConceptSpec } from '../../../model/defaults'
import { flowShape } from '../../quality'
import { c4Model } from '../c4Model'
import { CAST } from '../cast'
import { boxes, called, container, inside, lines, said, THEMES } from './messagesAndTables.testkit'
import { TABLE_SHAPE } from './tables'

/** The shape of a table as the catalogue has it. */
const shape = () => conceptById(TABLE_SHAPE) as ConceptSpec

describe('the tables of the database of the bike share', () => {
  it('opens from the container "Rentals database" under the name "Tables of the rentals database", on one layer, and the database says so at the end of its explanation', () => {
    const { drawing, diagram } = inside('t_database')
    const database = container(drawing, 'Rentals database')
    expect(database.explodesTo).toBe('g_t_database')
    expect(diagram.name).toBe('Tables of the rentals database')
    expect(diagram.layers.map((layer) => layer.name)).toEqual(['Tables'])
    expect(said(drawing, database)).toBe(`${CAST.database.says} Open it to see its tables.`)
  })

  it('draws the rides on the west, the riders north-east of them, the bikes east of them on their row, the docks east of the bikes and the repairs north of the docks', () => {
    expect(boxes(inside('t_database').diagram)).toEqual([
      ['Rides / [Table]', TABLE_SHAPE, [-320, 240]],
      ['Riders / [Table]', TABLE_SHAPE, [0, -240]],
      ['Bikes / [Table]', TABLE_SHAPE, [0, 240]],
      ['Docks / [Table]', TABLE_SHAPE, [320, 240]],
      ['Repairs / [Table]', TABLE_SHAPE, [320, 0]],
    ])
  })

  it('says on each line which table a table names: a ride its rider, its bike and both docks, a bike its dock, a repair its bike, every line solid', () => {
    expect(lines(inside('t_database').diagram)).toEqual([
      ['Rides', 'Riders', 'Has one rider', 'n -> w'],
      ['Rides', 'Bikes', 'Has one bike', 'e -> w'],
      ['Rides', 'Docks', 'Has two docks', 'e -> e'],
      ['Bikes', 'Docks', 'Has one dock', 'e -> w'],
      ['Repairs', 'Bikes', 'Has one bike', 'w -> n'],
    ])
    expect(new Set(Object.values(inside('t_database').diagram.edges).map((edge) => edge.style.dash))).toEqual(new Set(['solid']))
  })

  it('names for a table the shape "Table" of the pack "Architecture", which the app has: no plain shape and no zone, and a picture in every icon set that has pictures', () => {
    const drawn = shape()
    expect([drawn?.name, drawn?.group, drawn?.plain ?? false, drawn?.kind === 'zone']).toEqual(['Table', 'Architecture', false, false])
    const sets = shapeThemes().map((set) => set.id).filter((set) => set !== CLASSIC_THEME)
    expect(sets.length).toBeGreaterThan(1)
    expect(sets.map((set) => [conceptLook(drawn, set).kind, conceptLook(drawn, set).art])).toEqual(sets.map((set) => ['art', `${set}/${TABLE_SHAPE}`]))
  })

  it.each(THEMES)('draws each table as the %s theme draws the shape of a table: its picture or its basic shape, its size and its colours', (theme) => {
    const look = conceptLook(shape(), theme)
    const drawn = Object.values(inside('t_database', theme).diagram.nodes)
    expect(drawn.map(called)).toEqual(['Rides', 'Riders', 'Bikes', 'Docks', 'Repairs'])
    for (const node of drawn) expect([node.kind, node.art, node.size, node.style], node.label).toEqual([look.kind, look.art, look.size, look.style])
  })

  it('has a data flow that starts at the rides and the repairs and ends at the riders and the docks, and none of its shapes opens or says more', () => {
    const { drawing, diagram } = inside('t_database')
    const flow = flowShape({ ...drawing, ...diagram })
    expect([flow.sources.map(called), flow.sinks.map(called), flow.reachable.size]).toEqual([['Rides', 'Repairs'], ['Riders', 'Docks'], 5])
    expect(Object.values(diagram.nodes).map((node) => [node.explodesTo, said(drawing, node)])).toEqual(Array.from({ length: 5 }, () => [undefined, '']))
  })
})

describe.each(THEMES)('the model of the bike share in the %s theme', (theme) => {
  it('draws every shape as a shape of a pack, in the main diagram and in each diagram inside', () => {
    const drawing = c4Model(theme)
    const shapes = [drawing, ...Object.values(drawing.diagrams ?? {})].flatMap((sheet) => Object.values(sheet.nodes))
    expect(shapes.length).toBeGreaterThan(5)
    expect(shapes.filter((node) => !node.concept).map((node) => node.label)).toEqual([])
  })
})
