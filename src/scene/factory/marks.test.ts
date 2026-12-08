import { describe, expect, it } from 'vitest'
import { glyphNodes } from '../../glyphs'
import { strokeGlyph } from './itemMeshes'
import { drawnMark, hasMark, markNodes, UNKNOWN_MARK } from './marks'

describe('what a mark is drawn with', () => {
  it('a mark of the icon set is drawn with its own elements, and one of the run’s own with those', () => {
    expect(drawnMark('repeat')).toBe(glyphNodes('repeat'))
    expect(drawnMark('run:cross')).toBe(markNodes('run:cross'))
  })

  it('a mark nobody has is drawn as the plain dot', () => {
    const dot = markNodes(UNKNOWN_MARK)
    expect(dot).not.toBeNull()
    expect(drawnMark('no such drawing')).toBe(dot)
    expect(drawnMark('')).toBe(dot)
  })
})

/** The names a plain object answers to without holding them: a table asked by such a name must say it holds none. */
const EVERY_OBJECT_HAS = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']

describe('a name that every object has', () => {
  it.each(EVERY_OBJECT_HAS)('"%s" is no mark', (name) => {
    expect(markNodes(name)).toBeNull()
    expect(hasMark(name)).toBe(false)
  })

  it.each(EVERY_OBJECT_HAS)('"%s" is drawn as the plain dot, by the stage’s painter too', (name) => {
    expect(drawnMark(name)).toBe(markNodes(UNKNOWN_MARK))
    const drawn: string[] = []
    const context = {
      beginPath: () => drawn.push('begin'),
      arc: (x: number, y: number, radius: number) => drawn.push(`circle ${x} ${y} ${radius}`),
      stroke: () => drawn.push('stroke'),
    } as unknown as CanvasRenderingContext2D
    strokeGlyph(context, name)
    expect(drawn).toEqual(['begin', 'circle 12 12 3.5', 'stroke'])
  })
})
