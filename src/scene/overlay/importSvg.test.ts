// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { flattenElement, pointInRing, toRegions } from '../../art/flatten'
import type { Point } from '../../art/flatten'
import { shapeNameOf } from '../../drop/words'
import { standingOffer } from './asPicture'
import { addArtworkFromFile, artworkShapeFromFile, importSvgArtwork, parseCssColour, parseTransform } from '../../art/importSvg'
import { ART_LIMITS, parseArtwork, serializeArtwork } from '../../art/parse'
import type { ArtElement, Artwork } from '../../art/parse'
import { buildRelief } from '../../art/relief'
import { parsePath } from '../../art/writtenForFormat'
import robot from '../../art/testing/robot.svg?raw'
import { shapesNamed } from '../../api/testing/large'
import { createDocument } from '../../model/defaults'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { STRANGERS_NAME_SAID, strangersName, TURNS_OR_BREAKS } from '../../testing/strangersName'
import { shapeRoom } from './freeSpot'

/**
 * The SVG importer (src/art/importSvg.ts), in a DOM without layout: what it makes of the things drawing tools
 * write (groups and transforms, style sheets, <use>, gradients) and of files that mean harm. How the results
 * look as shapes is checked against the running app.
 */

const SVG = 'xmlns="http://www.w3.org/2000/svg"'
/** A white sheet that fills a 100 × 100 picture, so everything else is scaled by exactly 1.2. */
const SHEET = '<rect width="100" height="100" fill="#ffffff"/>'

/** Imports a picture and reads the result back with the strict parser, which must have nothing to say about it. */
async function imported(text: string): Promise<{ art: Artwork; svg: string; problems: string[] }> {
  const out = await importSvgArtwork(text)
  if (!out) throw new Error('the picture was not imported')
  const parsed = parseArtwork(out.svg)
  expect(parsed.problems).toEqual([])
  if (!parsed.artwork) throw new Error('the result is not artwork')
  return { art: parsed.artwork, svg: out.svg, problems: out.problems }
}

function numbersOf(e: ArtElement): Record<string, number> {
  return Object.fromEntries(Object.entries(e.geometry).map(([name, value]) => [name, Number(value)]))
}

function boundsOf(e: ArtElement): { minX: number; minY: number; maxX: number; maxY: number } {
  const points = flattenElement(e.tag, e.geometry).flatMap((r) => r.points)
  return {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  }
}

/**
 * A filled element as the relief builds it: how many separate areas, how many holes, and the length of the
 * sides that have the same on both sides of them. Such a side is no edge of anything, yet gets a wall in 3D.
 */
function solid(e: ArtElement): { areas: number; holes: number; falseSides: number } {
  const regions = toRegions(flattenElement(e.tag, e.geometry), e.fillRule)
  const filled = (p: Point) => regions.some((r) => pointInRing(r.outer, p) && !r.holes.some((h) => pointInRing(h, p)))
  let falseSides = 0
  for (const ring of regions.flatMap((r) => [r.outer, ...r.holes])) {
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]
      const length = Math.hypot(q.x - p.x, q.y - p.y)
      if (length < 1) return
      const nx = (-(q.y - p.y) / length) * 0.25
      const ny = ((q.x - p.x) / length) * 0.25
      const same = [0.25, 0.5, 0.75].every((t) => {
        const x = p.x + (q.x - p.x) * t
        const y = p.y + (q.y - p.y) * t
        return filled({ x: x + nx, y: y + ny }) === filled({ x: x - nx, y: y - ny })
      })
      if (same) falseSides += length
    })
  }
  return { areas: regions.length, holes: regions.reduce((sum, r) => sum + r.holes.length, 0), falseSides: Math.round(falseSides) }
}

describe('artwork that is already in the format', () => {
  it('passes straight through', async () => {
    const out = await importSvgArtwork(robot)
    const strict = parseArtwork(robot)
    expect(strict.problems).toEqual([])
    expect(out).toEqual({ svg: serializeArtwork(strict.artwork as Artwork), problems: [] })
  })

  it('keeps a plain hand-written picture of a sensible size as it is', async () => {
    const text = `<svg ${SVG} viewBox="0 0 100 80"><rect x="10" y="10" width="80" height="60" fill="#3d6dff"/><circle cx="50" cy="40" r="15" fill="#ffd23f"/></svg>`
    const out = await importSvgArtwork(text)
    expect(out?.svg).toBe(serializeArtwork(parseArtwork(text).artwork as Artwork))
    expect(out?.problems).toEqual([])
  })

  it('refits an icon that happens to be in the format but is far too small for a shape', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 24 24"><path d="M2 2 H22 V22 H2 Z" fill="#333333"/></svg>`)
    expect(art.width).toBe(120)
    expect(art.depth).toBe(120)
    expect(boundsOf(art.elements[0])).toEqual({ minX: 0, minY: 0, maxX: 120, maxY: 120 })
  })

  it('keeps the markers of a file written for the format when it has to redraw it', async () => {
    const { art } = await imported(
      `<svg ${SVG} viewBox="0 0 100 100" data-height="30" data-label="face"><g><rect width="100" height="100" fill="#222222"/><circle cx="50" cy="50" r="30" fill="#ff0000" data-role="body" data-raise="3"/></g></svg>`,
    )
    expect(art.height).toBe(30)
    expect(art.label).toBe('face')
    expect(art.elements.map((e) => [e.role, e.raise])).toEqual([
      ['detail', null],
      ['body', 3],
    ])
    expect(art.bodyFill).toBe('#ff0000')
  })

  it('reads a clean file the way SVG means it when the format would paint it differently', async () => {
    // To the format an open line is never filled and outlines end round; this file was not written for it.
    const text = `<svg ${SVG} viewBox="0 0 100 100"><rect width="100" height="100" fill="#ffffff"/><polyline points="10,10 50,10 50,50" fill="#ff0000"/><path d="M10 80 L90 80" fill="none" stroke="#000000" stroke-width="6"/></svg>`
    expect(parseArtwork(text).problems).toEqual([])
    const { art } = await imported(text)
    expect(art.elements.map((e) => [e.tag, e.fill, e.lineCap])).toEqual([
      ['rect', '#ffffff', 'round'],
      ['path', '#ff0000', 'round'],
      ['path', null, 'butt'],
    ])
  })

  it('does not trust the strict parser about paint the root hands down', async () => {
    // The strict parser ignores the root's attributes, so to it this is a black blob with no problems.
    const text = `<svg ${SVG} viewBox="0 0 100 100" fill="none" stroke="#000000" stroke-width="4"><path d="M10 10 L90 90"/></svg>`
    expect(parseArtwork(text).problems).toEqual([])
    const { art } = await imported(text)
    const line = art.elements[art.elements.length - 1]
    expect(line.fill).toBeNull()
    expect(line.stroke).toBe('#000000')
  })
})

describe('reading path data', () => {
  it('reads what a browser reads', () => {
    const { segs } = parsePath('M10 10h10v10H10zm30 0l5 5 5-5')
    expect(segs).toEqual([
      { c: 'M', x: 10, y: 10 },
      { c: 'L', x: 20, y: 10 },
      { c: 'L', x: 20, y: 20 },
      { c: 'L', x: 10, y: 20 },
      { c: 'Z' },
      { c: 'M', x: 40, y: 10 },
      { c: 'L', x: 45, y: 15 },
      { c: 'L', x: 50, y: 10 },
    ])
  })

  it('reads numbers that run into each other', () => {
    expect(parsePath('M.5.5l1-1 2.5.25').segs).toEqual([
      { c: 'M', x: 0.5, y: 0.5 },
      { c: 'L', x: 1.5, y: -0.5 },
      { c: 'L', x: 4, y: -0.25 },
    ])
  })

  it('reads arc flags glued to the next number, and says a plain reader would not', () => {
    const glued = parsePath('M0 0a5 5 0 0110 0')
    const spaced = parsePath('M0 0a5 5 0 0 1 10 0')
    expect(glued.plain).toBe(false)
    expect(spaced.plain).toBe(true)
    expect(glued.segs).toEqual(spaced.segs)
    const end = glued.segs[glued.segs.length - 1]
    expect(end).toMatchObject({ c: 'C', x: 10, y: 0 })
  })

  it('turns arcs into curves that pass through the right places', () => {
    // A half circle of radius 5 from (0, 0) to (10, 0), bulging up to y = −5.
    const { segs } = parsePath('M0 0A5 5 0 0 1 10 0')
    expect(segs.filter((s) => s.c === 'C')).toHaveLength(2)
    const top = segs[1]
    expect(top).toMatchObject({ c: 'C' })
    if (top.c === 'C') {
      expect(top.x).toBeCloseTo(5, 6)
      expect(top.y).toBeCloseTo(-5, 6)
    }
  })

  it('draws on after a close from where the subpath began', () => {
    expect(parsePath('M10 10 L20 10 L20 20 Z L0 0').segs.slice(-3)).toEqual([{ c: 'Z' }, { c: 'M', x: 10, y: 10 }, { c: 'L', x: 0, y: 0 }])
  })

  it('keeps what came before malformed data and draws nothing without a move', () => {
    expect(parsePath('M0 0 L10 10 L oops').segs).toEqual([
      { c: 'M', x: 0, y: 0 },
      { c: 'L', x: 10, y: 10 },
    ])
    expect(parsePath('L10 10').segs).toEqual([])
  })

  it('reads transform lists left to right', () => {
    expect(parseTransform('translate(10 20) scale(2)')).toEqual([2, 0, 0, 2, 10, 20])
    expect(parseTransform('matrix(1,2,3,4,5,6)')).toEqual([1, 2, 3, 4, 5, 6])
    const [a, b, c, d, e, f] = parseTransform('rotate(90 10 10)')
    // (10, 2) turns a quarter clockwise about (10, 10) to (18, 10).
    const point = { x: 10, y: 2 }
    expect(a * point.x + c * point.y + e).toBeCloseTo(18, 9)
    expect(b * point.x + d * point.y + f).toBeCloseTo(10, 9)
    expect(parseTransform(null)).toEqual([1, 0, 0, 1, 0, 0])
  })
})

describe('colours', () => {
  it('reads every common way of writing one', () => {
    expect(parseCssColour('#abc')).toEqual({ color: '#aabbcc', alpha: 1 })
    expect(parseCssColour('#AABBCC')).toEqual({ color: '#aabbcc', alpha: 1 })
    expect(parseCssColour('#00ff0080')?.color).toBe('#00ff00')
    expect(parseCssColour('#00ff0080')?.alpha).toBeCloseTo(0.5, 2)
    expect(parseCssColour('rgb(255, 128, 0)')).toEqual({ color: '#ff8000', alpha: 1 })
    expect(parseCssColour('rgb(100% 0% 0% / 50%)')).toEqual({ color: '#ff0000', alpha: 0.5 })
    expect(parseCssColour('rgba(0,0,255,.25)')).toEqual({ color: '#0000ff', alpha: 0.25 })
    expect(parseCssColour('hsl(120, 100%, 50%)')).toEqual({ color: '#00ff00', alpha: 1 })
    expect(parseCssColour('hsla(0 100% 50% / 0.5)')).toEqual({ color: '#ff0000', alpha: 0.5 })
    expect(parseCssColour('RebeccaPurple')).toEqual({ color: '#663399', alpha: 1 })
    expect(parseCssColour('transparent')?.alpha).toBe(0)
  })

  it('says so when it cannot', () => {
    expect(parseCssColour('not-a-colour')).toBeNull()
    expect(parseCssColour('#12')).toBeNull()
    expect(parseCssColour('')).toBeNull()
  })
})

describe('transforms', () => {
  it('applies the whole chain and keeps simple shapes simple', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}
      <g transform="translate(10 20)"><g transform="scale(2)"><rect x="5" y="5" width="10" height="20" rx="2" fill="#ff0000"/></g></g>
      <circle cx="0" cy="0" r="5" fill="#0000ff" transform="matrix(1 0 0 1 80 80)"/>
      <circle cx="10" cy="10" r="5" fill="#00ff00" transform="scale(2 1) translate(30 0)"/>
      <line x1="0" y1="0" x2="10" y2="0" stroke="#000000" transform="translate(50 50) scale(-1 1)"/>
    </svg>`)
    const [sheet, rect, circle, ellipse, line] = art.elements
    expect(numbersOf(sheet)).toEqual({ x: 0, y: 0, width: 120, height: 120 })
    expect(rect.tag).toBe('rect')
    expect(numbersOf(rect)).toEqual({ x: 24, y: 36, width: 24, height: 48, rx: 4.8, ry: 4.8 })
    expect(circle.tag).toBe('circle')
    expect(numbersOf(circle)).toEqual({ cx: 96, cy: 96, r: 6 })
    expect(ellipse.tag).toBe('ellipse')
    expect(numbersOf(ellipse)).toEqual({ cx: 96, cy: 12, rx: 12, ry: 6 })
    expect(numbersOf(line)).toEqual({ x1: 60, y1: 60, x2: 48, y2: 60 })
  })

  it('turns a rotated rectangle into a path in the right place, and leaves a rotated circle a circle', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}
      <rect x="40" y="40" width="20" height="10" fill="#00ff00" transform="rotate(90 50 45)"/>
      <circle cx="70" cy="50" r="5" fill="#0000ff" transform="rotate(90 50 50)"/>
      <ellipse cx="20" cy="20" rx="10" ry="5" fill="#ff00ff" transform="rotate(90 20 20)"/>
    </svg>`)
    const [, rect, circle, ellipse] = art.elements
    expect(rect.tag).toBe('path')
    const box = boundsOf(rect)
    expect(box.minX).toBeCloseTo(54, 1)
    expect(box.maxX).toBeCloseTo(66, 1)
    expect(box.minY).toBeCloseTo(42, 1)
    expect(box.maxY).toBeCloseTo(66, 1)
    expect(circle.tag).toBe('circle')
    expect(numbersOf(circle)).toEqual({ cx: 60, cy: 84, r: 6 })
    // Curves stay curves: the turned ellipse is drawn with Béziers, not a polygon.
    expect(ellipse.tag).toBe('path')
    expect(ellipse.geometry.d).toMatch(/C/)
    const turned = boundsOf(ellipse)
    expect(turned.maxX - turned.minX).toBeCloseTo(12, 0)
    expect(turned.maxY - turned.minY).toBeCloseTo(24, 0)
  })

  it('scales outlines with the picture', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}<g transform="scale(2)"><path d="M10 10 L40 10" fill="none" stroke="#000000" stroke-width="3"/></g></svg>`)
    expect(art.elements[1].strokeWidth).toBeCloseTo(7.2, 5)
  })

  it('fits the picture to its content, about 120 units on the longer side, starting at 0 0', async () => {
    const { art, svg } = await imported(`<svg ${SVG} viewBox="0 0 1000 1000"><g><rect x="400" y="450" width="200" height="100" fill="#ff0000"/></g></svg>`)
    expect(svg).toContain('viewBox="0 0 120 60"')
    expect(numbersOf(art.elements[0])).toEqual({ x: 0, y: 0, width: 120, height: 60 })
  })

  it('leaves out what lies outside the frame of the file', async () => {
    const { art } = await imported(
      `<svg ${SVG} viewBox="0 0 100 100"><g><rect width="100" height="100" fill="#ffffff"/><rect x="500" y="500" width="50" height="50" fill="#ff0000"/></g></svg>`,
    )
    expect(art.elements).toHaveLength(1)
    expect(art.width).toBe(120)
  })

  it('cuts off what reaches outside the frame, as a browser does', async () => {
    const { art, problems } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}
      <rect x="-50" y="40" width="200" height="20" fill="#ff0000" transform="rotate(0)"/>
      <circle cx="100" cy="100" r="20" fill="#0000ff"/>
      <path d="M-50 10 L50 10 L50 -30 L70 -30 L70 10 L150 10" fill="none" stroke="#000000" stroke-width="2"/>
      <rect x="20" y="70" width="20" height="20" fill="#00ff00" stroke="#000000" stroke-width="2"/>
    </svg>`)
    const [, band, disc, line, inside] = art.elements
    expect(boundsOf(band)).toEqual({ minX: 0, minY: 48, maxX: 120, maxY: 72 })
    const quarter = boundsOf(disc)
    expect(quarter.minX).toBeCloseTo(96, 0)
    expect(quarter.maxX).toBe(120)
    expect(quarter.maxY).toBe(120)
    // The line leaves the frame and comes back: two runs of it are left.
    expect(line.geometry.d).toBe('M 0 12 L 60 12 L 60 0 M 84 0 L 84 12 L 120 12')
    // What lies inside the frame is left as it was drawn.
    expect(inside.tag).toBe('rect')
    expect(problems).toContain('Parts that reach outside the frame of the picture were cut off there.')
  })

  it('cuts a shape that the frame cuts in two into two, and opens a hole that the frame cuts through', async () => {
    // The base of the U is below the frame: its two arms are all there is to see, with nothing between them.
    const arms = await imported(`<svg ${SVG} viewBox="0 0 120 65"><g><polygon points="20,20 45,20 45,80 75,80 75,20 100,20 100,105 20,105" fill="#455a64"/></g></svg>`)
    expect(solid(arms.art.elements[0])).toEqual({ areas: 2, holes: 0, falseSides: 0 })
    expect(boundsOf(arms.art.elements[0])).toEqual({ minX: 0, minY: 0, maxX: 120, maxY: 67.5 })
    // The right-hand part of the ring is outside the frame: what is left is a C, open where it was cut.
    const ring = await imported(`<svg ${SVG} viewBox="0 0 50 100"><g><path fill-rule="evenodd" d="M10 10h80v80h-80z M30 30h40v40h-40z" fill="#ff0000"/></g></svg>`)
    expect(solid(ring.art.elements[0])).toEqual({ areas: 1, holes: 0, falseSides: 0 })
    expect(boundsOf(ring.art.elements[0])).toEqual({ minX: 0, minY: 0, maxX: 60, maxY: 120 })
  })

  it('reads sizes with units and a picture without a viewBox', async () => {
    const { art } = await imported(`<svg ${SVG} width="2in" height="1in"><rect width="100%" height="100%" fill="#00ff00"/><rect x="50%" y="0" width="96" height="48" fill="#ff0000"/></svg>`)
    expect(art.width).toBe(120)
    expect(art.depth).toBe(60)
    expect(numbersOf(art.elements[1])).toEqual({ x: 60, y: 0, width: 60, height: 30 })
  })
})

describe('clip-paths', () => {
  const IGNORED = 'Clipping, masks and filters were ignored.'
  const clip = (id: string, shape: string, attrs = '') => `<defs><clipPath id="${id}"${attrs}>${shape}</clipPath></defs>`
  const BOX = clip('c', '<rect x="20" y="20" width="60" height="60"/>')

  it('brings a picture that is clipped to a circle in round, not as its unclipped square', async () => {
    const { art, problems } = await imported(`<svg ${SVG} viewBox="0 0 120 120">${clip('round', '<circle cx="60" cy="60" r="50"/>')}
      <g clip-path="url(#round)"><rect width="120" height="120" fill="#3d6dff"/><rect y="80" width="120" height="40" fill="#ffd23f"/></g>
    </svg>`)
    // The circle is all there is to see, so it is what the shape is sized by.
    expect([art.width, art.depth]).toEqual([120, 120])
    const [disc, band] = art.elements
    expect(boundsOf(disc)).toEqual({ minX: 0, minY: 0, maxX: 120, maxY: 120 })
    const corners = flattenElement(disc.tag, disc.geometry).flatMap((r) => r.points)
    expect(Math.max(...corners.map((p) => Math.hypot(p.x - 60, p.y - 60)))).toBeLessThan(60.1)
    expect(Math.min(...corners.map((p) => Math.hypot(p.x - 60, p.y - 60)))).toBeGreaterThan(59.5)
    // The band across the bottom ends where the circle does: a chord 20 below the middle of a radius of 50.
    const cut = boundsOf(band)
    expect(cut.minY).toBe(84)
    expect(cut.maxY).toBe(120)
    expect(cut.minX).toBeCloseTo(60 - Math.sqrt(50 * 50 - 20 * 20) * 1.2, 0)
    expect(cut.maxX).toBeCloseTo(60 + Math.sqrt(50 * 50 - 20 * 20) * 1.2, 0)
    expect(problems).not.toContain(IGNORED)
  })

  it('leaves what lies inside the clip as it was drawn, and says nothing about a clip that hides nothing', async () => {
    // What drawing tools write around every icon: a clip the size of the frame.
    const { art, problems } = await imported(`<svg ${SVG} width="24" height="24" viewBox="0 0 24 24" fill="none">
      <g clip-path="url(#clip0)"><rect x="2" y="2" width="20" height="20" rx="4" fill="#3d6dff"/><circle cx="12" cy="12" r="5" fill="#ffffff"/></g>
      ${clip('clip0', '<rect width="24" height="24" fill="white"/>')}
    </svg>`)
    expect(art.elements.map((e) => e.tag)).toEqual(['rect', 'circle'])
    expect(problems).toEqual([])
  })

  it('cuts a fill along the clip and an outline into the runs inside it, with no outline along the cut', async () => {
    const { art, problems } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}${BOX}
      <path clip-path="url(#c)" d="M0 50 L100 50" fill="none" stroke="#000000" stroke-width="2"/>
      <rect clip-path="url(#c)" x="10" y="30" width="80" height="40" fill="#ff0000" stroke="#000000" stroke-width="2"/>
    </svg>`)
    const [, line, fill, outline] = art.elements
    // A straight run has its middle marked (see the next test for why).
    expect(line.geometry.d).toBe('M 24 60 L 60 60 L 96 60')
    expect([fill.fill, fill.stroke, fill.geometry.d]).toEqual(['#ff0000', null, 'M 24 36 L 96 36 L 96 84 L 24 84 Z'])
    // The box's two short sides are outside the clip; its long sides end at the clip, open.
    expect([outline.fill, outline.stroke, outline.geometry.d]).toEqual([null, '#000000', 'M 24 36 L 60 36 L 96 36 M 96 84 L 60 84 L 24 84'])
    expect(outline.strokeWidth).toBe(2.4)
    expect(problems).not.toContain(IGNORED)
  })

  it.each([
    ['a clip', `<svg ${SVG} viewBox="0 0 120 120">${clip('round', '<circle cx="60" cy="60" r="56"/>')}<g clip-path="url(#round)"><rect width="120" height="120" fill="#3d6dff"/><path d="M-10 20 L130 20" stroke="#ffffff" stroke-width="6" fill="none"/></g></svg>`],
    // Out through the right-hand side and the bottom: the two sides of a box that count as outside it.
    ['the frame', `<svg ${SVG} viewBox="0 0 100 100">${SHEET}<path d="M130 30 L30 130" stroke="#000000" stroke-width="6" fill="none"/></svg>`],
  ])('keeps a line that was cut by %s on top of the fill that was cut with it', async (_what, text) => {
    // Both ends of the cut line lie on the very edge of the cut fill, where the relief finds nothing under
    // them. A line it stood on the ground would be inside the shape, out of sight.
    const { art } = await imported(text)
    const relief = buildRelief(art, { width: 120, depth: 120, height: 20 })
    expect(relief.marks).toHaveLength(1)
    expect(relief.marks[0].y).toBeGreaterThan(relief.layers[0].top)
  })

  it.each([
    ['even-odd', 'fill-rule="evenodd" d="M10 10h80v80h-80z M30 30h40v40h-40z"'],
    // By the non-zero rule a hole is a ring that runs against the one around it.
    ['non-zero', 'd="M10 10h80v80h-80z M30 30v40h40v-40z"'],
  ])('keeps a hole that the clip does not reach as a hole (%s)', async (rule, path) => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}${clip('c', '<rect x="0" y="0" width="80" height="100"/>')}
      <path clip-path="url(#c)" ${path} fill="#ff0000"/>
    </svg>`)
    expect(art.elements[1].fillRule).toBe(rule === 'even-odd' ? 'evenodd' : 'nonzero')
    expect(solid(art.elements[1])).toEqual({ areas: 1, holes: 1, falseSides: 0 })
    expect(boundsOf(art.elements[1])).toEqual({ minX: 12, minY: 12, maxX: 96, maxY: 108 })
  })

  it('opens a hole that the clip cuts through, on the side of the cut', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}${clip('c', '<rect x="0" y="0" width="50" height="100"/>')}
      <path clip-path="url(#c)" fill-rule="evenodd" d="M10 10h80v80h-80z M30 30h40v40h-40z" fill="#ff0000"/>
    </svg>`)
    // One outline that runs into the hole and out again. As two rings (the outline, and the hole closed along
    // the cut) the C would get a wall across its mouth in 3D.
    expect(art.elements[1].geometry.d).toBe('M 60 108 L 12 108 L 12 12 L 60 12 L 60 36 L 36 36 L 36 84 L 60 84 Z')
    expect(solid(art.elements[1])).toEqual({ areas: 1, holes: 0, falseSides: 0 })
  })

  it.each([
    ['a box', '<rect x="10" y="10" width="100" height="55"/>', 67.5],
    // The arms end where they leave the circle: 42.4 below its middle at their inner sides.
    ['a circle', '<circle cx="60" cy="30" r="45"/>', 78.6],
  ])('leaves a shape that %s cuts in two as two pieces, with nothing between them', async (_what, shape, depth) => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 120 120">${clip('c', shape)}
      <polygon clip-path="url(#c)" points="20,20 45,20 45,80 75,80 75,20 100,20 100,105 20,105" fill="#455a64"/>
    </svg>`)
    expect(art.elements).toHaveLength(1)
    expect(solid(art.elements[0])).toEqual({ areas: 2, holes: 0, falseSides: 0 })
    // Sized by the two arms, not by a side that joins them along the clip.
    expect(art.width).toBe(120)
    expect(Math.abs(art.depth - depth)).toBeLessThan(0.5)
  })

  it('places the clip in the coordinates of the element that asks for it', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}${clip('c', '<rect x="0" y="0" width="25" height="100"/>')}
      <g transform="translate(50 0)" clip-path="url(#c)"><rect x="0" y="40" width="50" height="20" fill="#ff0000"/></g>
    </svg>`)
    expect(boundsOf(art.elements[1])).toEqual({ minX: 60, minY: 48, maxX: 90, maxY: 72 })
  })

  it('reads a clip that is a copy of a shape kept in <defs>', async () => {
    const { art, problems } = await imported(`<svg ${SVG} xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">${SHEET}
      <defs><rect id="frame" x="0" y="0" width="40" height="40"/></defs>
      <clipPath id="c"><use xlink:href="#frame" x="20" y="20" overflow="visible"/></clipPath>
      <g clip-path="url(#c)"><rect x="10" y="10" width="80" height="80" fill="#ff0000"/></g>
    </svg>`)
    // The copy is moved by its own x and y: the clip is the square from 20 to 60.
    expect(boundsOf(art.elements[1])).toEqual({ minX: 24, minY: 24, maxX: 72, maxY: 72 })
    expect(problems).not.toContain(IGNORED)
  })

  it('cuts along every clip a piece is inside, and drops what none of them shows', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}
      ${clip('a', '<rect x="20" y="0" width="60" height="100"/>')}${clip('b', '<rect x="0" y="30" width="100" height="40"/>')}${clip('corner', '<rect width="20" height="20"/>')}
      <g clip-path="url(#a)"><g clip-path="url(#b)"><rect x="10" y="10" width="80" height="80" fill="#ff0000"/></g></g>
      <rect clip-path="url(#corner)" x="50" y="50" width="30" height="30" fill="#00ff00"/>
    </svg>`)
    expect(art.elements).toHaveLength(2)
    expect(boundsOf(art.elements[1])).toEqual({ minX: 24, minY: 36, maxX: 96, maxY: 84 })
  })

  it('cuts along rounded boxes, ellipses and paths without dents', async () => {
    const { art, problems } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}
      ${clip('a', '<rect x="20" y="20" width="60" height="60" rx="15"/>')}${clip('b', '<ellipse cx="50" cy="50" rx="40" ry="20"/>')}${clip('c', '<path d="M20 20h60v60h-60z"/>')}
      <rect clip-path="url(#a)" x="10" y="10" width="80" height="80" fill="#ff0000"/>
      <rect clip-path="url(#b)" x="10" y="10" width="80" height="80" fill="#00ff00"/>
      <rect clip-path="url(#c)" x="10" y="10" width="80" height="80" fill="#0000ff"/>
    </svg>`)
    const [, rounded, oval, square] = art.elements
    expect(boundsOf(rounded)).toEqual({ minX: 24, minY: 24, maxX: 96, maxY: 96 })
    // The corners of the rounded box are gone: nothing of it is left near (24, 24).
    const near = flattenElement(rounded.tag, rounded.geometry).flatMap((r) => r.points)
    expect(Math.min(...near.map((p) => Math.hypot(p.x - 24, p.y - 24)))).toBeGreaterThan(5)
    expect(boundsOf(oval)).toEqual({ minX: 12, minY: 36, maxX: 108, maxY: 84 })
    expect(square.geometry.d).toBe('M 24 24 L 96 24 L 96 96 L 24 96 Z')
    expect(problems).not.toContain(IGNORED)
  })

  it.each([
    ['an outline with a dent', clip('c', '<polygon points="20,20 80,20 80,50 50,50 50,80 20,80"/>'), 'clip-path="url(#c)"'],
    ['a star whose arms cross', clip('c', '<polygon points="50,10 73.5,82.4 12,37.6 88,37.6 26.5,82.4"/>'), 'clip-path="url(#c)"'],
    ['several shapes', clip('c', '<rect x="20" y="20" width="20" height="20"/><rect x="60" y="60" width="20" height="20"/>'), 'clip-path="url(#c)"'],
    ['bounding-box units', clip('c', '<circle cx=".5" cy=".5" r=".5"/>', ' clipPathUnits="objectBoundingBox"'), 'clip-path="url(#c)"'],
    ['a CSS shape', '', 'style="clip-path: circle(40%)"'],
    ['a clip that is not in the file', '', 'clip-path="url(#gone)"'],
    ['a mask', '<defs><mask id="m"><circle cx="50" cy="50" r="30" fill="white"/></mask></defs>', 'mask="url(#m)"'],
  ])('leaves a piece whole behind %s, and says that it did', async (_what, defs, attr) => {
    const { art, problems } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}${defs}<rect ${attr} x="10" y="10" width="80" height="80" fill="#ff0000"/></svg>`)
    expect(art.elements[1].tag).toBe('rect')
    expect(numbersOf(art.elements[1])).toEqual({ x: 12, y: 12, width: 96, height: 96 })
    expect(problems).toContain(IGNORED)
  })
})

describe('styles', () => {
  it('follows attributes, style sheets, inline styles and inheritance the way a browser does', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100" color="#336699">
      <style>
        /* a comment { with: braces } */
        .plate { fill: #ffffff }
        .ink { fill: none; stroke: currentColor; stroke-width: 2px; stroke-linecap: round }
        g.dim > .dot { fill: rgb(255, 0, 0) }
        #special { fill: hsl(240, 100%, 50%) !important }
        @media print { .plate { fill: #000000 } }
      </style>
      <rect class="plate" width="100" height="100"/>
      <path class="ink" d="M10 10 L90 10"/>
      <g class="dim" opacity="0.5"><circle class="dot" cx="50" cy="50" r="10" style="opacity: 0.5"/></g>
      <rect id="special" x="10" y="70" width="20" height="20" style="fill: orange"/>
      <rect x="40" y="70" width="20" height="20" fill="teal" style="fill: gold"/>
      <rect x="70" y="70" width="20" height="20" fill="#0f08"/>
      <g fill="purple"><rect x="70" y="40" width="20" height="20"/><rect x="70" y="20" width="20" height="10" fill="none" stroke="white"/></g>
      <rect x="0" y="0" width="5" height="5" fill="red" display="none"/>
      <g style="display: none"><rect x="0" y="0" width="5" height="5" fill="red"/></g>
      <rect x="0" y="0" width="5" height="5" fill="red" style="visibility: hidden"/>
      <rect x="0" y="0" width="5" height="5" fill="red" opacity="0"/>
    </svg>`)
    expect(art.elements.map((e) => [e.tag, e.fill, e.stroke, e.opacity])).toEqual([
      ['rect', '#ffffff', null, 1],
      ['path', null, '#336699', 1],
      ['circle', '#ff0000', null, 0.25],
      ['rect', '#0000ff', null, 1],
      ['rect', '#ffd700', null, 1],
      ['rect', '#00ff00', null, 0.53],
      ['rect', '#800080', null, 1],
      ['rect', null, '#ffffff', 1],
    ])
    const ink = art.elements[1]
    expect(ink.strokeWidth).toBeCloseTo(2.4, 5)
    expect(ink.lineCap).toBe('round')
    // SVG's own defaults are written out: the format's defaults are different ones.
    expect(ink.lineJoin).toBe('miter')
    expect(art.elements[7].lineCap).toBe('butt')
  })

  it('fills with black what does not say, as SVG does', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><g><circle cx="50" cy="50" r="50"/></g></svg>`)
    expect(art.elements[0].fill).toBe('#000000')
  })

  it('reads style sheets wrapped in CDATA and classes on groups', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><defs><style type="text/css"><![CDATA[
      .cls-1{fill:#0a84ff;}
      .cls-2{fill:#ff9f0a;stroke:#1d1f24;stroke-width:2;stroke-miterlimit:10;}
    ]]></style></defs><g class="cls-1"><rect width="100" height="100"/><circle class="cls-2" cx="50" cy="50" r="20"/></g></svg>`)
    expect(art.elements.map((e) => [e.fill, e.stroke])).toEqual([
      ['#0a84ff', null],
      ['#ff9f0a', '#1d1f24'],
    ])
  })

  it('closes a filled polyline for its fill and keeps a line without one', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100">${SHEET}
      <polyline points="10,10 50,10 50,50" fill="#ff0000" stroke="#000000"/>
      <polyline points="60,10 90,10 90,50" fill="none" stroke="#000000"/>
      <polygon points="10,60 40,60 25,90" fill="#00ff00"/>
    </svg>`)
    expect(art.elements.map((e) => [e.tag, e.fill])).toEqual([
      ['rect', '#ffffff'],
      ['path', '#ff0000'],
      ['polyline', null],
      ['polygon', '#00ff00'],
    ])
    expect(art.elements[2].geometry.points).toBe('72,12 108,12 108,60')
  })
})

describe('gradients and patterns', () => {
  it('paints with the colour in the middle of a gradient', async () => {
    const { art, problems } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><defs>
      <linearGradient id="grey"><stop offset="0" stop-color="#000000"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
      <linearGradient id="three"><stop offset="0%" stop-color="red"/><stop offset="50%" style="stop-color: #00ff00"/><stop offset="100%" stop-color="blue"/></linearGradient>
      <radialGradient id="glow"><stop offset="0" stop-color="#ffffff" stop-opacity="0.8"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
      <linearGradient id="borrowed" href="#grey"/>
      <pattern id="dots" width="4" height="4"><circle cx="2" cy="2" r="1"/></pattern>
    </defs>
      <rect width="100" height="100" fill="url(#grey)"/>
      <rect x="10" y="10" width="20" height="20" fill="url(#three)"/>
      <rect x="40" y="10" width="20" height="20" fill="url(#glow)"/>
      <rect x="70" y="10" width="20" height="20" fill="url(#borrowed)"/>
      <rect x="10" y="40" width="20" height="20" fill="url(#dots)"/>
      <rect x="40" y="40" width="20" height="20" fill="url(#gone) #ff0000"/>
      <rect x="70" y="40" width="20" height="20" fill="url(#gone)"/>
    </svg>`)
    expect(art.elements.map((e) => [e.fill, e.opacity])).toEqual([
      ['#808080', 1],
      ['#00ff00', 1],
      ['#ffffff', 0.4],
      ['#808080', 1],
      ['#8a94a6', 1],
      ['#ff0000', 1],
    ])
    expect(problems).toContain('Gradients and patterns became flat colours.')
  })

  it('reads a file whose only gradient is one that artwork keeps its own way: one colour, and the sentence', async () => {
    const stops = '<stop offset="0" stop-color="#000000"/><stop offset="1" stop-color="#ffffff"/>'
    const kept = `<linearGradient id="grey" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">${stops}</linearGradient>`
    for (const made of ['', ' data-role="body"']) {
      const { art, svg, problems } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><defs>${kept}</defs><rect width="100" height="100" fill="url(#grey)"${made}/></svg>`)
      expect(art.elements.map((e) => [e.fill, e.run])).toEqual([['#808080', undefined]])
      expect(svg).not.toContain('defs')
      expect(problems).toContain('Gradients and patterns became flat colours.')
    }
  })

  it('reads a file whose only gradient is said in the box of its element the same way: one colour, and the sentence', async () => {
    const stops = '<stop offset="0%" stop-color="#000000"/><stop offset="100%" stop-color="#ffffff"/>'
    for (const says of ['', ' x1="0%" y1="0%" x2="100%" y2="0%"', ' gradientUnits="objectBoundingBox" x2="1"']) {
      for (const made of ['', ' data-role="body"']) {
        const { art, svg, problems } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><defs><linearGradient id="grey"${says}>${stops}</linearGradient></defs><rect width="100" height="100" fill="url(#grey)"${made}/></svg>`)
        expect(art.elements.map((e) => [e.fill, e.run])).toEqual([['#808080', undefined]])
        expect(svg).not.toContain('defs')
        expect(problems).toContain('Gradients and patterns became flat colours.')
      }
    }
  })
})

describe('<use>', () => {
  it('draws each copy where it is used, styled by the element that uses it', async () => {
    const { art, problems } = await imported(`<svg ${SVG} xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">
      <defs>
        <rect id="tile" width="10" height="10"/>
        <symbol id="sym" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></symbol>
        <g id="pair"><use href="#tile"/><use href="#tile" x="20"/></g>
      </defs>
      ${SHEET}
      <use href="#tile" x="10" y="10" fill="#ff0000"/>
      <use xlink:href="#tile" transform="translate(30 10) scale(2)" fill="#00ff00"/>
      <use href="#sym" x="60" y="60" width="20" height="20" fill="#0000ff"/>
      <use href="#pair" y="80" fill="#333333"/>
      <use href="#missing"/>
      <use href="other.svg#thing"/>
    </svg>`)
    expect(art.elements.map((e) => [e.tag, e.fill, numbersOf(e)])).toEqual([
      ['rect', '#ffffff', { x: 0, y: 0, width: 120, height: 120 }],
      ['rect', '#ff0000', { x: 12, y: 12, width: 12, height: 12 }],
      ['rect', '#00ff00', { x: 36, y: 12, width: 24, height: 24 }],
      ['circle', '#0000ff', { cx: 84, cy: 84, r: 12 }],
      ['rect', '#333333', { x: 0, y: 96, width: 12, height: 12 }],
      ['rect', '#333333', { x: 24, y: 96, width: 12, height: 12 }],
    ])
    expect(problems).toContain('Parts kept in other files were left out.')
  })

  it('survives a picture that uses itself', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><g id="a"><use href="#a" x="1"/><rect width="50" height="50" fill="#123456"/></g></svg>`)
    expect(art.elements.length).toBeGreaterThan(0)
    expect(art.elements.length).toBeLessThanOrEqual(ART_LIMITS.elements)
  })

  it('stops reading a file that multiplies itself without end', async () => {
    // Each level uses the one before it ten times over: a hundred million rectangles, if anybody drew them all.
    let defs = '<rect id="l0" width="1" height="1" fill="#ff0000"/>'
    for (let i = 1; i <= 8; i++) defs += `<g id="l${i}">${`<use href="#l${i - 1}" x="${i}"/>`.repeat(10)}</g>`
    const started = Date.now()
    const out = await importSvgArtwork(`<svg ${SVG} viewBox="0 0 100 100"><defs>${defs}</defs><use href="#l8"/></svg>`)
    expect(Date.now() - started).toBeLessThan(5000)
    expect(out?.problems).toContain('The picture asks for too much work; only the first part of it was read.')
    expect(parseArtwork(out?.svg ?? '').problems).toEqual([])
  })
})

describe('hostile and broken files', () => {
  const hostile = `<?xml version="1.0"?>
    <svg ${SVG} viewBox="0 0 100 100" onload="alert(1)">
      <script>alert(2)</script>
      <script href="http://evil.example/x.js"/>
      <style>@import url(http://evil.example/x.css); rect { fill: url(javascript:alert(3)) } .a { fill: expression(alert(4)) }</style>
      <foreignObject width="100" height="100"><iframe xmlns="http://www.w3.org/1999/xhtml" src="javascript:alert(5)"></iframe></foreignObject>
      <a href="javascript:alert(6)"><rect class="a" width="60" height="60" onclick="alert(7)" data-role="body&quot; onload=&quot;alert(8)"/></a>
      <image href="http://evil.example/x.png" width="10" height="10"/>
      <circle cx="80" cy="80" r="10" fill="&quot;/&gt;&lt;script&gt;alert(9)&lt;/script&gt;" stroke="red&quot; onmouseover=&quot;alert(10)"/>
      <text x="5" y="50">hello</text>
    </svg>`

  it('carries nothing over but shapes, numbers and colours', async () => {
    const { art, svg, problems } = await imported(hostile)
    expect(svg).not.toMatch(/script|onload|onclick|onmouseover|javascript|foreignObject|iframe|evil|alert|import|expression|href/i)
    // Exactly the format: every attribute in the result is one the format knows.
    const names = new Set([...svg.matchAll(/\s([a-zA-Z:-]+)=/g)].map((m) => m[1]))
    const known = ['xmlns', 'viewBox', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'data-role', 'data-raise']
    expect([...names].filter((name) => !known.includes(name))).toEqual([])
    expect(art.elements.map((e) => e.tag)).toEqual(['rect', 'circle'])
    // Paint that is not a colour is drawn in black, or not at all for an outline.
    expect(art.elements.map((e) => [e.fill, e.stroke])).toEqual([
      ['#000000', null],
      ['#000000', null],
    ])
    expect(problems).toEqual(
      expect.arrayContaining(['Scripts and embedded web content were removed.', 'Text was left out. Convert it to outlines in a drawing tool to keep it.', 'Photos and other embedded images were left out.']),
    )
  })

  it('never touches the page', async () => {
    const before = document.documentElement.outerHTML
    await importSvgArtwork(hostile)
    expect(document.documentElement.outerHTML).toBe(before)
  })

  it('reads files that are not well-formed XML', async () => {
    // A prefix nobody declared, a bare ampersand, an unquoted attribute: drawing tools and hand edits do all three.
    const { art } = await imported(`<svg viewBox="0 0 100 100"><rect width=100 height="100" fill="red" inkscape:label="salt & pepper"/><br></svg>`)
    expect(art.elements.map((e) => [e.tag, e.fill])).toEqual([['rect', '#ff0000']])
  })

  it('finds the picture inside a web page', async () => {
    const { art } = await imported(`<!doctype html><html><body><p>Our logo</p><svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="blue"/></svg></body></html>`)
    expect(art.elements.map((e) => [e.tag, e.fill])).toEqual([['circle', '#0000ff']])
  })

  it('has nothing to give for files with nothing to draw', async () => {
    expect(await importSvgArtwork('')).toBeNull()
    expect(await importSvgArtwork('just some words')).toBeNull()
    expect(await importSvgArtwork(`<svg ${SVG} viewBox="0 0 10 10"></svg>`)).toBeNull()
    expect(await importSvgArtwork(`<svg ${SVG} viewBox="0 0 100 100"><text x="0" y="50">words only</text></svg>`)).toBeNull()
    expect(await importSvgArtwork(`<svg ${SVG} viewBox="0 0 100 100"><image href="data:image/png;base64,AAAA" width="100" height="100"/></svg>`)).toBeNull()
    expect(await importSvgArtwork(`<svg ${SVG} viewBox="0 0 100 100"><g><rect width="50" height="50" fill="none"/></g></svg>`)).toBeNull()
    expect(await importSvgArtwork(`<svg ${SVG} viewBox="0 0 100 100"><defs><rect id="r" width="50" height="50"/></defs></svg>`)).toBeNull()
  })
})

describe('making a shape of it', () => {
  it('marks the largest filled mass, and what is painted like it, as the body', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><g>
      <circle cx="20" cy="20" r="10" fill="#ff0000"/>
      <rect x="10" y="40" width="80" height="50" fill="#0000ff"/>
      <circle cx="80" cy="20" r="10" fill="#0000ff"/>
    </g></svg>`)
    expect(art.elements.map((e) => e.role)).toEqual(['detail', 'body', 'body'])
    expect(art.bodyFill).toBe('#0000ff')
  })

  it('stands parts on what they lie on, and leaves neighbours level', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><g>
      <rect width="100" height="100" fill="#eeeeee"/>
      <rect x="10" y="10" width="30" height="30" fill="#ff0000"/>
      <rect x="60" y="10" width="30" height="30" fill="#00ff00"/>
      <circle cx="25" cy="25" r="8" fill="#ffffff"/>
      <circle cx="25" cy="25" r="3" fill="#000000"/>
      <rect x="45" y="60" width="10" height="30" fill="#0000ff"/>
      <rect x="35" y="70" width="30" height="10" fill="#0000ff"/>
    </g></svg>`)
    // The two squares side by side share a level; the eye stands on its square, the pupil on the eye; the two
    // bars of the cross overlap although neither has a corner inside the other.
    expect(art.elements.map((e) => e.raise)).toEqual([0, 1, 1, 2, 3, 1, 2])
  })

  it('leaves the heights to the drawing order when the stack is deeper than the format can say', async () => {
    let rings = ''
    for (let i = 0; i < 9; i++) rings += `<circle cx="50" cy="50" r="${50 - i * 5}" fill="#${i}${i}${i}${i}${i}${i}"/>`
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><g>${rings}</g></svg>`)
    expect(art.elements).toHaveLength(9)
    expect(art.elements.every((e) => e.raise === null)).toBe(true)
  })

  it('puts line art on a plate, so there is a shape to stand up and to colour', async () => {
    const { art, problems } = await imported(
      `<svg ${SVG} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>`,
    )
    const [plate, ring, hands] = art.elements
    expect(numbersOf(plate)).toMatchObject({ x: 0, y: 0, width: 120, height: 120 })
    expect(plate.role).toBe('body')
    expect(plate.fill).toBe('#dfe5ee')
    expect(ring.fill).toBeNull()
    expect(ring.stroke).toBe('#000000')
    expect(hands.lineCap).toBe('round')
    // The drawing sits inside the plate with room to spare.
    const drawing = boundsOf(ring)
    expect(drawing.minX).toBeGreaterThan(10)
    expect(drawing.maxX).toBeLessThan(110)
    expect(problems).toContain('The picture is line art, so it was put on a plate that takes the shape colour.')
  })

  it('gives light line art a dark plate', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="2"><path d="M4 4 L20 20 M20 4 L4 20"/></g></svg>`)
    expect(art.elements[0].fill).toBe('#1d1f24')
  })

  it('needs no plate when the lines lie on something filled', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><g><circle cx="50" cy="50" r="50" fill="#ffd23f"/><path d="M30 60 Q50 80 70 60" fill="none" stroke="#000000" stroke-width="4"/></g></svg>`)
    expect(art.elements.map((e) => e.tag)).toEqual(['circle', 'path'])
    expect(art.elements[0].role).toBe('body')
  })

  it.each([
    ['a clip', `<svg ${SVG} viewBox="0 0 120 120"><defs><clipPath id="c"><circle cx="60" cy="60" r="56"/></clipPath></defs><g clip-path="url(#c)"><rect width="120" height="120" fill="#c62828"/>__LINES__</g></svg>`],
    ['the frame', `<svg ${SVG} viewBox="0 0 120 120"><g><rect width="120" height="120" fill="#c62828"/>__LINES__</g></svg>`],
  ])('needs no plate for wide lines that were cut by %s together with the fill they lie on', async (_what, text) => {
    // Every cut line ends on the very edge of the cut fill: it lies on the fill all the same.
    const lines = [20, 36, 52, 68, 84, 100].map((y) => `<path d="M-10 ${y} L130 ${y}" stroke="#ffffff" stroke-width="8" fill="none"/>`).join('')
    const { art, problems } = await imported(text.replace('__LINES__', lines))
    expect(art.elements.map((e) => e.fill)).toEqual(['#c62828', null, null, null, null, null, null])
    expect(art.elements[0].role).toBe('body')
    // And the picture is as wide as the fill: a line that ends square reaches no further than its end.
    expect([art.width, art.depth]).toEqual([120, 120])
    expect(problems).not.toContain('The picture is line art, so it was put on a plate that takes the shape colour.')
  })

  it('still puts lines on a plate when a clip leaves them nothing to lie on', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 120 120"><defs><clipPath id="c"><circle cx="60" cy="60" r="56"/></clipPath></defs>
      <g clip-path="url(#c)" fill="none" stroke="#000000" stroke-width="8"><path d="M-10 40 L130 40"/><path d="M-10 80 L130 80"/></g></svg>`)
    expect(art.elements[0].role).toBe('body')
    expect(art.elements[0].tag).toBe('rect')
    expect(art.elements).toHaveLength(3)
  })

  it('sizes a picture by its ink: a line that ends square stops at its end, one that ends round does not', async () => {
    const bar = (cap: string) =>
      `<svg ${SVG} viewBox="0 0 200 200"><g><rect x="50" y="90" width="100" height="20" fill="#ffd23f"/><path d="M50 100 L150 100" stroke="#000000" stroke-width="10" stroke-linecap="${cap}" fill="none"/></g></svg>`
    const square = await imported(bar('butt'))
    expect([square.art.width, square.art.depth]).toEqual([120, 24])
    const round = await imported(bar('round'))
    expect([round.art.width, round.art.depth]).toEqual([120, 21.82])
  })

  it('keeps the largest parts of a picture that has too many', async () => {
    let parts = ''
    for (let i = 0; i < 100; i++) parts += `<rect x="${(i % 10) * 10}" y="${Math.floor(i / 10) * 10}" width="${1 + (i % 7)}" height="${1 + (i % 5)}" fill="#ff0000"/>`
    const { art, problems } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><g>${parts}</g></svg>`)
    expect(art.elements).toHaveLength(ART_LIMITS.elements)
    expect(problems).toContain(`Only the ${ART_LIMITS.elements} largest parts were kept.`)
    // None of the specks made it.
    const areas = art.elements.map((e) => numbersOf(e).width * numbersOf(e).height)
    expect(Math.min(...areas)).toBeGreaterThan(1.44 * 6)
  })

  it('redraws an absurdly detailed outline with fewer points', async () => {
    let d = 'M 100 50'
    const steps = 4000
    for (let i = 1; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2
      const r = 40 + Math.sin(a * 40) * 4
      d += ` L ${(50 + Math.cos(a) * r + 10).toFixed(4)} ${(50 + Math.sin(a) * r).toFixed(4)}`
    }
    const { art, svg, problems } = await imported(`<svg ${SVG} viewBox="0 0 110 100"><g><path d="${d} Z" fill="#008080"/></g></svg>`)
    expect(art.elements).toHaveLength(1)
    expect(art.elements[0].geometry.d.length).toBeLessThanOrEqual(6000)
    expect(svg.length).toBeLessThan(8000)
    expect(problems).toContain('Very detailed outlines were simplified.')
    // Still the same star: it covers the same ground.
    const box = boundsOf(art.elements[0])
    expect(box.maxX - box.minX).toBeGreaterThan(110)
    expect(box.maxY - box.minY).toBeGreaterThan(110)
  })

  it('pads a hairline so there is something to take hold of', async () => {
    const { art } = await imported(`<svg ${SVG} viewBox="0 0 100 100"><g><rect x="0" y="50" width="100" height="1" fill="#ff0000"/></g></svg>`)
    expect(art.width).toBe(120)
    expect(art.depth).toBe(16)
  })
})

describe('adding the shape', () => {
  let layer = ''

  beforeEach(() => {
    const doc = createDocument('Test')
    doc.settings.snapToGrid = false
    useDoc.setState({ doc })
    layer = doc.layers[0].id
    useUI.setState({ activeLayerId: layer, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
  })

  const nodes = () => Object.values(useDoc.getState().doc.nodes)
  const toasts = () => useUI.getState().toasts.map((t) => t.message)

  it('names a shape after its file', () => {
    expect(shapeNameOf('my-robot_v2.svg')).toBe('My robot v2')
    expect(shapeNameOf('C:\\pictures\\Logo.SVG')).toBe('Logo')
    expect(shapeNameOf('')).toBe('')
  })

  it('says of a gradient that it became one colour, and that the shape is not the whole picture', async () => {
    const gradient = `<svg ${SVG} viewBox="0 0 100 100"><defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/></svg>`
    const outcome = await artworkShapeFromFile(new File([gradient], 'sky.svg'))
    expect(toasts()).toEqual(['Gradients and patterns became flat colours.'])
    expect(standingOffer()).toMatchObject({ shape: 'id' in outcome ? outcome.id : '' })
  })

  it('says nothing of a picture that is whole in its shape, and offers nothing', async () => {
    await artworkShapeFromFile(new File([`<svg ${SVG} viewBox="0 0 100 100"><rect width="100" height="100" fill="#2f9e44"/></svg>`], 'lawn.svg'))
    expect(toasts()).toEqual([])
    expect(standingOffer()).toBeNull()
  })

  it('withdraws the offer when its shape is no longer the one selected', async () => {
    await artworkShapeFromFile(new File([`<svg ${SVG} viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><text y="50">Acme</text></svg>`], 'acme.svg'))
    expect(standingOffer()).not.toBeNull()
    useUI.getState().select({ nodeIds: [] })
    expect(standingOffer()).toBeNull()
  })

  it('adds an artwork shape on the active layer, where it was asked to, and selects it', async () => {
    const id = await addArtworkFromFile(new File([robot], 'my-robot.svg', { type: 'image/svg+xml' }), { x: 130, z: -45 })
    expect(id).not.toBeNull()
    const [node] = nodes()
    expect(node).toMatchObject({ id, kind: 'art', layerId: layer, label: 'My robot', position: { x: 130, z: -45 }, size: { width: 96, depth: 96 } })
    expect(node.artSvg).toBe(serializeArtwork(parseArtwork(robot).artwork as Artwork))
    expect(useUI.getState().selection.nodeIds).toEqual([id])
    expect(toasts()).toEqual([])
  })

  it('adds no artwork shape to a drawing that holds as many shapes as its file may: nothing is handed back and nothing is selected', async () => {
    const full = shapesNamed(LIMITS.nodes, 'a')
    useDoc.setState({ doc: full })
    useUI.setState({ activeLayerId: full.layers[0].id })

    expect(await addArtworkFromFile(new File([robot], 'robot.svg', { type: 'image/svg+xml' }), { x: 130, z: -45 })).toBeNull()

    expect(nodes()).toHaveLength(LIMITS.nodes)
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })

  it('steps aside to free space when a shape is already where it was asked to land', async () => {
    const taken = useDoc.getState().addNode({ layerId: layer, kind: 'box', x: 130, z: -45, size: { width: 160, depth: 80, height: 40 } })
    const id = await addArtworkFromFile(new File([robot], 'robot.svg', { type: 'image/svg+xml' }), { x: 130, z: -45 })
    if (!id) throw new Error('the picture was not added')
    const { doc } = useDoc.getState()
    const [box, picture] = [shapeRoom(doc.nodes[taken]), shapeRoom(doc.nodes[id])]
    const apart = picture.minX >= box.maxX + 20 || picture.maxX <= box.minX - 20 || picture.minZ >= box.maxZ + 20 || picture.maxZ <= box.minZ - 20
    expect(apart).toBe(true)
    // The nearest free spot, not just any: the box is 80 deep and the picture 96, so it is a short step away.
    expect(Math.hypot(doc.nodes[id].position.x - 130, doc.nodes[id].position.z + 45)).toBeLessThan(160)
    // One step in the history for the picture, wherever it landed.
    useDoc.getState().undo()
    expect(Object.keys(useDoc.getState().doc.nodes)).toEqual([taken])
  })

  it('lets a second copy of a picture land beside the first instead of on top of it', async () => {
    const first = await addArtworkFromFile(new File([robot], 'robot.svg'), { x: 0, z: 0 })
    const second = await addArtworkFromFile(new File([robot], 'robot.svg'), { x: 0, z: 0 })
    if (!first || !second) throw new Error('the pictures were not added')
    const { doc } = useDoc.getState()
    expect(doc.nodes[first].position).toEqual({ x: 0, z: 0 })
    const [a, b] = [shapeRoom(doc.nodes[first]), shapeRoom(doc.nodes[second])]
    expect(b.minX >= a.maxX + 20 || b.maxX <= a.minX - 20 || b.minZ >= a.maxZ + 20 || b.maxZ <= a.minZ - 20).toBe(true)
  })

  it('may land inside a zone: a zone is there to hold shapes', async () => {
    useDoc.getState().addNode({ layerId: layer, kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400, height: 2 } })
    const id = await addArtworkFromFile(new File([robot], 'robot.svg'), { x: 20, z: 10 })
    if (!id) throw new Error('the picture was not added')
    expect(useDoc.getState().doc.nodes[id].position).toEqual({ x: 20, z: 10 })
  })

  it('lands where a shape that "show only" has put out of sight stands: what is not shown takes no room', async () => {
    const kept = useDoc.getState().addNode({ layerId: layer, kind: 'box', x: -400, z: 0 })
    useDoc.getState().addNode({ layerId: layer, kind: 'box', x: 130, z: -45, size: { width: 160, depth: 80, height: 40 } })
    useUI.setState({ shownNodeIds: [kept] })
    try {
      const id = await addArtworkFromFile(new File([robot], 'robot.svg'), { x: 130, z: -45 })
      if (!id) throw new Error('the picture was not added')
      expect(useDoc.getState().doc.nodes[id].position).toEqual({ x: 130, z: -45 })
    } finally {
      useUI.setState({ shownNodeIds: null })
    }
  })

  it('takes pasted SVG that has no file name', async () => {
    const pasted = new Blob([`<svg ${SVG} viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="tomato"/></svg>`], { type: 'image/svg+xml' })
    const id = await addArtworkFromFile(pasted)
    const [node] = nodes()
    expect(node).toMatchObject({ id, kind: 'art', label: '', size: { width: 120, depth: 120 } })
    expect(node.style.fill).toBe('#ff6347')
  })

  it('says what was lost on the way in', async () => {
    const id = await addArtworkFromFile(new File([`<svg ${SVG} viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><text y="50">Acme</text></svg>`], 'acme.svg'))
    expect(id).not.toBeNull()
    expect(toasts()).toEqual(["Words were drawn in the app's monospace font. For the exact lettering, convert them to outlines in a drawing tool."])
  })

  it('explains in plain words why a file could not be used', async () => {
    expect(await addArtworkFromFile(new File(['not a picture'], 'notes.svg'))).toBeNull()
    expect(await addArtworkFromFile(new File([`<svg ${SVG} viewBox="0 0 9 9"><text>hi</text></svg>`], 'words.svg'))).toBeNull()
    expect(nodes()).toEqual([])
    expect(toasts()[0]).toMatch(/^“notes.svg” is not an SVG picture\./)
    expect(toasts()[1]).toMatch(/^“words.svg” has no shapes to build from/)
    expect(useUI.getState().toasts.every((t) => t.tone === 'error')).toBe(true)
  })

  /** A file for each sentence that says why an SVG is not made a shape, and how that sentence goes on after the file's name. */
  const NOT_MADE: ReadonlyArray<[string, (name: string) => File, string]> = [
    ['is too big', (name) => new File([' '.repeat(5_000_001)], name), 'is too big to turn into a shape.'],
    ['cannot be read', (name) => Object.assign(new File([''], name), { text: () => Promise.reject(new Error('unreadable')) }), 'could not be read.'],
    ['is no SVG picture', (name) => new File(['not a picture'], name), 'is not an SVG picture.'],
    ['has nothing to build a shape from', (name) => new File([`<svg ${SVG} viewBox="0 0 9 9"><text>hi</text></svg>`], name), 'has no shapes to build from:'],
    ['is not well-formed XML', (name) => new File([`<svg ${SVG} viewBox="0 0 9 9"><g><rect width="9" height="9" fill="#f00"/></G></svg>`], name), 'was not read: it is not well-formed XML.'],
    [
      'has an element of more attributes than are read',
      (name) => new File([`<svg ${SVG} viewBox="0 0 9 9"><rect ${Array.from({ length: 257 }, (_, at) => `a${at}="1"`).join(' ')}/></svg>`], name),
      'cannot be turned into a shape: one of its elements has more than 256 attributes.',
    ],
    [
      'asks a parser for more than it is handed',
      (name) => new File([`<svg ${SVG} viewBox="0 0 9 9">${'<g>'.repeat(500)}<rect width="9" height="9" fill="#f00"/>${'</g>'.repeat(500)}</svg>`], name),
      'was not read: its elements stand more than 500 deep, one in the other.',
    ],
  ]

  it.each(NOT_MADE)('says a file that %s by its name cut, on one line and between quotation marks, where a stranger laid marks that turn the words and break the line in a name of the greatest length', async (_, file, then) => {
    const outcome = await artworkShapeFromFile(file(strangersName('.svg')))
    const said = `${STRANGERS_NAME_SAID} ${then}`
    const message = 'message' in outcome ? outcome.message : ''
    expect(message.slice(0, said.length)).toBe(said)
    expect(message).not.toMatch(TURNS_OR_BREAKS)
  })

  it('tells callers why instead, when they would rather decide for themselves', async () => {
    const outcome = await artworkShapeFromFile(new File([`<svg ${SVG} viewBox="0 0 9 9"><text>hi</text></svg>`], 'words.svg'))
    expect(outcome).toMatchObject({ failure: 'empty' })
    expect(toasts()).toEqual([])
  })

  it('does not add to a layer that would swallow the shape', async () => {
    useDoc.getState().updateLayer(layer, { locked: true })
    expect(await addArtworkFromFile(new File([robot], 'robot.svg'))).toBeNull()
    expect(nodes()).toEqual([])
    expect(toasts()[0]).toMatch(/is locked\. Unlock it/)
  })
})
