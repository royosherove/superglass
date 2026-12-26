import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CONNECTOR_HALO, haloBandWidth } from '../../../look/glow'
import { luminance, mix } from '../../../model/colors'
import { BACKGROUNDS, LAYER_COLORS } from '../../../model/defaults'
import type { Color } from '../../../model/types'
import { sourcesOf } from '../../../testing/imports'
import { ACTIVE, ACTIVE_BEFORE, EDGE_LIGHT, floorTone, GRID_CONTRAST_FLOOR, gridColors, gridColourReads, INACTIVE, OUTLINE, sheetColors, sheetTone } from './palette'

/** WCAG contrast ratio of two colours. */
function contrast(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

const backgrounds = [...BACKGROUNDS.map((preset) => preset.color), '#ffffff', '#000000']

describe('the colours of a layer sheet', () => {
  it('a layer name reads on its tab on every background and tint: the active one at least as well as the others', () => {
    for (const background of backgrounds) {
      for (const tint of LAYER_COLORS) {
        const active = sheetColors(background, tint, true, false)
        const idle = sheetColors(background, tint, false, false)
        const onActive = contrast(active.tabText, active.tab)
        const onIdle = contrast(idle.tabText, idle.tab)
        expect(onActive, `active name on ${background} with tint ${tint}`).toBeGreaterThanOrEqual(4.5)
        expect(onIdle, `name on ${background} with tint ${tint}`).toBeGreaterThanOrEqual(4.5)
        expect(onActive, `active against the others on ${background} with tint ${tint}`).toBeGreaterThanOrEqual(onIdle * 0.9)
        // and still on the tab while the pointer is on it
        expect(contrast(active.tabText, active.tabHover)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('the active layer stands out by its sheet, not by the colour of its name', () => {
    for (const background of backgrounds) {
      const active = sheetColors(background, LAYER_COLORS[0], true, false)
      const idle = sheetColors(background, LAYER_COLORS[0], false, false)
      expect(active.fillOpacity).toBeGreaterThan(idle.fillOpacity)
      expect(active.borderWidth).toBeGreaterThan(idle.borderWidth)
      // a stronger plate: further from the background than an idle tab is
      expect(contrast(active.tab, background)).toBeGreaterThan(contrast(idle.tab, background))
      expect(contrast(active.border, background)).toBeGreaterThan(contrast(idle.border, background))
    }
  })

  it('a layer out of focus steps back: fainter sheet, fainter name', () => {
    const background = BACKGROUNDS[0].color
    const plain = sheetColors(background, LAYER_COLORS[1], false, false)
    const dimmed = sheetColors(background, LAYER_COLORS[1], false, true)
    expect(dimmed.fillOpacity).toBeLessThan(plain.fillOpacity)
    expect(contrast(dimmed.tabText, dimmed.tab)).toBeLessThan(contrast(plain.tabText, plain.tab))
  })

  it('tells the active sheet from its neighbours by more than twice what it did: the wash and the border, on dark and on light', () => {
    for (const [background, theme] of [['#0f2440', 'dark'], ['#f3f5f9', 'light']] as const) {
      for (const tint of LAYER_COLORS) {
        const active = sheetColors(background, tint, true, false)
        const idle = sheetColors(background, tint, false, false)
        // The wash: how much more of the layer's colour lies over the active sheet than over another.
        const washBefore = ACTIVE_BEFORE.fill[theme] - INACTIVE.fill[theme]
        expect(active.fillOpacity - idle.fillOpacity, `wash on ${background}`).toBeGreaterThanOrEqual(2 * washBefore)
        // The border: how much line there is, its strength times its width in pixels, against a neighbour's.
        const lineBefore = ACTIVE_BEFORE.borderStrength * ACTIVE_BEFORE.borderWidth - INACTIVE.borderStrength * INACTIVE.borderWidth
        const lineNow = 1 * active.borderWidth - INACTIVE.borderStrength * idle.borderWidth
        expect(lineNow, `border on ${background}`).toBeGreaterThanOrEqual(2 * lineBefore)
        // And in colour: the border is the layer's line at full strength, further from the background than a neighbour's.
        expect(contrast(active.border, background)).toBeGreaterThan(contrast(idle.border, background))
        // The line of light along it is wider than the border and belongs to the active sheet alone.
        expect(active.glow).not.toBeNull()
        expect(active.glowWidth).toBeGreaterThan(active.borderWidth)
        expect(idle.glow).toBeNull()
        expect(idle.glowWidth).toBe(0)
      }
    }
  })

  it('pins the numbers of the active sheet, and leaves every other sheet exactly as it was', () => {
    expect(ACTIVE.fill).toEqual({ dark: 0.24, light: 0.22 })
    expect(ACTIVE.borderWidth).toBe(4)
    expect(ACTIVE.glowWidth).toBe(13)
    // What a sheet that is not the active one was drawn with before, and what an exported picture is drawn with.
    expect(sheetColors('#0f2440', '#5b8cff', false, false)).toMatchObject({ fillOpacity: 0.07, borderWidth: 1, glow: null, shadowOpacity: 0.34 })
    expect(sheetColors('#f3f5f9', '#5b8cff', false, false)).toMatchObject({ fillOpacity: 0.06, borderWidth: 1, glow: null, shadowOpacity: 0.17 })
    expect(sheetColors('#0f2440', '#5b8cff', false, true).fillOpacity).toBeCloseTo(0.035, 6)
  })

  it('draws every sheet with a surface with a full line and no pulse on it, whatever its number', () => {
    for (const solid of [0, 0.6, 1]) {
      for (const active of [true, false]) {
        expect(sheetColors('#0f2440', '#5b8cff', active, false, solid)).toMatchObject({ stripes: null, borderPulse: 0 })
        // Saying "not outline only" changes nothing of it.
        expect(sheetColors('#0f2440', '#5b8cff', active, false, solid, false)).toEqual(sheetColors('#0f2440', '#5b8cff', active, false, solid))
      }
    }
  })

  it('fills the active tab with the layer\'s colour: nearer to the tint than to the background', () => {
    for (const background of ['#0f2440', '#f3f5f9']) {
      for (const tint of LAYER_COLORS) {
        const active = sheetColors(background, tint, true, false)
        const idle = sheetColors(background, tint, false, false)
        expect(contrast(active.tab, background), `${tint} on ${background}`).toBeGreaterThan(contrast(idle.tab, background))
      }
    }
  })
})

describe('a sheet that is outline only', () => {
  const each = (check: (background: string, tint: string, active: boolean, dimmed: boolean) => void) => {
    for (const background of backgrounds) for (const tint of LAYER_COLORS) for (const active of [true, false]) for (const dimmed of [true, false]) check(background, tint, active, dimmed)
  }

  it('has no surface, no shadow on it and no line of light: nothing but a striped edge', () => {
    each((background, tint, active, dimmed) => {
      expect(sheetColors(background, tint, active, dimmed, 0, true)).toMatchObject({
        fillOpacity: 0,
        cover: 0,
        shadowOpacity: 0,
        glow: null,
        glowWidth: 0,
        stripes: { dash: OUTLINE.dash, gap: OUTLINE.gap },
      })
    })
  })

  it('keeps the name tab exactly as the sheet with its surface has it', () => {
    each((background, tint, active, dimmed) => {
      const { tab, tabHover, tabText } = sheetColors(background, tint, active, dimmed)
      expect(sheetColors(background, tint, active, dimmed, 0, true)).toMatchObject({ tab, tabHover, tabText })
    })
  })

  it('tells the layer in hand by its line: the wide border at full strength, more than twice a neighbour’s line', () => {
    for (const [background, theme] of [['#0f2440', 'dark'], ['#f3f5f9', 'light']] as const) {
      for (const tint of LAYER_COLORS) {
        const inHand = sheetColors(background, tint, true, false, 0, true)
        const idle = sheetColors(background, tint, false, false, 0, true)
        // The layer in hand: the very border a sheet with its surface has, striped.
        expect(inHand.border).toBe(sheetColors(background, tint, true, false).border)
        expect(inHand.borderWidth).toBe(ACTIVE.borderWidth)
        // How much line there is, its strength times its width in pixels, against a neighbour's. On a light
        // diagram a neighbour's line is the stronger one, so that it reads there as it does on a dark one.
        expect(1 * inHand.borderWidth, `line on ${background}`).toBeGreaterThan(2 * OUTLINE.borderStrength[theme] * idle.borderWidth)
        expect(contrast(inHand.border, background), `${tint} on ${background}`).toBeGreaterThan(contrast(idle.border, background))
        // The pulse of a layer that has just come in hand is on the line: there is nothing else to carry it.
        expect(inHand.borderPulse).toBeGreaterThan(0)
      }
    }
  })

  it('a neighbour’s line stands alone, so it is wider and stronger than a glass sheet’s border, and steps back out of focus', () => {
    for (const background of ['#0f2440', '#f3f5f9']) {
      const glass = sheetColors(background, '#5b8cff', false, false)
      const edge = sheetColors(background, '#5b8cff', false, false, 0, true)
      const outOfFocus = sheetColors(background, '#5b8cff', false, true, 0, true)
      expect(edge.borderWidth).toBeGreaterThan(glass.borderWidth)
      expect(contrast(edge.border, background)).toBeGreaterThan(contrast(glass.border, background))
      expect(contrast(outOfFocus.border, background)).toBeLessThan(contrast(edge.border, background))
    }
  })

  it('a neighbour’s line reads on a light diagram as it does on a dark one, in every layer colour', () => {
    for (const background of ['#0f2440', '#f3f5f9']) {
      for (const tint of LAYER_COLORS) expect(contrast(sheetColors(background, tint, false, false, 0, true).border, background), `${tint} on ${background}`).toBeGreaterThan(2.2)
    }
  })

  it('wins over a number: a layer that is outline only has no floor, whatever number comes with it', () => {
    expect(sheetColors('#0f2440', '#5b8cff', false, false, 1, true)).toEqual(sheetColors('#0f2440', '#5b8cff', false, false, 0, true))
  })

  it('has stripes a room can tell from a full line at the zoom the first visit’s example opens at', () => {
    // 15%: a stripe of at least 10 px and a gap of at least 6, the stripe the longer of the two.
    expect(OUTLINE.dash * 0.15).toBeGreaterThanOrEqual(10)
    expect(OUTLINE.gap * 0.15).toBeGreaterThanOrEqual(6)
    expect(OUTLINE.dash).toBeGreaterThan(OUTLINE.gap)
  })
})

describe('a sheet whose layer says a glowing edge', () => {
  const GROUNDS = [
    ['#0f2440', 'dark'],
    ['#f3f5f9', 'light'],
  ] as const
  /** A neighbour of the layer in hand with a surface and that glow on its edge. */
  const neighbour = (background: string, tint: string, glow: number, dimmed = false, solid = 0) => sheetColors(background, tint, false, dimmed, solid, false, glow)
  /** The widest band of the falloff, in screen pixels. */
  const reach = Math.max(...CONNECTOR_HALO.bands.map((band) => haloBandWidth(EDGE_LIGHT.line, band)))

  it('has a core on its border that stands out from the ground more than the border does, and more with a higher number', () => {
    for (const [background] of GROUNDS) {
      for (const tint of LAYER_COLORS) {
        const said = `${tint} on ${background}`
        const [faint, middle, strong] = [0.15, 0.4, 1].map((glow) => contrast(neighbour(background, tint, glow).edgeLight!.core, background))
        expect(faint, said).toBeGreaterThan(contrast(neighbour(background, tint, 0.15).border, background))
        expect(middle, said).toBeGreaterThan(faint)
        expect(strong, said).toBeGreaterThan(middle)
        // At 1 the core stands out from the ground more than the border of the layer in hand does, or as much.
        expect(strong, said).toBeGreaterThanOrEqual(contrast(sheetColors(background, tint, true, false).border, background))
      }
    }
  })

  it('on a dark ground the core at 1 is lighter than the border of the layer in hand; on a pale one it is that border, the layer at full strength', () => {
    for (const tint of LAYER_COLORS) {
      expect(luminance(neighbour('#0f2440', tint, 1).edgeLight!.core), tint).toBeGreaterThan(luminance(sheetColors('#0f2440', tint, true, false).border))
      expect(neighbour('#f3f5f9', tint, 1).edgeLight!.core, tint).toBe(sheetColors('#f3f5f9', tint, true, false).border)
    }
  })

  it('falls off in the line of its layer at full strength, shown by the number that the layer says and by no other', () => {
    for (const [background] of GROUNDS) {
      for (const tint of LAYER_COLORS) {
        for (const glow of [0.15, 0.4, 1]) {
          expect(neighbour(background, tint, glow).edgeLight).toMatchObject({ ink: sheetColors(background, tint, true, false).border, glow })
        }
      }
    }
  })

  it('has a thin core and a falloff that shows on both sides of every border, narrower than the line of light of the layer in hand', () => {
    expect(EDGE_LIGHT.coreWidth).toBeLessThan(ACTIVE.borderWidth)
    expect(EDGE_LIGHT.coreWidth).toBeGreaterThanOrEqual(INACTIVE.borderWidth)
    expect(reach).toBeGreaterThan(ACTIVE.borderWidth)
    expect(reach).toBeLessThan(ACTIVE.glowWidth)
  })

  it('leaves the border, the wash, the tab, the shadows and the line of light of the sheet what they are without it, glass or floor', () => {
    for (const [background] of GROUNDS) {
      for (const solid of [0, 0.6, 1]) {
        for (const dimmed of [true, false]) {
          const { edgeLight, ...rest } = neighbour(background, '#2fc5a0', 0.5, dimmed, solid)
          const plain = sheetColors(background, '#2fc5a0', false, dimmed, solid)
          expect(rest).toEqual(plain)
          expect([plain.glow, plain.glowWidth, 'edgeLight' in plain]).toEqual([null, 0, false])
          expect(edgeLight).toBeDefined()
        }
      }
    }
  })

  it('a sheet with a surface that is in hand is drawn as it is without the word, whatever the word says', () => {
    for (const [background] of GROUNDS) {
      for (const solid of [0, 0.6, 1]) {
        for (const glow of [0.25, 1]) expect(sheetColors(background, '#f6a23c', true, false, solid, false, glow)).toEqual(sheetColors(background, '#f6a23c', true, false, solid))
      }
    }
  })

  it('the layer in hand is told from a neighbour that says 1 as from one that says nothing: the wash and the border by more than twice what they were', () => {
    for (const [background, theme] of GROUNDS) {
      for (const tint of LAYER_COLORS) {
        const active = sheetColors(background, tint, true, false, 0, false, 1)
        const beside = neighbour(background, tint, 1)
        const washBefore = ACTIVE_BEFORE.fill[theme] - INACTIVE.fill[theme]
        expect(active.fillOpacity - beside.fillOpacity, `wash on ${background}`).toBeGreaterThanOrEqual(2 * washBefore)
        const lineBefore = ACTIVE_BEFORE.borderStrength * ACTIVE_BEFORE.borderWidth - INACTIVE.borderStrength * INACTIVE.borderWidth
        expect(1 * active.borderWidth - INACTIVE.borderStrength * beside.borderWidth, `border on ${background}`).toBeGreaterThanOrEqual(2 * lineBefore)
        expect(contrast(active.border, background)).toBeGreaterThan(contrast(beside.border, background))
        // The wide line of light is the layer in hand's alone, and wider than the whole light of the neighbour.
        expect([active.glow === null, beside.glow]).toEqual([false, null])
        expect(active.glowWidth).toBeGreaterThan(reach)
      }
    }
  })

  it('out of focus has half the strength, as every line of such a sheet', () => {
    for (const [background] of GROUNDS) {
      for (const tint of LAYER_COLORS) {
        expect(neighbour(background, tint, 1, true).edgeLight!.glow).toBe(0.5)
        expect(neighbour(background, tint, 1, true).edgeLight!.ink).toBe(neighbour(background, tint, 1).edgeLight!.ink)
        expect(contrast(neighbour(background, tint, 1, true).edgeLight!.core, background)).toBeLessThan(contrast(neighbour(background, tint, 1).edgeLight!.core, background))
      }
    }
  })

  it('on a sheet that is outline only has the falloff of a sheet with a surface, in hand or not, and leaves the striped line as it is', () => {
    for (const [background] of GROUNDS) {
      for (const tint of LAYER_COLORS) {
        for (const active of [true, false]) {
          for (const dimmed of [true, false]) {
            const { edgeLight, ...rest } = sheetColors(background, tint, active, dimmed, 0, true, 0.5)
            expect(rest).toEqual(sheetColors(background, tint, active, dimmed, 0, true))
            expect(rest.stripes).toEqual({ dash: OUTLINE.dash, gap: OUTLINE.gap })
            const { ink, glow } = neighbour(background, tint, 0.5, dimmed).edgeLight!
            expect(edgeLight).toMatchObject({ ink, glow })
          }
        }
      }
    }
  })

  it('what is no glow gives no light, and a number past the most is the most', () => {
    for (const none of [0, -0, -3, Number.NaN]) expect(neighbour('#0f2440', '#5b8cff', none)).toEqual(sheetColors('#0f2440', '#5b8cff', false, false))
    expect(neighbour('#0f2440', '#5b8cff', 7)).toEqual(neighbour('#0f2440', '#5b8cff', 1))
    expect(sheetColors('#0f2440', '#5b8cff', false, false, 0, true, 1e308)).toEqual(sheetColors('#0f2440', '#5b8cff', false, false, 0, true, 1))
  })
})

describe('the grid on the stage', () => {
  const ROOT = fileURLToPath(new URL('../../../..', import.meta.url))
  const text = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')
  const MODEL = 'src/model/gridLook.ts'
  const PLANE = 'src/scene/stage/sheets/GridPlane.tsx'

  it('has one table of its colours, in the model: no other source says a strength of its marks or lays its ink', () => {
    const sources = sourcesOf('src').filter((file) => !file.includes('/testing/'))
    expect(sources.filter((file) => /\b(dotMinor|dotMajor|minor|major)\s*:\s*[\d.]/.test(text(file)))).toEqual([MODEL])
    expect(sources.filter((file) => /uColor\.value\.set\(/.test(text(file)))).toEqual([PLANE])
  })

  it('asks that one function for the flat view and for the 3D view, and reckons no ink of its own', () => {
    const plane = text(PLANE)
    expect(plane.match(/gridColors\(background, gridColor/g)).toHaveLength(2)
    expect(plane).toMatch(/stageView\.flat >= 0\.5 \? looks\.flat : looks\.risen/)
    expect(plane).not.toMatch(/inkFor|isDark|INK_|#[0-9a-f]{3,6}\b/i)
    expect(text('src/scene/stage/sheets/palette.ts')).toMatch(/export \{[^}]*\bgridColors\b[^}]*\} from '..\/..\/..\/model\/gridLook'/)
  })

  it('reads the sheet in hand as the stage draws it: the canvas under the wash of the layer, the bare canvas where the sheet is outline only', () => {
    const [canvas, tint] = ['#808080', LAYER_COLORS[0]]
    const { fill, fillOpacity } = sheetColors(canvas, tint, true, false)
    expect(sheetTone(canvas, tint, true)).toBe(mix(canvas, fill, fillOpacity))
    expect(sheetTone(canvas, tint, true)).not.toBe(canvas)
    expect(sheetTone(canvas, tint, true, 1)).toBe(floorTone(canvas, tint, true))
    expect(sheetTone(canvas, tint, true, 0, true)).toBe(canvas)
  })
})

describe('the colours of the grid', () => {
  const DARK = '#0b0e14'
  const LIGHT = '#f3f5f9'
  const grey = (level: number): string => `#${level.toString(16).padStart(2, '0').repeat(3)}`

  it('with no colour said: an ink reckoned from the canvas, quiet on every step and stronger on every fifth', () => {
    expect(gridColors(DARK)).toMatchObject({ ink: '#f5f7fb', minor: 0.055, major: 0.12 })
    expect(gridColors(LIGHT)).toMatchObject({ ink: '#16181d', minor: 0.06, major: 0.13 })
    expect(gridColors(LIGHT, undefined)).toEqual(gridColors(LIGHT))
  })

  it('a dot of the usual grid is at least as strong as its strong line, and the dot of every fifth step is the stronger one', () => {
    expect(gridColors(DARK)).toMatchObject({ dotMinor: 0.22, dotMajor: 0.42 })
    expect(gridColors(LIGHT)).toMatchObject({ dotMinor: 0.24, dotMajor: 0.45 })
    for (const { major, dotMinor, dotMajor } of backgrounds.map((background) => gridColors(background))) {
      expect(dotMinor).toBeGreaterThanOrEqual(major)
      expect(dotMajor).toBeGreaterThan(dotMinor)
    }
  })

  it('a colour that the drawing says is the colour of every fifth step as it is said, and of every step at a lesser strength', () => {
    for (const colour of ['#3d6dff', '#36f']) expect(gridColors(LIGHT, colour)).toEqual({ ink: colour, minor: 0.5, major: 1, dotMinor: 0.6, dotMajor: 1 })
  })

  it.each([DARK, LIGHT])('on the canvas %s a colour is drawn from a contrast of 1.3 to 1, and under it the usual grid is drawn', (canvas) => {
    const drawn = { own: 0, usual: 0 }
    for (let level = 0; level < 256; level++) {
      const reads = contrast(grey(level), canvas) >= GRID_CONTRAST_FLOOR
      expect(gridColors(canvas, grey(level)), grey(level)).toEqual(reads ? { ...gridColors('#808080', '#000000'), ink: grey(level) } : gridColors(canvas))
      drawn[reads ? 'own' : 'usual']++
    }
    expect(Math.min(drawn.own, drawn.usual)).toBeGreaterThan(0)
  })

  it('a colour that is the canvas colour is not drawn: black on black and white on white are the usual grid', () => {
    expect(GRID_CONTRAST_FLOOR).toBe(1.3)
    for (const canvas of ['#000000', '#ffffff', '#000', '#fff']) expect(gridColors(canvas, canvas)).toEqual(gridColors(canvas))
  })

  it.each([
    ['null', null],
    ['a number', 7],
    ['an object', { trim: 'no' }],
    ['a list', ['#3d6dff']],
    ['the name of a colour', 'red'],
    ['an empty text', ''],
    ['four digits', '#abcd'],
    ['eight digits', '#3d6dff80'],
    ['digits without their hash', '3d6dff'],
  ])('a value that is no hex colour (%s) draws the usual grid on every canvas', (_, value) => {
    for (const canvas of [DARK, LIGHT, '#808080']) expect(gridColors(canvas, value as Color)).toEqual(gridColors(canvas))
  })

  it('a colour reads on a canvas exactly where the grid is drawn in it', () => {
    for (const canvas of [DARK, LIGHT]) {
      for (const own of [DARK, LIGHT, '#3d6dff', '#808080', 'red', null, undefined]) {
        expect(gridColourReads(canvas, own), `${own} on ${canvas}`).toBe(gridColors(canvas, own as Color).major === 1)
      }
    }
  })

  it('a hex colour with blanks around it is drawn without them', () => {
    expect(gridColors(LIGHT, ' #36f\t')).toEqual(gridColors(LIGHT, '#36f'))
  })
})
