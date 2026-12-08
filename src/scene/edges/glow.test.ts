import { AddEquation, Color as ThreeColor, CustomBlending, MaxEquation, MeshBasicMaterial, MinEquation, OneFactor, SRGBColorSpace, ZeroFactor } from 'three'
import { describe, expect, it } from 'vitest'
import { INK_DARK, INK_LIGHT, mix, parseHex } from '../../model/colors'
import type { Color } from '../../model/types'
import {
  GLOW_SETTLE_SECONDS,
  GLOW_WIDEN,
  glowPaint,
  glowShown,
  glowWidth,
  HALO_MIN_PX,
  HALO_OPACITY,
  HALO_REACH,
  haloPaint,
  haloStrength,
  haloWidth,
  paintGlow,
  paintHalo,
  settleGlow,
  tuneHaloMaterial,
} from './glow'

const DARK = '#0f2440'
const PAPER = '#f3f5f9'
/** A faint connector's colour as it is drawn at rest: its own, mixed into the background (look.ts). */
const faint = (color: Color, background: Color) => mix(background, color, 0.4)

describe('glowWidth', () => {
  it('is the line\'s own width, to the bit, when nothing glows', () => {
    for (const width of [0.1, 1.15 * 0.73, 2.5, 3.5, 1 / 3]) {
      expect(glowWidth(width, 0)).toBe(width)
    }
  })

  it('grows with the glow, to 160% at its height', () => {
    expect(glowWidth(2.5, 1)).toBeCloseTo(2.5 * (1 + GLOW_WIDEN), 9)
    expect(glowWidth(2.5, 1)).toBeCloseTo(4, 9)
    expect(glowWidth(2.5, 0.5)).toBeCloseTo(2.5 * (1 + GLOW_WIDEN / 2), 9)
    expect(glowWidth(2.5, 0.25)).toBeLessThan(glowWidth(2.5, 0.5))
  })

  it('takes anything that is not a glow of 0 … 1 for what it can only be', () => {
    expect(glowWidth(2.5, -1)).toBe(2.5)
    expect(glowWidth(2.5, Number.NaN)).toBe(2.5)
    expect(glowWidth(2.5, 7)).toBe(glowWidth(2.5, 1))
  })
})

describe('glowShown: the glow a connector is drawn with', () => {
  it('is what work that travelled has left, or how far the connector is lit in front of a room, whichever is more', () => {
    expect(glowShown(0, 0)).toBe(0)
    expect(glowShown(0, 1)).toBe(1)
    expect(glowShown(0.4, 0.2)).toBe(0.4)
    expect(glowShown(0.2, 0.4)).toBe(0.4)
    expect(glowShown(3, Number.NaN)).toBe(1)
    expect(glowShown(Number.NaN, -1)).toBe(0)
  })

  it('lets go of the room’s share at once where a settling glow is held: a capture draws with no time going by', () => {
    // What work left is held in a frame that is drawn again...
    expect(settleGlow(1, 0, 0)).toBe(1)
    // ...and a connector that was lit for a room, with no work on it, shows nothing the moment it is lit no more.
    expect(glowShown(settleGlow(0, 0, 0), 0)).toBe(0)
  })
})

describe('settleGlow', () => {
  const FRAME = 1 / 60

  it('is nothing, for good, where nothing glows and nothing did: without a run the line is never touched', () => {
    expect(settleGlow(0, 0, FRAME)).toBe(0)
    expect(settleGlow(0, 0, 0)).toBe(0)
    expect(settleGlow(0, Number.NaN, FRAME)).toBe(0)
    expect(settleGlow(0, -1, 3)).toBe(0)
  })

  it('comes on at once, whatever the frame', () => {
    expect(settleGlow(0, 1, FRAME)).toBe(1)
    expect(settleGlow(0.2, 0.7, 0)).toBe(0.7)
    expect(settleGlow(0, 5, FRAME)).toBe(1)
  })

  it('goes out over a moment when the run lets go of it from one frame to the next', () => {
    // Work has arrived: the run says 1, 1, 1 and then 0.
    let drawn = 1
    const seen: number[] = []
    for (let frame = 0; frame < 40 && drawn > 0; frame++) {
      drawn = settleGlow(drawn, 0, FRAME)
      seen.push(drawn)
    }
    expect(seen[0]).toBeCloseTo(1 - FRAME / GLOW_SETTLE_SECONDS, 9)
    expect(seen.every((value, i) => i === 0 || value < seen[i - 1])).toBe(true)
    expect(seen[seen.length - 1]).toBe(0)
    // All of it in the time it is given, to a frame.
    expect(Math.abs(seen.length * FRAME - GLOW_SETTLE_SECONDS)).toBeLessThanOrEqual(FRAME)
  })

  it('draws a glow that fades slower by itself exactly as the run says it', () => {
    // The run's own fade: all of it in 0.8 s, eased.
    let drawn = 1
    for (let t = FRAME; t < 0.8; t += FRAME) {
      const asked = (1 - t / 0.8) ** 2
      drawn = settleGlow(drawn, asked, FRAME)
      expect(drawn).toBe(asked)
    }
  })

  it('never falls below what the run says, and follows it down to there', () => {
    expect(settleGlow(1, 0.9, 1)).toBe(0.9)
    expect(settleGlow(0.5, 0.2, 10)).toBe(0.2)
    expect(settleGlow(1, 0, GLOW_SETTLE_SECONDS / 2)).toBeCloseTo(0.5, 9)
  })

  it('holds over a frame that took no time, and lets go when the time is not a number', () => {
    expect(settleGlow(0.8, 0, 0)).toBe(0.8)
    expect(settleGlow(0.8, 0, Number.NaN)).toBe(0)
    expect(settleGlow(0.8, 0.1, -1)).toBe(0.1)
    expect(settleGlow(Number.NaN, 0.3, FRAME)).toBe(0.3)
  })
})

describe('glowPaint', () => {
  it('holds the colour at rest and the colour at the height of the glow', () => {
    const paint = glowPaint('#2fc55e', '#bbeecc')
    expect(paint.base.equals(new ThreeColor('#2fc55e'))).toBe(true)
    expect(paint.lit?.equals(new ThreeColor('#bbeecc'))).toBe(true)
  })

  it('has no second colour for a part that keeps its own, or that is drawn in its own colour already', () => {
    expect(glowPaint('#ffb627', null).lit).toBeNull()
    // A connector at full strength glows in the colour it has: the line is never repainted, whatever its hue.
    expect(glowPaint(INK_LIGHT, INK_LIGHT).lit).toBeNull()
    expect(glowPaint(INK_DARK, INK_DARK).lit).toBeNull()
    expect(glowPaint('#2fc55e', '#2fc55e').lit).toBeNull()
  })
})

describe('paintGlow', () => {
  // A faint green connector: at the height of its glow it is drawn in its green at full strength.
  const own = '#2fc55e'
  const base = faint(own, DARK)
  const paint = glowPaint(base, own)

  it('never touches a material that does not glow and did not: without a run it stays React\'s', () => {
    const material = new MeshBasicMaterial({ color: '#123456' })
    const version = material.version
    const before = material.color.clone()
    expect(paintGlow(material, paint, 0)).toBe(false)
    expect(paintGlow(material, paint, Number.NaN)).toBe(false)
    expect(paintGlow(material, paint, -3)).toBe(false)
    // Not even to "its own" colour: whatever React gave it is still there.
    expect(material.color.equals(before)).toBe(true)
    expect(material.userData).toEqual({})
    expect(material.version).toBe(version)
  })

  it('paints the colour of the glow, all the way at its height and part of the way below it', () => {
    const material = new MeshBasicMaterial({ color: base })
    expect(paintGlow(material, paint, 1)).toBe(true)
    expect(material.color.equals(paint.lit as ThreeColor)).toBe(true)
    expect(paintGlow(material, paint, 0.5)).toBe(true)
    const half = paint.base.clone().lerp(paint.lit as ThreeColor, 0.5)
    expect(material.color.equals(half)).toBe(true)
    // More than a whole glow is a whole glow.
    paintGlow(material, paint, 4)
    expect(material.color.equals(paint.lit as ThreeColor)).toBe(true)
  })

  it('gives the material its own colour back, exactly, when the glow is over, and then lets go of it', () => {
    const material = new MeshBasicMaterial({ color: base })
    const rest = material.color.clone()
    const version = material.version
    paintGlow(material, paint, 0.8)
    expect(material.color.equals(rest)).toBe(false)
    expect(paintGlow(material, paint, 0)).toBe(false)
    expect(material.color.r).toBe(rest.r)
    expect(material.color.g).toBe(rest.g)
    expect(material.color.b).toBe(rest.b)
    // Nothing here asks for the material to be compiled again: it happens every frame of a glow.
    expect(material.version).toBe(version)
    // From here on it is React's again: a colour set from outside stays.
    material.color.set('#abcdef')
    paintGlow(material, paint, 0)
    expect(material.color.equals(new ThreeColor('#abcdef'))).toBe(true)
  })

  it('follows a colour that changes while it glows: the next frame is painted from the new one', () => {
    const material = new MeshBasicMaterial({ color: base })
    paintGlow(material, paint, 1)
    const other = glowPaint(faint('#ff6b63', DARK), '#ff6b63')
    paintGlow(material, other, 1)
    expect(material.color.equals(other.lit as ThreeColor)).toBe(true)
    paintGlow(material, other, 0)
    expect(material.color.equals(other.base)).toBe(true)
  })

  it('keeps the colour of a mark while work travels, and takes a glow off a part that has become one', () => {
    const mark = glowPaint('#ffb627', null)
    const material = new MeshBasicMaterial({ color: '#ffb627' })
    expect(paintGlow(material, mark, 1)).toBe(false)
    expect(material.color.equals(mark.base)).toBe(true)
    expect(material.userData).toEqual({})
    // It was glowing in its own colour when it was selected: the mark's colour replaces the glow at once.
    const glowing = new MeshBasicMaterial({ color: base })
    paintGlow(glowing, paint, 1)
    expect(paintGlow(glowing, mark, 1)).toBe(false)
    expect(glowing.color.equals(mark.base)).toBe(true)
  })
})

/** What the screen shows of a material's colour, as 0 … 255. */
function onScreen(material: MeshBasicMaterial): [number, number, number] {
  const { r, g, b } = material.color.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace)
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}

/** A see-through layer of `color` at `opacity` over `behind`, as 0 … 255: what a halo must come to on the background. */
function seeThrough(color: Color, behind: Color, opacity: number): [number, number, number] {
  const top = parseHex(color)
  const under = parseHex(behind)
  const at = (a: number, b: number) => Math.round(b + (a - b) * opacity)
  return [at(top.r, under.r), at(top.g, under.g), at(top.b, under.b)]
}

describe('haloWidth', () => {
  it('reaches a share of the line beyond each of its sides, round the line as it is drawn', () => {
    // Close up: a line of 2.5 drawn 4 wide at the height of its glow, a pixel a small part of it.
    expect(haloWidth(4, 2.5, 0.1)).toBeCloseTo(4 + 2 * HALO_REACH * 2.5, 9)
    expect(haloWidth(4, 2.5, 0.1)).toBeGreaterThan(4)
  })

  it('keeps its pixels on the screen however far the view is zoomed out: a glow reads on a line one pixel wide', () => {
    // Far out: one pixel is 2.4 world units and the line is held at 1.15 of them.
    const pixel = 2.4
    const resting = 1.15 * pixel
    const shown = glowWidth(resting, 1)
    const halo = haloWidth(shown, resting, pixel)
    expect((halo - shown) / 2 / pixel).toBeCloseTo(HALO_MIN_PX, 9)
    expect(halo / pixel).toBeGreaterThan(7)
  })

  it('is never narrower than the line, whatever it is given', () => {
    expect(haloWidth(4, 2.5, 0)).toBeCloseTo(4 + 2 * HALO_REACH * 2.5, 9)
    expect(haloWidth(4, 0, 0)).toBe(4)
    expect(haloWidth(4, Number.NaN, Number.NaN)).toBe(4)
  })
})

describe('haloStrength', () => {
  it('is nothing where nothing glows, and its whole opacity at the height of the glow', () => {
    expect(haloStrength(0, 1)).toBe(0)
    expect(haloStrength(Number.NaN, 1)).toBe(0)
    expect(haloStrength(-1, 1)).toBe(0)
    expect(haloStrength(1, 1)).toBe(HALO_OPACITY)
    expect(haloStrength(9, 1)).toBe(HALO_OPACITY)
    expect(haloStrength(0.5, 1)).toBeCloseTo(HALO_OPACITY / 2, 9)
  })

  it('is none at all for the last of a glow that nobody could see: what a run leaves behind when it stops drawing', () => {
    expect(haloStrength(3.9e-7, 1)).toBe(0)
    expect(haloStrength(0.008, 1)).toBe(0)
    expect(haloStrength(0.05, 0.1)).toBe(0)
    expect(haloStrength(0.02, 1)).toBeGreaterThan(0)
  })

  it('is as faint as its connector: stepped back to a quarter, a quarter of it; not there, none', () => {
    expect(haloStrength(1, 0.25)).toBeCloseTo(HALO_OPACITY / 4, 9)
    expect(haloStrength(1, 0)).toBe(0)
    expect(haloStrength(1, Number.NaN)).toBe(0)
    expect(haloStrength(1, 3)).toBe(HALO_OPACITY)
  })
})

describe('tuneHaloMaterial', () => {
  it('lays the halo down instead of blending it, hides nothing and leaves the alpha of the picture alone', () => {
    const material = new MeshBasicMaterial({ color: INK_LIGHT })
    tuneHaloMaterial(material)
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(material.blending).toBe(CustomBlending)
    expect([MaxEquation, MinEquation]).toContain(material.blendEquation)
    // The alpha that was there stays: nothing of the halo's is added to it.
    expect(material.blendEquationAlpha).toBe(AddEquation)
    expect(material.blendSrcAlpha).toBe(ZeroFactor)
    expect(material.blendDstAlpha).toBe(OneFactor)
  })
})

describe('paintHalo', () => {
  const halo = (color: Color, background: Color, strength: number) => {
    const material = new MeshBasicMaterial({ color })
    tuneHaloMaterial(material)
    paintHalo(material, haloPaint(color), new ThreeColor(background), strength)
    return material
  }

  it('comes, on the background, to a see-through line in the connector\'s own colour: the hue is kept', () => {
    for (const background of [DARK, PAPER]) {
      for (const color of [INK_LIGHT, INK_DARK, '#2fc55e', '#e5484d']) {
        for (const strength of [HALO_OPACITY, HALO_OPACITY / 4, 0.1]) {
          expect(onScreen(halo(color, background, strength))).toEqual(seeThrough(color, background, strength))
        }
      }
    }
  })

  it('lightens with a colour lighter than the background and darkens with a darker one', () => {
    // The default connector: the ink of its background.
    expect(halo(INK_LIGHT, DARK, HALO_OPACITY).blendEquation).toBe(MaxEquation)
    expect(halo(INK_DARK, PAPER, HALO_OPACITY).blendEquation).toBe(MinEquation)
    // A colour of the person's own, on both.
    expect(halo('#2fc55e', DARK, HALO_OPACITY).blendEquation).toBe(MaxEquation)
    expect(halo('#2fc55e', PAPER, HALO_OPACITY).blendEquation).toBe(MinEquation)
    expect(halo('#e5484d', DARK, HALO_OPACITY).blendEquation).toBe(MaxEquation)
    expect(halo('#e5484d', PAPER, HALO_OPACITY).blendEquation).toBe(MinEquation)
  })

  it('shows on the background at the height of the glow: well away from it on a dark one and a light one', () => {
    const far = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
    const ground = (background: Color) => seeThrough(background, background, 1)
    expect(far(onScreen(halo(INK_LIGHT, DARK, HALO_OPACITY)), ground(DARK))).toBeGreaterThan(200)
    expect(far(onScreen(halo(INK_DARK, PAPER, HALO_OPACITY)), ground(PAPER))).toBeGreaterThan(200)
  })

  it('is the background itself at no strength, and follows a strength that changes from frame to frame', () => {
    const material = halo('#2fc55e', DARK, 0)
    expect(onScreen(material)).toEqual(seeThrough(DARK, DARK, 1))
    const version = material.version
    paintHalo(material, haloPaint('#2fc55e'), new ThreeColor(DARK), 0.3)
    expect(onScreen(material)).toEqual(seeThrough('#2fc55e', DARK, 0.3))
    paintHalo(material, haloPaint('#2fc55e'), new ThreeColor(PAPER), 0.3)
    expect(onScreen(material)).toEqual(seeThrough('#2fc55e', PAPER, 0.3))
    expect(material.blendEquation).toBe(MinEquation)
    // Nothing here asks for the material to be compiled again: it happens every frame of a glow.
    expect(material.version).toBe(version)
  })

  it('takes a strength that is not one for what it can only be', () => {
    expect(onScreen(halo(INK_LIGHT, DARK, Number.NaN))).toEqual(seeThrough(DARK, DARK, 1))
    expect(onScreen(halo(INK_LIGHT, DARK, -2))).toEqual(seeThrough(DARK, DARK, 1))
    expect(onScreen(halo(INK_LIGHT, DARK, 5))).toEqual(seeThrough(INK_LIGHT, DARK, 1))
  })
})
