import { describe, expect, it } from 'vitest'
import { contrast, INK_DARK, INK_LIGHT, mix } from './colors'
import { BACKGROUNDS, LAYER_COLORS } from './defaults'
import { GRID_CONTRAST_FLOOR, GRID_FLOORS, gridColors, gridMark, gridStyleOf, usualGrid } from './gridLook'
import type { GridColors } from './gridLook'
import type { Color } from './types'

describe('the style that a grid is drawn in', () => {
  it('is the word of the drawing where it is lines, dots or scanlines, and lines for any other value and for none', () => {
    expect(['dots', 'lines', 'scanlines'].map(gridStyleOf)).toEqual(['dots', 'lines', 'scanlines'])
    for (const stranger of [undefined, 'hatch', 'DOTS', 'Scanlines', 'scanline', 'constructor', null, 7]) expect(gridStyleOf(stranger), String(stranger)).toBe('lines')
  })
})

describe('the usual grid on a canvas', () => {
  const MARKS = ['minor', 'major', 'dotMinor', 'dotMajor'] as const
  const LINES = ['minor', 'major'] as const
  const STOCK = Object.fromEntries(BACKGROUNDS.map((preset) => [preset.name, preset.color]))
  const LIGHT_GRID = { ink: INK_LIGHT, minor: 0.055, major: 0.12, dotMinor: 0.22, dotMajor: 0.42 }
  const DARK_GRID = { ink: INK_DARK, minor: 0.06, major: 0.13, dotMinor: 0.24, dotMajor: 0.45 }
  const grey = (level: number): Color => `#${level.toString(16).padStart(2, '0').repeat(3)}`
  /** Colours by chance, the same at every run. */
  function byChance(count: number): Color[] {
    let seed = 350
    return Array.from({ length: count }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return `#${(seed >>> 8).toString(16).padStart(6, '0')}`
    })
  }
  const CANVASES = byChance(2000)
  /** How a mark of a grid tells from what it lies on. */
  const tells = (grid: GridColors, mark: (typeof MARKS)[number], liesOn: Color): number => contrast(gridMark(liesOn, grid.ink, grid[mark]), liesOn)

  it('draws every mark at its floor or over it: on 2,000 canvases by chance and on every stock canvas', () => {
    expect(GRID_FLOORS).toEqual({ minor: 1.11, major: GRID_CONTRAST_FLOOR, dotMinor: 1.65, dotMajor: 2.8 })
    const under = [...CANVASES, ...Object.values(STOCK)].flatMap((canvas) => {
      const grid = usualGrid(canvas)
      return MARKS.filter((mark) => tells(grid, mark, canvas) < GRID_FLOORS[mark]).map((mark) => `${mark} on ${canvas}: ${tells(grid, mark, canvas).toFixed(3)}`)
    })
    expect(under).toEqual([])
  })

  it('leaves Blueprint, Paper, Graphite and White as they were, and is a hair stronger on Black', () => {
    expect(usualGrid(STOCK.Blueprint)).toEqual(LIGHT_GRID)
    expect(usualGrid(STOCK.Graphite)).toEqual(LIGHT_GRID)
    expect(usualGrid(STOCK.Paper)).toEqual(DARK_GRID)
    expect(usualGrid(STOCK.White)).toEqual(DARK_GRID)
    expect(usualGrid(STOCK.Black)).toEqual({ ...LIGHT_GRID, minor: 0.07, major: 0.135 })
  })

  it('is lighter than a dark canvas and darker than a light one, and turns over once along the greys', () => {
    const inks = Array.from({ length: 256 }, (_, level) => usualGrid(grey(level)).ink)
    expect(inks[0]).toBe(INK_LIGHT)
    expect(inks[255]).toBe(INK_DARK)
    expect(inks.filter((ink, level) => level > 0 && ink !== inks[level - 1])).toEqual([INK_DARK])
  })

  it('takes the ink that tells more from the canvas, so it turns over only where both inks tell alike', () => {
    for (const canvas of CANVASES) {
      const [taken, other] = usualGrid(canvas).ink === INK_DARK ? [INK_DARK, INK_LIGHT] : [INK_LIGHT, INK_DARK]
      expect(contrast(taken, canvas), canvas).toBeGreaterThanOrEqual(contrast(other, canvas))
    }
  })

  it('holds its strengths between two greys a step apart: a strength moves by a few hundredths at the most', () => {
    for (let level = 1; level < 256; level++) {
      const [one, next] = [usualGrid(grey(level - 1)), usualGrid(grey(level))]
      if (one.ink !== next.ink) continue
      for (const mark of MARKS) expect(Math.abs(one[mark] - next[mark]), `${mark} at ${grey(level)}`).toBeLessThanOrEqual(0.04)
    }
  })

  it('on the sheet of a layer in the 3D view: its lines read on the canvas and on the sheet', () => {
    const under = CANVASES.slice(0, 400).flatMap((canvas, index) => {
      const sheet = mix(canvas, LAYER_COLORS[index % LAYER_COLORS.length], 0.24)
      const grid = usualGrid(canvas, sheet)
      return [canvas, sheet].flatMap((liesOn) => LINES.filter((mark) => tells(grid, mark, liesOn) < GRID_FLOORS[mark]).map((mark) => `${mark} on ${liesOn} (canvas ${canvas})`))
    })
    expect(under).toEqual([])
  })

  it('is what a grid colour that does not read on the canvas falls back to, and a colour that reads is drawn as it is said', () => {
    for (const canvas of ['#808080', '#a0a0a0', STOCK.Black]) {
      expect(gridColors(canvas, canvas)).toEqual(usualGrid(canvas))
      expect(gridColors(canvas, canvas, '#8a8fa8')).toEqual(usualGrid(canvas, '#8a8fa8'))
    }
    expect(gridColors('#101010', '#3d6dff', '#8a8fa8')).toMatchObject({ ink: '#3d6dff', major: 1 })
  })
})
