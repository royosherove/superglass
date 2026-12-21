import JSZip from 'jszip'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { phasesOf } from '../model/phases'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { exportDiagram } from '.'

/*
 * The files a person takes away of the one example in which a shape stands elsewhere from a later phase on:
 * the SVG and the deck made with each of its three phases on the stage, and the SVG made with none.
 * Every place and size is read from the drawing of the example.
 */

const MOVER = 'n_west_server_1'
const PUBLIC = 'n_west_public'
const PRIVATE = 'n_west_private'

interface Box { west: number; north: number; east: number; south: number }
interface Made { filename: string; file: Blob }

const hold = (phase: ID | null): void => useUI.setState({ phaseHolds: phase === null ? null : { phase, shapes: [], gone: [] } })
const within = (inner: Box, outer: Box): boolean =>
  inner.west >= outer.west && inner.east <= outer.east && inner.north >= outer.north && inner.south <= outer.south
const boxAt = (x: number, z: number, width: number, depth: number): Box =>
  ({ west: x - width / 2, east: x + width / 2, north: z - depth / 2, south: z + depth / 2 })

let doc: ArchDocument
let phases: ID[]
const shape = (id: ID): NodeItem => doc.nodes[id]
/** The edges of a shape of the drawing standing at a place: its own place unless another is given. */
const edges = (id: ID, at = shape(id).position): Box => boxAt(at.x, at.z, shape(id).size.width, shape(id).size.depth)
/** Where the drawing puts the mover from its later phase on. */
const movedTo = (): { x: number; z: number } => shape(MOVER).later![0].position!

async function made(format: 'svg' | 'pptx', phase: ID | null): Promise<Made> {
  hold(phase)
  const { filename, blob } = await exportDiagram(format, format === 'svg' ? { embedFont: false } : { includeView: false })
  return { filename, file: blob }
}

beforeAll(() => {
  doc = loadSample('one-server-to-two-regions')!
  useDoc.getState().setDocument(doc)
  phases = phasesOf(doc).map((phase) => phase.id)
})
afterAll(() => hold(null))

/** The opening tags of the groups that draw a shape in an SVG: its id, its kind, its name and its place. */
const groupsOf = (svg: string, id: ID): string[] => svg.match(new RegExp(`<g[^>]* data-id="${id}"[^>]*>`, 'g')) ?? []
/** The place a group is moved to. */
function placeOf(group: string): { x: number; z: number } {
  const [, x, z] = /transform="translate\((-?[\d.]+) (-?[\d.]+)\)"/.exec(group) ?? []
  return { x: Number(x), z: Number(z) }
}

describe('the SVG of each phase of the example in which the first server moves', () => {
  let ofPhase: string[][]
  let ofNone: string[]
  let names: string[]

  beforeAll(async () => {
    const files = [await made('svg', phases[0]), await made('svg', phases[1]), await made('svg', phases[2]), await made('svg', null)]
    const groups = await Promise.all(files.map(async (one) => groupsOf(await one.file.text(), MOVER)))
    ofPhase = groups.slice(0, 3)
    ofNone = groups[3]
    names = files.map((one) => one.filename)
  })

  it('draws the server once in each of the three files and once in the file made with no phase held', () => {
    expect([...ofPhase, ofNone].map((groups) => groups.length)).toEqual([1, 1, 1, 1])
  })

  it('draws it inside the public subnet, where the drawing starts it, in the file of the first phase', () => {
    const at = placeOf(ofPhase[0][0])
    expect(at).toEqual(shape(MOVER).position)
    expect(within(edges(MOVER, at), edges(PUBLIC))).toBe(true)
  })

  it('draws it inside the private subnet, where the drawing moves it to, in the files of the second and the third phase', () => {
    for (const [group] of ofPhase.slice(1)) {
      const at = placeOf(group)
      expect(at).toEqual(movedTo())
      expect(within(edges(MOVER, at), edges(PRIVATE))).toBe(true)
      expect(within(edges(MOVER, at), edges(PUBLIC))).toBe(false)
    }
  })

  it('says the same of the server in the second and the third file, and another place in the first', () => {
    expect(ofPhase[2][0]).toBe(ofPhase[1][0])
    expect(ofPhase[0][0]).not.toBe(ofPhase[1][0])
  })

  it('draws it where it starts when no phase holds the stage', () => {
    expect(placeOf(ofNone[0])).toEqual(shape(MOVER).position)
    expect(ofNone[0]).toBe(ofPhase[0][0])
  })

  it('names each of the three files after its phase alone and the fourth after the drawing alone', () => {
    const said = phasesOf(doc).map((phase) => phase.name)
    const afterTheDrawing = names.map((name) => name.slice(doc.name.length))
    expect(names.every((name) => name.startsWith(doc.name))).toBe(true)
    expect(afterTheDrawing.map((rest) => said.filter((phase) => rest.includes(phase)))).toEqual([[said[0]], [said[1]], [said[2]], []])
    expect(names[3]).toBe(`${doc.name}.svg`)
  })
})

/** The slides of a deck, in their order. */
async function slidesOf(deck: Blob): Promise<string[]> {
  const zip = await JSZip.loadAsync(await deck.arrayBuffer())
  const count = Object.keys(zip.files).filter((file) => /^ppt\/slides\/slide\d+\.xml$/.test(file)).length
  return Promise.all(Array.from({ length: count }, (_, i) => zip.file(`ppt/slides/slide${i + 1}.xml`)!.async('string')))
}

/** The boxes of the objects of a slide that bear a name to the letter. */
function boxesNamed(slide: string, name: string): Box[] {
  const object = new RegExp(`<p:cNvPr id="\\d+" name="${name}"[^>]*>.*?<a:off x="(-?\\d+)" y="(-?\\d+)"\\s*/>\\s*<a:ext cx="(\\d+)" cy="(\\d+)"\\s*/>`, 'gs')
  return [...slide.matchAll(object)].map(([, x, y, wide, tall]) =>
    ({ west: Number(x), north: Number(y), east: Number(x) + Number(wide), south: Number(y) + Number(tall) }))
}

/** How far a box stands from the west and the north edge of another, as a part of that other: the same at every scale. */
const partOf = (inner: Box, outer: Box): { fromWest: number; fromNorth: number } => ({
  fromWest: (inner.west - outer.west) / (outer.east - outer.west),
  fromNorth: (inner.north - outer.north) / (outer.south - outer.north),
})

describe('the deck of each phase of the example in which the first server moves', () => {
  /** Of each deck, the slide that draws the drawing whole: the first that bears the server. */
  let whole: string[]
  let names: string[]
  const boxes = (deck: number, id: ID): Box[] => boxesNamed(whole[deck], shape(id).label)

  beforeAll(async () => {
    const decks = [await made('pptx', phases[0]), await made('pptx', phases[1]), await made('pptx', phases[2])]
    const slides = await Promise.all(decks.map((deck) => slidesOf(deck.file)))
    whole = slides.map((deck) => deck.find((slide) => boxesNamed(slide, shape(MOVER).label).length > 0) ?? '')
    names = decks.map((deck) => deck.filename)
  })

  it('bears the server once, and each of the two subnets once, on the slide of the whole drawing of each of the three decks', () => {
    expect(whole.map((_, deck) => [MOVER, PUBLIC, PRIVATE].map((id) => boxes(deck, id).length))).toEqual([[1, 1, 1], [1, 1, 1], [1, 1, 1]])
  })

  it('lays the server inside the public subnet in the deck of the first phase', () => {
    expect(within(boxes(0, MOVER)[0], boxes(0, PUBLIC)[0])).toBe(true)
    expect(within(boxes(0, MOVER)[0], boxes(0, PRIVATE)[0])).toBe(false)
  })

  it('lays the server inside the private subnet in the decks of the second and the third phase', () => {
    for (const deck of [1, 2]) {
      expect(within(boxes(deck, MOVER)[0], boxes(deck, PRIVATE)[0])).toBe(true)
      expect(within(boxes(deck, MOVER)[0], boxes(deck, PUBLIC)[0])).toBe(false)
    }
  })

  it('lays it at the place the drawing moves it to: as far into the private subnet as the drawing says, in both later decks', () => {
    const drawn = partOf(edges(MOVER, movedTo()), edges(PRIVATE))
    for (const deck of [1, 2]) {
      const laid = partOf(boxes(deck, MOVER)[0], boxes(deck, PRIVATE)[0])
      expect(laid.fromWest).toBeCloseTo(drawn.fromWest, 2)
      expect(laid.fromNorth).toBeCloseTo(drawn.fromNorth, 2)
    }
  })

  it('has two places in three decks: against the private subnet the server stands elsewhere in the first deck', () => {
    const [first, second] = [0, 1].map((deck) => partOf(boxes(deck, MOVER)[0], boxes(deck, PRIVATE)[0]))
    expect(Math.abs(first.fromWest - second.fromWest)).toBeGreaterThan(0.1)
    expect(first.fromWest).toBeLessThan(0)
  })

  it('names each deck after its phase alone', () => {
    const said = phasesOf(doc).map((phase) => phase.name)
    const afterTheDrawing = names.map((name) => name.slice(doc.name.length))
    expect(names.every((name) => name.startsWith(doc.name))).toBe(true)
    expect(afterTheDrawing.map((rest) => said.filter((phase) => rest.includes(phase)))).toEqual([[said[0]], [said[1]], [said[2]]])
  })
})
