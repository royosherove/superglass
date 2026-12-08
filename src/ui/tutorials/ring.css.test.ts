import { describe, expect, it } from 'vitest'
import { contrast } from '../../model/colors'
import { GREYS, READY_MADE, STANDS_OUT, WHEEL, lostOn } from '../../styles/testing/canvases'
import { blocks, declarations, followed, inside, layers, sheet } from '../../styles/testing/sheet'
import type { Declarations } from '../../styles/testing/sheet'
import { colourOf } from '../../styles/testing/themes'
import type { Theme } from '../../styles/testing/themes'

/**
 * The tutorials' ring, as its sheet says it: two lines side by side that read on any ground, and a pulse that
 * runs for as long as the ring shows and never moves it. What a page paints of it (the animation that runs, the
 * ring's box from frame to frame, the pixels of the pulse) is measured in the running app.
 */
const CSS = sheet('ui/tutorials/tutorials.css')
const RING = declarations(CSS, '.tutorial-ring')
/** The ring round a target that Ring.tsx marks as large. */
const LARGE_RING: Declarations = new Map([...RING, ...declarations(CSS, '.tutorial-ring[data-large]')])
const SHOWN = declarations(CSS, '.tutorial-ring[data-shown]')
const WITHOUT_MOTION = declarations(inside(CSS, '@media (prefers-reduced-motion: reduce)'), '.tutorial-ring[data-shown]')
const PULSE = inside(CSS, '@keyframes tutorial-ring-pulse')

/** When in the pulse a keyframe stands, from 0 at its start to 100 at its end. */
const momentOf = (keyframe: string): number => (keyframe === 'from' ? 0 : keyframe === 'to' ? 100 : Number.parseFloat(keyframe))

/** The shadow of the ring at each keyframe of its pulse, from the first in time to the last. */
const PULSE_SHADOWS = blocks(PULSE)
  .map((keyframe) => keyframe.head)
  .toSorted((a, b) => momentOf(a) - momentOf(b))
  .map((keyframe) => declarations(PULSE, keyframe).get('box-shadow') ?? '')

/**
 * The times the pulse's animation names, in milliseconds. The first is how long one pulse takes; a second would
 * be a wait before the first pulse.
 */
const PULSE_TIMES = (SHOWN.get('animation') ?? '').split(' ').flatMap((word) => {
  const [, amount, unit] = /^(\d*\.?\d+)(ms|s)$/.exec(word) ?? []
  return amount === undefined ? [] : [Number(amount) * (unit === 's' ? 1000 : 1)]
})

/** The pulse the ring had before it repeated, which the new one may not fall under: 12 px at half the accent. */
const FLOOR = { reach: 12, strength: 0.5 }

/** The accent's line: the ring's outline. */
const [, ACCENT_WIDTH = '0', ACCENT = ''] = /^(\d+)px solid (.+)$/.exec(RING.get('outline') ?? '') ?? []
/** The line beside it: a shadow just inside the ring's box. */
const [, BESIDE_WIDTH = '0', BESIDE = ''] = /^inset 0 0 0 (\d+)px (.+)$/.exec(followed(RING.get('box-shadow') ?? '', RING)) ?? []

const tones = (theme: Theme) => [colourOf(theme, ACCENT), colourOf(theme, BESIDE)]

/** A halo round the ring: how far beyond the accent's line it reaches, and how much of the accent it is. */
type Halo = { reach: number; strength: number }

/** How much of the accent a halo's colour is: none where it is see-through, not a number where it is another colour. */
function strengthOf(colour: string): number {
  if (colour === 'transparent') return 0
  const [, percent] = /^color-mix\(in srgb, var\(--accent\) (\d+)%, transparent\)$/.exec(colour) ?? []
  return Number(percent) / 100
}

/** The halo that a shadow of the ring draws: its layer outside the ring's box. A shadow without one draws none. */
function haloOf(shadow: string, ring: Declarations): Halo {
  const outside = layers(followed(shadow, ring)).find((layer) => !layer.startsWith('inset')) ?? ''
  const [, spread, colour] = /^0 0 0 (\d+)(?:px)? (.+)$/.exec(outside) ?? []
  return colour === undefined ? { reach: 0, strength: 0 } : { reach: Math.max(0, Number(spread) - Number(ACCENT_WIDTH)), strength: strengthOf(colour) }
}

/** How far the halo reaches at the pulse's peak: at its widest keyframe that is no fainter than the floor. */
const peakReach = (ring: Declarations): number =>
  Math.max(
    0,
    ...PULSE_SHADOWS.map((shadow) => haloOf(shadow, ring))
      .filter((halo) => halo.strength >= FLOOR.strength)
      .map((halo) => halo.reach),
  )

describe("the ring's two lines", () => {
  it('the accent is 3 px or more: heavier than the focus ring and than a lit button', () => {
    expect([Number(ACCENT_WIDTH) >= 3, ACCENT]).toEqual([true, 'var(--accent)'])
  })

  it("beside it is a line of the panel's colour, as wide as the focus ring's", () => {
    expect([Number(BESIDE_WIDTH), BESIDE]).toEqual([2, 'var(--bg-panel)'])
  })

  it.each(['dark', 'light'] as const)('%s theme: one of the two stands out on every ready-made canvas colour', (theme) => {
    expect(lostOn(tones(theme), READY_MADE)).toEqual([])
  })

  it('dark theme: one of the two stands out on a canvas of any colour', () => {
    expect(lostOn(tones('dark'))).toEqual([])
  })

  it("light theme: on a canvas of a person's own between two mid greys neither stands out", () => {
    const lost = lostOn(tones('light'), GREYS)

    expect([lost[0], lost.at(-1)]).toEqual(['#919191', '#b5b5b5'])
  })

  it("light theme: nor on a coloured canvas as light as those greys: 238 of the wheel's 1,728 colours", () => {
    expect([lostOn(tones('light'), WHEEL).length, WHEEL.length]).toEqual([238, 1728])
  })

  it.each(['dark', 'light'] as const)('%s theme: the two stand out against each other, so the ring is a ring where the canvas hides one', (theme) => {
    const [accent, beside] = tones(theme)

    expect(contrast(accent, beside)).toBeGreaterThanOrEqual(STANDS_OUT)
  })
})

describe("the ring's pulse", () => {
  it('repeats without end, for as long as the ring shows', () => {
    expect(SHOWN.get('animation')?.split(' ')).toEqual(expect.arrayContaining(['tutorial-ring-pulse', 'infinite']))
  })

  it('comes about every 1.4 s: no faster than once a second, no slower than every two', () => {
    const [every = 0] = PULSE_TIMES

    expect([every >= 1000, every <= 2000]).toEqual([true, true])
  })

  it('begins the moment the ring shows: nothing makes the first pulse wait', () => {
    expect([PULSE_TIMES.length, SHOWN.has('animation-delay')]).toEqual([1, false])
  })

  it("grows out of the ring: as it begins, the halo reaches no further than the accent's line", () => {
    expect(haloOf(PULSE_SHADOWS[0] ?? '', RING).reach).toBe(0)
  })

  it('at its peak is no narrower and no fainter than the one pulse the ring had', () => {
    expect(peakReach(RING)).toBeGreaterThanOrEqual(FLOOR.reach)
  })

  it('fades: as it ends, nothing of the accent is left in the halo', () => {
    expect(haloOf(PULSE_SHADOWS.at(-1) ?? '', RING).strength).toBe(0)
  })

  it('reaches further round a large target than round a button', () => {
    expect(peakReach(LARGE_RING)).toBeGreaterThan(peakReach(RING))
  })

  it("changes the ring's shadow and nothing else, so the ring's own box never moves or changes size", () => {
    const changed = blocks(PULSE).flatMap((keyframe) => [...declarations(PULSE, keyframe.head).keys()])

    expect(new Set(changed)).toEqual(new Set(['box-shadow']))
  })

  it('keeps the line beside the accent at every keyframe', () => {
    expect(PULSE_SHADOWS.map((shadow) => layers(shadow)[0])).toEqual(PULSE_SHADOWS.map(() => RING.get('box-shadow')))
  })
})

describe('the ring under reduced motion', () => {
  it('has no animation at all: one that repeats would flicker under the rule that shortens every animation', () => {
    expect(WITHOUT_MOTION.get('animation')).toBe('none')
  })

  it('keeps the line beside the accent', () => {
    expect(layers(WITHOUT_MOTION.get('box-shadow') ?? '')[0]).toBe(RING.get('box-shadow'))
  })

  it("has a still halo of about a quarter of the accent, as far out as the pulse's peak", () => {
    const still = haloOf(WITHOUT_MOTION.get('box-shadow') ?? '', RING)

    expect([still.strength >= 0.2, still.strength <= 0.3, still.reach]).toEqual([true, true, peakReach(RING)])
  })
})
