import { describe, expect, it } from 'vitest'
import { FACTORY_DRAWING_LIMITS } from '../openFactory/limits'
import type { OpenedFile } from '../openFactory/model'
import { factoryOf } from '../testing/factoryFolders'
import { factoryDrawing } from './openFactory'

/** The bound of a factory folder's drawing: at it the folder is drawn whole, past it nothing is. */

/** A made-up factory of `stages` stages in a row, the first with `back` more ways on to itself. */
function row(stages: number, back = 0): OpenedFile[] {
  const lines = ['name: row', 'blueprint:', '  start:', '    to: s1', '  stages:']
  for (let at = 1; at <= stages; at += 1) {
    const ways = [at === stages ? 'end' : `s${at + 1}`, ...(at === 1 ? Array.from({ length: back }, () => 's1') : [])]
    lines.push(`    s${at}:`, '      to:', ...ways.map((way) => `        - ${way}`))
  }
  return [{ path: 'factory.yaml', bytes: new TextEncoder().encode(`${lines.join('\n')}\n`) }]
}

/** The factory itself, Start and End stand beside the stages. */
const BESIDE_STAGES = 3

describe('how much a factory folder is drawn with', () => {
  it('a folder with as many shapes as a drawing may have is drawn, and one with a shape more is not', () => {
    const most = FACTORY_DRAWING_LIMITS.shapes - BESIDE_STAGES
    expect(factoryDrawing(factoryOf(row(most)))).toMatchObject({ shapes: FACTORY_DRAWING_LIMITS.shapes, lines: most + 1 })
    expect(factoryDrawing(factoryOf(row(most + 1)))).toEqual({ tooLarge: true, shapes: FACTORY_DRAWING_LIMITS.shapes + 1, lines: most + 2 })
  })

  it('a folder with as many lines as a drawing may have is drawn, and one with a line more is not', () => {
    const stages = 10
    const back = FACTORY_DRAWING_LIMITS.lines - stages - 1
    expect(factoryDrawing(factoryOf(row(stages, back)))).toMatchObject({ shapes: stages + BESIDE_STAGES, lines: FACTORY_DRAWING_LIMITS.lines })
    expect(factoryDrawing(factoryOf(row(stages, back + 1)))).toEqual({ tooLarge: true, shapes: stages + BESIDE_STAGES, lines: FACTORY_DRAWING_LIMITS.lines + 1 })
  })

  it('the bounds are given by whoever asks: a small one refuses a small folder', () => {
    expect(factoryDrawing(factoryOf(row(2)), { shapes: 4, lines: 10 })).toEqual({ tooLarge: true, shapes: 5, lines: 3 })
  })
})
