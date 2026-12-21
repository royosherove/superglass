import type { Artwork } from '../parse'
import { artworkFromText } from '../registry'
import { middleOf, runSvg } from '../run'
import type { Run, RunStop } from '../run'

/** A run along a line. */
type Line = Extract<Run, { kind: 'linear' }>

/** Amber at the left edge of the pennant to blue at its right edge. */
export const AMBER_TO_BLUE: Line = {
  kind: 'linear',
  x1: 0,
  y1: 0,
  x2: 120,
  y2: 0,
  stops: [
    { offset: 0, color: '#ffd43b' },
    { offset: 1, color: '#1c7ed6' },
  ],
}

/** Green at the top edge of the pennant to plum at its bottom edge. */
export const GREEN_TO_PLUM: Line = {
  kind: 'linear',
  x1: 0,
  y1: 0,
  x2: 0,
  y2: 80,
  stops: [
    { offset: 0, color: '#2f9e44' },
    { offset: 1, color: '#862e9c' },
  ],
}

const pennant = (head: string, plate: string, flag: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">${head}` +
  `<rect x="4" y="4" width="112" height="72" rx="8" fill="${plate}" data-role="body"/>` +
  `<circle cx="30" cy="40" r="14" fill="${plate}"/>` +
  `<polygon points="60,20 100,40 60,60" fill="${flag}" data-role="mark"/></svg>`

/**
 * A pennant on a plate, 120 by 80: the plate (the body) and a disc on it run from amber to blue, the flag (the
 * mark) from green to plum. The runs are written as the app writes them, in the picture's own units.
 */
export const PENNANT = pennant(`<defs>${runSvg(AMBER_TO_BLUE, 1)}${runSvg(GREEN_TO_PLUM, 2)}</defs>`, 'url(#g1)', 'url(#g2)')

/** The same pennant with each fill in the one middle colour of its run: nothing of it runs. */
export const PLAIN_PENNANT = pennant('', middleOf(AMBER_TO_BLUE), middleOf(GREEN_TO_PLUM))

/** The picture that is kept for a text. */
export function pictureOf(text: string): Artwork {
  const art = artworkFromText(text)
  if (!art) throw new Error('The text is no picture.')
  return art
}

/** A copy of a picture whose element at `at` says `run`, laid by hand, in `fill` (the middle of the run unless one is handed). */
export function withRun(art: Artwork, at: number, run: Run, fill = middleOf(run)): Artwork {
  return { ...art, elements: art.elements.map((element, i) => (i === at ? { ...element, run, fill } : element)) }
}

/** Numbers from a seed, each from 0 up to 1: the same seed gives the same numbers on every machine. */
function numbersFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A quote, a closing and an opening angle bracket and a space, by their numbers: what a colour of a stop never is. */
const NO_COLOUR = String.fromCodePoint(34, 62, 60, 32)

/** Numbers that no run keeps as they are: no number at all, without end, and far past the reach either way. */
const PAST_THE_REACH = [Number.NaN, Number.POSITIVE_INFINITY, 1e12, -1e12]

/** The kinds of run that `seededPictures` lays. */
type Laid = 'kept' | 'recoloured' | 'no length' | 'one stop' | 'nine stops' | 'circle' | 'circle of no radius' | 'past the reach' | 'no colour'
const LAID: readonly Laid[] = ['kept', 'recoloured', 'no length', 'one stop', 'nine stops', 'circle', 'circle of no radius', 'past the reach', 'no colour']

/**
 * `count` pennants made by hand from one seed. Each element of each says no run, or one of the kinds of `LAID`:
 * kept as it is, under another colour, along a line of no length, of one stop, of nine, out of a circle, out
 * of a circle of no radius, with numbers past the reach, with a stop that is no colour.
 */
export function seededPictures(count: number, seed: number): Artwork[] {
  const next = numbersFrom(seed)
  const within = (most: number) => Math.round(next() * most * 1000) / 1000
  const colour = () => `#${Math.floor(next() * 0x1000000).toString(16).padStart(6, '0')}`
  const stops = (n: number): RunStop[] => Array.from({ length: n }, (_, i) => ({ offset: n === 1 ? 0 : i / (n - 1), color: colour() }))
  const line = (n: number): Line => ({ kind: 'linear', x1: within(60), y1: within(40), x2: 60 + within(60), y2: 40 + within(40), stops: stops(n) })
  const runOf = (laid: Laid): Run => {
    if (laid === 'no length') return { ...line(2), x1: 7, y1: 9, x2: 7, y2: 9 }
    if (laid === 'one stop') return line(1)
    if (laid === 'nine stops') return line(9)
    if (laid === 'circle') return { kind: 'radial', cx: within(120), cy: within(80), r: 1 + within(60), stops: stops(3) }
    if (laid === 'circle of no radius') return { kind: 'radial', cx: within(120), cy: within(80), r: 0, stops: stops(2) }
    if (laid === 'past the reach') return { ...line(2), x1: PAST_THE_REACH[Math.floor(next() * 4)], y2: PAST_THE_REACH[Math.floor(next() * 4)] }
    if (laid === 'no colour') return { ...line(2), stops: [{ offset: 0, color: NO_COLOUR }, { offset: 1, color: colour() }] }
    return line(2 + Math.floor(next() * 7))
  }
  const plain = pictureOf(PLAIN_PENNANT)
  return Array.from({ length: count }, () => {
    let art = plain
    plain.elements.forEach((_, at) => {
      const pick = Math.floor(next() * (LAID.length + 1))
      if (pick === LAID.length) return
      const run = runOf(LAID[pick])
      art = LAID[pick] === 'recoloured' ? withRun(art, at, run, colour()) : withRun(art, at, run)
    })
    return art
  })
}
