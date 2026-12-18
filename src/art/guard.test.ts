import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { artPictureKey } from '../export/flat/pictures'
import { rasteriseArtwork } from '../export/flat/artRaster'
import { buildModel } from '../export/glb'
import { renderSvg } from '../export/svg'
import { artworkParts, releaseArtworkParts, retainArtworkParts } from '../geometry/shapes3d'
import type { ArtworkParts } from '../geometry/shapes3d'
import { parseHex } from '../model/colors'
import { createDocument, createNode } from '../model/defaults'
import { applyShapeTheme } from '../model/themes'
import type { ArchDocument, NodeItem, NodeStyle } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { buildFlatDiagram } from '../export/flat/build'
import { paintedArtwork } from './painted'
import type { Artwork } from './parse'
import { artworkFor, shapeThemes } from './registry'
import { tileLine } from './tile'

/**
 * THE GUARD: a shape a person has not given a mark colour is painted with the very artwork it always had, in
 * every example and every shape theme; and each painter draws a repainted picture in the two chosen colours
 * and any other as it did.
 */

const ORANGE = '#ed7100'
const WHITE = '#ffffff'
const LINE = tileLine(ORANGE)

/** Every shape of a document, in any of its diagrams. */
function shapesOf(doc: ArchDocument): NodeItem[] {
  return [doc, ...Object.values(doc.diagrams ?? {})].flatMap((diagram) => Object.values(diagram.nodes))
}

/** A drawing in "Icon tiles" with one "Model", in the style given. */
function drawingWith(style: Partial<NodeStyle>): { doc: ArchDocument; model: NodeItem } {
  const doc = createDocument('Guard')
  const model = createNode({ id: 'n_model', concept: 'model', theme: 'tiles', layerId: doc.groundLayerId, label: 'Model', style })
  doc.nodes[model.id] = model
  return { doc, model }
}

const PAIRED = drawingWith({ fill: ORANGE, markColor: WHITE })
const FILLED = drawingWith({ fill: ORANGE })

describe('the guard: nothing a person has not recoloured is repainted', () => {
  it('every shape of every example in every shape theme is painted with the artwork it has', () => {
    let pictures = 0
    /** The shapes of each example that say how their icon is drawn. */
    const sayIconMode = new Map<string, Set<string>>()
    for (const sample of SAMPLES) {
      for (const theme of shapeThemes()) {
        const doc = loadSample(sample.id, theme.id) as ArchDocument
        for (const node of shapesOf(doc)) {
          expect(node.style.markColor, `${sample.id} in ${theme.id}: ${node.id}`).toBeUndefined()
          // A shape that says how its icon is drawn is repainted on purpose: every other shape is painted with the artwork it has.
          if (node.style.iconMode === undefined) expect(paintedArtwork(node), `${sample.id} in ${theme.id}: ${node.id}`).toBe(artworkFor(node))
          else sayIconMode.set(sample.id, (sayIconMode.get(sample.id) ?? new Set()).add(node.id))
          if (node.kind === 'art') pictures++
        }
      }
    }
    expect(pictures).toBeGreaterThan(1000)
    // An example whose shapes say an icon mode is named here, with how many say it.
    expect([...sayIconMode].map(([id, shapes]) => [id, shapes.size])).toEqual([['bike-share-at-night', 6]])
  })

  it('no example gains the field by a switch of shape theme', () => {
    for (const sample of SAMPLES) {
      let doc = loadSample(sample.id) as ArchDocument
      for (const theme of shapeThemes()) {
        doc = applyShapeTheme(doc, theme.id)
        expect(shapesOf(doc).filter((node) => 'markColor' in node.style), `${sample.id} to ${theme.id}`).toEqual([])
      }
    }
  })
})

/** The colours a geometry is painted in at its corners, as "#rrggbb". */
function coloursOf(geometry: THREE.BufferGeometry | null): Set<string> {
  const found = new Set<string>()
  const colour = geometry?.getAttribute('color')
  if (!colour) return found
  const c = new THREE.Color()
  for (let i = 0; i < colour.count; i++) found.add(`#${c.fromBufferAttribute(colour, i).getHexString()}`)
  return found
}

/** The colours of the materials a drawing's GLB is made of. */
function materialsOf(doc: ArchDocument): Set<string> {
  const { root, dispose } = buildModel(doc, { labels: false })
  const found = new Set<string>()
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    for (const material of [mesh.material].flat()) found.add(`#${(material as THREE.MeshStandardMaterial).color.getHexString()}`)
  })
  dispose()
  return found
}

/** How many pixels of a picture made without a browser are exactly each colour. */
function pixelsOf(art: Artwork, fill: string | undefined, colours: readonly string[]): number[] {
  const { data } = rasteriseArtwork(art, fill, 192)
  return colours.map((colour) => {
    const { r, g, b } = parseHex(colour)
    let count = 0
    for (let at = 0; at < data.length; at += 4) if (data[at] === r && data[at + 1] === g && data[at + 2] === b) count++
    return count
  })
}

describe('who paints a shape\'s picture', () => {
  // The stage, the ghost of a shape in hand, the panel's small picture, the flat exports, the GLB.
  const PAINTERS = [
    'src/scene/nodes/NodeMesh.tsx',
    'src/scene/interaction/view/PlacementGhost.tsx',
    'src/ui/inspector/pictures.tsx',
    'src/export/flat/build.ts',
    'src/export/glb.ts',
  ]

  it.each(PAINTERS)('%s asks for the repainted artwork on its canvas: no painter knows of a second colour or of the ink of a line', (file) => {
    expect(readFileSync(file, 'utf8')).toMatch(/paintedArtwork\(node, [\w.]+\)/)
  })
})

describe('the stage (the geometry of a picture)', () => {
  it('a shape with a mark colour: the fill on its slab, the shade of the fill and the mark\'s colour in its ink', () => {
    const { model } = PAIRED
    const parts = artworkParts(paintedArtwork(model) as Artwork, model.size, model.style.fill)
    expect(coloursOf(parts.solid)).toEqual(new Set([ORANGE]))
    expect(coloursOf(parts.ink)).toEqual(new Set([LINE, WHITE]))
  })

  it('a shape without one: the very parts it had, a recoloured one too (its old line, its dark star)', () => {
    const { model } = FILLED
    const parts = artworkParts(paintedArtwork(model) as Artwork, model.size, model.style.fill)
    expect(parts).toBe(artworkParts(artworkFor(model) as Artwork, model.size, model.style.fill))
    expect(coloursOf(parts.ink)).toEqual(new Set(['#675194', '#141b2d']))
  })

  it('fourteen pairs of one picture at one size are kept WITH THEIR PICTURE: twelve stay, the two oldest are let go', () => {
    const fills = Array.from({ length: 14 }, (_, i) => `#2040${(i * 16).toString(16).padStart(2, '0')}`)
    const size = { width: 96, depth: 96, height: 30 }
    const queue = (style: Partial<NodeStyle>) => createNode({ concept: 'queue', theme: 'tiles', layerId: 'l', style })
    const ask = (fill: string) => artworkParts(paintedArtwork(queue({ fill, markColor: WHITE })) as Artwork, size, fill)
    const letGo: number[] = []
    // One after another and none held, as a drag of the colour picker asks for them.
    const asked = fills.map((fill, at) => {
      const parts = ask(fill)
      parts.solid.addEventListener('dispose', () => letGo.push(at))
      return parts
    })
    expect(new Set(asked).size).toBe(14)
    // ONE map for the picture, fourteen repainted artworks in it: its trim keeps twelve and lets the oldest go.
    expect(letGo).toEqual([0, 1])
    // The twelve that stay are found again: nothing is built a second time.
    expect(fills.slice(2).map(ask).every((parts, at) => parts === asked[at + 2])).toBe(true)
    expect(letGo).toEqual([0, 1])
  })

  it('fourteen pairs of one picture ALL ON SHOW are fourteen entries of its one map; released, twelve stay and nothing is left behind', () => {
    const fills = Array.from({ length: 14 }, (_, i) => `#5060${(i * 16).toString(16).padStart(2, '0')}`)
    const size = { width: 88, depth: 88, height: 30 }
    const model = (fill: string) => createNode({ concept: 'model', theme: 'tiles', layerId: 'l', style: { fill, markColor: WHITE } })
    const ask = (fill: string) => artworkParts(paintedArtwork(model(fill)) as Artwork, size, fill)
    const letGo: number[] = []
    const shown = fills.map((fill, at) => {
      const parts = ask(fill)
      retainArtworkParts(parts)
      parts.solid.addEventListener('dispose', () => letGo.push(at))
      return parts
    })
    // A second render finds every one of them: the thirteenth and the fourteenth are not built again.
    // (Asked twice: what a second render finds it finds every time.)
    expect(fills.map(ask).every((parts, at) => parts === shown[at])).toBe(true)
    expect(letGo).toEqual([])
    for (const parts of shown) releaseArtworkParts(parts)
    expect(letGo).toEqual([0, 1])
    // Forty more looks of the picture, none held: every one of the fourteen is let go in its turn.
    for (let i = 0; i < 40; i++) ask(`#70${i.toString(16).padStart(2, '0')}90`)
    expect(letGo).toEqual(fills.map((_, at) => at))
  })

  describe('in the order a view works in (ask for the new look, let the old one go, hold the new)', () => {
    const size = { width: 84, depth: 84, height: 30 }
    const model = (fill: string) => createNode({ concept: 'model', theme: 'tiles', layerId: 'l', style: { fill, markColor: WHITE } })
    const ask = (fill: string) => artworkParts(paintedArtwork(model(fill)) as Artwork, size, fill)

    /** Holds and lets go for a case, and knows which parts were let go FOR GOOD: disposed at or after their last release. */
    function hands() {
      const held = new Set<ArtworkParts>()
      const gone = new Set<ArtworkParts>()
      const everHeld = new Set<ArtworkParts>()
      return {
        hold(parts: ArtworkParts) {
          if (!everHeld.has(parts)) parts.solid.addEventListener('dispose', () => void (held.has(parts) || gone.add(parts)))
          everHeld.add(parts)
          held.add(parts)
          gone.delete(parts)
          retainArtworkParts(parts)
        },
        letGo(parts: ArtworkParts) {
          held.delete(parts)
          releaseArtworkParts(parts)
        },
        letAllGo() {
          for (const parts of [...held]) this.letGo(parts)
        },
        leftBehind: () => [...everHeld].filter((parts) => !gone.has(parts)).length,
      }
    }

    /** Forty more looks of the picture that nobody holds: whatever the cache still keeps of the case goes. */
    const pushOut = (): void => {
      for (let i = 0; i < 40; i++) ask(`#77${i.toString(16).padStart(2, '0')}99`)
    }

    it('a long drag of a fill while fourteen other looks of the picture are on show: each new look is the cache\'s when it is held, and nothing is left behind', () => {
      const view = hands()
      // Fourteen shapes coloured one after another: each look is asked for in a render and held by its effect.
      for (let i = 0; i < 14; i++) view.hold(ask(`#a0b0${(i * 16).toString(16).padStart(2, '0')}`))
      let shown = ask('#000077')
      view.hold(shown)
      for (let step = 1; step <= 200; step++) {
        const fill = `#00${step.toString(16).padStart(2, '0')}77`
        const next = ask(fill)
        let letGoBeforeItWasHeld = false
        const early = (): void => void (letGoBeforeItWasHeld = true)
        next.solid.addEventListener('dispose', early)
        view.letGo(shown)
        next.solid.removeEventListener('dispose', early)
        // The release of the old look does not dispose the new one, which is shown the next moment.
        expect(letGoBeforeItWasHeld).toBe(false)
        view.hold(next)
        // A second shape of that look shares it: it is not built again.
        expect(ask(fill)).toBe(next)
        shown = next
      }
      // Of the 200 looks the drag passed through, all but the twelve the cache keeps are gone already.
      expect(view.leftBehind()).toBeLessThanOrEqual(15 + 12)
      view.letAllGo()
      pushOut()
      expect(view.leftBehind()).toBe(0)
    })

    it('fourteen looks asked for in ONE render and held after it: the ones the trim let go in between are the cache\'s again, and nothing is left behind', () => {
      const view = hands()
      const fills = Array.from({ length: 14 }, (_, i) => `#c0d0${(i * 16).toString(16).padStart(2, '0')}`)
      const asked = fills.map(ask)
      for (const parts of asked) view.hold(parts)
      expect(fills.map(ask)).toEqual(asked)
      view.letAllGo()
      pushOut()
      expect(view.leftBehind()).toBe(0)
    })

    it('a look whose place another took while the trim had let it go is disposed by its own release', () => {
      const view = hands()
      const others = Array.from({ length: 13 }, (_, i) => ask(`#e0f0${(i * 16).toString(16).padStart(2, '0')}`))
      // The first was let go by the thirteenth's trim; a second shape asks for its look before the first is held.
      const second = ask('#e0f000')
      expect(second).not.toBe(others[0])
      view.hold(others[0])
      view.hold(second)
      view.letGo(others[0])
      expect(view.leftBehind()).toBe(1)
      view.letAllGo()
      pushOut()
      expect(view.leftBehind()).toBe(0)
    })
  })

  it('a repainted picture shares that map with the picture as drawn: the one on show stays, and takes one of the twelve places', () => {
    const size = { width: 80, depth: 80, height: 30 }
    const plain = createNode({ concept: 'database', theme: 'tiles', layerId: 'l' })
    const asDrawn = artworkParts(artworkFor(plain) as Artwork, size, plain.style.fill)
    retainArtworkParts(asDrawn)
    const letGo: string[] = []
    asDrawn.solid.addEventListener('dispose', () => letGo.push('as drawn'))
    for (let i = 0; i < 12; i++) {
      const fill = `#30${i.toString(16).padStart(2, '0')}50`
      const parts = artworkParts(paintedArtwork({ ...plain, style: { ...plain.style, fill, markColor: WHITE } }) as Artwork, size, fill)
      parts.solid.addEventListener('dispose', () => letGo.push(fill))
    }
    // Thirteen were asked for in the picture's one map: the oldest that nobody shows is the one that goes.
    expect(letGo).toEqual(['#300050'])
    releaseArtworkParts(asDrawn)
  })
})

describe('the flat exports (SVG, and the pictures of PPTX and PDF)', () => {
  const artOf = (doc: ArchDocument) => buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes).find((shape) => shape.art)

  it('SVG: an orange tile in its shade\'s line with a white star', () => {
    const { svg } = renderSvg(PAIRED.doc)
    expect(svg).toContain(`fill="${ORANGE}" stroke="${LINE}"`)
    expect(svg).toContain(`fill="none" stroke="${WHITE}"`)
    expect(svg).not.toContain('#141b2d')
  })

  it('SVG: a shape without a mark colour is written as it was: its body in the fill, its old line, its dark star', () => {
    const { svg } = renderSvg(FILLED.doc)
    expect(svg).toContain(`fill="${ORANGE}" stroke="#675194"`)
    expect(svg).toContain('fill="none" stroke="#141b2d"')
    const asMain = { ...FILLED.model, style: { ...FILLED.model.style, markColor: undefined } }
    expect(renderSvg({ ...FILLED.doc, nodes: { [asMain.id]: asMain } }).svg).toBe(svg)
  })

  it('PPTX and PDF: the picture a deck is given is the repainted one; without a mark colour its key is the artwork\'s own', () => {
    const paired = artOf(PAIRED.doc)
    expect(paired?.art).toBe(paintedArtwork(PAIRED.model))
    const key = decodeURIComponent(artPictureKey(paired as NonNullable<typeof paired>) as string)
    expect(key).toContain(`stroke="${LINE}"`)
    expect(key).toContain(`stroke="${WHITE}"`)
    expect(artOf(FILLED.doc)?.art).toBe(artworkFor(FILLED.model))
  })

  it('PPTX and PDF made without a browser: the picture\'s pixels are the fill, its shade and the mark\'s colour', () => {
    const [fill, line, mark, oldMark] = pixelsOf(paintedArtwork(PAIRED.model) as Artwork, ORANGE, [ORANGE, LINE, WHITE, '#141b2d'])
    expect(fill).toBeGreaterThan(10_000)
    expect(line).toBeGreaterThan(500)
    expect(mark).toBeGreaterThan(500)
    expect(oldMark).toBe(0)
    const [, newLine, newMark, dark] = pixelsOf(artworkFor(FILLED.model) as Artwork, ORANGE, [ORANGE, LINE, WHITE, '#141b2d'])
    // (A handful of pixels on an edge may blend to the very shade by chance.)
    expect(newLine).toBeLessThan(10)
    expect(newMark).toBe(0)
    expect(dark).toBeGreaterThan(500)
  })
})

describe('the GLB', () => {
  it('a shape with a mark colour: the fill, its shade and the mark\'s colour among the model\'s materials', () => {
    const colours = materialsOf(PAIRED.doc)
    for (const colour of [ORANGE, LINE, WHITE]) expect(colours, colour).toContain(colour)
    expect(colours).not.toContain('#141b2d')
  })

  it('a shape without one: its old line and its dark star', () => {
    const colours = materialsOf(FILLED.doc)
    for (const colour of [ORANGE, '#675194', '#141b2d']) expect(colours, colour).toContain(colour)
    expect(colours).not.toContain(LINE)
  })
})

describe("AWS's own icon in every painter", () => {
  const BLUE = '#2563eb'
  const NAVY = '#0b1f4d'
  /** A drawing with one AWS Lambda, in the style given (its own fill is AWS's orange). */
  const withLambda = (style: Partial<NodeStyle>) => {
    const doc = createDocument('AWS')
    const lambda = createNode({ id: 'n_lambda', concept: 'aws-lambda', theme: 'tiles', layerId: doc.groundLayerId, label: 'AWS Lambda', style })
    doc.nodes[lambda.id] = lambda
    return { doc, lambda }
  }

  it('with a mark colour: a blue square and a navy sign on the stage, in SVG, in a deck\'s picture and in the GLB; AWS\'s orange and white nowhere', () => {
    const { doc, lambda } = withLambda({ fill: BLUE, markColor: NAVY })
    const parts = artworkParts(paintedArtwork(lambda) as Artwork, lambda.size, lambda.style.fill)
    const stage = new Set([...coloursOf(parts.solid), ...coloursOf(parts.ink)])
    const { svg } = renderSvg(doc)
    const [blue, navy, orange, white] = pixelsOf(paintedArtwork(lambda) as Artwork, lambda.style.fill, [BLUE, NAVY, ORANGE, WHITE])
    for (const seen of [stage, materialsOf(doc)]) {
      expect([...seen]).toEqual(expect.arrayContaining([BLUE, NAVY]))
      expect([...seen].filter((colour) => colour === ORANGE || colour === WHITE)).toEqual([])
    }
    expect(svg).toContain(`fill="${BLUE}"`)
    expect(svg).toContain(`fill="${NAVY}"`)
    expect(svg).not.toContain(ORANGE)
    expect([blue > 5_000, navy > 300, orange, white]).toEqual([true, true, 0, 0])
  })

  it('with a fill alone it is AWS\'s in each of them: the orange square, the white sign, no blue', () => {
    const { doc, lambda } = withLambda({ fill: BLUE })
    expect(paintedArtwork(lambda)).toBe(artworkFor(lambda))
    const { svg } = renderSvg(doc)
    expect(svg).toContain(`fill="${ORANGE}"`)
    expect(svg).not.toContain(BLUE)
    const seen = materialsOf(doc)
    expect([...seen]).toEqual(expect.arrayContaining([ORANGE, WHITE]))
    expect(seen).not.toContain(BLUE)
    const [blue, , orange, white] = pixelsOf(artworkFor(lambda) as Artwork, lambda.style.fill, [BLUE, NAVY, ORANGE, WHITE])
    expect([blue, orange > 5_000, white > 300]).toEqual([0, true, true])
  })
})
