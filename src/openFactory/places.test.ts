import { describe, expect, it } from 'vitest'
import { factoryDrawing } from '../api/openFactory'
import { createFromOps } from '../api/ops'
import type { ConnectOp } from '../api/ops'
import { applyShapeTheme } from '../model/themes'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument, WORLD } from '../model/validate'
import { DRAWING_STANDARDS } from '../samples/standards'
import { themesUnderTest } from '../samples/testThemes'
import { factoryOf, fixtureFiles, READABLE } from '../testing/factoryFolders'
import type { FactoryDrawing } from './draw'
import { FACTORY_DRAWING_LIMITS } from './limits'
import type { OpenedFile } from './model'

/** Where the shapes of a factory folder's drawing stand and how its lines run, as a person meets them: by the road of the command. */

/** The standards of the examples that this drawing is not held to, each with why. */
const NOT_HELD: Record<string, string> = {
  'its ids are readable': 'The ids of this drawing say the kind and the number of what was read, and they stay.',
}

function drawingOf(files: readonly OpenedFile[]): FactoryDrawing {
  const drawing = factoryDrawing(factoryOf(files))
  if ('tooLarge' in drawing) throw new Error('too large to draw')
  return drawing
}

const made = (drawing: FactoryDrawing): ArchDocument => createFromOps('A factory', drawing.ops).doc

/** A made-up factory of `stages` stages in a row, the first with `more` more ways on, each to the stage that `to` names. */
function row(stages: number, more = 0, to: (way: number) => number = () => 1): OpenedFile[] {
  const lines = ['name: row', 'blueprint:', '  start:', '    to: s1', '  stages:']
  for (let at = 1; at <= stages; at += 1) {
    const ways = [at === stages ? 'end' : `s${at + 1}`, ...(at === 1 ? Array.from({ length: more }, (_, way) => `s${to(way)}`) : [])]
    lines.push(`    s${at}:`, '      to:', ...ways.map((way) => `        - ${way}`))
  }
  return [{ path: 'factory.yaml', bytes: new TextEncoder().encode(`${lines.join('\n')}\n`) }]
}

const lines = (drawing: FactoryDrawing): ConnectOp[] => drawing.ops.filter((op) => op.op === 'connect')

describe.each(READABLE)('where the drawing of the made-up folder "%s" stands', (name) => {
  const doc = made(drawingOf(fixtureFiles(name)))

  it.each(themesUnderTest())(
    `the drawing of "${name}", in the %s theme, is drawn to the standard of the examples: on the grid and round the origin, every line with its sides and bends, clear of every shape and every name`,
    (theme) => {
      const themed = applyShapeTheme(doc, theme)
      const held = DRAWING_STANDARDS.filter((standard) => !(standard.name in NOT_HELD))
      expect(held).toHaveLength(DRAWING_STANDARDS.length - Object.keys(NOT_HELD).length)
      expect(held.flatMap((standard) => standard.problems(themed).map((problem) => `${standard.name}: ${problem}`))).toEqual([])
    },
  )

  it('no line leaves or arrives by the side under a shape, where its name may stand', () => {
    expect(lines(drawingOf(fixtureFiles(name))).filter((line) => line.fromSide === 's' || line.toSide === 's')).toEqual([])
  })
})

describe('where the drawing of a factory folder stands', () => {
  it('the layers lie from north to south as they stand from the top, with Start, the stages in the order of the file and End in one row from west to east', () => {
    const { nodes, layers } = made(drawingOf(fixtureFiles('ticket-line')))
    const northToSouth = ['automation-1', 'start-1', 'foreman-1', 'configuration-1'].map((id) => nodes[id])
    expect(northToSouth.map((node) => layers.find((layer) => layer.id === node.layerId)?.name)).toEqual(['Automations', 'Blueprint', 'Workers', 'Factory'])
    expect(northToSouth.map((node) => node.position.z)).toEqual([...northToSouth.map((node) => node.position.z)].sort((a, b) => a - b))
    const inRow = ['start-1', 'stage-1', 'stage-2', 'stage-3', 'stage-4', 'end-1'].map((id) => nodes[id].position)
    expect(new Set(inRow.map((place) => place.z)).size).toBe(1)
    expect(inRow.map((place, at) => (at === 0 ? 0 : place.x - inRow[at - 1].x))).toEqual([0, ...Array.from({ length: 5 }, () => inRow[1].x - inRow[0].x)])
    expect(inRow[1].x).toBeGreaterThan(inRow[0].x)
  })

  it('a gate stands under its stage, and a way on to the next stage is one straight line from the east side to the west side', () => {
    const drawing = drawingOf(fixtureFiles('ticket-line'))
    const { nodes } = made(drawing)
    expect([nodes['gate-1'].position.x, nodes['gate-1'].position.z > nodes['stage-4'].position.z]).toEqual([nodes['stage-4'].position.x, true])
    expect(lines(drawing).find((line) => line.id === 'line-4')).toEqual({ op: 'connect', id: 'line-4', from: 'stage-1', to: 'stage-2', fromSide: 'e', toSide: 'w' })
  })

  it.each([
    ['as many stages in a row as a drawing may have shapes', row(FACTORY_DRAWING_LIMITS.shapes - 3)],
    ['as many ways on among ten stages as a drawing may have lines', row(10, FACTORY_DRAWING_LIMITS.lines - 11, (way) => 1 + (way % 10))],
  ])('a folder with %s is laid inside the sheet, no line has more than three bends, and its file opens with no repair and no warning', (_, files) => {
    const drawing = drawingOf(files)
    const built = createFromOps('A factory', drawing.ops)
    // What a file says twice is still said of it; a place and a side say nothing.
    expect(built.warnings.filter((warning) => !warning.includes('already connected'))).toEqual([])
    const far = Object.values(built.doc.nodes).flatMap((node) => [node.position.x, node.position.z])
    expect(Math.max(...far.map(Math.abs))).toBeLessThan(WORLD)
    expect(Math.max(...lines(drawing).map((line) => line.waypoints?.length ?? 0))).toBeLessThanOrEqual(3)
    const opened = parseDocument(serializeDocument(built.doc))
    expect([opened.repairs, opened.warnings]).toEqual([0, []])
  })

  it('a folder far past the bound of a drawing is laid and then refused whole', () => {
    expect(factoryDrawing(factoryOf(row(10, 4_000, (way) => 1 + (way % 10))))).toEqual({ tooLarge: true, shapes: 13, lines: 4_011 })
    expect(factoryDrawing(factoryOf(row(4_000)))).toEqual({ tooLarge: true, shapes: 4_003, lines: 4_001 })
  })
})
