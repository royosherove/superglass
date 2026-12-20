import { describe, expect, it } from 'vitest'
import { contrast, INK_DARK, INK_LIGHT, isDark, mix } from '../model/colors'
import { BACKGROUNDS, createNode } from '../model/defaults'
import type { NodeItem, NodeStyle } from '../model/types'
import { flattenElement } from './flatten'
import { markOf } from './mark'
import { paintedArtwork, paintOf } from './painted'
import { parseArtwork, serializeArtwork } from './parse'
import type { ArtElement, Artwork } from './parse'
import { artworkFor, artworkFromText, CLASSIC_THEME, packArtIds, shapeThemes } from './registry'
import { tileLine } from './tile'

const ORANGE = '#ed7100'
const WHITE = '#ffffff'
const INK = '#1d1f24'
/** The contrast from which a sign is told from what it stands on: the painter's figure, said here a second time on purpose. */
const READS_FROM = 2
/** A background and a mark's colour: the owner's pair, its reverse, and the two in which a sign could be lost on any plate. */
const PAIRS: readonly [string, string][] = [
  [ORANGE, WHITE],
  [WHITE, INK],
  [WHITE, WHITE],
  [INK, INK],
]

/** Whether a sign in `colour` reads on a part as it is painted on `background`: a see-through part shows the background through it. */
function readsOn(colour: string, part: ArtElement, background: string): boolean {
  return contrast(colour, mix(background, part.fill ?? background, part.opacity)) >= READS_FROM
}

function shape(concept: string, style: Partial<NodeStyle> = {}, theme = 'tiles'): NodeItem {
  return createNode({ concept, theme, layerId: 'l', style })
}

/** Every picture a pack draws, as the shape that names it. */
const PICTURES: NodeItem[] = packArtIds().map((art) => createNode({ art, layerId: 'l' }))
const WITH_A_MARK = PICTURES.filter((node) => markOf(node, artworkFor(node)) !== null)
const TILES_WITH_A_MARK = WITH_A_MARK.filter((node) => node.art?.startsWith('tiles/'))
/** The three themes whose sign is drawn in one fixed ink. */
const SIGNED = ['notation', 'slate', 'schematic']

/** Whether the box of one element's points holds the box of another's, by the file's geometry alone. */
function holds(outer: ArtElement, inner: ArtElement): boolean {
  const box = (element: ArtElement) => {
    const points = flattenElement(element.tag, element.geometry).flatMap((ring) => ring.points)
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
  }
  const [o, i] = [box(outer), box(inner)]
  return o.left <= i.left && o.top <= i.top && o.right >= i.right && o.bottom >= i.bottom
}

/**
 * Where in a picture the thing stands that the element at `at` is drawn on, or -1: the last filled element,
 * none of the mark's, that the FILE draws before it and whose box holds its box. Asked of the file's order
 * and boxes and never of `markOf`'s plates, so that a plate named wrongly shows as a mark nobody can see.
 */
function drawnOn(source: Artwork, at: number, mark: readonly ArtElement[]): number {
  return source.elements.findLastIndex((under, k) => k < at && under.fill !== null && !mark.includes(under) && holds(under, source.elements[at]))
}

describe('a shape with no mark colour', () => {
  it('is painted with the very artwork it has, for every picture of every pack, whatever its fill', () => {
    expect(PICTURES.length).toBeGreaterThan(1300)
    for (const node of PICTURES) {
      expect(paintedArtwork(node), node.art).toBe(artworkFor(node))
      expect(paintedArtwork({ ...node, style: { ...node.style, fill: ORANGE } }), node.art).toBe(artworkFor(node))
    }
  })

  it('is as never set once "As drawn" has written undefined', () => {
    const model = shape('model', { fill: ORANGE, markColor: undefined })
    expect(paintedArtwork(model)).toBe(artworkFor(model))
    expect(paintOf(artworkFor(model) as Artwork)).toBeUndefined()
  })

  it('a shape that is no picture has none', () => {
    expect(paintedArtwork(shape('model', { markColor: WHITE }, CLASSIC_THEME))).toBeNull()
  })
})

describe('a picture with a mark colour', () => {
  it('"Model": the tile in the fill, its line the shade the tile\'s rule gives, the star in the mark\'s colour', () => {
    const model = shape('model', { fill: ORANGE, markColor: WHITE })
    const source = artworkFor(model) as Artwork
    const painted = paintedArtwork(model) as Artwork
    expect(painted).not.toBe(source)
    expect(painted.bodyFill).toBe(ORANGE)
    expect(painted.elements.map((e) => [e.role, e.fill, e.stroke])).toEqual([
      ['body', ORANGE, tileLine(ORANGE)],
      ['detail', null, WHITE],
    ])
    expect(tileLine(ORANGE)).toBe('#8b4a14')
  })

  it('"AI agent" in orange and white: the eyes are white; the cream face, on which white would be lost, is a quiet shade of the orange', () => {
    const painted = paintedArtwork(shape('agent', { fill: ORANGE, markColor: WHITE })) as Artwork
    expect(painted.elements.map((e) => [e.role, e.fill, e.stroke])).toEqual([
      ['body', ORANGE, tileLine(ORANGE)],
      ['accent', '#82450f', null],
      ['detail', null, WHITE],
    ])
  })

  it('"AI agent" in white and ink: the eyes are in the ink, on the face as the file draws it', () => {
    const agent = shape('agent', { fill: WHITE, markColor: INK })
    const painted = paintedArtwork(agent) as Artwork
    expect(painted.elements[1]).toBe((artworkFor(agent) as Artwork).elements[1])
    expect(painted.elements[2].stroke).toBe(INK)
  })

  it('"Ephemeral agent" in orange and white: the hourglass is white on the dark plate as the file draws it; the lines of its see-through body and of the plate, drawn apart from them, are the shade of the orange', () => {
    const painted = paintedArtwork(shape('ephemeral-agent', { fill: ORANGE, markColor: WHITE })) as Artwork
    expect(painted.elements.map((e) => [e.role, e.fill, e.stroke, e.opacity])).toEqual([
      ['body', ORANGE, null, 0.85],
      ['detail', null, tileLine(ORANGE), 1],
      ['accent', '#0d1626', null, 0.8],
      ['detail', null, tileLine(ORANGE), 1],
      ['detail', null, WHITE, 1],
    ])
  })

  it('"Ephemeral agent" in white and ink: the hourglass is in the ink; the dark plate, on which it would be lost, is a quiet shade of the white, no longer see-through', () => {
    const painted = paintedArtwork(shape('ephemeral-agent', { fill: WHITE, markColor: INK })) as Artwork
    expect([painted.elements[2].fill, painted.elements[2].opacity, painted.elements[4].stroke]).toEqual(['#fafbfd', 1, INK])
  })

  it('"Claude Code": the sign on its screen is in the mark\'s colour, the keys under it in the line of the fill, the navy screen as the file draws it', () => {
    const code = shape('claude-code', { fill: ORANGE, markColor: WHITE })
    const painted = paintedArtwork(code) as Artwork
    expect(painted.elements[1]).toBe((artworkFor(code) as Artwork).elements[1])
    expect([painted.elements[0], ...painted.elements.slice(2)].map((e) => [e.role, e.fill, e.stroke])).toEqual([
      ['body', ORANGE, tileLine(ORANGE)],
      ['detail', null, tileLine(ORANGE)],
      ['mark', null, WHITE],
    ])
  })

  it.each(['chatgpt-desktop', 'vscode-copilot'])('"%s": the sign in its window is in the mark\'s colour, the line and the three dots at the window\'s head in the line of the fill', (name) => {
    const painted = paintedArtwork(shape(name, { fill: ORANGE, markColor: WHITE })) as Artwork
    expect(painted.elements.map((e) => [e.role, e.fill, e.stroke])).toEqual([
      ['body', ORANGE, tileLine(ORANGE)],
      ['detail', null, tileLine(ORANGE)],
      ['detail', null, tileLine(ORANGE)],
      ['mark', null, WHITE],
    ])
  })

  it('the 36 "Icon tiles" whose sign stands on a plate, in four pairs: the plate is the file\'s own wherever the sign reads on it; where it would be lost, an opaque shade it reads on, with a line of that shade', () => {
    const withPlate = TILES_WITH_A_MARK.filter((node) => (markOf(node, artworkFor(node))?.plates.length ?? 0) > 0)
    expect(withPlate).toHaveLength(36)
    for (const [background, colour] of PAIRS) {
      const turned = new Set<NodeItem>()
      for (const node of withPlate) {
        const source = artworkFor(node) as Artwork
        const painted = paintedArtwork({ ...node, style: { ...node.style, fill: background, markColor: colour } }) as Artwork
        for (const plate of markOf(node, source)?.plates ?? []) {
          const after = painted.elements[source.elements.indexOf(plate)]
          if (readsOn(colour, plate, background)) expect(after, node.art).toBe(plate)
          else {
            turned.add(node)
            expect([after.opacity, readsOn(colour, after, background), after.stroke], node.art).toEqual([1, true, plate.stroke && tileLine(String(after.fill))])
          }
        }
      }
      // A light sign would be lost on the 15 light plates (a face, a card), a dark one on the 20 dark ones (a screen).
      expect(turned.size, `${background} with ${colour}`).toBe(isDark(colour) ? 20 : 15)
    }
  })

  it('"Developer": the head, an accent that is no plate, keeps the file\'s colours', () => {
    const developer = shape('developer', { fill: ORANGE, markColor: WHITE })
    const source = artworkFor(developer) as Artwork
    const painted = paintedArtwork(developer) as Artwork
    expect(painted.elements[1]).toBe(source.elements[1])
    expect(painted.elements[2].stroke).toBe(WHITE)
  })

  it.each(['embedding-model', 'inference-endpoint', 'llm-gateway', 'llm-inference', 'openrouter'])(
    '"%s", a chip: the mark on its body in the mark\'s colour, the pins under the body as the file has them',
    (concept) => {
      const chip = shape(concept, { fill: ORANGE, markColor: WHITE })
      const source = artworkFor(chip) as Artwork
      const painted = paintedArtwork(chip) as Artwork
      expect(painted.elements[0]).toBe(source.elements[0])
      expect(painted.elements.map((e) => [e.role, e.fill, e.stroke]).slice(1)).toEqual([
        ['body', ORANGE, tileLine(ORANGE)],
        ...source.elements.slice(2).map(() => ['detail', null, WHITE]),
      ])
    },
  )

  it.each(PAIRS)('every picture with a mark, on %s with %s: each element of the mark is in the mark\'s colour, and what it is drawn on is the background or a plate it reads on', (background, colour) => {
    expect(TILES_WITH_A_MARK.length).toBeGreaterThan(180)
    expect(WITH_A_MARK.length).toBeGreaterThan(750)
    for (const node of WITH_A_MARK) {
      const source = artworkFor(node) as Artwork
      const mark = markOf(node, source)?.elements ?? []
      const painted = paintedArtwork({ ...node, style: { ...node.style, fill: background, markColor: colour } }) as Artwork
      for (const element of mark) {
        const at = source.elements.indexOf(element)
        const ground = drawnOn(source, at, mark)
        expect(ground, `${node.art} #${at} is drawn on something`).toBeGreaterThanOrEqual(0)
        const { fill, stroke } = painted.elements[at]
        expect([...new Set([fill, stroke].filter((c) => c !== null))], `${node.art} #${at}`).toEqual([colour])
        const under = painted.elements[ground]
        expect(under.fill === background || readsOn(colour, under, background), `${node.art} #${at} on #${ground}`).toBe(true)
      }
    }
  })

  it('every "Icon tile" with a mark: a line of the tile drawn apart is a shade of the fill; what else is neither the body, the mark nor a thing the mark is drawn on is as the file has it', () => {
    for (const node of TILES_WITH_A_MARK) {
      const source = artworkFor(node) as Artwork
      const mark = markOf(node, source)?.elements ?? []
      const painted = paintedArtwork({ ...node, style: { ...node.style, fill: ORANGE, markColor: WHITE } }) as Artwork
      const grounds = new Set(mark.map((element) => drawnOn(source, source.elements.indexOf(element), mark)))
      source.elements.forEach((element, at) => {
        if (element.role === 'body') expect(painted.elements[at].fill ?? ORANGE, node.art).toBe(ORANGE)
        else if (element.role === 'detail' && !mark.includes(element)) expect(painted.elements[at], `${node.art} #${at}`).toEqual({ ...element, stroke: tileLine(ORANGE) })
        else if (!mark.includes(element) && !grounds.has(at)) expect(painted.elements[at], `${node.art} #${at}`).toBe(element)
      })
    }
  })

  it.each(SIGNED)('"%s": the whole tile is the background: every fill but the sign\'s is the fill, every line but the sign\'s its shade, the sign the mark\'s colour', (theme) => {
    const signed = WITH_A_MARK.filter((node) => node.art?.startsWith(`${theme}/`))
    expect(signed.length).toBeGreaterThan(185)
    for (const node of signed) {
      const source = artworkFor(node) as Artwork
      const sign = markOf(node, source)?.elements ?? []
      const painted = paintedArtwork({ ...node, style: { ...node.style, fill: ORANGE, markColor: WHITE } }) as Artwork
      source.elements.forEach((element, at) => {
        const [fill, line] = sign.includes(element) ? [WHITE, WHITE] : [ORANGE, tileLine(ORANGE)]
        expect([painted.elements[at].fill, painted.elements[at].stroke], `${node.art} #${at}`).toEqual([element.fill && fill, element.stroke && line])
      })
    }
  })

  it('"Notation"\'s Agent, Conversation and Person, which have no sign: with a mark colour the rim and the face plate are one orange tile', () => {
    for (const concept of ['agent', 'conversation', 'person']) {
      const node = shape(concept, { fill: ORANGE, markColor: WHITE }, 'notation')
      const source = artworkFor(node) as Artwork
      expect(markOf(node, source)?.elements, concept).toEqual([])
      const painted = paintedArtwork(node) as Artwork
      expect(painted, concept).not.toBe(source)
      expect(painted.elements.map((element) => [element.fill, element.stroke]), concept).toEqual(source.elements.map((element) => [element.fill && ORANGE, element.stroke && tileLine(ORANGE)]))
    }
  })

  it('an Agent and a Database in each of the three, with no mark colour: the rim, the band and the plate as the theme wrote them', () => {
    for (const theme of SIGNED) {
      for (const concept of ['agent', 'database']) {
        const node = shape(concept, { fill: ORANGE }, theme)
        expect(node.art, theme).toBe(`${theme}/${concept}`)
        expect(paintedArtwork(node), node.art).toBe(artworkFor(node))
      }
    }
  })

  it('changes no geometry, order, raise, size or place of the name', () => {
    for (const node of WITH_A_MARK) {
      const source = artworkFor(node) as Artwork
      const painted = paintedArtwork({ ...node, style: { ...node.style, fill: ORANGE, markColor: WHITE } }) as Artwork
      const still = (art: Artwork) => ({ ...art, bodyFill: null, elements: art.elements.map((e) => ({ ...e, fill: e.fill !== null, stroke: e.stroke !== null })) })
      expect(still(painted), node.art).toEqual(still(source))
    }
  })

  it('written out and read again it is itself, a fill in capital letters too', () => {
    const painted = paintedArtwork(shape('agent', { fill: '#ED7100', markColor: '#FFF' })) as Artwork
    expect(parseArtwork(serializeArtwork(painted)).artwork).toEqual(painted)
    expect(painted.bodyFill).toBe(ORANGE)
  })

  it("a maker's official picture: the square takes the fill and the sign the mark's colour, in every picture theme; nothing else of it moves", () => {
    for (const theme of shapeThemes().filter((t) => t.id !== CLASSIC_THEME)) {
      const lambda = shape('aws-lambda', { fill: '#2563eb', markColor: '#dc2626' }, theme.id)
      expect(lambda.kind, theme.id).toBe('art')
      const source = artworkFor(lambda) as Artwork
      const painted = paintedArtwork(lambda) as Artwork
      expect(source.elements.map((e) => e.fill), theme.id).toEqual(['#ed7100', ...source.elements.slice(1).map(() => WHITE)])
      expect(painted.elements.map((e) => e.fill), theme.id).toEqual(['#2563eb', ...source.elements.slice(1).map(() => '#dc2626')])
      expect(painted.elements.map((e) => e.stroke), theme.id).toEqual(source.elements.map(() => null))
      const unpainted = (art: Artwork) => ({ ...art, bodyFill: '', elements: art.elements.map((e) => ({ ...e, fill: '' })) })
      expect(unpainted(painted), theme.id).toEqual(unpainted(source))
    }
  })

  it("a maker's official picture with no mark colour is its maker's very artwork, whatever fill it was saved with", () => {
    for (const fill of ['#ff9900', '#2563eb', '#000000']) {
      const bedrock = shape('bedrock', { fill })
      expect(paintedArtwork(bedrock), fill).toBe(artworkFor(bedrock))
      expect(artworkFor(bedrock)?.elements.map((e) => e.fill), fill).toEqual(['#01a88d', WHITE])
    }
  })

  it('"automatic" on AWS\'s own orange is the light ink, as a box\'s name on that orange is', () => {
    const lambda = shape('aws-lambda', { markColor: 'auto' })
    expect(lambda.style.fill).toBe(ORANGE)
    expect((paintedArtwork(lambda) as Artwork).elements.map((e) => e.fill)).toEqual([ORANGE, '#f5f7fb'])
  })

  it('"Pictograms", "Silhouettes" and "Factory floor" take no mark colour', () => {
    const unsigned = PICTURES.filter((picture) => ['pictograms', 'silhouettes', 'factory-floor'].some((theme) => picture.art?.startsWith(`${theme}/`)))
    expect(unsigned.length).toBeGreaterThan(550)
    for (const node of unsigned) {
      expect(paintedArtwork({ ...node, style: { ...node.style, fill: ORANGE, markColor: WHITE } }), node.art).toBe(artworkFor(node))
    }
  })
})

describe('the store of repainted artworks', () => {
  it('gives the same object for the same colours, and says what it was made from', () => {
    const model = shape('model', { fill: ORANGE, markColor: WHITE })
    const painted = paintedArtwork(model) as Artwork
    expect(paintedArtwork({ ...model, style: { ...model.style, fill: '#ED7100', markColor: '#fff' } })).toBe(painted)
    expect(paintOf(painted)).toEqual({ source: artworkFor(model), key: `${ORANGE}|${WHITE}` })
    expect(paintOf(painted)?.source).toBe(artworkFor(model))
  })

  it('"automatic" and the colour it resolves to are one artwork', () => {
    const auto = paintedArtwork(shape('model', { fill: '#0b1f4d', markColor: 'auto' })) as Artwork
    expect(paintOf(auto)?.key).toBe('#0b1f4d|#f5f7fb')
    expect(paintedArtwork(shape('model', { fill: '#0b1f4d', markColor: '#f5f7fb' }))).toBe(auto)
  })

  it('keeps sixty-four for one picture; one that went is made again as an equal object', () => {
    const fills = Array.from({ length: 65 }, (_, i) => `#10${i.toString(16).padStart(2, '0')}30`)
    const paint = (fill: string) => paintedArtwork(shape('database', { fill, markColor: WHITE })) as Artwork
    const first = paint(fills[0])
    const second = paint(fills[1])
    for (const fill of fills.slice(2, 64)) paint(fill)
    // Sixty-four are kept: the first is still the same object, and asking made it the most recently used.
    expect(paint(fills[0])).toBe(first)
    paint(fills[64])
    const again = paint(fills[1])
    expect(again).not.toBe(second)
    expect(again).toEqual(second)
    expect(paintOf(again)).toEqual(paintOf(second))
  })
})

describe('a line that lies on the canvas', () => {
  const MARKED =
    '<svg viewBox="0 0 100 80"><rect x="10" y="10" width="80" height="60" fill="#b0e9c2" stroke="#16181d" stroke-width="2" data-role="body" data-line="canvas"/>' +
    '<line x1="30" y1="40" x2="70" y2="40" stroke="#16181d" stroke-width="2"/></svg>'
  const own = (artSvg: string): NodeItem => createNode({ kind: 'art', artSvg, layerId: 'l' })
  const lines = (art: Artwork | null): Array<string | null> => art!.elements.map((e) => e.stroke)

  it('is drawn in the light ink on a dark canvas, and a line on the fill stays as the file draws it', () => {
    for (const { color } of BACKGROUNDS.filter((b) => isDark(b.color))) expect(lines(paintedArtwork(own(MARKED), color)), color).toEqual([INK_LIGHT, INK_DARK])
  })

  it('is the file\'s own on a light canvas and where no canvas is said: the very picture', () => {
    const node = own(MARKED)
    for (const { color } of BACKGROUNDS.filter((b) => !isDark(b.color))) expect(paintedArtwork(node, color), color).toBe(artworkFor(node))
    expect(paintedArtwork(node)).toBe(artworkFor(node))
  })

  it('gives the same picture for the same canvas, so nothing is built twice', () => {
    const node = own(MARKED)
    expect(paintedArtwork(node, '#0f2440')).toBe(paintedArtwork(node, '#0f2440'))
  })

  it('changes no picture that marks no line: every picture of every set but the one by hand is the same object on every canvas', () => {
    const others = PICTURES.filter((node) => !node.art!.startsWith('hand-drawn/'))
    expect(others.length).toBeGreaterThan(1000)
    for (const node of others) {
      const asDrawn = paintedArtwork(node)
      for (const { color } of BACKGROUNDS) expect(paintedArtwork(node, color), `${node.art} on ${color}`).toBe(asDrawn)
    }
  })
})

describe('a picture with a mark whose fills run from one colour to the next', () => {
  // No reader of a picture's text keeps a run yet: it is laid by hand on the ground and on the sign of the kept picture.
  const TEXT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect x="2" y="2" width="156" height="86" fill="#800080" data-role="body"/><circle cx="20" cy="20" r="8" fill="#800080"/></svg>'
  const RUN = { kind: 'linear', x1: 0, y1: 0, x2: 160, y2: 0, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }] }
  const saysARun = (element: ArtElement): boolean => 'run' in element
  const shape = (style: Partial<NodeStyle>): NodeItem => {
    for (const element of artworkFromText(TEXT)!.elements) Object.assign(element, { run: RUN })
    const node = createNode({ artSvg: TEXT, layerId: 'l' })
    return { ...node, style: { ...node.style, ...style } }
  }

  it('says no run of any element in one ink ("mono")', () => {
    const node = shape({ iconMode: 'mono' })
    expect(markOf(node, artworkFor(node))).not.toBeNull()
    const painted = paintedArtwork(node)!
    expect(painted.elements.length).toBeGreaterThan(0)
    expect(painted.elements.some(saysARun)).toBe(false)
  })

  it('keeps its runs in a mark colour with no mode', () => {
    expect(paintedArtwork(shape({ markColor: '#ffffff' }))!.elements.every(saysARun)).toBe(true)
  })
})
