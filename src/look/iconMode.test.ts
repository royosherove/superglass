import { describe, expect, it } from 'vitest'
import { markOf } from '../art/mark'
import { paintedArtwork } from '../art/painted'
import { artworkFor, artworkFromText, shapeThemes } from '../art/registry'
import { tileLine } from '../art/tile'
import { contrast } from '../model/colors'
import { CONCEPTS, conceptById, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { GLASS, inMode, tileInk } from './iconMode'

const tile = (concept: string, theme: string, style: Partial<NodeItem['style']>): NodeItem => {
  const node = createNode({ concept, theme, layerId: 'l' })
  return { ...node, style: { ...node.style, ...style } }
}
const coloursOf = (node: NodeItem): string[] => [...new Set((paintedArtwork(node)?.elements ?? []).flatMap((e) => [e.fill, e.stroke]).filter((c): c is string => c !== null))].sort()

describe('the one ink of a tile', () => {
  it('is the mark\'s colour where the shape says one, else the ink that reads on its fill', () => {
    expect(tileInk({ style: { ...tile('database', 'tiles', {}).style, fill: '#111827', markColor: '#5eead4' } })).toBe('#5eead4')
    expect(tileInk({ style: { ...tile('database', 'tiles', {}).style, fill: '#111827', markColor: 'auto' } })).toBe('#f5f7fb')
    expect(tileInk({ style: { ...tile('database', 'tiles', {}).style, fill: '#ffffff' } })).toBe('#16181d')
  })
})

describe('an icon tile in one colour', () => {
  it.each(['bedrock', 'aws-lambda', 'aws-simple-storage-service'])('AWS\'s "%s" is its fill and one ink, and nothing else', (concept) => {
    const node = tile(concept, 'tiles', { fill: '#111827', iconMode: 'mono' })
    expect(conceptById(concept), concept).toBeDefined()
    expect(coloursOf(node)).toEqual(['#111827', '#f5f7fb'].sort())
  })

  it('a picture that is a ground and a sign alone is drawn as its fill and its mark colour draw it with no mode', () => {
    const pair = { fill: '#111827', markColor: '#5eead4' } as const
    const plain = tile('aws-lambda', 'tiles', pair)
    expect(markOf(plain, artworkFor(plain))).not.toBeNull()
    expect(paintedArtwork(tile('aws-lambda', 'tiles', { ...pair, iconMode: 'mono' }))?.elements).toEqual(paintedArtwork(plain)?.elements)
  })

  /** Every picture of the default set of icon tiles, and the three of AWS's above. */
  const TILES = [...CONCEPTS.map((concept) => concept.id), 'bedrock', 'aws-lambda', 'aws-simple-storage-service'].filter((concept) => tile(concept, 'tiles', {}).kind === 'art')

  it.each([['a dark fill', '#111827'], ['a light fill', '#ffffff'], ['its own fill', undefined]])('every tile of the default set on %s is ONE ink on ONE ground: nothing is left as the file draws it', (_, fill) => {
    expect(TILES.length).toBeGreaterThan(200)
    let withPlate = 0
    for (const concept of TILES) {
      const node = tile(concept, 'tiles', { iconMode: 'mono', ...(fill && { fill }) })
      const source = artworkFor(node)!
      const mark = markOf(node, source)
      const painted = paintedArtwork(node)!
      const ground = node.style.fill.toLowerCase()
      const ink = tileInk(node)
      const plates = new Set(mark?.plates)
      if (plates.size > 0) withPlate++
      source.elements.forEach((element, index) => {
        const { fill: drawn, stroke, opacity } = painted.elements[index]
        const colours = [drawn, stroke].filter((colour): colour is string => colour !== null)
        if (plates.has(element)) {
          // A plate is a shade of the ground, opaque, on which the ink reads.
          expect(opacity, concept).toBe(1)
          expect(contrast(ink, drawn!), concept).toBeGreaterThanOrEqual(2)
          expect(contrast(ground, drawn!), concept).toBeLessThan(contrast(ground, ink))
        } else {
          expect(colours.every((colour) => colour === ground || colour === tileLine(ground) || colour === ink), `${concept}: ${colours.join(' ')}`).toBe(true)
        }
      })
    }
    // The tiles whose sign stands on a plate (a face, a screen, a ticket) are among them.
    expect(withPlate).toBeGreaterThanOrEqual(32)
  })

  it.each(shapeThemes().map((theme) => theme.id).filter((id) => id !== 'classic'))('a tile of "%s" has no more than its fill, its body\'s line and one ink', (theme) => {
    const node = tile('database', theme, { fill: '#111827', iconMode: 'mono' })
    if (node.kind !== 'art') return
    expect(coloursOf(node).length).toBeLessThanOrEqual(3)
    expect(coloursOf(node)).toContain('#f5f7fb')
  })

  it('with no mode is the artwork the registry answers, to the object', () => {
    const node = tile('aws-lambda', 'tiles', { fill: '#111827' })
    expect(paintedArtwork(node)).toBe(artworkFor(node))
  })
})

describe('an icon tile as an outline', () => {
  it('keeps its surface as glass and draws its line and its sign in the one ink', () => {
    const painted = paintedArtwork(tile('aws-lambda', 'tiles', { fill: '#111827', iconMode: 'outline' }))!
    const surface = painted.elements[0]
    expect(surface).toMatchObject({ fill: '#111827', stroke: null })
    expect(surface.opacity).toBeCloseTo(GLASS)
    expect(painted.elements[1]).toMatchObject({ fill: null, stroke: '#f5f7fb' })
    expect(painted.elements.slice(2).flatMap((e) => [e.fill, e.stroke]).filter((c) => c !== null).every((c) => c === '#f5f7fb')).toBe(true)
  })

  it('draws a plate as glass, like the surface, and what stands on it in the one ink', () => {
    const withPlate = shapeThemes()
      .flatMap((theme) => ['task-item', 'pull-request', 'always-on-agent', 'llm-gateway'].map((concept) => tile(concept, theme.id, { fill: '#111827', iconMode: 'outline' })))
      .filter((node) => node.kind === 'art' && (markOf(node, artworkFor(node))?.onPlate.size ?? 0) > 0)
    expect(withPlate.length).toBeGreaterThan(0)
    for (const node of withPlate) {
      const mark = markOf(node, artworkFor(node))!
      const painted = paintedArtwork(node)!
      // Glass is two elements for one: a faint fill, and over it the outline in the ink.
      const glassFills = painted.elements.filter((element) => element.fill === '#111827')
      expect(glassFills.length, node.art).toBe(mark.ground.length + mark.plates.length)
      expect(glassFills.every((element) => element.stroke === null && element.opacity > 0 && element.opacity <= GLASS + 1e-9), node.art).toBe(true)
      expect(painted.elements.filter((element) => element.fill !== '#111827').flatMap((element) => [element.fill, element.stroke]).every((colour) => colour === null || colour === '#f5f7fb'), node.art).toBe(true)
    }
  })
})

describe('a picture whose fill runs from one colour to the next', () => {
  // No reader of a picture's text keeps a run yet: it is laid by hand on the body and on the disc of the kept picture.
  const TEXT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect x="2" y="2" width="156" height="86" fill="#800080" data-role="body"/><circle cx="20" cy="20" r="7" fill="#800080"/></svg>'
  const RUN = { kind: 'linear', x1: 0, y1: 0, x2: 160, y2: 0, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }] }
  const running = () => {
    const art = artworkFromText(TEXT)!
    for (const element of art.elements) Object.assign(element, { run: RUN })
    return art
  }

  it.each(['mono', 'outline'] as const)('says no run of any element in "%s": a mode paints one colour', (mode) => {
    const painted = inMode(running(), null, mode, '#800080', '#f5f7fb')
    expect(painted.elements.length).toBeGreaterThan(0)
    expect(painted.elements.some((element) => 'run' in element)).toBe(false)
  })

  it('keeps its runs with no mode, in the picture’s own colours', () => {
    const art = running()
    expect(paintedArtwork({ ...createNode({ artSvg: TEXT, layerId: 'l' }) })).toBe(art)
    expect(art.elements.every((element) => 'run' in element)).toBe(true)
  })
})
