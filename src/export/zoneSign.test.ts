// @vitest-environment jsdom
import JSZip from 'jszip'
import { beforeAll, describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { buildFlatDiagram, shapeExtent } from './flat/build'
import { drawnOnPages, heldByDiagrams } from './flat/drawn'
import { readableParts } from './flat/parts'
import type { FlatShape } from './flat/types'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'
import { curvesIn, drawnInPdf } from './testing/pdfDrawn'

/*
 * An AWS account zone wears the picture of an account that the app ships for AWS before its title in an SVG, in
 * a PDF (which is the SVG converted) and on a slide; its title begins after the picture. Every other zone is
 * written as it was.
 */

/** The shipped picture, as its file says it. */
const [FILE] = Object.values(import.meta.glob('../../builtin/aws/official/resources/aws-res-organizations-account.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)
const PICTURE = 'aws-res-organizations-account'
/** The space between a sign and the first letter of the title, and how far both stand in from the corner. */
const GAP = 6
const INSET = 12

/** One zone of a concept, 420 wide and 240 deep, with a name. */
function zoneOf(concept: string, label = 'Payments', change: Partial<NodeItem> = {}): ArchDocument {
  const doc = createDocument('Accounts')
  const zone = createNode({ id: 'zone', concept, layerId: doc.layers[0].id, label })
  doc.nodes.zone = { ...zone, size: { ...zone.size, width: 420, depth: 240 }, ...change }
  return doc
}

/** The same drawing with the zone of another concept and nothing else changed. */
function asConcept(doc: ArchDocument, concept: string): ArchDocument {
  const other = structuredClone(doc)
  other.nodes.zone.concept = concept
  return other
}

const shapeOf = (doc: ArchDocument, states = false): FlatShape => buildFlatDiagram(doc, { states }).layers[0].shapes[0]
const svgOf = (doc: ArchDocument): Document => {
  const parsed = new DOMParser().parseFromString(renderSvg(doc, { embedFont: false }).svg, 'image/svg+xml')
  expect(parsed.querySelector('parsererror')).toBeNull()
  return parsed
}

const account = zoneOf('aws-account')

beforeAll(async () => {
  // What every export waits for: the pictures of parts come later than the app.
  await officialArtReady(account)
})

describe('the sign of an AWS account zone, as every file is built from it', () => {
  it('stands at the top left where the title of a plain zone begins, a line and a half of the title high', () => {
    const shape = shapeOf(account)
    const { sign, label } = shape
    expect(sign).toMatchObject({ role: 'sign', corner: 'top-left', artwork: PICTURE, word: 'AWS account', says: 'AWS account' })
    const side = 1.5 * (label?.lineHeight ?? 0)
    expect(side).toBeGreaterThan(0)
    expect(2 * (sign?.radius ?? 0)).toBeCloseTo(side, 9)
    expect((sign?.x ?? 0) - (sign?.radius ?? 0)).toBeCloseTo(-shape.width / 2 + INSET, 9)
    expect((sign?.y ?? 0) - (sign?.radius ?? 0)).toBeCloseTo(-shape.height / 2 + INSET, 9)
  })

  it('moves the title east by the sign and its gap, and wraps it that much earlier, on that zone alone', () => {
    const signed = shapeOf(account)
    const plain = shapeOf(asConcept(account, 'cloud-account'))
    const side = 2 * (signed.sign?.radius ?? 0)
    expect(plain.sign).toBeUndefined()
    expect((signed.label?.x ?? 0) - (plain.label?.x ?? 0)).toBeCloseTo(side + GAP, 9)
    expect((plain.label?.maxWidth ?? 0) - (signed.label?.maxWidth ?? 0)).toBeCloseTo(side + GAP, 9)
    expect(signed.label?.y).toBe(plain.label?.y)
    expect({ ...signed, sign: undefined, label: null }).toEqual({ ...plain, sign: undefined, label: null })
  })

  it.each(['cloud-account', 'zone', 'vpc'])('writes a %s zone as it writes a zone of no concept', (concept) => {
    const doc = asConcept(account, concept)
    const bare = structuredClone(doc)
    delete bare.nodes.zone.concept
    expect(shapeOf(doc)).toEqual(shapeOf(bare))
    expect(renderSvg(doc, { embedFont: false }).svg).toBe(renderSvg(bare, { embedFont: false }).svg)
  })

  it('wears the sign whether or not the file shows states, and the mark of its state only where it does', () => {
    const built = zoneOf('aws-account', 'Payments', { state: 'built' })
    expect(shapeOf(built, false).sign?.artwork).toBe(PICTURE)
    expect(shapeOf(built, false).marks).toBeUndefined()
    expect(shapeOf(built, true).sign?.artwork).toBe(PICTURE)
    expect(shapeOf(built, true).marks?.map((mark) => mark.role)).toEqual(['state'])
  })

  it('wears the sign with no name, as high as a line and a half of the name it would have', () => {
    const named = shapeOf(account)
    const bare = shapeOf(zoneOf('aws-account', ''))
    expect(bare.label).toBeNull()
    expect(bare.sign).toEqual(named.sign)
  })

  it('wears none where the zone is too small for a mark, and its title begins in the corner', () => {
    const small = zoneOf('aws-account', 'P', { size: { width: 20, depth: 20, height: 1 } })
    expect(shapeOf(small).sign).toBeUndefined()
    expect(shapeOf(small).label?.x).toBe(shapeOf(asConcept(small, 'cloud-account')).label?.x)
  })

  it('lies level with the page beside the title of a turned zone, inside what the zone takes of the page', () => {
    const turned = zoneOf('aws-account', 'Payments', { rotation: 90 })
    const shape = shapeOf(turned)
    const { sign, label } = shape
    // After a quarter turn the zone stands 240 wide and 420 deep.
    expect((sign?.x ?? 0) - (sign?.radius ?? 0)).toBeCloseTo(-120 + INSET, 9)
    expect((sign?.y ?? 0) - (sign?.radius ?? 0)).toBeCloseTo(-210 + INSET, 9)
    expect(label?.x).toBeCloseTo((sign?.x ?? 0) + (sign?.radius ?? 0) + GAP, 9)
    const extent = shapeExtent(shape)
    expect(extent.minX).toBeLessThanOrEqual(shape.cx + (sign?.x ?? 0) - (sign?.radius ?? 0))
    expect(extent.minY).toBeLessThanOrEqual(shape.cy + (sign?.y ?? 0) - (sign?.radius ?? 0))
  })

  it('counts as one thing more that the page holds and draws', () => {
    const plain = asConcept(account, 'cloud-account')
    expect(heldByDiagrams(account, undefined, false, false) - heldByDiagrams(plain, undefined, false, false)).toBe(1)
    expect(drawnOnPages([buildFlatDiagram(account)]) - drawnOnPages([buildFlatDiagram(plain)])).toBe(1)
  })

  it('stays before the title in the corner of what a part of a large drawing keeps of the zone', () => {
    // Twelve boxes in a row on one wide zone, on a slide where names of 15 units are read at 6 points.
    const wide = zoneOf('aws-account', 'Payments', { position: { x: 2200, z: 0 }, size: { width: 4800, depth: 300, height: 1 } })
    for (let at = 0; at < 12; at++) wide.nodes[`box${at}`] = createNode({ id: `box${at}`, kind: 'box', layerId: wide.layers[0].id, label: `Box ${at}`, x: 400 * at })
    const parts = readableParts(buildFlatDiagram(wide), { width: 12.4, height: 6.15 }, 6 / (15 * 72))
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      for (const shape of part.layers.flatMap((layer) => layer.shapes)) {
        if (!shape.sign) continue
        expect(shape.sign.x - shape.sign.radius).toBeCloseTo(-shape.width / 2 + INSET, 9)
        expect(shape.sign.y - shape.sign.radius).toBeCloseTo(-shape.height / 2 + INSET, 9)
        expect(shape.label?.x).toBeCloseTo(shape.sign.x + shape.sign.radius + GAP, 9)
      }
    }
    const signed = parts.map((part) => part.layers.flatMap((layer) => layer.shapes).filter((shape) => shape.sign).length)
    expect(signed).toEqual(parts.map(() => 1))
  })
})

describe('the sign of an AWS account zone in an SVG', () => {
  /** Three account zones and a plain zone. */
  function several(): ArchDocument {
    const doc = zoneOf('aws-account')
    const layerId = doc.layers[0].id
    doc.nodes.second = createNode({ id: 'second', concept: 'aws-account', layerId, label: 'Audit', x: 600 })
    doc.nodes.third = { ...createNode({ id: 'third', concept: 'aws-account', layerId, label: 'Turned', x: 1200 }), rotation: 30 }
    doc.nodes.plain = createNode({ id: 'plain', concept: 'cloud-account', layerId, label: 'Plain', x: 1800 })
    return doc
  }

  it('lays the picture once in the head of the file, to the letter of the shipped file', () => {
    const svg = svgOf(several())
    const laid = [...svg.querySelectorAll('defs > g')]
    expect(laid.map((group) => group.id)).toEqual([`picture-${PICTURE}`])
    const shipped = new DOMParser().parseFromString(FILE, 'image/svg+xml').querySelectorAll('path')
    const drawn = laid[0].querySelectorAll('*')
    expect(shipped).toHaveLength(1)
    expect([...drawn].map((element) => element.tagName)).toEqual(['path'])
    for (const said of ['d', 'fill', 'fill-rule']) expect(drawn[0].getAttribute(said)).toBe(shipped[0].getAttribute(said))
    expect(drawn[0].getAttribute('d')?.length).toBeGreaterThan(1000)
  })

  it('points at it from each zone that wears it, at the size and the place of the sign, never turned', () => {
    const doc = several()
    const svg = svgOf(doc)
    const uses = [...svg.querySelectorAll('use')]
    expect(uses).toHaveLength(3)
    const flat = buildFlatDiagram(doc).layers[0].shapes.filter((shape) => shape.sign)
    uses.forEach((use, at) => {
      const sign = flat[at].sign
      expect(use.getAttribute('xlink:href')).toBe(`#picture-${PICTURE}`)
      const [, x, y, scale] = /^translate\((\S+) (\S+)\) scale\((\S+)\)$/.exec(use.getAttribute('transform') ?? '') ?? []
      // The picture is 60 units a side.
      expect(Number(scale) * 60).toBeCloseTo(2 * (sign?.radius ?? 0), 1)
      expect(Number(x)).toBeCloseTo((sign?.x ?? 0) - (sign?.radius ?? 0), 1)
      expect(Number(y)).toBeCloseTo((sign?.y ?? 0) - (sign?.radius ?? 0), 1)
      expect(use.closest('g[transform^="rotate"]')).toBeNull()
      expect(use.parentElement?.getAttribute('data-zone-sign')).toBe(PICTURE)
      expect(use.parentElement?.querySelector('title')?.textContent).toBe('AWS account')
    })
    expect(svg.documentElement.getAttribute('xmlns:xlink')).toBe('http://www.w3.org/1999/xlink')
  })

  it('writes no head and no pointer for a drawing in which no zone wears a sign', () => {
    const svg = svgOf(asConcept(account, 'cloud-account'))
    expect(svg.querySelectorAll('defs, use')).toHaveLength(0)
    expect(svg.documentElement.hasAttribute('xmlns:xlink')).toBe(false)
  })

  it('writes the picture of 300 zones once', () => {
    const doc = zoneOf('aws-account')
    for (let at = 0; at < 299; at++) doc.nodes[`z${at}`] = createNode({ id: `z${at}`, concept: 'aws-account', layerId: doc.layers[0].id, label: `Account ${at}`, x: 500 * (at + 1) })
    const { svg } = renderSvg(doc, { embedFont: false })
    expect(svg.split('<use ').length - 1).toBe(300)
    expect(svg.split(' d="M40 35C').length - 1).toBe(1)
  })
})

describe('the sign of an AWS account zone in a PDF', () => {
  it('draws the curves of the picture, which the same zone as a plain account zone has not', async () => {
    const signed = curvesIn(await drawnInPdf(account))
    const plain = curvesIn(await drawnInPdf(asConcept(account, 'cloud-account')))
    // The picture has 36 curves of its own.
    expect(signed - plain).toBe(FILE.match(/C/g)?.length)
  })
})

describe('the sign of an AWS account zone on a slide', () => {
  /** English Metric Units, in which a slide says every place and size, to an inch. */
  const EMU = 914400

  async function deckOf(doc: ArchDocument) {
    const zip = await JSZip.loadAsync(await (await buildPptx(doc, { slideTitles: false })).arrayBuffer())
    const slide = new DOMParser().parseFromString(await zip.files['ppt/slides/slide1.xml'].async('string'), 'application/xml')
    expect(slide.querySelector('parsererror')).toBeNull()
    const frameOf = (object: Element) => {
      const frame = object.getElementsByTagName('a:xfrm')[0]
      const number = (tag: string, attribute: string) => Number(frame.getElementsByTagName(tag)[0].getAttribute(attribute)) / EMU
      return { x: number('a:off', 'x'), y: number('a:off', 'y'), width: number('a:ext', 'cx'), height: number('a:ext', 'cy'), turn: Number(frame.getAttribute('rot') ?? 0) }
    }
    const nameOf = (object: Element) => object.getElementsByTagName('p:cNvPr')[0].getAttribute('name') ?? ''
    const pictures = [...slide.getElementsByTagName('p:pic')].map((picture) => ({ name: nameOf(picture), says: picture.getElementsByTagName('p:cNvPr')[0].getAttribute('descr'), ...frameOf(picture) }))
    const bodies = [...slide.getElementsByTagName('p:sp')].map((body) => ({ name: nameOf(body), left: Number(body.getElementsByTagName('a:bodyPr')[0]?.getAttribute('lIns') ?? 0) / EMU, ...frameOf(body) }))
    const media = Object.keys(zip.files).filter((name) => name.startsWith('ppt/media/') && !zip.files[name].dir)
    return { pictures, bodies, media }
  }

  it('is a square picture named after the zone, at the top left of the zone, and the title begins after it', async () => {
    const signed = await deckOf(account)
    const plain = await deckOf(asConcept(account, 'cloud-account'))
    expect(plain.pictures).toEqual([])
    expect(plain.media).toEqual([])
    expect(signed.pictures.map((picture) => [picture.name, picture.says, picture.turn])).toEqual([['Payments (sign AWS account)', 'AWS account', 0]])
    const [picture] = signed.pictures
    const body = signed.bodies.find((laid) => laid.name === 'Payments')
    const before = plain.bodies.find((laid) => laid.name === 'Payments')
    expect(body).toBeDefined()
    expect(picture.width).toBeCloseTo(picture.height, 4)
    // A unit of the drawing on this slide: the sign is a line and a half of the title high, the zone 420 wide.
    const unit = (body?.width ?? 0) / 420
    expect(picture.width / unit).toBeCloseTo(2 * (shapeOf(account).sign?.radius ?? 0), 1)
    expect((picture.x - (body?.x ?? 0)) / unit).toBeCloseTo(INSET, 1)
    expect((picture.y - (body?.y ?? 0)) / unit).toBeCloseTo(INSET, 1)
    expect(((body?.left ?? 0) - (before?.left ?? 0)) / unit).toBeCloseTo(picture.width / unit + GAP, 1)
    expect(signed.media).toHaveLength(1)
  })

  it('carries one picture for every sign of a slide', async () => {
    const doc = zoneOf('aws-account')
    for (let at = 0; at < 9; at++) doc.nodes[`z${at}`] = createNode({ id: `z${at}`, concept: 'aws-account', layerId: doc.layers[0].id, label: `Account ${at}`, x: 500 * (at + 1) })
    const deck = await deckOf(doc)
    expect(deck.pictures).toHaveLength(10)
    expect(deck.media).toHaveLength(1)
  })
})
