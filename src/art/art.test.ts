import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestAndLast, quickestOf, steadyMs } from '../testing/time'
import { convexHull, flattenElement, flattenPath, ringArea, toRegions } from './flatten'
import { lettersPath } from './lettersPath'
import type { TextSaid } from './lettersPath'
import { ART_LIMITS, parseArtwork, plainMarkup, readArtwork, serializeArtwork } from './parse'
import { artworkFromText, packArtIds, packArtwork } from './registry'
import { artFit, artFootprint, buildRelief } from './relief'
import { artGroup, artSvg } from './svg'

const ROBOT = readFileSync(fileURLToPath(new URL('./testing/robot.svg', import.meta.url)), 'utf8')

describe('flattening', () => {
  it('reads lines, relative moves and closing', () => {
    const [ring] = flattenPath('M10 10 h20 v20 h-20 z')
    expect(ring.closed).toBe(true)
    expect(ring.points).toEqual([
      { x: 10, y: 10 },
      { x: 30, y: 10 },
      { x: 30, y: 30 },
      { x: 10, y: 30 },
    ])
  })

  it('approximates curves and arcs closely and ends exactly where they end', () => {
    const [cubic] = flattenPath('M0 0 C0 50 100 50 100 0')
    expect(cubic.points[cubic.points.length - 1]).toEqual({ x: 100, y: 0 })
    expect(cubic.points.length).toBeGreaterThan(8)
    expect(Math.max(...cubic.points.map((p) => p.y))).toBeCloseTo(37.5, 0)

    // a full circle of radius 20 as two arcs
    const [circle] = flattenPath('M30 50 A20 20 0 1 0 70 50 A20 20 0 1 0 30 50 Z')
    expect(Math.abs(ringArea(circle.points))).toBeGreaterThan(Math.PI * 400 * 0.97)
    expect(Math.abs(ringArea(circle.points))).toBeLessThan(Math.PI * 400 * 1.001)
    for (const p of circle.points) expect(Math.hypot(p.x - 50, p.y - 50)).toBeCloseTo(20, 1)
  })

  it('handles smooth and quadratic segments, several subpaths, and garbage', () => {
    expect(flattenPath('M0 0 Q50 100 100 0 T200 0')[0].points.at(-1)).toEqual({ x: 200, y: 0 })
    expect(flattenPath('M0 0 C10 10 20 10 30 0 S50 -10 60 0')[0].points.at(-1)).toEqual({ x: 60, y: 0 })
    expect(flattenPath('M0 0 L10 0 L10 10 Z M20 20 L30 20 L30 30 Z')).toHaveLength(2)
    expect(flattenPath('')).toEqual([])
    expect(flattenPath('M 5')).toEqual([])
    expect(flattenPath('L10 10 nonsense')).toEqual([])
    for (const ring of flattenPath('M0 0 A0 0 0 0 0 10 10 L1e999 5')) {
      for (const p of ring.points) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
    }
  })

  it('turns basic elements into rings', () => {
    expect(flattenElement('rect', { x: '0', y: '0', width: '10', height: '5' })[0].points).toHaveLength(4)
    expect(flattenElement('rect', { x: '0', y: '0', width: '10', height: '10', rx: '3' })[0].points.length).toBeGreaterThan(8)
    const disc = Math.abs(ringArea(flattenElement('circle', { cx: '5', cy: '5', r: '5' })[0].points))
    expect(disc / (Math.PI * 25)).toBeGreaterThan(0.98)
    expect(disc / (Math.PI * 25)).toBeLessThanOrEqual(1)
    expect(flattenElement('polygon', { points: '0,0 10,0 5,8' })[0].closed).toBe(true)
    expect(flattenElement('polyline', { points: '0,0 10,0 5,8' })[0].closed).toBe(false)
    expect(flattenElement('line', { x1: '0', y1: '0', x2: '4', y2: '4' })[0].points).toHaveLength(2)
    expect(flattenElement('rect', { width: '0', height: '5' })).toEqual([])
    expect(flattenElement('nonsense', {})).toEqual([])
  })

  it('groups rings into regions with holes, and finds convex hulls', () => {
    const rings = flattenPath('M0 0 H100 V100 H0 Z M20 20 H40 V40 H20 Z M60 60 H80 V80 H60 Z M200 0 H220 V20 H200 Z')
    const regions = toRegions(rings)
    expect(regions).toHaveLength(2)
    expect(regions[0].holes).toHaveLength(2)
    expect(regions[1].holes).toHaveLength(0)
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 5, y: 5 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ])
    expect(hull).toHaveLength(4)
    expect(ringArea(hull)).toBeGreaterThan(0)
  })
})

describe('parsing artwork', () => {
  it('reads the format', () => {
    const { artwork, problems } = parseArtwork(ROBOT)
    expect(problems).toEqual([])
    expect(artwork).not.toBeNull()
    expect(artwork!.width).toBe(96)
    expect(artwork!.elements).toHaveLength(5)
    expect(artwork!.bodyFill).toBe('#2fc55e')
    expect(artwork!.elements[0].role).toBe('body')
    expect(artwork!.elements[3].fillRule).toBe('evenodd')
    // the line is a mark: stroked, never filled
    expect(artwork!.elements[4].fill).toBeNull()
    expect(artwork!.elements[4].stroke).toBe('#12331f')
  })

  it('round-trips through its canonical text', () => {
    const first = parseArtwork(ROBOT).artwork!
    const again = parseArtwork(serializeArtwork(first))
    expect(again.problems).toEqual([])
    expect(again.artwork).toEqual(first)
  })

  it('keeps only what the format allows, and says what it dropped', () => {
    const hostile = `<?xml version="1.0"?><svg viewBox="0 0 50 50" onload="alert(1)">
      <script>alert(1)</script>
      <style>rect{fill:red}</style>
      <g transform="translate(5 5)"><rect x="0" y="0" width="10" height="10" fill="#ff0000" onclick="x()" style="fill:url(#g)"/></g>
      <image href="https://example.com/x.png"/>
      <path d="M0 0 L10 10 javascript:alert(1)" fill="#00ff00"/>
      <circle cx="25" cy="25" r="5" fill="url(#grad)"/>
      <text>hello</text>
    </svg>`
    const { artwork, problems } = parseArtwork(hostile)
    expect(artwork).not.toBeNull()
    expect(artwork!.elements.map((e) => e.tag)).toEqual(['rect', 'circle'])
    expect(artwork!.elements[1].fill).toBe('#000000')
    const text = serializeArtwork(artwork!)
    for (const bad of ['script', 'onclick', 'onload', 'style', 'url(', 'javascript', 'image', 'transform', '<g', '<text']) {
      expect(text).not.toContain(bad)
    }
    expect(problems.join(' ')).toContain('<script>')
    expect(problems.join(' ')).toContain('"onclick"')
    expect(problems.length).toBeGreaterThan(4)
  })

  it('refuses things that are not artwork', () => {
    expect(parseArtwork('hello').artwork).toBeNull()
    expect(parseArtwork('<svg></svg>').artwork).toBeNull()
    expect(parseArtwork('<svg viewBox="0 0 10 10"></svg>').artwork).toBeNull()
    expect(parseArtwork('<svg viewBox="0 0 99999 10"><rect width="5" height="5"/></svg>').artwork).toBeNull()
    expect(parseArtwork(42 as unknown as string).artwork).toBeNull()
    // no viewBox but a size: accepted, with a note
    const sized = parseArtwork('<svg width="40" height="30"><rect width="5" height="5" fill="#123"/></svg>')
    expect(sized.artwork?.width).toBe(40)
    expect(sized.problems).toHaveLength(1)
  })

  it('gives artwork without a marked body one anyway', () => {
    const { artwork } = parseArtwork('<svg viewBox="0 0 20 20"><line x1="0" y1="0" x2="5" y2="5" stroke="#000"/><rect width="9" height="9" fill="#abcdef"/></svg>')
    expect(artwork!.elements[1].role).toBe('body')
    expect(artwork!.bodyFill).toBe('#abcdef')
  })
})

describe('relief and footprint', () => {
  const art = artworkFromText(ROBOT)!

  it('stacks filled elements as slabs of increasing height and lays marks on top', () => {
    const relief = buildRelief(art, { width: 96, depth: 96, height: 24 })
    expect(relief.layers).toHaveLength(4)
    const tops = relief.layers.map((l) => l.top)
    expect(tops[0]).toBe(24)
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeGreaterThan(tops[i - 1])
    expect(relief.height).toBe(tops[tops.length - 1])
    expect(relief.height).toBeLessThanOrEqual(24 * 1.9 + 1e-6)
    // the face plate has two eye holes
    expect(relief.layers[3].regions[0].holes).toHaveLength(2)
    // the mouth is a mark lying on the body
    expect(relief.marks).toHaveLength(1)
    expect(relief.marks[0].y).toBeGreaterThan(24)
    expect(relief.marks[0].y).toBeLessThan(25)
    // body recolours, accents do not
    const red = buildRelief(art, { width: 96, depth: 96, height: 24 }, '#ff0000')
    expect(red.layers[0].color).toBe('#ff0000')
    expect(red.layers[2].color).toBe('#ffd23f')
  })

  it('stands a line on the body it crosses even when both of its ends lie off the body', () => {
    // A disc with a line right across it: the two ends are on bare sheet, the middle runs over the disc.
    const crossed = artworkFromText(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
        '<circle cx="50" cy="50" r="30" fill="#2fc55e" data-role="body"/>' +
        '<line x1="4" y1="50" x2="96" y2="50" stroke="#12331f" stroke-width="4"/>' +
        '</svg>',
    )!
    const relief = buildRelief(crossed, { width: 100, depth: 100, height: 22 })
    expect(relief.marks).toHaveLength(1)
    expect(relief.marks[0].y).toBeGreaterThan(22)
  })

  it('scales with the shape and centres on its origin', () => {
    const relief = buildRelief(art, { width: 192, depth: 192, height: 10 })
    const xs = relief.layers.flatMap((l) => l.regions.flatMap((r) => r.outer.map((p) => p.x)))
    const zs = relief.layers.flatMap((l) => l.regions.flatMap((r) => r.outer.map((p) => p.z)))
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-96)
    expect(Math.max(...xs)).toBeLessThanOrEqual(96)
    expect(Math.min(...zs)).toBeGreaterThanOrEqual(-96)
    expect(Math.max(...zs)).toBeLessThanOrEqual(96)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(130)
  })

  it('is never stretched: in a shape of other proportions the picture fits and has room to spare', () => {
    // A 96 x 96 picture in a 192 x 48 shape is drawn 48 x 48, in the middle.
    expect(artFit(art, 192, 48)).toEqual({ scale: 0.5, width: 48, depth: 48 })
    const relief = buildRelief(art, { width: 192, depth: 48, height: 10 })
    const xs = relief.layers.flatMap((l) => l.regions.flatMap((r) => r.outer.map((p) => p.x)))
    const zs = relief.layers.flatMap((l) => l.regions.flatMap((r) => r.outer.map((p) => p.z)))
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-24)
    expect(Math.max(...xs)).toBeLessThanOrEqual(24)
    expect(Math.min(...zs)).toBeGreaterThanOrEqual(-24)
    expect(Math.max(...zs)).toBeLessThanOrEqual(24)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(30)
    const outline = artFootprint(art, 192, 48)
    expect(Math.max(...outline.map((p) => Math.abs(p.x)))).toBeLessThanOrEqual(24)
    // The same artwork and size give the same array again.
    expect(artFootprint(art, 192, 48)).toBe(outline)
  })

  it('gives a convex footprint inside the shape, clockwise on screen', () => {
    const outline = artFootprint(art, 96, 96)
    expect(outline.length).toBeGreaterThanOrEqual(4)
    let area = 0
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i]
      const b = outline[(i + 1) % outline.length]
      area += a.x * b.z - b.x * a.z
    }
    expect(area).toBeGreaterThan(0)
    for (const p of outline) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(48)
      expect(Math.abs(p.z)).toBeLessThanOrEqual(48)
    }
    // the antenna at the top is inside the footprint
    expect(Math.min(...outline.map((p) => p.z))).toBeLessThan(-40)
  })
})

describe('markup', () => {
  const art = artworkFromText(ROBOT)!

  it('writes a standalone svg and a placed group, recolouring the body', () => {
    const svg = artSvg(art, { fill: '#123456', size: 48 })
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 96 96">')).toBe(true)
    expect(svg).toContain('fill="#123456"')
    expect(svg).toContain('fill="#ffd23f"')
    // Fitted, not stretched: 48 x 48 in the middle of the 48 x 96 shape.
    const g = artGroup(art, { cx: 200, cy: 100, width: 48, depth: 96, rotation: 30 })
    expect(g).toContain('rotate(30 200 100) translate(176 76) scale(0.5)')
  })
})

describe('the artwork parser, asked directly with text from anywhere', () => {
  const head = '<svg viewBox="0 0 20 20">'
  const rect = '<rect width="5" height="5" fill="#f00"/>'

  it('takes no time over text made to keep it busy: a dropped file, pasted text and the API get the same protection as a document', () => {
    // Each of these, at this size, used to hold the parser for between three seconds and three quarters of a
    // minute. The bound is generous only so that a busy machine does not fail the test.
    const n = ART_LIMITS.text - 100
    const traps: Record<string, string> = {
      'comments never closed': '<!--'.repeat(n / 4),
      'processing instructions never closed': '<?'.repeat(n / 2),
      'document types never closed': '<!DOCTYPE'.repeat(n / 9),
      'roots never closed': '<svg'.repeat(n / 4),
      'a long name in the root': `<svg viewBox="0 0 20 20" ${'a'.repeat(n)}>`,
      'a long name in an element': `${head}<rect ${'a'.repeat(n)}/></svg>`,
      'a tag name full of word boundaries, never closed': `${head}<a${'-a'.repeat(n / 2)}`,
      'many tags never closed': `${head}${'<a-b-c-d-e-f '.repeat(n / 13)}`,
      'names and equals signs without values': `${head}<rect ${'a= '.repeat(n / 3)}/></svg>`,
      'quotes never closed': `${head}<rect ${'a="'.repeat(n / 6)}${"b='".repeat(n / 6)}/></svg>`,
      'a name before a long run of spaces': `${head}<rect a${' '.repeat(n)}/></svg>`,
      'deep nesting': `${head}${'<g>'.repeat(n / 7)}${rect}${'</g>'.repeat(n / 7)}</svg>`,
      'a great many refused elements': `${head}${'<x-y z="1"/>'.repeat(n / 12)}</svg>`,
    }
    for (const [name, text] of Object.entries(traps)) {
      expect(text.length, name).toBeLessThanOrEqual(ART_LIMITS.text)
      const started = performance.now()
      const parsed = parseArtwork(text)
      // By the clock: each text is made to keep a pattern busy inside the engine of the language, where a test cannot count.
      expect(performance.now() - started, name).toBeLessThan(1500)
      // And through the door the scene and `createNode` use.
      const again = performance.now()
      artworkFromText(`${text} `)
      expect(performance.now() - again, name).toBeLessThan(1500)
      if (parsed.artwork) expect(serializeArtwork(parsed.artwork).length, name).toBeLessThan(2000)
    }
    expect(parseArtwork(traps['deep nesting']).artwork?.elements).toHaveLength(1)
  })

  // The same promise for the letters of a text (./lettersPath.ts), held of how the time GROWS: sixteen times the
  // text costs sixteen times the time by its length and 256 times by its square, and the bound stands four times
  // away from each. What is looked at of a text is counted in ./lettersPath.test.ts, which holds no clock.
  itByTheClock.each<[string, (length: number) => TextSaid]>([
    ['white space in the place of words', (length) => ({ attrs: {}, inside: ' '.repeat(length) })],
    ['line breaks between two words', (length) => ({ attrs: { y: '100' }, inside: `two${'\n'.repeat(length)}words` })],
    ['white space around a number', (length) => ({ attrs: { x: `${' '.repeat(length)}1`, y: '100' }, inside: 'word' })],
  ])('lays the letters of a text in time that grows with the length of %s, not with its square', (_what, write) => {
    const frame = { width: 400, depth: 200 }
    const rounds = (text: TextSaid) => (): void => {
      for (let round = 0; round < 64; round++) lettersPath(text, frame)
    }
    const [few, many] = [write(16_384), write(16 * 16_384)]
    expect(many.inside.length + (many.attrs.x ?? '').length).toBeLessThan(ART_LIMITS.text)
    const least = quickestOf(60, rounds(few), steadyMs)
    const { ms } = quickestAndLast(5, rounds(many), steadyMs)
    expect(ms / least).toBeLessThan(64)
  })

  it('refuses text longer than the one limit, which is also what a document keeps', () => {
    expect(ART_LIMITS.text).toBe(300_000)
    const padding = (length: number) => `${head}${rect}<!--${'x'.repeat(length - head.length - rect.length - 13)}--></svg>`
    expect(padding(ART_LIMITS.text)).toHaveLength(ART_LIMITS.text)
    expect(parseArtwork(padding(ART_LIMITS.text)).artwork).not.toBeNull()
    expect(parseArtwork(padding(ART_LIMITS.text + 1))).toEqual({ artwork: null, problems: ['The artwork is not text of a sensible size.'] })
    expect(parseArtwork(42 as unknown as string).artwork).toBeNull()
  })

  it('finds what the reading by regular expressions finds', () => {
    const texts = [
      ROBOT,
      `<?xml version="1.0"?><!DOCTYPE svg><!-- by hand -->${ROBOT}`,
      '<SVG VIEWBOX="0 0 20 20"><RECT WIDTH="5" HEIGHT="5" FILL="#F00"/></SVG>',
      '<svg viewBox="0 0 20 20" <rect width="5" height="5" fill="#f00"/><circle r="3" fill="#00f"/></svg>',
      '<svg viewBox="0 0 20 20"><re<!-- -->ct width="5" height="5"/><g><circle r="2"/></g><script>x</script></svg>',
      '<svg viewBox="0 0 20 20"><rect width=5 height="5" fill=#f00 x="1"y="2"z/><rect- width="5"/></svg>',
      'no markup at all',
      '<svg>',
    ]
    for (const text of texts) expect(parseArtwork(text), text).toEqual(readArtwork(text))
    expect(plainMarkup('<svg viewBox="0 0 9 9" junk><!-- c --><g id="a"><rect  width="5"   height = "5" onclick/></g>tail')).toBe(
      '<svg viewBox="0 0 9 9"><g id="a"><rect width="5" height = "5">',
    )
  })

  it('writes one plain space wherever geometry had whitespace, and no character that XML forbids', () => {
    const odd = '\f\v\r\u00a0\u2028\u2029\ufeff\u3000'
    const text = `${head}<path d="M0${odd}0\n\t L5 5${odd}${odd}9,1\r\nZ" fill="#f00"/><polygon points=" 1,1\n 4,1 \t 4,4 " fill="#00f"/></svg>`
    const { artwork, problems } = parseArtwork(text)
    expect(problems).toEqual([])
    expect(artwork!.elements.map((e) => e.geometry)).toEqual([{ d: 'M0 0 L5 5 9,1 Z' }, { points: '1,1 4,1 4,4' }])
    const written = serializeArtwork(artwork!)
    // Plain printable ASCII and line feeds: nothing an XML parser, a PPTX or a PDF writer could choke on.
    expect(written).toMatch(/^[\n\x20-\x7e]*$/)
    expect(written).not.toMatch(/[\t\r]/)
  })

  it('reads numbers the way it writes them, so what it writes reads back as itself in one pass', () => {
    const text =
      '<svg viewBox="0 0 96.00049 63.9996" data-height="17.99999">' +
      '<rect width="5" height="5" fill="#F00" opacity="0.99961" stroke="#000" stroke-width="2.00049"/>' +
      '<circle r="3" fill="#00f" opacity="0.12345"/><ellipse rx="3" ry="2" fill="#0f0" opacity="0.9994"/></svg>'
    const { artwork } = parseArtwork(text)
    expect(artwork).toMatchObject({ width: 96, depth: 64, height: 18 })
    expect(artwork!.elements.map((e) => [e.opacity, e.strokeWidth])).toEqual([[1, 2], [0.123, 0], [0.999, 0]])
    const written = serializeArtwork(artwork!)
    expect(written).not.toContain('opacity="1"')
    expect(serializeArtwork(parseArtwork(written).artwork!)).toBe(written)
    expect(parseArtwork(written)).toEqual({ artwork, problems: [] })

    // An artwork built in code is written the same way, whatever precision its numbers have.
    const built = { ...artwork!, elements: artwork!.elements.map((e) => ({ ...e, opacity: 0.99996, strokeWidth: e.stroke ? 1.23456 : 0 })) }
    const once = serializeArtwork(built)
    expect(once).not.toContain('opacity')
    expect(once).toContain('stroke-width="1.235"')
    expect(serializeArtwork(parseArtwork(once).artwork!)).toBe(once)
  })

  it('holds a size to the limits as it is written, not as it was typed', () => {
    expect(parseArtwork('<svg viewBox="0 0 7.9996 8"><rect width="5" height="5"/></svg>').artwork).toMatchObject({ width: 8, depth: 8 })
    expect(parseArtwork('<svg viewBox="0 0 7.99 8"><rect width="5" height="5"/></svg>').artwork).toBeNull()
    expect(parseArtwork('<svg viewBox="0 0 2000.0004 2000"><rect width="5" height="5"/></svg>').artwork).toMatchObject({ width: 2000 })
  })

  it('every built-in theme artwork is already written the canonical way where it matters: reading and writing settle at once', () => {
    for (const id of packArtIds()) {
      const art = packArtwork(id)!
      const written = serializeArtwork(art)
      expect(serializeArtwork(parseArtwork(written).artwork!), id).toBe(written)
    }
    expect(packArtIds().length).toBeGreaterThan(100)
  })
})
