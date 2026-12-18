// @vitest-environment jsdom
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { buildFlatDiagram } from './flat/build'
import { collectSections } from './flat/sections'
import { artworkDocument, nestedDocument } from './flat/testDiagrams'
import { buildPdf, PDF_MIME } from './pdf'
import type { PdfOptions } from './pdf'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAk+Uzr4AAAAASUVORK5CYII='

function sample(id: string): ArchDocument {
  const doc = loadSample(id)
  if (!doc) throw new Error(`No sample "${id}"`)
  return doc
}

function bytesOf(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then((b) => new Uint8Array(b))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

function isPlainText(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (!(code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 126))) return false
  }
  return true
}

interface PageLink {
  /** The page the link is on and the page it leads to, counting from 1. */
  from: number
  to: number
  /** The linked area in points, measured from the top-left corner of the page. */
  x: number
  y: number
  width: number
  height: number
}

interface Pdf {
  blob: Blob
  /** The file as text, one character per byte. */
  raw: string
  /** Every link from one page of the file to another, in page order. */
  links: PageLink[]
  pages: number
  /** Width and height of every page, in points. */
  sizes: Array<[number, number]>
  /** The decompressed drawing instructions of every stream that is one. */
  content: string
  /** How many pieces of text are drawn. */
  textRuns: number
  images: number
}

async function pdfOf(doc: ArchDocument, opts: PdfOptions = {}): Promise<Pdf> {
  const blob = await buildPdf(doc, opts)
  const bytes = await bytesOf(blob)
  const raw = Buffer.from(bytes).toString('latin1')
  const sizes = [...raw.matchAll(/\/Type \/Page\b[^]*?\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number])
  let content = ''
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const start = (m.index ?? 0) + m[0].length
    const end = raw.indexOf('endstream', start)
    try {
      const text = inflateSync(Buffer.from(raw.slice(start, end), 'latin1')).toString('latin1')
      // Page content is plain drawing operators; fonts and pictures are binary.
      if (isPlainText(text.slice(0, 2000))) content += text + '\n'
    } catch {
      // not a deflated stream
    }
  }
  // Pages are objects listed in reading order; a link is an annotation on its page that names the page it leads to.
  const order = (/\/Kids \[([^\]]*)\]/.exec(raw)?.[1].match(/\d+(?= 0 R)/g) ?? []).map(Number)
  const links: PageLink[] = []
  for (const m of raw.matchAll(/(\d+) 0 obj\s*<<\s*\/Type \/Page\b([^]*?)endobj/g)) {
    const height = Number(/\/MediaBox \[0 0 [\d.]+ ([\d.]+)\]/.exec(m[2])?.[1])
    for (const a of m[2].matchAll(/\/Subtype \/Link \/Rect \[([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)\] [^>]*?\/Dest \[(\d+) 0 R \/Fit\]/g)) {
      const [x1, y1, x2, y2] = a.slice(1, 5).map(Number)
      links.push({
        from: order.indexOf(Number(m[1])) + 1,
        to: order.indexOf(Number(a[5])) + 1,
        x: Math.min(x1, x2),
        y: height - Math.max(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
      })
    }
  }
  links.sort((a, b) => a.from - b.from)
  return {
    blob,
    raw,
    links,
    pages: (raw.match(/\/Type \/Page\b/g) ?? []).length,
    sizes,
    content,
    textRuns: (content.match(/\bTj\b/g) ?? []).length,
    images: (raw.match(/\/Subtype \/Image\b/g) ?? []).length,
  }
}

describe('buildPdf', () => {
  it('makes a one-page vector PDF for a single layer', async () => {
    const pdf = await pdfOf(sample('tiny'))
    expect(pdf.blob.type).toBe(PDF_MIME)
    expect(pdf.raw.startsWith('%PDF-')).toBe(true)
    expect(pdf.raw.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(pdf.pages).toBe(1)
    expect(pdf.sizes).toEqual([[960, 540]]) // 16:9, landscape
    expect(pdf.images).toBe(0) // artwork, not a picture of it
    expect(pdf.textRuns).toBe(4) // the title and three labels, as text
    expect(pdf.raw).toContain('/Title (Tiny example)')
    // vector paths: fills, strokes and curves
    expect(pdf.content).toMatch(/\bre\b[\s\S]*\bf\b/) // the page colour
    expect((pdf.content.match(/ c\n/g) ?? []).length).toBeGreaterThan(8) // rounded corners and the can
    expect((pdf.content.match(/ l\n/g) ?? []).length).toBeGreaterThan(6)
  })

  it('embeds the label font, and only the cuts in use', async () => {
    const pdf = await pdfOf(sample('tiny')) // bold labels and a bold title
    expect(pdf.raw.match(/\/FontFile2 /g)).toHaveLength(1) // one embedded TrueType font
    expect(pdf.raw).toContain('/BaseFont /BarlowSemiCondensed-Bold')
    expect(pdf.raw).not.toContain('BarlowSemiCondensed-Medium')
    expect(pdf.raw).not.toContain('Helvetica')
    const mixed = await pdfOf(sample('kitchen')) // captions and connector labels are regular weight
    expect(mixed.raw.match(/\/FontFile2 /g)).toHaveLength(2)
    expect(mixed.raw).toContain('/BaseFont /BarlowSemiCondensed-Medium')
    expect(mixed.raw).toContain('/BaseFont /BarlowSemiCondensed-Bold')
    expect(mixed.raw).not.toMatch(/BarlowSemiCondensed-\w*Italic/) // no italic label, no italic font
  })

  it('adds a page per layer, top layer first, after the diagram', async () => {
    const doc = sample('kitchen')
    const pdf = await pdfOf(doc)
    expect(pdf.pages).toBe(3)
    const flat = buildFlatDiagram(doc)
    const lines = (layers: typeof flat.layers) =>
      layers.reduce((n, l) => n + l.shapes.reduce((m, s) => m + (s.label?.lines.length ?? 0), 0) + l.connectors.reduce((m, c) => m + (c.label?.lines.length ?? 0), 0), 0)
    const sameLayer = flat.layers.map((l) => ({ ...l, connectors: l.connectors.filter((c) => !c.crossLayer) }))
    // every line of every label is drawn as text: once on the diagram page and once on its layer's page, plus three titles
    expect(pdf.textRuns).toBe(3 + lines(flat.layers) + lines(sameLayer))
    expect((await pdfOf(doc, { perLayerPages: false })).pages).toBe(1)
    expect((await pdfOf(doc, { perLayer: false })).pages).toBe(1)
  })

  it('starts with the picture of the 3D view when there is one', async () => {
    const doc = sample('kitchen')
    const pdf = await pdfOf(doc, { heroImage: { dataUrl: PNG, width: 1600, height: 900 } })
    expect(pdf.pages).toBe(4)
    expect(pdf.images).toBe(1)
    expect((await pdfOf(doc, { heroImage: null })).images).toBe(0)
    expect((await pdfOf(doc, { heroImage: { dataUrl: 'nope', width: 1, height: 1 } })).pages).toBe(3)
  })

  it('offers slide, A4 and Letter pages, always landscape', async () => {
    const doc = sample('tiny')
    expect((await pdfOf(doc, { pageSize: 'slide' })).sizes).toEqual([[960, 540]])
    const [a4] = (await pdfOf(doc, { pageSize: 'a4' })).sizes
    expect(a4[0]).toBeCloseTo(841.89, 1)
    expect(a4[1]).toBeCloseTo(595.28, 1)
    expect((await pdfOf(doc, { pageSize: 'letter' })).sizes).toEqual([[792, 612]])
    expect((await pdfOf(doc, { pageSize: 'poster' as PdfOptions['pageSize'] })).sizes).toEqual([[960, 540]])
  })

  it('paints the page in the chosen background, or not at all', async () => {
    const doc = sample('tiny') // on the blueprint navy #0f2440
    // The page is the first thing drawn: a fill colour (grey "g" or RGB "rg"), then a rectangle the size of the page.
    const fill = (pdf: Pdf) => {
      const m = /^([\d. ]+) (g|rg)\n0\.? 540\.? 960\.? -540\.? re\nf\n/m.exec(pdf.content)
      if (!m) return undefined
      const parts = m[1].trim().split(' ').map((v) => Math.round(Number(v) * 255))
      return parts.length === 1 ? [parts[0], parts[0], parts[0]] : parts
    }
    expect(fill(await pdfOf(doc))).toEqual([15, 36, 64])
    expect(fill(await pdfOf(doc, { background: 'light' }))).toEqual([255, 255, 255])
    expect(fill(await pdfOf(doc, { background: '#336699' }))).toEqual([51, 102, 153])
    expect(fill(await pdfOf(doc, { background: 'transparent' }))).toBeUndefined()
  })

  it('includes only the chosen layers', async () => {
    const pdf = await pdfOf(sample('kitchen'), { layerIds: ['l_upper'] })
    expect(pdf.pages).toBe(1)
    expect(pdf.textRuns).toBe(1 + 3)
  })

  it('draws picture shapes into the page', async () => {
    const doc = createDocument('Picture')
    const node = createNode({ id: 'i', layerId: doc.layers[0].id, kind: 'image', label: 'Logo', imageSrc: PNG, size: { width: 200, depth: 100 }, rotation: 10 })
    doc.nodes[node.id] = node
    const pdf = await pdfOf(doc)
    expect(pdf.pages).toBe(1)
    expect(pdf.images).toBe(1)
    expect(pdf.textRuns).toBe(2)
  })

  it('draws the name of a rotated shape level: the shape is painted under its turn, the words of the page under none', async () => {
    const doc = createDocument('Turned')
    const node = createNode({ id: 'b', layerId: doc.layers[0].id, kind: 'box', label: 'Level name', rotation: 30 })
    doc.nodes[node.id] = node
    const { content } = await pdfOf(doc)
    // Whether a turn is open where something is drawn: `q` keeps what is open, `Q` gives it back, `cm` and `Tm` may turn.
    const painted: boolean[] = []
    const written: boolean[] = []
    const open = [false]
    let words = false
    for (const line of content.split('\n').map((each) => each.trim())) {
      const matrix = /^-?[\d.]+ (-?[\d.]+) (-?[\d.]+) -?[\d.]+ -?[\d.]+ -?[\d.]+ (cm|Tm)$/.exec(line)
      const turns = matrix !== null && (Math.abs(Number(matrix[1])) > 1e-6 || Math.abs(Number(matrix[2])) > 1e-6)
      if (line === 'q') open.push(open.at(-1)!)
      else if (line === 'Q') open.pop()
      else if (matrix?.[3] === 'cm') open[open.length - 1] ||= turns
      else if (matrix?.[3] === 'Tm') words = turns
      else if (line === 'BT') words = false
      else if (/ T[jJ]$/.test(line)) written.push(open.at(-1)! || words)
      else if (/^(f|f\*|B|B\*|S)$/.test(line)) painted.push(open.at(-1)!)
    }
    expect(painted).toContain(true)
    expect(written.length).toBeGreaterThan(1)
    expect(written).not.toContain(true)
  })

  it('copes with text the label font cannot draw, and with awkward titles', async () => {
    const doc = createDocument('Größe → 東京 (draft)')
    const layer = doc.layers[0].id
    const upper = createLayer('שכבה', 1)
    doc.layers.push(upper)
    for (const node of [
      createNode({ id: 'a', layerId: layer, label: 'Müller & Søn – “quoted”' }),
      createNode({ id: 'b', layerId: layer, x: 300, label: 'A → B\n東京' }),
      createNode({ id: 'c', layerId: upper.id, x: 600, label: '(parens) \\ back' }),
    ]) {
      doc.nodes[node.id] = node
    }
    doc.edges.e = createEdge({ id: 'e', source: 'a', target: 'b', label: 'שלום' })
    const pdf = await pdfOf(doc)
    expect(pdf.pages).toBe(3)
    expect(pdf.raw.startsWith('%PDF-')).toBe(true)
    expect(pdf.textRuns).toBeGreaterThanOrEqual(3 + 2 * 5)
  })

  it('survives an empty document', async () => {
    const pdf = await pdfOf(createDocument('Empty'))
    expect(pdf.pages).toBe(1)
    expect(pdf.textRuns).toBe(1)
  })

  it('leaves the DOM as it found it', async () => {
    const before = { image: globalThis.Image, getContext: HTMLCanvasElement.prototype.getContext, getBBox: 'getBBox' in SVGElement.prototype }
    await Promise.all([pdfOf(sample('tiny')), pdfOf(sample('kitchen'))])
    expect(globalThis.Image).toBe(before.image)
    expect(HTMLCanvasElement.prototype.getContext).toBe(before.getContext)
    expect('getBBox' in SVGElement.prototype).toBe(before.getBBox)
  })
})

describe('diagrams inside shapes', () => {
  const jumps = (pdf: Pdf) => pdf.links.map((l) => `${l.from} to ${l.to}`)
  /** How many lines of text the labels of a flat diagram take, optionally on one layer only. */
  const labelLines = (flat: ReturnType<typeof buildFlatDiagram>, layerId?: string) =>
    flat.layers
      .filter((l) => !layerId || l.id === layerId)
      .reduce(
        (n, l) =>
          n +
          l.shapes.reduce((m, s) => m + (s.label?.lines.length ?? 0), 0) +
          l.connectors.filter((c) => !layerId || !c.crossLayer).reduce((m, c) => m + (c.label?.lines.length ?? 0), 0),
        0,
      )

  it('adds the pages of every diagram that can be reached, after the open one', async () => {
    const doc = nestedDocument()
    const pdf = await pdfOf(doc)
    // Shop and its two layers, "Service internals" (one layer, shared by two shapes: once), "Worker loop" and its two layers
    expect(pdf.pages).toBe(7)
    expect(pdf.images).toBe(0)
    expect(pdf.raw).toContain('/Title (Shop)')

    // every page has its title, the four pages of the sub-diagrams have "Back to …", and every label is drawn as text
    const sections = collectSections(doc, 'Shop', (diagram) => buildFlatDiagram(diagram), true)
    const labels = sections.reduce((n, s) => n + labelLines(s.flat) + (s.flat.layers.length > 1 ? s.flat.layers.reduce((m, l) => m + labelLines(s.flat, l.id), 0) : 0), 0)
    expect(labels).toBe(14)
    expect(pdf.textRuns).toBe(7 + 4 + labels)
  })

  it('links the shapes to the page of the diagram inside them, and the sub-diagrams back', async () => {
    const pdf = await pdfOf(nestedDocument())
    expect(jumps(pdf)).toEqual([
      '1 to 4', // Orders
      '1 to 4', // Billing: the same diagram
      '3 to 4', // … and again on the page of their layer
      '3 to 4',
      '4 to 5', // Worker, on "Service internals"
      '4 to 1', // Back to Shop
      '5 to 4', // Handle points back at "Service internals"
      '5 to 4', // Back to Service internals
      '6 to 4', // Handle on the page of its layer
      '6 to 4',
      '7 to 4', // only the way back
    ])
    for (const link of pdf.links) {
      expect(link.width).toBeGreaterThan(10)
      expect(link.height).toBeGreaterThan(10)
      expect(link.x).toBeGreaterThanOrEqual(0)
      expect(link.y).toBeGreaterThanOrEqual(0)
      expect(link.x + link.width).toBeLessThanOrEqual(960)
      expect(link.y + link.height).toBeLessThanOrEqual(540)
    }
    // the two shapes on page 1 are side by side; the way back is at the foot of the page, on the left
    const [orders, billing] = pdf.links
    expect(orders.x + orders.width).toBeLessThan(billing.x)
    const back = pdf.links.find((l) => l.from === 4 && l.to === 1)!
    expect(back.x).toBeLessThan(40)
    expect(back.y).toBeGreaterThan(500)
    expect(back.width).toBeLessThan(120)
  })

  it('shows a diagram that is too large for one page whole first and then in parts, and numbers the pages by it', async () => {
    const doc = nestedDocument()
    const before = await pdfOf(doc)
    // spread the open diagram out until its names could not be read on one page
    doc.nodes.billing.position.x = 5200
    const pdf = await pdfOf(doc)
    // page 1 is still the whole diagram; its two parts follow, and each layer that needs them has parts too
    expect(pdf.pages).toBeGreaterThanOrEqual(before.pages + 2)
    const fromOverview = pdf.links.filter((l) => l.from === 1)
    expect(fromOverview).toHaveLength(2) // Orders and Billing, both leading into the same diagram
    const inside = fromOverview[0].to
    expect(fromOverview[1].to).toBe(inside)
    expect(inside).toBeGreaterThan(3)
    // each part shows one of the two, as a link to the same page
    expect(pdf.links.filter((l) => l.from === 2).map((l) => l.to)).toEqual([inside])
    expect(pdf.links.filter((l) => l.from === 3).map((l) => l.to)).toEqual([inside])
    // on a part the shapes are larger than on the overview
    const onOverview = fromOverview[0]
    const onPart = pdf.links.find((l) => l.from === 2)!
    expect(onPart.width).toBeGreaterThan(onOverview.width * 1.5)
    // "Back" leads to the part that shows the shape large enough to read, not to the overview
    const back = pdf.links.filter((l) => l.from === inside && l.y > 500)
    expect(back.map((l) => l.to)).toEqual([2])
    for (const link of pdf.links) {
      expect(link.x).toBeGreaterThanOrEqual(0)
      expect(link.x + link.width).toBeLessThanOrEqual(960)
      expect(link.y + link.height).toBeLessThanOrEqual(540)
    }
  })

  it('counts the picture of the 3D view when it numbers the pages', async () => {
    const pdf = await pdfOf(nestedDocument(), { heroImage: { dataUrl: PNG, width: 1600, height: 900 } })
    expect(pdf.pages).toBe(8)
    expect(jumps(pdf).slice(0, 2)).toEqual(['2 to 5', '2 to 5'])
    expect(jumps(pdf)).toContain('5 to 2') // Back to Shop leads to the diagram, not to the picture
  })

  it('leaves the sub-diagrams out when asked', async () => {
    const pdf = await pdfOf(nestedDocument(), { includeSubDiagrams: false })
    expect(pdf.pages).toBe(3)
    expect(pdf.links).toEqual([])
    expect(pdf.raw).not.toContain('/Annots')
    const flat = await pdfOf(nestedDocument(), { perLayer: false })
    expect(flat.pages).toBe(3)
    expect(jumps(flat)).toEqual(['1 to 2', '1 to 2', '2 to 3', '2 to 1', '3 to 2', '3 to 2'])
  })

  it('starts from the sub-diagram that is open, under its name', async () => {
    useDoc.getState().setDocument(nestedDocument())
    expect(useDoc.getState().enterDiagram('orders')).toBe(true)
    const pdf = await pdfOf(useDoc.getState().doc)
    expect(pdf.raw).toContain('/Title (Service internals)')
    expect(pdf.pages).toBe(4) // Service internals, then Worker loop and its two layers
    expect(jumps(pdf)).toEqual(['1 to 2', '2 to 1', '2 to 1', '3 to 1', '3 to 1', '4 to 1'])
  })

  it('has no links in a document without sub-diagrams', async () => {
    const pdf = await pdfOf(sample('kitchen'))
    expect(pdf.links).toEqual([])
    expect(pdf.raw).not.toContain('/Annots')
  })
})

describe('shapes made of artwork', () => {
  it('are drawn as the artwork’s own outlines on every page they are on, and as one picture when see-through', async () => {
    const doc = artworkDocument()
    const pdf = await pdfOf(doc)
    // the diagram, its two layers (Themed, then Tokens), and the diagram inside the robot
    expect(pdf.pages).toBe(4)
    // vector artwork, not pictures of it: but for the see-through robot, which is one picture (and its mask) on both its pages
    expect(pdf.images).toBe(2)
    expect(pdf.raw).toContain('/Title (Artwork)')

    // every name is text: four page titles, "Back to Artwork", and the labels of each page
    const flat = buildFlatDiagram(doc)
    const lines = (layerId?: string) =>
      flat.layers
        .filter((l) => !layerId || l.id === layerId)
        .reduce((n, l) => n + l.shapes.filter((s) => s.label).length + l.connectors.filter((c) => c.label && (!layerId || !c.crossLayer)).length, 0)
    expect(lines()).toBe(8)
    expect(pdf.textRuns).toBe(4 + 1 + lines() + lines(flat.layers[0].id) + lines(flat.layers[1].id) + 1)

    // the robot's body in each shape's own colour, and the colours the artwork brings itself
    const fills = (color: string) => (pdf.content.match(new RegExp(`(?:^|\\n)${color.replace(/\./g, '\\.')} rg\\n`, 'g')) ?? []).length
    expect(fills('0.9 0.28 0.3')).toBe(2) // the red robot: on the diagram's page and on its layer's
    expect(fills('0.18 0.77 0.37')).toBeGreaterThanOrEqual(5) // the green ones in vector: two of them twice and the one inside
    expect(fills('1. 0.82 0.25')).toBeGreaterThanOrEqual(7) // an antenna ball on every robot drawn in vector
    // the face plate's holes: filled by the even-odd rule, with its outline (seven robots in vector)
    expect((pdf.content.match(/\nB\*\n/g) ?? []).length).toBe(7)
    // arcs and rounded corners arrive as curves, round joins as round joins
    expect((pdf.content.match(/ c\n/g) ?? []).length).toBeGreaterThan(7 * 8)
    expect(pdf.content).toContain('\n1 j\n')
    // the see-through robot: one picture at half strength, placed on the page of the diagram and on its layer's
    expect(pdf.raw).toContain('/ca 0.5')
    expect((pdf.content.match(/\/I\d+ Do\n/g) ?? []).length).toBe(2)
  })

  it('link artwork that has a diagram inside to that diagram’s page', async () => {
    const pdf = await pdfOf(artworkDocument())
    expect(pdf.links.map((l) => `${l.from} to ${l.to}`)).toEqual([
      '1 to 4', // the robot, on the page of the whole diagram
      '3 to 4', // … and on the page of its layer
      '4 to 1', // back
    ])
    // the link covers the artwork and its caption
    const [robot] = pdf.links
    expect(robot.height).toBeGreaterThan(robot.width)
  })
})

describe('show only', () => {
  it('draws only the shapes that are shown, and has no page for a layer or a diagram they do not reach', async () => {
    const doc = nestedDocument() // Orders and Billing on "Services", Shopper on "Clients"; both services lead to "Service internals"
    expect((await pdfOf(doc)).pages).toBe(7)
    // Shopper alone: one page (the other layer has nothing on it, and no shape with a diagram inside is drawn)
    const one = await pdfOf(doc, { shownNodeIds: ['shopper'] })
    expect(one.pages).toBe(1)
    expect(one.links).toEqual([])
    // Orders and Shopper: the diagram and both layers, then the diagrams inside Orders, which show everything
    const two = await pdfOf(doc, { shownNodeIds: ['orders', 'shopper'] })
    expect(two.pages).toBe(7)
    const all = await pdfOf(doc)
    expect(two.textRuns).toBeLessThan(all.textRuns) // no "Billing", no "charge"
    expect((await pdfOf(doc, { shownNodeIds: [] })).textRuns).toBe(all.textRuns)
  })
})

describe('diagrams with nothing in them', () => {
  it('get no page, and the shape that leads to one is no link', async () => {
    const doc = nestedDocument()
    const before = await pdfOf(doc)
    doc.diagrams = { ...doc.diagrams, g_empty: { ...structuredClone(doc.diagrams!.g_loop), id: 'g_empty', name: 'Inside Shopper', nodes: {}, edges: {} } }
    doc.nodes.shopper = { ...doc.nodes.shopper, explodesTo: 'g_empty' }
    const after = await pdfOf(doc)
    expect(after.pages).toBe(before.pages)
    expect(after.links.map((l) => [l.from, l.to])).toEqual(before.links.map((l) => [l.from, l.to]))
  })
})

describe('a zone that says a dash, in a PDF', () => {
  const zoneDoc = (dash?: 'dashed') => {
    const doc = createDocument('Zones')
    doc.nodes.zone = createNode({ id: 'zone', layerId: doc.layers[0].id, kind: 'zone', size: { width: 300, depth: 200 }, ...(dash && { style: { dash } }) })
    return doc
  }
  /** Every dash pattern that the page sets: `[a b] phase d`. */
  const patterns = (content: string) => content.match(/\[[\d. ]+\] [\d.]+ d\n/g) ?? []

  it('draws the dashes of the SVG: one pattern of a dash and its gap, where a solid zone sets none', async () => {
    expect(patterns((await pdfOf(zoneDoc())).content)).toEqual([])
    // The page may set the pattern more than once, and take it off again with an empty one.
    const set = new Set(patterns((await pdfOf(zoneDoc('dashed'))).content).filter((one) => !one.startsWith('[]')))
    expect(set.size).toBe(1)
    const [pattern = ''] = set
    const [ink, gap] = pattern.slice(1, pattern.indexOf(']')).split(' ').map(Number)
    expect(ink / gap).toBeCloseTo(5 / 3, 1)
  })
})
