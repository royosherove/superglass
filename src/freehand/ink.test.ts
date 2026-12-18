import { describe, expect, it } from 'vitest'
import { LOOKS, lookGround, READS } from '../look/palette'
import { contrast, hoverColor, inkFor, resolveStroke, selectionColor } from '../model/colors'
import { BACKGROUNDS, createNode } from '../model/defaults'
import type { Color, NodeItem, ShapeKind } from '../model/types'
import { INK_BY_HAND, lineColor } from './ink'

/**
 * The colour of a shape's line where lines are drawn by hand: the ink of the canvas for a line that has no
 * colour of its own, where that ink is told from the shape's fill; and never another colour for a line that
 * has one.
 */

/** Every ground a drawing can stand on: the five canvases, and the grounds of the looks. */
const GROUNDS: readonly Color[] = [...BACKGROUNDS.map((canvas) => canvas.color), ...LOOKS.map(lookGround)]
const SEVEN: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud']

const shape = (kind: ShapeKind, style: Partial<NodeItem['style']> = {}): NodeItem => createNode({ id: 'n-one', kind, layerId: 'layer', style })
/** Which line a shape drawn by hand has on a ground: the ink of the canvas, or the line of the exact drawing. */
function lineOf(node: NodeItem, ground: Color): 'ink' | 'own' | 'another' {
  const line = lineColor(node, ground, true)
  return line === inkFor(ground) ? 'ink' : line === resolveStroke(node, ground) ? 'own' : 'another'
}

describe('the colour of a line that is drawn by hand', () => {
  it('is on', () => {
    expect(INK_BY_HAND).toBe(true)
  })

  // The seven kinds in the colours that a new shape of the kind has, on the five canvases.
  it.each([
    //            box    rounded box  diamond  ellipse  hexagon  parallelogram  cloud
    ['Blueprint', 'own', 'own',       'ink',   'ink',   'ink',   'ink',         'ink'],
    ['Paper',     'ink', 'ink',       'ink',   'ink',   'ink',   'own',         'ink'],
    ['Graphite',  'own', 'own',       'ink',   'ink',   'ink',   'ink',         'ink'],
    ['White',     'ink', 'ink',       'ink',   'ink',   'ink',   'own',         'ink'],
    ['Black',     'own', 'own',       'ink',   'ink',   'ink',   'ink',         'ink'],
  ] as const)('on %s the seven kinds as a new shape has them take the ink or keep their own line', (canvas, ...lines) => {
    const ground = BACKGROUNDS.find((one) => one.name === canvas)!.color
    expect(SEVEN.map((kind) => lineOf(shape(kind), ground))).toEqual(lines)
  })

  it('takes the ink exactly where the ink is told from the fill, by the figure that says when a wash reads', () => {
    const fills: Color[] = ['#ffffff', '#f5f7fb', '#dfe5ee', '#c9ced6', '#2fc55e', '#45b6ff', '#1d1f24', '#16181d', '#000000']
    for (const ground of GROUNDS) {
      for (const fill of fills) expect(lineOf(shape('box', { fill }), ground)).toBe(contrast(inkFor(ground), fill) >= READS.wash ? 'ink' : 'own')
    }
  })

  it('stands 3 to 1 or more on the five canvases and on the grounds of the looks where it is the ink', () => {
    expect(GROUNDS).toHaveLength(BACKGROUNDS.length + LOOKS.length)
    for (const ground of GROUNDS) {
      const node = shape('diamond')
      expect(lineOf(node, ground)).toBe('ink')
      expect(contrast(lineColor(node, ground, true), ground)).toBeGreaterThanOrEqual(READS.line)
    }
  })

  it('never turns a colour that a person gave the line', () => {
    for (const ground of GROUNDS) {
      for (const stroke of ['#ff0000', '#ffffff', '#000000', inkFor(ground)] as const) {
        for (const drawnByHand of [true, false]) expect(lineColor(shape('diamond', { stroke }), ground, drawnByHand)).toBe(stroke)
      }
    }
  })

  it('changes nothing for a line that is drawn exact: under any other set, and for a kind the pen does not draw', () => {
    for (const ground of GROUNDS) {
      for (const kind of [...SEVEN, 'cylinder', 'zone'] as const) {
        const node = shape(kind)
        expect(lineColor(node, ground, false)).toBe(resolveStroke(node, ground))
      }
    }
  })

  it('is told from the marks: the colour of a hover and of a selection is not the ink on any ground', () => {
    for (const ground of GROUNDS) {
      expect(selectionColor(ground)).not.toBe(inkFor(ground))
      expect(hoverColor(ground)).not.toBe(inkFor(ground))
    }
  })
})
