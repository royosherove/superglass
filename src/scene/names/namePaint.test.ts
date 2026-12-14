import { describe, expect, it } from 'vitest'
import type { Plate } from '../factory/plate'
import { NAME_BLEED, NAME_TIE_REACH, paintName, plateOffset } from './namePaint'
import type { NameWords } from './namePaint'
import { NAME_CLEAR, NAME_TIE_INK, NAME_TIE_INTO, NAME_TIE_LENGTH, NAME_TIE_WIDE, nameTie, plateShows, readHex, tiePaint } from './nameRules'
import type { NamePlace } from './nameRules'

/** One filled rectangle as the painter asked for it, with the strength and the colour that were set then. */
interface Filled {
  x: number
  y: number
  width: number
  height: number
  alpha: number
  fill: string
}

/**
 * A plate whose canvas notes what is painted on it: every filled rectangle, the words with the strength each was
 * painted at (`strengths`), and the strength of each line's rim (`rims`).
 */
function notingPlate(): { plate: Plate; filled: Filled[]; words: string[]; strengths: number[]; rims: number[]; size: { x: number; y: number } } {
  const filled: Filled[] = []
  const words: string[] = []
  const strengths: number[] = []
  const rims: number[] = []
  const size = { x: 0, y: 0 }
  const context = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    lineWidth: 1,
    font: '',
    textBaseline: '',
    textAlign: '',
    lineJoin: '',
    lineCap: '',
    setTransform: () => undefined,
    clearRect: () => undefined,
    strokeText() {
      rims.push(this.globalAlpha)
    },
    fillText(text: string) {
      words.push(text)
      strengths.push(this.globalAlpha)
    },
    fillRect(x: number, y: number, width: number, height: number) {
      filled.push({ x, y, width, height, alpha: this.globalAlpha, fill: this.fillStyle })
    },
  }
  const plate = {
    canvas: { width: 0, height: 0, getContext: () => context },
    texture: { needsUpdate: false, dispose: () => undefined },
    uniforms: {
      size: {
        value: {
          set: (x: number, y: number) => {
            size.x = x
            size.y = y
          },
        },
      },
      uvScale: { value: { set: () => undefined } },
    },
    painted: '',
  } as unknown as Plate
  return { plate, filled, words, strengths, rims, size }
}

const INK = '#f5f8fa'
const GROUND = '#101418'
const name = (place: NamePlace, outlined = false): NameWords => ({ lines: ['Batch'], size: 11, bold: false, italic: false, ink: INK, rim: GROUND, align: 'center', resolution: 2, tie: nameTie({ place }, outlined) })

/* What a person sees of a texel of a plate. The arithmetic of plate.ts as it stands, copied here (not imported:
 * the shader is text): the canvas goes to the graphics card with `premultiplyAlpha` as sRGB, so each colour is
 * multiplied by its alpha as it is written and read as light; the shader divides by the alpha
 * (`texel.rgb / texel.a`), writes sRGB again (`colorspace_fragment`) and blends over what is behind. */
const asLight = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
const asWritten = (value: number): number => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055)
/** One channel on the page, 0 to 255: a texel painted `value` (0 to 255) at `alpha`, over `ground` (0 to 255). */
function onThePage(value: number, alpha: number, ground: number): number {
  const solid = Math.round(alpha * 255) / 255
  const texel = Math.round(value * solid) / 255
  const shown = asWritten(asLight(texel) / solid)
  return 255 * solid * shown + (1 - solid) * ground
}
const channels = (color: string): number[] => {
  const hex = readHex(color)
  if (hex) return hex.map((value) => value * 255)
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)
  if (!rgb) throw new Error(`a colour the test cannot read: ${color}`)
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
}
/**
 * How strongly a painted line is seen over a ground, as it was measured on the page: how far the line's
 * pixel is from the ground towards the ink, in the channel in which the two differ most.
 */
function seenAt(line: Pick<Filled, 'alpha' | 'fill'>, ink: string, ground: string): number {
  const painted = channels(line.fill)
  const inked = channels(ink)
  const behind = channels(ground)
  let k = 0
  for (let j = 1; j < 3; j++) if (Math.abs(inked[j] - behind[j]) > Math.abs(inked[k] - behind[k])) k = j
  return (onThePage(painted[k], line.alpha, behind[k]) - behind[k]) / (inked[k] - behind[k])
}

describe('the hairline as it is painted', () => {
  it('is the name’s ink at 70 %, one pixel wide, across the air to the shape and three pixels into it', () => {
    expect(NAME_TIE_INK).toBe(0.7)
    expect(NAME_TIE_WIDE).toBe(1)
    expect(NAME_TIE_LENGTH).toBe(NAME_CLEAR + NAME_TIE_INTO)
    expect(NAME_TIE_LENGTH).toBe(6)
  })

  it('is drawn for a name that stands over its shape: down from the middle of the foot of its block', () => {
    const { plate, filled, words, size } = notingPlate()
    const block = paintName(plate, name('over'))
    expect(words).toEqual(['Batch'])
    expect(filled).toHaveLength(1)
    const [line] = filled
    // As it is seen: the name's ink at 70 % over the colour the name is read against.
    expect(seenAt(line, INK, GROUND)).toBeCloseTo(0.7, 2)
    expect(line.width).toBe(1)
    expect(line.height).toBe(6)
    // It begins where the block ends and is centred under it; the plate is as much taller as the line reaches past the rim.
    expect(line.y).toBe(NAME_BLEED + block.height)
    expect(line.x).toBe(NAME_BLEED + Math.floor(block.width / 2))
    expect(size).toEqual({ x: block.width + NAME_BLEED * 2, y: block.height + NAME_BLEED * 2 + NAME_TIE_REACH })
    expect(plateOffset('down')).toBe(0)
  })

  it('is drawn for a name that stands beside its shape: across from the middle of its nearest edge', () => {
    for (const place of ['right', 'left'] as const) {
      const { plate, filled, size } = notingPlate()
      const block = paintName(plate, name(place))
      expect(filled).toHaveLength(1)
      const [line] = filled
      expect(seenAt(line, INK, GROUND)).toBeCloseTo(0.7, 2)
      expect(line.width).toBe(6)
      expect(line.height).toBe(1)
      expect(line.y).toBe(NAME_BLEED + Math.floor(block.height / 2))
      // A name to the right of its shape has its line before its block, one to the left after it.
      expect(line.x).toBe(place === 'right' ? 0 : NAME_BLEED + block.width)
      expect(size).toEqual({ x: block.width + NAME_BLEED * 2 + NAME_TIE_REACH, y: block.height + NAME_BLEED * 2 })
      // The plate's middle stands half the line's reach off the block's middle, on the line's side.
      expect(plateOffset(nameTie({ place }))).toBe(place === 'right' ? -NAME_TIE_REACH / 2 : NAME_TIE_REACH / 2)
    }
  })

  it('is not drawn for a name under its shape, on its face or in a zone’s corner, nor where the shape is outlined', () => {
    for (const words of [name('under'), name('face'), name('corner'), name('above'), name('over', true), name('right', true)]) {
      const { plate, filled, size } = notingPlate()
      const block = paintName(plate, words)
      expect(filled).toEqual([])
      expect(size).toEqual({ x: block.width + NAME_BLEED * 2, y: block.height + NAME_BLEED * 2 })
    }
  })

  it('is painted anew when a name that stood under its shape comes to stand over it, and the same words are not painted twice', () => {
    const { plate, filled, words } = notingPlate()
    paintName(plate, name('under'))
    paintName(plate, name('under'))
    expect(words).toEqual(['Batch'])
    expect(filled).toEqual([])
    paintName(plate, name('over'))
    expect(words).toEqual(['Batch', 'Batch'])
    expect(filled).toHaveLength(1)
  })
})

describe('the line of a link under a name', () => {
  const linked = (linkFrom?: number): NameWords => ({ ...name('under'), lines: ['Diagram', 'example.com'], linkFrom })

  it('is painted at seven tenths of the name’s ink, as the hairline is, under the name’s own line at its whole ink', () => {
    const { plate, words, strengths, rims } = notingPlate()
    paintName(plate, linked(1))
    expect(words).toEqual(['Diagram', 'example.com'])
    expect(strengths).toEqual([1, NAME_TIE_INK])
    // Whatever is painted on the plate after it has its whole strength again: the rims too.
    paintName(plate, name('under'))
    expect(strengths).toEqual([1, NAME_TIE_INK, 1])
    expect(rims).toEqual([1, 1, 1])
  })

  it('the second line of a name that says no link is the name’s own: at its whole ink, and painted anew when it becomes one', () => {
    const { plate, strengths } = notingPlate()
    paintName(plate, linked())
    expect(strengths).toEqual([1, 1])
    paintName(plate, linked(1))
    expect(strengths).toEqual([1, 1, 1, NAME_TIE_INK])
  })
})

describe('the hairline as it is seen through its plate (the second check: 56 % on the page for 70 % on the canvas)', () => {
  // The reference's own colours: its names' ink and its ground, dark and on a light diagram.
  const LIGHT_INK = '#f5f7fb'
  const DARK_GROUND = '#0f2440'
  const DARK_INK = '#16181d'
  const LIGHT_GROUND = '#f4f6fa'
  const paintedFor = (ink: string, rim: string): Filled => {
    const { plate, filled } = notingPlate()
    paintName(plate, { ...name('over'), ink, rim })
    expect(filled).toHaveLength(1)
    return filled[0]
  }

  it('painted as the ink at an alpha of 0.7, a light ink is seen at 56 %: what a plate makes of a see-through texel', () => {
    // The measured pixel: 245 at 0.7 over a ground of 30 is 150 on the page, where 70 % of the ink is 180.
    expect(Math.round(onThePage(245, 0.7, 30))).toBe(150)
    expect(seenAt({ alpha: 0.7, fill: LIGHT_INK }, LIGHT_INK, '#1e2946')).toBeCloseTo(0.56, 2)
    // A dark ink comes through almost as it is painted, and a solid texel exactly.
    expect(seenAt({ alpha: 0.7, fill: DARK_INK }, DARK_INK, LIGHT_GROUND)).toBeCloseTo(0.7, 1)
    expect(onThePage(181, 1, 30)).toBeCloseTo(181, 6)
    // The rule's own account of the plate agrees with the copy above.
    const [red] = plateShows([245 / 255, 246 / 255, 251 / 255], 0.7)
    expect(Math.round(red * 255)).toBe(201)
    expect(plateShows([0.4, 0.5, 0.6], 1).map((value) => Math.round(value * 1000))).toEqual([400, 500, 600])
  })

  it('is seen as the ink at 70 % over the ground of its diagram: a light ink on a dark ground, a dark ink on a light one', () => {
    for (const [ink, ground] of [
      [LIGHT_INK, DARK_GROUND],
      [DARK_INK, LIGHT_GROUND],
      [INK, GROUND],
    ]) {
      const line = paintedFor(ink, ground)
      const painted = channels(line.fill)
      const inked = channels(ink)
      const behind = channels(ground)
      // Every channel of the page's pixel is 70 % of the ink and 30 % of the ground, to a level and a half of 255.
      for (let k = 0; k < 3; k++) expect(Math.abs(onThePage(painted[k], line.alpha, behind[k]) - (0.7 * inked[k] + 0.3 * behind[k]))).toBeLessThan(1.5)
      expect(seenAt(line, ink, ground)).toBeCloseTo(0.7, 2)
    }
  })

  it('is painted at 0.7 where a plate can show the ink at that, and at the least alpha above it where it cannot', () => {
    // A dark ink: a plate shows it at 0.7 as it is asked to.
    expect(paintedFor(DARK_INK, LIGHT_GROUND).alpha).toBe(0.7)
    // A light ink: no see-through texel of 0.7 comes out that light; the least alpha at which one does.
    const light = paintedFor(LIGHT_INK, DARK_GROUND)
    expect(light.alpha).toBeGreaterThan(0.7)
    expect(light.alpha).toBeLessThan(0.9)
    const ink = readHex(LIGHT_INK)!
    const ground = readHex(DARK_GROUND)!
    const { alpha } = tiePaint(ink, ground)
    expect(light.alpha).toBe(alpha)
    // One step lower the colour to paint would be lighter than white.
    const lower = alpha - 0.01
    const needed = ink.map((value, k) => (0.7 * value + (lower - 0.7) * ground[k]) / lower)
    expect(needed.some((value) => plateShows([1, 1, 1], lower)[0] < value)).toBe(true)
  })

  it('stays near 70 % on what else lies under it on the reference: a sheet’s tint, a zone’s fill', () => {
    const line = paintedFor(LIGHT_INK, DARK_GROUND)
    // The grounds the second check read beside the eleven lines of the reference in 3D.
    for (const ground of ['#1e2946', '#254064', '#2d3146', '#3a5a60', '#535079', '#5a5f71']) {
      const seen = seenAt(line, LIGHT_INK, ground)
      expect(seen).toBeGreaterThan(0.63)
      expect(seen).toBeLessThan(0.72)
      // Painted the old way the same line was seen at 48 to 56 %.
      expect(seenAt({ alpha: 0.7, fill: LIGHT_INK }, LIGHT_INK, ground)).toBeLessThan(0.57)
    }
  })

  it('is the ink at an alpha of 0.7, as it was, for a colour that is not written as a hex colour', () => {
    const line = paintedFor('rebeccapurple', DARK_GROUND)
    expect(line.alpha).toBe(NAME_TIE_INK)
    expect(line.fill).toBe('rebeccapurple')
  })
})

describe('a name whose place changes what it is read against, as the title of a zone', () => {
  it('is painted anew for the other colour, and not twice for the same', () => {
    const { plate, words, rims } = notingPlate()
    const title: NameWords = { ...name('corner'), rim: '#153e45', align: 'left' }
    paintName(plate, title)
    paintName(plate, title)
    expect(words).toEqual(['Batch'])
    paintName(plate, { ...title, rim: GROUND })
    expect(words).toEqual(['Batch', 'Batch'])
    expect(rims).toEqual([1, 1])
  })
})
