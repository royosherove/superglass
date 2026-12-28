// @vitest-environment jsdom
import JSZip from 'jszip'
import type { Mesh, MeshStandardMaterial } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { inkFor, resolvePacketColor } from '../model/colors'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { diagramAsDocument } from '../model/diagrams'
import { withCanvasRun } from '../model/fillRun'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, Color, SubDiagram } from '../model/types'
import { buildTopology } from '../sim/topology'
import { useDoc } from '../store/docStore'
import { buildFlatDiagram } from './flat/build'
import { resolvePageBackground } from './flat/deck'
import { collectSections } from './flat/sections'
import { buildModel } from './glb'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/** What is saved of a diagram inside a shape that is drawn on a colour of its own. */

const LINEN: Color = '#f4f1e8'
const COAL: Color = '#101418'

/** That drawing as the diagram inside the one shape of a drawing on linen, open on the stage. */
function openInside(inner: ArchDocument, background?: Color): ArchDocument {
  const doc = createDocument('Works')
  doc.settings.background = LINEN
  doc.nodes.hall = { ...createNode({ id: 'hall', layerId: doc.layers[0].id, label: 'Hall' }), explodesTo: 'g_hall' }
  const { layers, groundLayerId, nodes, edges, loops, sankeys, views } = inner
  const entry: SubDiagram = { id: 'g_hall', name: 'Inside the hall', layers, groundLayerId, nodes, edges, loops, sankeys, views, ...(background && { background }) }
  doc.diagrams = { g_hall: entry }
  useDoc.getState().setDocument(doc)
  useDoc.getState().enterDiagram('hall')
  return useDoc.getState().doc
}

/** Two shapes and the automatic line between them. */
function press(): ArchDocument {
  const doc = createDocument('Press')
  const layerId = doc.layers[0].id
  for (const [id, x] of [['feed', 0], ['ram', 400]] as const) doc.nodes[id] = createNode({ id, layerId, label: id, x })
  doc.edges.belt = createEdge({ id: 'belt', source: 'feed', target: 'ram' })
  return doc
}

const pageOf = (svg: string): string | undefined => /<rect [^>]*fill="(#[0-9a-f]{6})"/.exec(svg)?.[1]
const lineOf = (doc: ArchDocument, background?: Color) => buildFlatDiagram(doc, background ? { background } : {}).layers.flatMap((layer) => layer.connectors)[0].color
const colourOf = (part: unknown): string => `#${((part as Mesh).material as MeshStandardMaterial).color.getHexString()}`

beforeEach(() => useDoc.getState().newDocument('Test'))

describe('a file of the open diagram of a shape', () => {
  it('has the page and the inks of the colour that the diagram says, and of the drawing where it says none', () => {
    const dark = openInside(press(), COAL)
    expect([pageOf(renderSvg(dark).svg), resolvePageBackground(dark, undefined), lineOf(dark)]).toEqual([COAL, COAL, inkFor(COAL)])
    const plain = openInside(press())
    expect([pageOf(renderSvg(plain).svg), resolvePageBackground(plain, undefined), lineOf(plain)]).toEqual([LINEN, LINEN, inkFor(LINEN)])
    expect(inkFor(COAL)).not.toBe(inkFor(LINEN))
  })

  it('has the page that was chosen for it, with its inks', () => {
    const dark = openInside(press(), COAL)
    expect([resolvePageBackground(dark, 'light'), lineOf(dark, '#ffffff')]).toEqual(['#ffffff', inkFor('#ffffff')])
  })

  it('draws no run of the drawing in it, also where its colour is the middle of the run', () => {
    const inside = openInside(press(), COAL)
    const settings = withCanvasRun(inside.settings, { from: '#603010', to: '#e0d090' })
    const said = (background?: Color) => buildFlatDiagram({ ...inside, settings, diagrams: { g_hall: { ...inside.diagrams!.g_hall, background } } }).canvasRun
    expect(said()).toBeDefined()
    expect([said(COAL), said(settings.background)]).toEqual([undefined, undefined])
  })

  it('has the bands of a Sankey in the colours of the page that it is on', () => {
    const flat = (doc: ArchDocument, background?: Color) => JSON.stringify(buildFlatDiagram(doc, { bands: true, ...(background && { background }) }).layers.map((layer) => [layer.bands, layer.barWords]))
    expect(buildFlatDiagram(budget(), { bands: true }).layers.flatMap((layer) => layer.bands ?? []).length).toBeGreaterThan(0)
    const [dark, light] = [openInside(budget(), COAL), openInside(budget())]
    expect(flat(dark, '#ffffff')).toBe(flat(light, '#ffffff'))
    expect(flat(dark)).toBe(flat(light, COAL))
    expect(flat(dark)).not.toBe(flat(light))
  })

  it('has the base plate of a 3D model in that colour', () => {
    const { root, dispose } = buildModel(openInside(press(), COAL))
    expect(colourOf(root.getObjectByName('Base'))).toBe(COAL)
    dispose()
  })

  it('has every slide on the colour of the open diagram', async () => {
    const deck = await JSZip.loadAsync(await (await buildPptx(openInside(press(), COAL))).arrayBuffer())
    const slides = await Promise.all(Object.keys(deck.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).map((name) => deck.file(name)!.async('string')))
    expect(slides.length).toBeGreaterThan(1)
    for (const slide of slides) expect(slide).toContain(`<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${COAL.slice(1)}"/>`)
  })
})

describe('a file of the whole drawing', () => {
  it('makes the document of each diagram inside with the colour that it says', () => {
    openInside(press(), COAL)
    useDoc.getState().exitDiagram()
    const doc = useDoc.getState().doc
    const sections = collectSections(doc, 'Works', (diagram) => buildFlatDiagram(diagram), true)
    expect(sections.map(({ flat }) => flat.background)).toEqual([LINEN, COAL])
    expect(pageOf(renderSvg(diagramAsDocument(doc, 'g_hall')!).svg)).toBe(COAL)
  })
})

describe('what moves on a connector of the open diagram', () => {
  it('has a colour that reads on the colour that the diagram says', () => {
    const [dark, plain] = [openInside(press(), COAL), openInside(press())]
    const belt = dark.edges.belt
    expect([resolvePacketColor(belt, dark), resolvePacketColor(belt, plain)]).toEqual([inkFor(COAL), inkFor(LINEN)])
  })

  it('has the automatic colours of a dark canvas where that colour is dark', () => {
    const two = press()
    two.edges.back = createEdge({ id: 'back', source: 'ram', target: 'feed' })
    for (const node of Object.values(two.nodes)) node.sim = { role: 'source', rate: 1 }
    const [dark, plain] = [openInside(two, COAL), openInside(two)]
    const paint = (doc: ArchDocument) => [...buildTopology(doc, getRoutes(doc)).nodes.values()].map((node) => node.auto)
    expect(paint(dark)).toEqual(paint({ ...plain, settings: { ...plain.settings, background: COAL } }))
    expect(paint(dark)).not.toEqual(paint(plain))
  })
})
