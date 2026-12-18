import { describe, expect, it } from 'vitest'
import { mix } from '../model/colors'
import type { Vec2 } from '../model/types'
import { SET_RULES } from './check'
import { flattenElement, ringArea } from './flatten'
import type { Point } from './flatten'
import { FREEHAND_ART, FREEHAND_ART_BOUNDS, freehandArtwork } from './freehandArt'
import type { ArtPen } from './freehandArt'
import { ART_LIMITS, parseArtwork, serializeArtwork } from './parse'
import type { ArtElement, Artwork } from './parse'

const FILES = import.meta.glob('../../builtin/pictograms/iconSet/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const IDS = Object.keys(FILES).map((file) => file.slice(file.lastIndexOf('/') + 1, -4)).sort()

function read(text: string): Artwork {
  const { artwork } = parseArtwork(text)
  if (!artwork) throw new Error('the picture of a row does not read')
  return artwork
}
const pictogram = (id: string): Artwork => read(FILES[`../../builtin/pictograms/iconSet/${id}.svg`])
const made = (inside: string, root = 'viewBox="0 0 100 80"'): Artwork => read(`<svg ${root}>${inside}</svg>`)

/** One with a line alone and a hole (a robot's head), the one of 11 elements, one of one element, lines, a polyline with a circle. */
const FIVE = ['agent', 'agent-console', 'person', 'voice', 'opencode']

const straight = (ax: number, az: number, bx: number, bz: number): number[] => [ax, az, ax + (bx - ax) / 3, az + (bz - az) / 3, ax + ((bx - ax) * 2) / 3, az + ((bz - az) * 2) / 3, bx, bz]
const sides = (ring: readonly Vec2[]): number[] => ring.flatMap((p, i) => straight(p.x, p.z, ring[(i + 1) % ring.length].x, ring[(i + 1) % ring.length].z))

/** The stand-in pen: the clean ring as straight cubics, the second pass the same again; a stroke is its straight line. */
const CLEAN: ArtPen = {
  ring: (_seed, ring, passes) => Float64Array.from(passes === 2 ? [...sides(ring), ...sides(ring)] : sides(ring)),
  stroke: (_seed, ax, az, bx, bz) => Float64Array.from(straight(ax, az, bx, bz)),
}

/** A stand-in that cuts as the pen by hand is bounded: sides up to 12 points, else 8 to 24 knots by the ring's box and one cubic more. */
const BOUNDED: ArtPen = {
  ring(seed, ring, passes) {
    if (ring.length <= 12) return CLEAN.ring(seed, ring, passes, 1)
    const xs = ring.map((p) => p.x)
    const zs = ring.map((p) => p.z)
    const knots = Math.max(8, Math.min(24, Math.floor((Math.max(...xs) - Math.min(...xs) + Math.max(...zs) - Math.min(...zs)) / 20 + 0.5)))
    const thin = Array.from({ length: knots + 1 }, (_, k) => ring[Math.floor((k * ring.length) / (knots + 1))])
    return CLEAN.ring(seed, thin, passes, 1)
  },
  stroke: CLEAN.stroke,
}

/** A pen that says what it was asked. */
function listening(pen: ArtPen = CLEAN) {
  const rings: Array<{ seed: string; ring: readonly Vec2[]; passes: number; calm: number }> = []
  const strokes: Array<{ seed: string; a: Point; b: Point; calm: number }> = []
  const heard: ArtPen = {
    ring(seed, ring, passes, calm) {
      rings.push({ seed, ring, passes, calm })
      return pen.ring(seed, ring, passes, calm)
    },
    stroke(seed, ax, az, bx, bz, calm) {
      strokes.push({ seed, a: { x: ax, y: az }, b: { x: bx, y: bz }, calm })
      return pen.stroke(seed, ax, az, bx, bz, calm)
    },
  }
  return { pen: heard, rings, strokes }
}

const drawn = (source: Artwork, pen: ArtPen = CLEAN, second = true): Artwork => {
  const picture = freehandArtwork(source, 'row', pen, second)
  if (!picture) throw new Error('no picture came out')
  return picture
}

/** What comes out without the second passes: element for element what the source holds. */
const firsts = (source: Artwork, pen: ArtPen = CLEAN): ArtElement[] => drawn(source, pen, false).elements

const ringsOf = (e: ArtElement): Point[][] => flattenElement(e.tag, e.geometry).map((ring) => ring.points)
/** The runs of a line, a closed one with its first point again at its end. */
const runsOf = (e: ArtElement): Point[][] => flattenElement(e.tag, e.geometry).map((ring) => (ring.closed ? [...ring.points, ring.points[0]] : ring.points))

function away(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const span = dx * dx + dy * dy
  const t = span === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / span))
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}
/** How far a point is from a run of points (closed: its last point joins its first). */
function awayFromRun(p: Point, run: readonly Point[], closed: boolean): number {
  let least = Number.POSITIVE_INFINITY
  for (let i = 0; i + 1 < run.length; i++) least = Math.min(least, away(p, run[i], run[i + 1]))
  if (closed) least = Math.min(least, away(p, run[run.length - 1], run[0]))
  return least
}
/** The furthest that any point of any run of `these` is from all runs of `those`. */
function furthest(these: readonly Point[][], those: readonly Point[][], closed: boolean): number {
  let most = 0
  for (const run of these) for (const p of run) most = Math.max(most, Math.min(...those.map((other) => awayFromRun(p, other, closed))))
  return most
}

function painted(e: ArtElement, p: Point): boolean {
  let turns = 0
  let around = 0
  for (const ring of ringsOf(e)) {
    if (ring.length < 3) continue
    let inside = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]
      const b = ring[j]
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
    }
    if (!inside) continue
    around++
    turns += Math.sign(ringArea(ring))
  }
  return e.fillRule === 'evenodd' ? around % 2 === 1 : turns !== 0
}

describe('a picture of ours drawn again by a pen that is handed in', () => {
  it('covers what the source covers, within 0.1: every fill ring for ring, every closed line, and paint where there was paint', () => {
    for (const id of FIVE) {
      const source = pictogram(id)
      const out = firsts(source)
      expect(out.length, id).toBe(source.elements.length)
      source.elements.forEach((from, i) => {
        const to = out[i]
        const closed = from.fill !== null || ringsOf(from).every((ring) => ring.length >= 3 && flattenElement(from.tag, from.geometry).every((r) => r.closed))
        if (!closed) return
        expect(ringsOf(to).length, `${id} ${i}`).toBe(ringsOf(from).filter((ring) => ring.length >= 3).length)
        expect(furthest(ringsOf(to), ringsOf(from), true), `${id} ${i} out`).toBeLessThanOrEqual(0.1)
        expect(furthest(ringsOf(from), ringsOf(to), true), `${id} ${i} in`).toBeLessThanOrEqual(0.1)
        if (!from.fill) return
        let asked = 0
        for (let x = 0.37; x < source.width; x += 2) {
          for (let y = 0.37; y < source.depth; y += 2) {
            const p = { x, y }
            if (Math.min(...ringsOf(from).map((ring) => awayFromRun(p, ring, true))) < 0.15) continue
            asked++
            expect(painted(to, p), `${id} ${i} at ${x} ${y}`).toBe(painted(from, p))
          }
        }
        expect(asked).toBeGreaterThan(100)
      })
    }
  })

  it('keeps an open line within the half unit of its thinning, its two ends where they were', () => {
    for (const id of FIVE) {
      const source = pictogram(id)
      const out = firsts(source)
      source.elements.forEach((from, i) => {
        const runs = flattenElement(from.tag, from.geometry)
        if (from.fill !== null || runs.every((run) => run.closed && run.points.length >= 3)) return
        const to = runsOf(out[i])
        expect(to.length, `${id} ${i}`).toBeGreaterThanOrEqual(runs.length)
        expect(furthest(to, runsOf(from), false), `${id} ${i} out`).toBeLessThanOrEqual(FREEHAND_ART_BOUNDS.near + 0.1)
        expect(furthest(runsOf(from), to, false), `${id} ${i} in`).toBeLessThanOrEqual(FREEHAND_ART_BOUNDS.near + 0.1)
        for (const run of runs.filter((r) => !r.closed)) {
          for (const end of [run.points[0], run.points[run.points.length - 1]]) expect(Math.min(...to.flat().map((p) => Math.hypot(p.x - end.x, p.y - end.y)))).toBeLessThanOrEqual(0.1)
        }
      })
    }
  })

  it('makes every fill pale by the one formula, on all the Pictograms; white stays white', () => {
    expect(IDS.length).toBe(196)
    let fills = 0
    for (const id of IDS) {
      const source = pictogram(id)
      const out = firsts(source)
      expect(out.length, id).toBe(source.elements.length)
      source.elements.forEach((from, i) => {
        if (!from.fill) return expect(out[i].fill).toBeNull()
        fills++
        expect(out[i].fill, `${id} ${i}`).toBe(mix(from.fill, '#ffffff', FREEHAND_ART.pale))
      })
      expect(drawn(source).bodyFill).toBe(mix(source.bodyFill, '#ffffff', FREEHAND_ART.pale))
    }
    expect(fills).toBeGreaterThan(300)
    const pale = (fill: string) => drawn(made(`<rect x="10" y="10" width="50" height="40" fill="${fill}" data-role="body"/>`)).elements[0].fill
    expect(['#ff6f5c', '#ffc533', '#a79cfa', '#8fa3bd', '#ffffff', '#000000'].map(pale)).toEqual(['#ffc8c1', '#ffe9b1', '#ded9fd', '#d4dce6', '#ffffff', '#9e9e9e'])
  })

  it('draws every line in the ink at the width it had, and no line where there was none; joins are not round, ends are', () => {
    for (const id of FIVE) {
      const source = pictogram(id)
      const whole = drawn(source)
      const out = firsts(source)
      source.elements.forEach((from, i) => {
        expect(out[i].stroke, `${id} ${i}`).toBe(from.stroke ? FREEHAND_ART.ink : null)
        expect(out[i].strokeWidth).toBe(from.strokeWidth)
      })
      for (const e of whole.elements) {
        if (!e.stroke) continue
        expect(e.stroke).toBe('#16181d')
        expect([e.lineCap, e.lineJoin]).toEqual(['round', 'bevel'])
      }
    }
  })

  it('keeps a hole a hole, with its fill rule', () => {
    const source = pictogram('agent')
    const head = drawn(source).elements[0]
    expect(source.elements[0].fillRule).toBe('evenodd')
    expect(head.fillRule).toBe('evenodd')
    expect(head.tag).toBe('path')
    expect(painted(head, { x: 34, y: 53 })).toBe(false) // an eye
    expect(painted(head, { x: 49, y: 70 })).toBe(true)
    expect(ringsOf(head).length).toBe(3)
  })

  it('keeps a hole under the nonzero rule where the pen hands a ring back the other way round', () => {
    const turning: ArtPen = { ring: (seed, ring, passes, calm) => CLEAN.ring(seed, ringArea(ring.map((p) => ({ x: p.x, y: p.z }))) < 0 ? [...ring].reverse() : ring, passes, calm), stroke: CLEAN.stroke }
    const source = made('<path d="M10 10H90V70H10ZM30 30V50H60V30Z" fill="#ffc533" stroke="#16181d" stroke-width="2" data-role="body"/>')
    expect(source.elements[0].fillRule).toBe('nonzero')
    for (const pen of [CLEAN, turning]) {
      const body = drawn(source, pen).elements[0]
      expect(body.fillRule).toBe('nonzero')
      expect(painted(body, { x: 45, y: 40 })).toBe(false)
      expect(painted(body, { x: 20, y: 20 })).toBe(true)
    }
  })

  it('keeps roles, raises, opacity and order; a mark stays a mark', () => {
    for (const id of FIVE) {
      const source = pictogram(id)
      const out = firsts(source)
      expect(out.map((e) => [e.role, e.raise, e.opacity, e.fillRule])).toEqual(source.elements.map((e) => [e.role, e.raise, e.opacity, e.fillRule]))
    }
    const marked = drawn(made('<rect x="10" y="10" width="80" height="60" fill="#8fa3bd" data-role="body"/><polyline points="20 20 50 60 80 20" fill="none" stroke="#ffffff" stroke-width="3" data-role="mark"/>'))
    expect(marked.elements.map((e) => e.role)).toEqual(['body', 'mark'])
    expect(marked.elements[1].stroke).toBe(FREEHAND_ART.ink)
  })

  it('writes a picture that reads again as the same elements, with numbers of one digit', () => {
    for (const id of FIVE) {
      for (const pen of [CLEAN, BOUNDED]) {
        const picture = drawn(pictogram(id), pen)
        const again = parseArtwork(serializeArtwork(picture))
        expect(again.problems, id).toEqual([])
        expect(again.artwork, id).toEqual(picture)
        for (const e of picture.elements) {
          expect(e.tag).toBe('path')
          for (const number of e.geometry.d.split(/[MLCcZ ]/).filter(Boolean)) expect(number).toMatch(/^-?\d+(\.\d)?$/)
        }
      }
    }
  })

  it('keeps the root: its box, how tall it stands and where its name goes', () => {
    const source = made('<rect x="10" y="10" width="80" height="60" fill="#8fa3bd" data-role="body"/>', 'viewBox="0 0 100 80" data-height="26" data-label="face"')
    const picture = drawn(source)
    expect([picture.width, picture.depth, picture.height, picture.label]).toEqual([100, 80, 26, 'face'])
    const plain = drawn(pictogram('person'))
    expect([plain.width, plain.depth, plain.height, plain.label]).toEqual([pictogram('person').width, pictogram('person').depth, pictogram('person').height, 'below'])
  })

  it('goes over the line of a body a second time: one path after it, a line and no fill; not where `second` is off or the body has no line', () => {
    const source = pictogram('agent-console')
    const bodies = source.elements.filter((e) => e.role === 'body' && e.stroke).length
    expect(bodies).toBeGreaterThan(0)
    const picture = drawn(source)
    expect(picture.elements.length).toBe(source.elements.length + bodies)
    expect(drawn(source, CLEAN, false).elements.length).toBe(source.elements.length)
    const overs = new Set(picture.elements.filter((_, i) => picture.elements[i - 1]?.role === 'body'))
    expect(picture.elements.filter((e) => !overs.has(e))).toEqual(firsts(source))
    picture.elements.forEach((e, i) => {
      if (e.role !== 'body') return
      const next = picture.elements[i + 1]
      expect([next.fill, next.stroke, next.strokeWidth, next.role, next.raise]).toEqual([null, FREEHAND_ART.ink, e.strokeWidth, 'detail', null])
      expect(furthest(ringsOf(next), ringsOf(e), true)).toBeLessThanOrEqual(0.1)
    })
    const bare = drawn(made('<rect x="10" y="10" width="80" height="60" fill="#8fa3bd" data-role="body"/>'))
    expect(bare.elements.length).toBe(1)
  })

  it('asks the pen for a body at its calm and for the rest at theirs, each ring and each leg by a seed text of its own', () => {
    const { pen, rings, strokes } = listening()
    freehandArtwork(pictogram('opencode'), 'opencode', pen)
    freehandArtwork(pictogram('voice'), 'voice', pen)
    expect(rings.length).toBeGreaterThan(2)
    expect(strokes.length).toBeGreaterThan(8)
    const seeds = [...rings.filter((r) => r.passes === 1).map((r) => r.seed), ...strokes.map((s) => s.seed)]
    expect(new Set(seeds).size).toBe(seeds.length)
    for (const r of rings) expect(r.seed).toMatch(/^(opencode|voice)\|\d+\|\d+$/)
    for (const s of strokes) expect(s.seed).toMatch(/^(opencode|voice)\|\d+\|\d+\|\d+$/)
    expect(rings[0]).toMatchObject({ seed: 'opencode|0|0', calm: FREEHAND_ART.bodyCalm })
    expect(new Set(rings.map((r) => r.calm))).toEqual(new Set([FREEHAND_ART.bodyCalm, FREEHAND_ART.restCalm]))
    expect(new Set(strokes.map((s) => s.calm))).toEqual(new Set([FREEHAND_ART.restCalm]))
    // The second pass is what follows the first: asked with two passes, for a body with a line alone.
    expect(rings.filter((r) => r.passes === 2).every((r) => r.calm === FREEHAND_ART.bodyCalm)).toBe(true)
  })

  it('writes a fill ring as one closed stretch where the sides of the pen run past their corners, and a line alone as strokes', () => {
    const past = (ax: number, az: number, bx: number, bz: number): number[] => {
      const length = Math.hypot(bx - ax, bz - az)
      const ux = (bx - ax) / length
      const uz = (bz - az) / length
      return straight(ax - ux * 0.6, az - uz * 0.6, bx + ux * 0.6, bz + uz * 0.6)
    }
    const crossing: ArtPen = {
      ring: (_seed, ring, passes) => {
        const one = ring.flatMap((p, i) => past(p.x, p.z, ring[(i + 1) % ring.length].x, ring[(i + 1) % ring.length].z))
        return Float64Array.from(passes === 2 ? [...one, ...one] : one)
      },
      stroke: CLEAN.stroke,
    }
    const picture = drawn(made('<path d="M10 10H90V70H10Z" fill="#ffc533" stroke="#16181d" stroke-width="2" data-role="body"/><path d="M30 30H60V50H30Z" fill="none" stroke="#16181d" stroke-width="2"/>'), crossing)
    const [body, over, alone] = picture.elements.map((e) => e.geometry.d)
    expect(body.match(/M/g)?.length).toBe(1)
    expect(body.match(/L/g)?.length).toBe(3)
    expect(body.endsWith('Z')).toBe(true)
    expect(over.match(/M/g)?.length).toBe(4)
    expect(over).not.toMatch(/[LZ]/)
    expect(alone.match(/M/g)?.length).toBe(4)
    expect(alone).not.toMatch(/[LZ]/)
    // A cubic is written from its own start where that is shorter, in whole tenths: no number drifts.
    expect(body.startsWith('M9.4 10c')).toBe(true)
    expect(furthest(ringsOf(picture.elements[0]), [[{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 70 }, { x: 10, y: 70 }]], true)).toBeLessThanOrEqual(0.61)
    expect(parseArtwork(serializeArtwork(picture)).artwork).toEqual(picture)
  })
})

describe('an open line is thinned before the pen draws its legs', () => {
  const legsOf = (points: string): Array<{ a: Point; b: Point }> => {
    const { pen, strokes } = listening()
    freehandArtwork(made(`<rect x="1" y="1" width="98" height="78" fill="#8fa3bd" data-role="body"/><polyline points="${points}" fill="none" stroke="#16181d" stroke-width="2"/>`), 'row', pen)
    return strokes
  }
  const text = (points: readonly Point[]) => points.map((p) => `${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' ')

  it('a straight run of a hundred points is one leg; a corner stays a corner', () => {
    expect(legsOf(text(Array.from({ length: 100 }, (_, i) => ({ x: 5 + i * 0.9, y: 40 }))))).toEqual([{ seed: 'row|1|0|0', a: { x: 5, y: 40 }, b: { x: 94.1, y: 40 }, calm: FREEHAND_ART.restCalm }])
    const corner = legsOf('10 10 30 10 50 10 50 30 50 60')
    expect(corner.map((leg) => [leg.a, leg.b])).toEqual([
      [{ x: 10, y: 10 }, { x: 50, y: 10 }],
      [{ x: 50, y: 10 }, { x: 50, y: 60 }],
    ])
  })

  it('a finely cut curve keeps every point within half a unit of its legs, in 24 legs at the most', () => {
    const arc = Array.from({ length: 400 }, (_, i) => ({ x: 50 + 35 * Math.cos((i / 399) * 4.5), y: 40 + 35 * Math.sin((i / 399) * 4.5) }))
    const legs = legsOf(text(arc))
    expect(legs.length).toBeGreaterThan(6)
    expect(legs.length).toBeLessThanOrEqual(FREEHAND_ART_BOUNDS.legs)
    for (const p of arc) expect(Math.min(...legs.map((leg) => away(p, leg.a, leg.b)))).toBeLessThanOrEqual(FREEHAND_ART_BOUNDS.near + 0.001)
    for (let i = 1; i < legs.length; i++) expect(legs[i].a).toEqual(legs[i - 1].b)
  })

  it('a run of a hundred sharp teeth is 24 legs at the most, from its first point to its last', () => {
    const teeth = Array.from({ length: 201 }, (_, i) => ({ x: 5 + i * 0.45, y: i % 2 === 0 ? 20 : 60 }))
    const legs = legsOf(text(teeth))
    expect(legs.length).toBeGreaterThan(0)
    expect(legs.length).toBeLessThanOrEqual(24)
    expect(legs[0].a).toEqual(teeth[0])
    expect(legs[legs.length - 1].b).toEqual({ x: 95, y: 20 })
  })
})

describe('the bounds and the guards', () => {
  it('never holds more than 24 elements: the second passes go into one path at the end, or stay away', () => {
    expect(FREEHAND_ART_BOUNDS.elements).toBe(SET_RULES.maxElements)
    const body = (x: number) => `<rect x="${x}" y="5" width="3" height="60" fill="#8fa3bd" stroke="#535f6e" stroke-width="1" data-role="body"/>`
    const dot = (x: number) => `<rect x="${x}" y="70" width="2" height="2" fill="#ffc533"/>`
    const of = (bodies: number, dots: number) => made([...Array.from({ length: bodies }, (_, i) => body(2 + i * 4)), ...Array.from({ length: dots }, (_, i) => dot(2 + i * 4))].join(''))
    const fits = drawn(of(3, 18))
    expect(fits.elements.length).toBe(24)
    expect(fits.elements.map((e) => e.role).slice(0, 6)).toEqual(['body', 'detail', 'body', 'detail', 'body', 'detail'])
    const joined = drawn(of(3, 20))
    expect(joined.elements.length).toBe(24)
    expect(joined.elements.slice(0, 3).map((e) => e.role)).toEqual(['body', 'body', 'body'])
    const last = joined.elements[23]
    expect([last.fill, last.stroke, last.role]).toEqual([null, FREEHAND_ART.ink, 'detail'])
    expect(ringsOf(last).length).toBe(3)
    expect(parseArtwork(serializeArtwork(joined)).artwork).toEqual(joined)
    const full = drawn(of(3, 21))
    expect(full.elements.length).toBe(24)
    expect(full.elements.every((e) => e.fill !== null)).toBe(true)
    expect(freehandArtwork(of(3, 22), 'row', CLEAN)).toBeNull()
  })

  it('holds every one of the Pictograms to 24 elements, with a body, within the letters of a set', () => {
    const weigh = (pen: ArtPen) => {
      let elements = 0
      let letters = 0
      let sum = 0
      const over: string[] = []
      for (const id of IDS) {
        const picture = freehandArtwork(pictogram(id), id, pen)
        expect(picture, id).not.toBeNull()
        if (!picture) continue
        expect(picture.elements.some((e) => e.role === 'body' && e.fill), id).toBe(true)
        const text = serializeArtwork(picture)
        elements = Math.max(elements, picture.elements.length)
        letters = Math.max(letters, text.length)
        sum += text.length
        if (text.length > SET_RULES.picture) over.push(`${id} ${text.length}`)
      }
      return { elements, letters, sum, over }
    }
    // Held with the stand-in that cuts a ring as a pen by hand is bounded (25 cubics a ring at the most); the one
    // that answers a cubic for every point read is far over: 27,466 letters for the longest when this was written.
    const bounded = weigh(BOUNDED)
    expect(bounded.elements).toBeLessThanOrEqual(SET_RULES.maxElements)
    expect(bounded.over, 'pictures that pass what a picture of a set may hold once they are drawn again').toEqual([])
    expect(bounded.sum).toBeLessThanOrEqual(SET_RULES.set)
  })

  it('reads 2,048 points of a ring at the most', () => {
    // 120 long curves, each cut into 48 pieces by the reader of paths: a ring of some 5,760 points.
    const comb = `M10 10${Array.from({ length: 120 }, (_, i) => `Q${12 + i * 16} 1000 ${18 + i * 16} ${i % 2 === 0 ? 1990 : 10}`).join('')}Z`
    const source = made(`<path d="${comb}" fill="#8fa3bd" stroke="#535f6e" stroke-width="2" data-role="body"/>`, 'viewBox="0 0 2000 2000"')
    expect(ringsOf(source.elements[0])[0].length).toBeGreaterThan(5000)
    const { pen, rings } = listening(BOUNDED)
    const picture = freehandArtwork(source, 'row', pen)
    expect(picture).not.toBeNull()
    expect(rings.length).toBe(2)
    for (const asked of rings) expect(asked.ring.length).toBe(FREEHAND_ART_BOUNDS.points)
    expect(rings[0].ring[0]).toEqual({ x: 10, z: 10 })
  })

  it('answers null for a source with no body, for one of more than 24 elements, and for one that the parser faults', () => {
    const lines = made('<line x1="5" y1="5" x2="60" y2="60" stroke="#16181d" stroke-width="2"/>')
    expect(lines.elements.some((e) => e.role === 'body')).toBe(false)
    expect(freehandArtwork(lines, 'row', CLEAN)).toBeNull()
    const sound = made('<rect x="10" y="10" width="80" height="60" fill="#8fa3bd" data-role="body"/>')
    expect(freehandArtwork(sound, 'row', CLEAN)).not.toBeNull()
    const less = String.fromCharCode(60)
    const faults: Artwork[] = [
      { ...sound, width: Number.NaN },
      { ...sound, depth: 4 },
      { ...sound, elements: [{ ...sound.elements[0], tag: 'path', geometry: { d: `M0 0${less}b` } }] },
      { ...sound, elements: [{ ...sound.elements[0], fill: 'red' as never }] },
      { ...sound, elements: [{ ...sound.elements[0], geometry: { x: '10', y: '10', width: '0', height: '60' } }] },
    ]
    for (const fault of faults) expect(freehandArtwork(fault, 'row', CLEAN)).toBeNull()
  })

  it('answers null where the picture would come out longer than the format reads', () => {
    // A pen of 30 cubics a ring on elements of 34 small rings: every path is within its own bound; 24 of them together are not.
    const ring = (x: number, y: number) => `M${x} ${y}h1v1h-1Z`
    const heavy = (count: number) =>
      made(Array.from({ length: count }, (_, e) => `<path d="${Array.from({ length: 34 }, (_, r) => ring(2 + r * 2, 2 + e * 3)).join('')}" fill="#8fa3bd" data-role="body"/>`).join(''))
    const wordy: ArtPen = { ring: (_seed, r) => Float64Array.from(Array.from({ length: 10 }, () => sides(r.slice(0, 3))).flat()), stroke: CLEAN.stroke }
    const half = drawn(heavy(12), wordy)
    for (const e of half.elements) {
      expect(e.tag).toBe('path')
      expect(e.geometry.d.length).toBeGreaterThan(ART_LIMITS.text / 24)
      expect(e.geometry.d.length).toBeLessThanOrEqual(ART_LIMITS.pathData)
    }
    expect(parseArtwork(serializeArtwork(half)).artwork).toEqual(half)
    expect(freehandArtwork(heavy(24), 'row', CLEAN)).not.toBeNull()
    expect(freehandArtwork(heavy(24), 'row', wordy)).toBeNull()
  })

  it('leaves a thing exact where the pen answers nothing, a number that is not finite or more than a path may hold', () => {
    const source = pictogram('opencode')
    const nothing: ArtPen = { ring: () => new Float64Array(0), stroke: () => new Float64Array(0) }
    const broken: ArtPen = { ring: () => Float64Array.from([0, 0, 1, 1, 2, 2, Number.NaN, 3]), stroke: () => Float64Array.from([0, 0, 1]) }
    const endless: ArtPen = { ring: (_seed, ring) => Float64Array.from(Array.from({ length: 900 }, () => sides(ring.slice(0, 3))).flat()), stroke: CLEAN.stroke }
    const exact = drawn(source, CLEAN, false)
    for (const pen of [nothing, broken, endless]) {
      const picture = drawn(source, pen)
      const again = parseArtwork(serializeArtwork(picture))
      expect(again.problems).toEqual([])
      expect(again.artwork).toEqual(picture)
      expect(picture.elements.length).toBe(source.elements.length)
      picture.elements.forEach((e, i) => {
        expect([e.fill, e.stroke, e.role, e.raise]).toEqual([exact.elements[i].fill, exact.elements[i].stroke, exact.elements[i].role, exact.elements[i].raise])
        expect(e.geometry.d?.length ?? 0).toBeLessThanOrEqual(ART_LIMITS.pathData)
        if (e.fill === null && pen === endless) return
        expect(furthest(ringsOf(e), ringsOf(source.elements[i]), e.fill !== null), `${i}`).toBeLessThanOrEqual(FREEHAND_ART_BOUNDS.near + 0.1)
      })
    }
  })

  it('draws the same picture for the same source and the same seed text, and does not touch its source', () => {
    for (const id of FIVE) {
      const source = pictogram(id)
      const before = JSON.stringify(source)
      expect(freehandArtwork(source, id, BOUNDED)).toEqual(freehandArtwork(pictogram(id), id, BOUNDED))
      expect(JSON.stringify(source)).toBe(before)
    }
  })
})

describe('a line that lies on the canvas', () => {
  const BODY = '<rect x="10" y="10" width="80" height="60" fill="#2fc55e" stroke="#1b7237" stroke-width="2" data-role="body"/>'
  const LINE = 'stroke="#1b7237" stroke-width="2"'
  const lies = (inside: string, second: boolean): string[] => freehandArtwork(made(inside), 'row', CLEAN, second)!.elements.map((e) => e.line ?? 'fill')

  it('is marked on the outline of a body and on its second pass, and not on what is drawn on the fill', () => {
    const drawnOn = `<circle cx="50" cy="40" r="8" fill="#ffffff" ${LINE} data-role="accent"/><line x1="30" y1="60" x2="70" y2="60" ${LINE}/>`
    expect(lies(BODY + drawnOn, true)).toEqual(['canvas', 'canvas', 'fill', 'fill'])
  })

  it('is marked on a part that stands beside the body, and not on a body that stands on another', () => {
    const beside = `<circle cx="95" cy="5" r="4" fill="#ffffff" ${LINE} data-role="accent"/>`
    const onIt = `<rect x="30" y="30" width="20" height="20" fill="#ffc533" ${LINE} data-role="body"/>`
    expect(lies(BODY + beside + onIt, false)).toEqual(['canvas', 'canvas', 'fill'])
  })

  it('is marked on a line in a hole of the body: the canvas shows there', () => {
    const holed = `<path d="M10 10L90 10L90 70L10 70ZM40 30L60 30L60 50L40 50Z" fill="#2fc55e" fill-rule="evenodd" ${LINE} data-role="body"/>`
    expect(lies(`${holed}<line x1="45" y1="40" x2="55" y2="40" ${LINE}/>`, false)).toEqual(['canvas', 'canvas'])
  })

  it('is written into the picture and read back from it', () => {
    const text = serializeArtwork(freehandArtwork(made(BODY), 'row', CLEAN)!)
    expect(text.match(/ data-line="canvas"/g)).toHaveLength(2)
    expect(serializeArtwork(read(text))).toBe(text)
  })

  it('is said of no element without a line', () => {
    expect(read('<svg viewBox="0 0 100 80"><rect x="10" y="10" width="80" height="60" fill="#2fc55e" data-role="body" data-line="canvas"/></svg>').elements[0].line).toBeUndefined()
  })
})
