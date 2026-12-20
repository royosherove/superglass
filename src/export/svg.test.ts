// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { parseArtwork } from '../art'
import { sideAnchor, standingOutline } from '../geometry/outline'
import { ZONE_WALL } from '../geometry/zoneWall'
import { setCover } from '../model/cover'
import { createDocument, createEdge, createLayer, createNode, KINDS } from '../model/defaults'
import { factoryOf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { chooseZoneWalls, resetZoneWalls } from '../ui/settings/zoneWallChoices'
import { nameOnStage } from '../scene/nodes/labelLayout'
import { buildFlatDiagram, standsUpright } from './flat/build'
import { artPictureKey } from './flat/pictures'
import { artworkDocument, nestedDocument, ROBOT_ART, TURNS, turnedDocument } from './flat/testDiagrams'
import { loadSvgFonts, renderFlatSvg, renderSvg } from './svg'
import { LINE_HEIGHT } from './text'

function parse(svg: string): Document {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const error = doc.querySelector('parsererror')
  if (error) throw new Error(`The SVG is not well-formed: ${error.textContent}`)
  return doc
}

function sample(id: string): ArchDocument {
  const doc = loadSample(id)
  if (!doc) throw new Error(`No sample "${id}"`)
  return doc
}

/** Text of every `<text>` element, with the lines of a label joined by spaces. */
function texts(doc: Document): string[] {
  return [...doc.querySelectorAll('text')].map((t) =>
    t.querySelectorAll('tspan').length ? [...t.querySelectorAll('tspan')].map((s) => s.textContent).join(' ') : (t.textContent ?? ''),
  )
}

/** How many `<path>` elements a shape of each kind is drawn with (a picture adds an `<image>` instead). */
const PATHS: Record<string, number> = {
  box: 1,
  roundedBox: 1,
  diamond: 1,
  ellipse: 1,
  hexagon: 1,
  parallelogram: 1,
  cloud: 1,
  zone: 2,
  cylinder: 2,
  pipe: 2,
  person: 2,
  actor: 2,
  note: 2,
  text: 0,
}

describe.each(['tiny', 'kitchen'])('renderSvg(%s)', (id) => {
  const source = sample(id)
  const result = renderSvg(source)
  const doc = parse(result.svg)
  const root = doc.documentElement
  const flat = buildFlatDiagram(source)

  it('is a standalone, well-formed SVG sized to the padded drawing', () => {
    expect(root.nodeName).toBe('svg')
    expect(root.namespaceURI).toBe('http://www.w3.org/2000/svg')
    const { x, y, width, height } = flat.bounds
    expect(root.getAttribute('viewBox')?.split(' ').map(Number)).toEqual([x, y, width, height].map((n) => Number(n.toFixed(2))))
    expect(Number(root.getAttribute('width'))).toBeCloseTo(width, 1)
    expect(Number(root.getAttribute('height'))).toBeCloseTo(height, 1)
    expect(result.width).toBeCloseTo(width, 1)
    expect(result.height).toBeCloseTo(height, 1)
    expect(root.getAttribute('font-family')).toBe("'Barlow Semi Condensed', 'Arial Narrow', Arial, sans-serif")
    expect(result.svg).not.toContain('&quot;')
    expect(doc.querySelector('svg > title')?.textContent).toBe(source.name)
    expect(result.svg).not.toContain('NaN')
    expect(result.svg).not.toContain('undefined')
  })

  it('paints the document background', () => {
    const page = doc.querySelector('svg > rect')
    expect(page?.getAttribute('fill')).toBe(source.settings.background)
    expect(Number(page?.getAttribute('width'))).toBeCloseTo(flat.bounds.width, 1)
  })

  it('has one readable group per visible layer, bottom layer first', () => {
    const groups = [...doc.querySelectorAll('svg > g')]
    const visible = source.layers.filter((l) => l.visible)
    expect(groups.map((g) => g.getAttribute('data-name'))).toEqual(visible.map((l) => l.name))
    expect(groups.map((g) => g.getAttribute('data-layer-id'))).toEqual(visible.map((l) => l.id))
    for (const g of groups) expect(g.id).toMatch(/^layer-\d+-[a-z0-9-]+$/)
    expect(new Set(groups.map((g) => g.id)).size).toBe(groups.length)
  })

  it('gives every group a readable id that is unique in the file', () => {
    const ids = [...doc.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^(layer|shape|connector|label)-[a-z0-9-]*[a-z0-9]$/)
    expect(ids.filter((id) => id.startsWith('shape-'))).toHaveLength(Object.keys(source.nodes).length)
    const first = Object.values(source.nodes)[0]
    expect(doc.querySelector(`g[data-id="${first.id}"]`)?.id).toBe(`shape-${first.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`)
  })

  it('draws every shape with the right number of paths', () => {
    const nodes = Object.values(source.nodes)
    const groups = [...doc.querySelectorAll('g[data-kind]')]
    expect(groups.map((g) => g.getAttribute('data-id')).sort()).toEqual(nodes.map((n) => n.id).sort())
    for (const node of nodes) {
      const g = doc.querySelector(`g[data-id="${node.id}"]`)
      expect(g?.getAttribute('data-kind')).toBe(node.kind)
      expect(g?.querySelectorAll('path').length, node.kind).toBe(PATHS[node.kind])
      expect(g?.getAttribute('transform')).toContain(`translate(${node.position.x} ${node.position.z})`)
      if (node.rotation) expect(g?.querySelector('path')?.parentElement?.getAttribute('transform')).toBe(`rotate(${node.rotation})`)
    }
    const expected = nodes.reduce((sum, n) => sum + PATHS[n.kind], 0)
    expect(doc.querySelectorAll('g[data-kind] path').length).toBe(expected)
  })

  it('contains every label', () => {
    const found = texts(doc)
    for (const node of Object.values(source.nodes)) {
      if (node.label.trim()) expect(found, node.label).toContain(node.label.replace(/\s+/g, ' ').trim())
    }
    for (const connector of flat.layers.flatMap((l) => l.connectors)) {
      if (connector.label) expect(found).toContain(connector.label.lines.join(' '))
    }
    const labelled = flat.layers.flatMap((l) => l.connectors).filter((c) => c.label)
    expect(doc.querySelectorAll('g[data-label-for] > rect').length).toBe(labelled.length)
  })

  it('draws every visible connector with its line, heads and style', () => {
    const connectors = flat.layers.flatMap((l) => l.connectors)
    expect(connectors.length).toBeGreaterThan(0)
    for (const connector of connectors) {
      const g = doc.querySelector(`g[data-id="${connector.id}"]`)
      expect(g, connector.id).not.toBeNull()
      const [line, ...heads] = [...(g?.querySelectorAll('path') ?? [])]
      // A line that lies wholly under the plate of its label is not written: its heads stand alone.
      if (connector.label && line.getAttribute('fill') !== 'none') {
        expect(heads.length + 1, connector.id).toBe([connector.startHead, connector.endHead].filter((h) => h !== 'none').length)
        continue
      }
      expect(line.getAttribute('fill')).toBe('none')
      expect(line.getAttribute('stroke')).toBe(connector.color)
      expect(Number(line.getAttribute('stroke-width'))).toBe(connector.width)
      expect(line.getAttribute('stroke-linejoin')).toBe('round')
      expect(line.hasAttribute('stroke-dasharray')).toBe(connector.dash !== 'solid')
      const wanted = [connector.startHead, connector.endHead].filter((h) => h !== 'none').length
      expect(heads.length, connector.id).toBe(wanted)
      for (const head of heads) expect(head.getAttribute('fill')).toBe(connector.color)
      expect(g?.hasAttribute('marker-end')).toBe(false)
    }
    expect(doc.querySelectorAll('marker').length).toBe(0)
  })
})

describe('renderSvg details', () => {
  function single(patch: Parameters<typeof createNode>[0] extends infer T ? Partial<T> : never, name = 'One') {
    const doc = createDocument(name)
    const node = createNode({ id: 'n', layerId: doc.layers[0].id, ...patch })
    doc.nodes[node.id] = node
    return doc
  }

  it('escapes text, names and attributes', () => {
    const doc = single({ label: 'R&D <"prod"> \u0001 ok' }, 'A & B <diagram>')
    const { svg } = renderSvg(doc)
    // the control character is dropped: no XML document can carry it
    expect(svg).toContain('R&amp;D &lt;"prod"&gt; ok')
    expect(svg).toContain('<title>A &amp; B &lt;diagram&gt;</title>')
    expect(svg).toContain('data-name="R&amp;D &lt;&quot;prod&quot;&gt; ok"')
    expect(texts(parse(svg))).toEqual(['R&D <"prod"> ok'])
  })

  it('writes one tspan per line, centred on the shape', () => {
    const doc = single({ label: 'First line\nSecond line', kind: 'box' })
    const text = parse(renderSvg(doc).svg).querySelector('g[data-kind] text')
    expect(text?.getAttribute('text-anchor')).toBe('middle')
    expect(text?.getAttribute('font-size')).toBe('15')
    expect(text?.getAttribute('font-weight')).toBe('700')
    const spans = [...(text?.querySelectorAll('tspan') ?? [])]
    expect(spans.map((s) => s.textContent)).toEqual(['First line', 'Second line'])
    expect(spans.map((s) => s.getAttribute('x'))).toEqual(['0', '0'])
    const [y1, y2] = spans.map((s) => Number(s.getAttribute('y')))
    expect(y2 - y1).toBeCloseTo(18, 6) // 1.2 x 15
    expect((y1 + y2) / 2).toBeCloseTo(5.25, 6) // the pair is centred on capitals: half the cap height below the middle
  })

  it('keeps ids unique and valid for shapes that share a name or have none in Latin letters', () => {
    const doc = createDocument('Ids')
    const layer = doc.layers[0].id
    for (const [id, label, kind] of [
      ['a', 'API', 'roundedBox'],
      ['b', 'API', 'roundedBox'],
      ['c', 'API 2', 'roundedBox'],
      ['d', 'שלום', 'cylinder'],
      ['e', '', 'diamond'],
      ['f', '42', 'box'],
    ] as const) {
      doc.nodes[id] = createNode({ id, layerId: layer, kind, label, x: Object.keys(doc.nodes).length * 220 })
    }
    const parsed = parse(renderSvg(doc).svg)
    const idOf = (node: string) => parsed.querySelector(`g[data-id="${node}"]`)?.id
    expect(['a', 'b', 'c', 'd', 'e', 'f'].map(idOf)).toEqual(['shape-api', 'shape-api-2', 'shape-api-2-2', 'shape-cylinder', 'shape-diamond', 'shape-42'])
  })

  it('writes weight and slant per label', () => {
    const doc = single({ label: 'Note', kind: 'note', style: { italic: true } })
    const text = parse(renderSvg(doc).svg).querySelector('text')
    expect(text?.getAttribute('font-weight')).toBe('500')
    expect(text?.getAttribute('font-style')).toBe('italic')
  })

  it('draws a zone’s wall as a band under its floor: the zone’s colour at the wall’s strength, no line of its own, as wide as the USUAL wall whatever walls the person who exports has chosen', () => {
    chooseZoneWalls('size', 'small')
    const svg = renderSvg(single({ kind: 'zone', label: 'Boundary' })).svg
    resetZoneWalls()
    const [wall, floor] = parse(svg).querySelectorAll('g[data-kind="zone"] path')
    expect(wall.getAttribute('fill')).toBe(floor.getAttribute('fill'))
    expect(wall.getAttribute('fill-opacity')).toBe('0.38')
    expect(wall.hasAttribute('stroke')).toBe(false)
    // The band is the zone's outline with a hole: the same outline 16 further in on every side.
    const reach = (outline: string) => {
      const numbers = (outline.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
      return [Math.max(...numbers.filter((_, k) => k % 2 === 0)), Math.max(...numbers.filter((_, k) => k % 2 === 1))]
    }
    const [outline, hole] = wall.getAttribute('d')!.split('Z')
    const { width, depth } = KINDS.zone.size
    expect(reach(outline)).toEqual([width / 2, depth / 2])
    expect(reach(hole)).toEqual([width / 2 - 16, depth / 2 - 16])
  })

  it('draws zones translucent with a solid outline, as on the stage, and the title in the corner', () => {
    const doc = single({ kind: 'zone', label: 'Boundary' })
    const parsed = parse(renderSvg(doc).svg)
    // The zone's second path is its floor with the line; the first is the wall's band.
    const path = parsed.querySelectorAll('g[data-kind="zone"] path')[1]
    expect(path?.getAttribute('fill-opacity')).toBe('0.16')
    expect(path?.getAttribute('stroke')).toMatch(/^#[0-9a-f]{6}$/)
    expect(path?.hasAttribute('stroke-dasharray')).toBe(false)
    const text = parsed.querySelector('g[data-kind="zone"] text')
    expect(text?.hasAttribute('text-anchor')).toBe(false)
    expect(Number(text?.querySelector('tspan')?.getAttribute('x'))).toBe(-208)
  })

  it('applies opacity to the body, not to the label', () => {
    const doc = single({ label: 'Ghost', style: { opacity: 0.4 } })
    const parsed = parse(renderSvg(doc).svg)
    const body = parsed.querySelector('g[data-kind] > g[opacity]')
    expect(body?.getAttribute('opacity')).toBe('0.4')
    expect(body?.querySelector('path')).not.toBeNull()
    expect(body?.querySelector('text')).toBeNull()
    expect(parsed.querySelector('g[data-kind] > text')).not.toBeNull()
  })

  it('leaves out the outline when the stroke width is zero', () => {
    const path = parse(renderSvg(single({ style: { strokeWidth: 0 } })).svg).querySelector('g[data-kind] path')
    expect(path?.hasAttribute('stroke')).toBe(false)
    expect(path?.getAttribute('fill')).toBe('#ffffff')
  })

  it('embeds pictures on their card, fitted, and draws their caption', () => {
    // a 2 by 2 picture in a shape twice as wide as it is deep
    const src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAk+Uzr4AAAAASUVORK5CYII='
    const doc = single({ kind: 'image', imageSrc: src, label: 'Logo', size: { width: 200, depth: 100, height: 4 } })
    const { svg } = renderSvg(doc)
    const parsed = parse(svg)
    const image = parsed.querySelector('image')
    expect(image?.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe(src)
    // square, as the picture is, as deep as the card's flat top allows, and centred: never stretched
    const box = ['x', 'y', 'width', 'height'].map((name) => Number(image?.getAttribute(name)))
    expect(box).toEqual([-48.52, -48.52, 97.04, 97.04])
    expect(image?.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet')
    expect(texts(parsed)).toEqual(['Logo'])
    // the card is drawn first, in the shape's fill, so it shows around the picture and through its gaps
    const card = parsed.querySelector('g[data-kind] path')
    expect(parsed.querySelectorAll('g[data-kind] path').length).toBe(1)
    expect(card?.getAttribute('fill')).toBe(doc.nodes.n.style.fill)
    expect(card?.hasAttribute('stroke')).toBe(false)
    expect(card?.compareDocumentPosition(image as Element)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    // an image shape with an outline has it on its card
    doc.nodes.n.style.strokeWidth = 2
    const outlined = parse(renderSvg(doc).svg).querySelector('g[data-kind] path')
    expect(outlined?.getAttribute('fill')).toBe(doc.nodes.n.style.fill)
    expect(outlined?.getAttribute('stroke-width')).toBe('2')
    // a see-through image shape fades its card and its picture each on its own, so that the card shows through
    // the picture as it does on the stage: a group around the two would let the picture hide the card
    doc.nodes.n.style.opacity = 0.5
    const faded = parse(renderSvg(doc).svg).querySelector('g[data-kind]')
    expect(faded?.querySelector('g[opacity]')).toBeNull()
    expect([...(faded?.children ?? [])].map((c) => [c.nodeName, c.getAttribute('opacity')])).toEqual([['path', '0.5'], ['image', '0.5'], ['text', null]])
    // the card alone, of an image shape that has no picture, fades as every other shape does
    doc.nodes.n.imageSrc = undefined
    const empty = parse(renderSvg(doc).svg).querySelector('g[data-kind] > g[opacity="0.5"]')
    expect([...(empty?.children ?? [])].map((c) => [c.nodeName, c.getAttribute('opacity')])).toEqual([['path', null]])
  })

  it('keeps a turned can and a turned standing figure upright, with their names level', () => {
    for (const kind of ['cylinder', 'actor'] as const) {
      const doc = single({ kind, label: 'Turned', rotation: 45, x: 100, z: 50 })
      const group = parse(renderSvg(doc).svg).querySelector('g[data-kind]')
      // the symbol is where it is when the shape is not turned …
      expect(group?.getAttribute('transform'), kind).toBe('translate(100 50)')
      doc.nodes.n.rotation = 0
      const straight = parse(renderSvg(doc).svg).querySelector('g[data-kind]')
      expect([...(group?.querySelectorAll(':scope > path') ?? [])].map((p) => p.getAttribute('d')), kind).toEqual(
        [...(straight?.querySelectorAll(':scope > path') ?? [])].map((p) => p.getAttribute('d')),
      )
      // … and the name is written level beside it, as it is when the shape is not turned
      expect(group?.querySelector('text')?.parentElement, kind).toBe(group)
      expect(straight?.querySelector('text')?.parentElement, kind).toBe(straight)
    }
    // a can that is longer than deep stands in the room its turned shape takes on the stage: after a quarter
    // turn it is drawn as the can of a shape that is deeper than long, and the page is framed on that
    const paths = (svg: string) => [...parse(svg).querySelectorAll('g[data-kind] > path')].map((p) => p.getAttribute('d'))
    const long = renderSvg(single({ kind: 'cylinder', label: 'Long', rotation: 90, size: { width: 240, depth: 100 }, style: { strokeWidth: 0 } }))
    const deep = renderSvg(single({ kind: 'cylinder', label: 'Long', size: { width: 100, depth: 240 }, style: { strokeWidth: 0 } }))
    expect(paths(long.svg)).toEqual(paths(deep.svg))
    expect([long.width, long.height]).toEqual([180, 320])
    // any other kind turns what is drawn of it in a group of its own, and its name stays level beside that group
    const box = parse(renderSvg(single({ kind: 'box', label: 'Turned', rotation: 45, x: 100, z: 50 })).svg).querySelector('g[data-kind]')
    expect(box?.getAttribute('transform')).toBe('translate(100 50)')
    expect(box?.querySelector('path')?.parentElement?.getAttribute('transform')).toBe('rotate(45)')
    expect(box?.querySelector('text')?.parentElement).toBe(box)
  })

  it('can be transparent, recoloured, padded and scaled', () => {
    const doc = single({ kind: 'text', label: 'Auto ink' })
    doc.settings.background = '#0f2440'
    const dark = parse(renderSvg(doc).svg)
    expect(dark.querySelector('text')?.getAttribute('fill')).toBe('#f5f7fb')

    const clear = parse(renderSvg(doc, { background: null }).svg)
    expect(clear.querySelector('svg > rect')).toBeNull()
    expect(clear.querySelector('text')?.getAttribute('fill')).toBe('#16181d') // as if on white
    expect(parse(renderSvg(doc, { background: 'transparent' }).svg).querySelector('svg > rect')).toBeNull()

    const white = parse(renderSvg(doc, { background: '#fff' }).svg)
    expect(white.querySelector('svg > rect')?.getAttribute('fill')).toBe('#ffffff')
    expect(white.querySelector('text')?.getAttribute('fill')).toBe('#16181d')

    const tight = renderSvg(doc, { padding: 0 })
    expect([tight.width, tight.height]).toEqual([200, 44])
    const big = renderSvg(doc, { padding: 0, scale: 3 })
    expect([big.width, big.height]).toEqual([600, 132])
    expect(parse(big.svg).documentElement.getAttribute('viewBox')).toBe('-100 -22 200 44')
    // options meant for other exporters are ignored rather than trusted
    const odd = renderSvg(doc, { padding: 0, scale: Number.NaN, background: 'document' })
    expect([odd.width, odd.height]).toEqual([200, 44])
  })

  it('draws only the chosen layers, and nothing toward the others; a connector into a hidden layer fades from the shape that is drawn', () => {
    const doc = createDocument('Layers')
    const upper = createLayer('Up & over', 1, 'l_up')
    doc.layers.push(upper)
    for (const node of [
      createNode({ id: 'a', layerId: doc.layers[0].id, x: 0 }),
      createNode({ id: 'b', layerId: doc.layers[0].id, x: 400 }),
      createNode({ id: 'c', layerId: upper.id, x: 800 }),
    ]) {
      doc.nodes[node.id] = node
    }
    for (const edge of [createEdge({ id: 'ab', source: 'a', target: 'b' }), createEdge({ id: 'bc', source: 'b', target: 'c' })]) doc.edges[edge.id] = edge

    const both = parse(renderSvg(doc).svg)
    expect([...both.querySelectorAll('svg > g')].map((g) => g.id)).toEqual(['layer-1-layer-1', 'layer-2-up-over'])
    expect(both.querySelector('#layer-2-up-over g[data-id="bc"]')).not.toBeNull() // drawn with the upper layer
    expect(both.querySelector('#layer-1-layer-1 g[data-id="ab"]')).not.toBeNull()

    const lower = parse(renderSvg(doc, { layerIds: [doc.layers[0].id] }).svg)
    expect(lower.querySelectorAll('svg > g').length).toBe(1)
    expect(lower.querySelector('g[data-id="c"]')).toBeNull()
    expect(lower.querySelector('g[data-id="bc"]')).toBeNull()
    expect(lower.querySelectorAll('g[data-id="ab"]')).toHaveLength(1)

    upper.visible = false
    const hidden = parse(renderSvg(doc).svg)
    expect(hidden.querySelector('g[data-id="c"]')).toBeNull()
    // One group for each piece of the line, each fainter than the one before, and one for the arrowhead in flight.
    const pieces = [...hidden.querySelectorAll('g[data-id="bc"]')]
    const line = pieces.filter((g) => !g.getAttribute('data-name')?.endsWith('(head)'))
    expect(line.length).toBeGreaterThan(2)
    const strengths = line.map((g) => Number(g.getAttribute('opacity') ?? 1))
    expect(strengths[0]).toBe(1)
    for (let k = 1; k < strengths.length; k++) expect(strengths[k]).toBeLessThanOrEqual(strengths[k - 1])
    expect(strengths[strengths.length - 1]).toBeLessThan(0.2)
    const head = pieces.find((g) => g.getAttribute('data-name')?.endsWith('(head)'))
    expect(Number(head?.getAttribute('opacity'))).toBe(0.6)
    // Every group keeps an id of its own.
    expect(new Set(pieces.map((g) => g.id)).size).toBe(pieces.length)
    // Nothing is drawn as far as the shape that is not: every piece ends well short of it.
    const xs = pieces.flatMap((g) => [...(g.querySelector('path')?.getAttribute('d') ?? '').matchAll(/[ML] (-?[\d.]+) /g)].map((m) => Number(m[1])))
    expect(xs.length).toBeGreaterThanOrEqual(2 * pieces.length)
    expect(Math.max(...xs)).toBeLessThan(doc.nodes.c.position.x - 100)
    expect(Math.min(...xs)).toBeGreaterThan(doc.nodes.b.position.x)
  })

  describe('“Agent platform 2027”, which has twenty connectors between “Agents” and its other layers', () => {
    /** The connectors a picture draws in pieces: each fades from the one end of its that is on the page. */
    const fading = (doc: ArchDocument, svg: string): string[] => {
      const picture = parse(svg)
      return Object.keys(doc.edges).filter((id) => picture.querySelectorAll(`g[data-id="${id}"]`).length > 1)
    }

    it.each([
      ['Agents', '-1111 -311 1742 342'],
      ['Models and tools', '-1069.14 68 2129.14 212.4'],
    ])('a picture asked for of “%s” alone is as large as that layer, to the number, and no line fades toward the others', (name, viewBox) => {
      const doc = sample('agent-platform-2027')
      const { svg } = renderSvg(doc, { layerIds: doc.layers.filter((l) => l.name === name).map((l) => l.id), embedFont: false })
      expect(parse(svg).documentElement.getAttribute('viewBox')).toBe(viewBox)
      expect(fading(doc, svg)).toEqual([])
    })

    it('the drawing with “Agents” hidden, and no layer asked for, keeps every line that fades toward it', () => {
      const whole = sample('agent-platform-2027')
      const doc = { ...whole, layers: whole.layers.map((l) => ({ ...l, visible: l.name !== 'Agents' })) }
      expect(fading(doc, renderSvg(doc, { embedFont: false }).svg)).toHaveLength(20)
    })
  })

  it('draws connectors under the shapes of their layer and their labels on top', () => {
    const doc = sample('kitchen')
    const layer = parse(renderSvg(doc).svg).querySelector('svg > g')
    const children = [...(layer?.children ?? [])]
    const index = (selector: string) => children.findIndex((c) => c.matches(selector))
    const lastIndex = (selector: string) => children.length - 1 - [...children].reverse().findIndex((c) => c.matches(selector))
    expect(index('g[data-kind="zone"]')).toBe(0)
    expect(lastIndex('g[data-name][data-id^="e_"]')).toBeLessThan(index('g[data-kind]:not([data-kind="zone"])'))
    expect(index('g[data-label-for]')).toBeGreaterThan(lastIndex('g[data-kind]'))
  })

  it('draws the connector between two shapes that stand one over the other, with its label and the name of the other layer', () => {
    const svg = parse(renderSvg(sample('kitchen')).svg)
    // "riser" joins the rounded box to "Directly above", the shape of the upper layer that covers it
    const line = svg.querySelector('g[data-layer-id]:last-of-type > g[data-id="e_x1"]')
    expect(line?.getAttribute('data-name')).toBe('Rounded box to Directly above')
    expect(line?.querySelectorAll('path, line, polyline').length).toBeGreaterThan(0)
    expect([...(svg.querySelector('g[data-label-for="e_x1"] text')?.querySelectorAll('tspan') ?? [])].map((t) => t.textContent)).toEqual(['riser', 'Shapes'])
  })
})

describe('shapes with a diagram inside', () => {
  it('marks them at the top-right corner, and no other shape', () => {
    const source = nestedDocument()
    const { svg } = renderSvg(source)
    const doc = parse(svg)
    const marks = [...doc.querySelectorAll('g[data-inside]')]
    // Orders and Billing explode into the same diagram; Shopper has none
    expect(marks.map((m) => m.parentElement?.getAttribute('data-id'))).toEqual(['orders', 'billing'])
    expect(marks.map((m) => m.getAttribute('data-inside'))).toEqual(['g_service', 'g_service'])
    expect(marks.map((m) => m.getAttribute('data-inside-name'))).toEqual(['Service internals', 'Service internals'])
    expect(marks.map((m) => m.getAttribute('id'))).toEqual(['inside-orders', 'inside-billing'])
    expect(doc.querySelector('g[data-id="shopper"] g[data-inside]')).toBeNull()

    for (const mark of marks) {
      // what a viewer shows when the pointer rests on the mark
      expect(mark.querySelector('title')?.textContent).toBe('Inside: Service internals')
      const [plate, sheets] = [...mark.querySelectorAll('path')]
      expect(mark.querySelectorAll('path')).toHaveLength(2)
      expect(plate.getAttribute('fill')).toBe('#f5f7fb') // light ink on the dark page, rimmed in the page colour
      expect(plate.getAttribute('stroke')).toBe(source.settings.background)
      expect(sheets.getAttribute('fill')).toBe(source.settings.background)
      expect(sheets.getAttribute('d')?.match(/M/g)).toHaveLength(1)
      // the mark is the last thing in the shape's group, so it lies over the body and the label
      expect(mark.parentElement?.lastElementChild).toBe(mark)
    }

    // it sits at the corner of the box: right of its middle and above it, within the shape's own group
    const flat = buildFlatDiagram(source)
    const orders = flat.layers.flatMap((l) => l.shapes).find((s) => s.id === 'orders')!
    const start = /^M (-?[\d.]+) (-?[\d.]+)/.exec(marks[0].querySelector('path')?.getAttribute('d') ?? '')
    expect(Number(start?.[1])).toBeCloseTo(orders.inside!.x + orders.inside!.radius, 1)
    expect(Number(start?.[2])).toBeCloseTo(orders.inside!.y, 1)
    expect(Number(start?.[1])).toBeGreaterThan(orders.width / 2)
    expect(svg).not.toContain('NaN')
  })

  it('keeps the mark out of the way of a zone’s translucency', () => {
    const source = nestedDocument()
    source.nodes.orders.kind = 'zone'
    source.nodes.orders.style.opacity = 0.2
    const doc = parse(renderSvg(source).svg)
    expect(doc.querySelectorAll('g[data-id="orders"] > path')[1]?.getAttribute('fill-opacity')).toBe('0.2')
    for (const path of doc.querySelectorAll('g[data-id="orders"] g[data-inside] path')) expect(path.hasAttribute('fill-opacity')).toBe(false)
  })

  it('shows the sub-diagram that is open, under its own name', () => {
    useDoc.getState().setDocument(nestedDocument())
    expect(useDoc.getState().enterDiagram('billing')).toBe(true)
    const doc = parse(renderSvg(useDoc.getState().doc).svg)
    expect(doc.querySelector('svg > title')?.textContent).toBe('Service internals')
    expect(texts(doc)).toEqual(['Queue', 'Worker'])
    expect([...doc.querySelectorAll('g[data-inside]')].map((m) => m.parentElement?.getAttribute('data-id'))).toEqual(['worker'])
    expect(doc.querySelector('g[data-inside] title')?.textContent).toBe('Inside: Worker loop')
  })
})

describe('shapes made of artwork', () => {
  const source = artworkDocument()
  const { svg } = renderSvg(source)
  const doc = parse(svg)
  const group = (id: string) => {
    const found = doc.querySelector(`g[data-id="${id}"]`)
    if (!found) throw new Error(`No shape "${id}"`)
    return found
  }
  /** The group that scales the artwork to the shape: the first thing in the shape's own group. */
  /** The group of the artwork: the first thing drawn of the shape, inside the group that turns a rotated shape. */
  const artwork = (id: string) => {
    const first = group(id).firstElementChild as Element
    return (first.getAttribute('transform')?.startsWith('rotate') ? first.firstElementChild : first) as Element
  }
  const robot = parseArtwork(ROBOT_ART).artwork!

  it('draws the artwork’s own elements, back to front, scaled to the shape', () => {
    const shape = group('robot')
    expect(shape.getAttribute('data-kind')).toBe('art')
    expect(shape.getAttribute('transform')).toBe('translate(0 0)')
    const art = artwork('robot')
    expect(art.nodeName).toBe('g')
    // from the artwork's own corner at 0 0 to the shape's top-left corner, at the artwork's own size
    expect(art.getAttribute('transform')).toBe('translate(-48 -48) scale(1)')
    expect(art.hasAttribute('opacity')).toBe(false)
    expect([...art.children].map((e) => e.nodeName)).toEqual(['path', 'rect', 'circle', 'path', 'line'])
    expect(art.children).toHaveLength(robot.elements.length)

    const [body, stem, ball, face, mouth] = [...art.children]
    expect(body.getAttribute('d')).toBe(robot.elements[0].geometry.d)
    expect(body.getAttribute('d')).toContain('A10 10 0 0 1')
    expect([body.getAttribute('stroke'), body.getAttribute('stroke-width'), body.getAttribute('stroke-linejoin')]).toEqual(['#12331f', '2.5', 'round'])
    expect([stem.getAttribute('x'), stem.getAttribute('y'), stem.getAttribute('width'), stem.getAttribute('height'), stem.getAttribute('fill')]).toEqual(['44', '12', '8', '20', '#12331f'])
    expect([ball.getAttribute('cx'), ball.getAttribute('cy'), ball.getAttribute('r'), ball.getAttribute('fill')]).toEqual(['48', '12', '7', '#ffd23f'])
    // the holes of the face plate survive
    expect(face.getAttribute('fill-rule')).toBe('evenodd')
    expect(face.getAttribute('d')?.match(/M/g)).toHaveLength(3)
    expect([mouth.getAttribute('fill'), mouth.getAttribute('stroke'), mouth.getAttribute('stroke-linecap')]).toEqual(['none', '#12331f', 'round'])
    // nothing of the shape's own is drawn besides: no block behind the artwork, no border
    expect(shape.querySelectorAll(':scope > path')).toHaveLength(0)
    expect(svg).not.toContain('NaN')
    expect(svg).not.toContain('undefined')
  })

  it('paints the body in the shape’s colour and leaves the other colours alone', () => {
    expect(artwork('robot').children[0].getAttribute('fill')).toBe('#2fc55e')
    const turned = [...artwork('turned').children]
    expect(turned[0].getAttribute('fill')).toBe('#e5484d')
    expect(turned.slice(1).map((e) => e.getAttribute('fill'))).toEqual(['#12331f', '#ffd23f', '#f5f7fb', 'none'])
  })

  it('places and turns the artwork with its shape, fitted and never stretched', () => {
    expect(group('turned').getAttribute('transform')).toBe('translate(260 0)')
    expect(artwork('turned').parentElement?.getAttribute('transform')).toBe('rotate(30)')
    // 96 wide artwork on a shape 144 wide and 96 deep: drawn at its own size, in the middle
    expect(artwork('turned').getAttribute('transform')).toBe('translate(-48 -48) scale(1)')
    expect(group('tile').getAttribute('transform')).toBe('translate(0 240)')
    expect(artwork('tile').getAttribute('transform')).toBe('translate(-80 -45) scale(1)')
  })

  it('fades the artwork as a whole, and not its name', () => {
    const art = artwork('faded')
    expect(art.getAttribute('opacity')).toBe('0.5')
    expect(art.querySelector('text')).toBeNull()
    expect([...art.children].every((e) => !e.hasAttribute('opacity'))).toBe(true)
    expect(group('faded').querySelector(':scope > text')?.textContent).toBe('Faded robot')
  })

  it('writes the name under the artwork, or on its face', () => {
    const caption = group('robot').querySelector(':scope > text')
    expect(caption?.textContent).toBe('Robot')
    expect(caption?.getAttribute('text-anchor')).toBe('middle')
    expect(caption?.getAttribute('fill')).toBe('#f5f7fb') // the ink of the dark page
    const line = caption?.querySelector('tspan')
    expect(Number(line?.getAttribute('x'))).toBe(0)
    // below the artwork, which ends at 48: the baseline of the first line of a caption set at 17
    const captionSize = Number(caption?.getAttribute('font-size'))
    expect(captionSize).toBe(KINDS.art.style.fontSize)
    expect(Number(line?.getAttribute('y'))).toBeGreaterThan(48 + 8)
    expect(Number(line?.getAttribute('y'))).toBeLessThan(48 + 8 + captionSize * LINE_HEIGHT)
    // it comes after the artwork, so it is drawn over it
    expect(group('robot').children[1]).toBe(caption)

    const face = group('tile').querySelector(':scope > text')
    expect(face?.textContent).toBe('On the face')
    expect(face?.getAttribute('fill')).toBe('#f5f7fb') // light on the dark tile
    expect(Math.abs(Number(face?.querySelector('tspan')?.getAttribute('y')))).toBeLessThan(10)
    expect(texts(doc)).toEqual(expect.arrayContaining(['Robot', 'Turned robot', 'Faded robot', 'On the face', 'Lost artwork', 'Box', 'Always-on agent', 'talks to']))
  })

  it('draws a concept in the artwork of the diagram’s shape theme', () => {
    const agent = group('agent')
    expect(agent.getAttribute('data-kind')).toBe('art')
    expect(agent.getAttribute('data-name')).toBe('Always-on agent')
    expect(agent.parentElement?.getAttribute('data-name')).toBe('Themed')
    expect(artwork('agent').innerHTML).toBe(artwork('robot').innerHTML)
  })

  it('marks artwork that has a diagram inside, and keeps the place of artwork that is missing', () => {
    const mark = group('robot').querySelector(':scope > g[data-inside]')
    expect(mark?.getAttribute('data-inside')).toBe('g_robot')
    expect(mark?.querySelector('title')?.textContent).toBe('Inside the robot')
    expect(group('robot').lastElementChild).toBe(mark)
    expect(doc.querySelectorAll('g[data-inside]')).toHaveLength(1)

    const lost = group('lost')
    expect(lost.getAttribute('data-kind')).toBe('art')
    const block = lost.querySelectorAll(':scope > path')
    expect(block).toHaveLength(1)
    expect(block[0].getAttribute('fill')).toBe(source.nodes.lost.style.fill)
    expect(block[0].getAttribute('d')).toBe('M -48 -48 L 48 -48 L 48 48 L -48 48 Z')
    expect(lost.querySelector(':scope > text')?.textContent).toBe('Lost artwork')
    // ordinary shapes are drawn as before
    expect(group('box').querySelectorAll(':scope > path')).toHaveLength(1)
  })

  it('can write the opacity onto every element, for converters that do not blend groups', () => {
    const flat = buildFlatDiagram(source)
    const plain = parse(renderFlatSvg(flat, { ungroupedOpacity: true }).svg)
    const faded = plain.querySelector('g[data-id="faded"]')?.firstElementChild as Element
    expect(faded.hasAttribute('opacity')).toBe(false)
    expect([...faded.children].map((e) => e.getAttribute('opacity'))).toEqual(['0.5', '0.5', '0.5', '0.5', '0.5'])
    // an element that is see-through itself gets both
    const node = source.nodes.faded
    const glassy = { ...source, nodes: { ...source.nodes, faded: { ...node, artSvg: ROBOT_ART.replace('fill="#f5f7fb"', 'fill="#f5f7fb" opacity="0.5"') } } }
    const both = parse(renderFlatSvg(buildFlatDiagram(glassy), { ungroupedOpacity: true }).svg).querySelector('g[data-id="faded"]')?.firstElementChild as Element
    expect([...both.children].map((e) => e.getAttribute('opacity'))).toEqual(['0.5', '0.5', '0.5', '0.25', '0.5'])
    // artwork that is not see-through is written the same either way
    expect(plain.querySelector('g[data-id="robot"]')?.firstElementChild?.outerHTML).toBe(artwork('robot').outerHTML)
  })

  it('can draw see-through artwork as one picture of it, faded as a whole and placed like the artwork', () => {
    const flat = buildFlatDiagram(source)
    const shapes = flat.layers.flatMap((l) => l.shapes)
    const PICTURE = 'data:image/png;base64,AAAA'
    const pictures = new Map(shapes.filter((s) => s.art).map((s) => [artPictureKey(s) as string, PICTURE]))
    const drawn = parse(renderFlatSvg(flat, { ungroupedOpacity: true, artPictures: pictures }).svg)
    const faded = drawn.querySelector('g[data-id="faded"]') as Element
    const picture = faded.firstElementChild as Element
    expect(picture.nodeName).toBe('image')
    expect(['x', 'y', 'width', 'height', 'opacity'].map((a) => picture.getAttribute(a))).toEqual(['-48', '-48', '96', '96', '0.5'])
    expect(picture.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe(PICTURE)
    expect(faded.querySelectorAll('path, rect, circle')).toHaveLength(0)
    expect(faded.querySelector(':scope > text')?.textContent).toBe('Faded robot')
    // artwork that is not see-through stays vector, picture or no picture
    expect(drawn.querySelector('g[data-id="robot"]')?.firstElementChild?.outerHTML).toBe(artwork('robot').outerHTML)
    expect(drawn.querySelectorAll('image')).toHaveLength(1)
  })
})

describe('embedded fonts', () => {
  it('asks for the fonts to be loaded first', async () => {
    const { renderSvg: fresh } = await import('./svg')
    const doc = sample('tiny')
    // Nothing in this file has loaded the fonts yet.
    expect(() => fresh(doc, { embedFont: true })).toThrow(/loadSvgFonts/)
  })

  describe('once loaded', () => {
    beforeAll(() => loadSvgFonts())

    it('embeds only the cuts the labels use', () => {
      const doc = sample('tiny') // bold labels only
      const { svg } = renderSvg(doc, { embedFont: true })
      const parsed = parse(svg)
      const css = parsed.querySelector('defs > style')?.textContent ?? ''
      expect(css.match(/@font-face/g)).toHaveLength(1)
      expect(css).toContain('font-weight:700')
      expect(css).toContain('url(data:font/woff;base64,')
      expect(svg.length).toBeGreaterThan(20000)
      expect(renderSvg(doc).svg).not.toContain('@font-face')
    })
  })
})

describe('renderFlatSvg with measured text', () => {
  it('positions every line itself, for converters that cannot measure text', () => {
    const doc = createDocument('PDF text')
    const node = createNode({ id: 'n', layerId: doc.layers[0].id, kind: 'box', label: 'Wide\nmm', x: 100, z: 50 })
    doc.nodes[node.id] = node
    const flat = buildFlatDiagram(doc)
    const fixed = (text: string, size: number) => text.length * size // every character is one em wide
    const { svg } = renderFlatSvg(flat, { measuredText: { measure: fixed, fontFamily: () => 'Helvetica', styled: true } })
    const parsed = parse(svg)
    expect(parsed.documentElement.getAttribute('font-family')).toBe('Helvetica')
    const lines = [...parsed.querySelectorAll('g[data-kind] > text')]
    expect(lines.map((t) => t.textContent)).toEqual(['Wide', 'mm'])
    expect(lines.map((t) => t.getAttribute('x'))).toEqual(['-30', '-15']) // half of 4 and of 2 characters at 15 units
    expect(lines.every((t) => !t.hasAttribute('text-anchor') && t.getAttribute('font-weight') === 'bold')).toBe(true)
    expect(parsed.querySelectorAll('tspan').length).toBe(0)

    // a converter that has every cut as a family of its own gets the family and nothing else
    const perCut = renderFlatSvg(flat, { measuredText: { measure: fixed, fontFamily: (bold) => (bold ? 'Label-Bold' : 'Label-Regular'), styled: false } })
    const text = parse(perCut.svg).querySelector('g[data-kind] > text')
    expect(text?.getAttribute('font-family')).toBe('Label-Bold')
    expect(text?.hasAttribute('font-weight')).toBe(false)
  })
})

describe('show only', () => {
  const source = nestedDocument() // Orders and Billing on "Services", Shopper on "Clients"; Orders to Billing, Shopper to Orders

  it('draws only the shapes that are shown, with the connectors between them', () => {
    const all = parse(renderSvg(source).svg)
    expect([...all.querySelectorAll('g[data-kind]')].map((g) => g.getAttribute('data-id')).sort()).toEqual(['billing', 'orders', 'shopper'])
    expect(all.querySelectorAll('g[data-name$=" to Billing"], g[data-name$=" to Orders"]')).toHaveLength(2)

    const result = renderSvg(source, { shownNodeIds: ['orders', 'billing'] })
    const doc = parse(result.svg)
    expect([...doc.querySelectorAll('g[data-kind]')].map((g) => g.getAttribute('data-id')).sort()).toEqual(['billing', 'orders'])
    // the connector to a shape that is not shown goes with it; its label too
    expect([...doc.querySelectorAll('g[id^="connector-"]')].map((g) => g.getAttribute('data-id'))).toEqual(['e_pay'])
    expect(texts(doc)).toEqual(expect.arrayContaining(['Orders', 'Billing', 'charge']))
    expect(texts(doc)).not.toContain('Shopper')
    // the picture is framed on what is left
    expect(result.height).toBeLessThan(renderSvg(source).height)
  })

  it('shows everything when the set is null or empty', () => {
    const whole = renderSvg(source).svg
    expect(renderSvg(source, { shownNodeIds: null }).svg).toBe(whole)
    expect(renderSvg(source, { shownNodeIds: [] }).svg).toBe(whole)
  })
})

describe('connector ends put somewhere along a side', () => {
  it('draws the connector from the point the end was put at to the point the other was put at', () => {
    const source = createDocument('Ends')
    const layer = source.layers[0].id
    source.nodes.a = createNode({ id: 'a', layerId: layer, x: 0, z: 0, label: 'A' })
    source.nodes.b = createNode({ id: 'b', layerId: layer, kind: 'diamond', x: 460, z: 240, label: 'B' })
    source.nodes.c = createNode({ id: 'c', layerId: layer, x: 0, z: 300, label: 'C', rotation: 90 })
    source.edges.ab = createEdge({ id: 'ab', source: 'a', sourceSide: 'e', sourceOffset: 0.8, target: 'b', targetSide: 'n', targetOffset: -0.5 })
    source.edges.ac = createEdge({ id: 'ac', source: 'a', sourceSide: 's', sourceOffset: -0.6, target: 'c', targetSide: 'w', targetOffset: 0.5, style: { arrowEnd: 'none' } })
    const flat = buildFlatDiagram(source)
    const connector = (id: string) => flat.layers[0].connectors.find((c) => c.id === id)!
    /** Where an end attaches on the page: on the outline of the shape as it stands, from its side of the page. */
    const anchor = (id: string, side: 'n' | 'e' | 's' | 'w', offset: number) => {
      const node = source.nodes[id]
      const stands = sideAnchor(standingOutline(node), side, offset)
      return { x: node.position.x + stands.x, y: node.position.z + stands.z }
    }
    const near = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y)

    const ab = connector('ab').points
    // 0.8 of the way down A's east side, not at its middle
    expect(anchor('a', 'e', 0.8).y).toBeGreaterThan(25)
    expect(near(ab[0], anchor('a', 'e', 0.8))).toBeLessThan(0.05)
    // on the slanted north-west edge of the diamond
    expect(anchor('b', 'n', -0.5).x).toBeLessThan(460 - 20)
    expect(anchor('b', 'n', -0.5).y).toBeGreaterThan(240 - 55 + 5)
    expect(near(ab[ab.length - 1], anchor('b', 'n', -0.5))).toBeLessThan(0.05)

    // the sides of a turned shape turn with it
    const ac = connector('ac').points
    expect(near(ac[0], anchor('a', 's', -0.6))).toBeLessThan(0.05)
    expect(near(ac[ac.length - 1], anchor('c', 'w', 0.5))).toBeLessThan(0.05)

    // … and that is the line the file has: it starts at the first point, and the arrowhead's tip is the last
    const doc = parse(renderSvg(source).svg)
    const paths = (id: string) => [...doc.querySelectorAll(`g[data-id="${id}"] > path`)].map((p) => p.getAttribute('d') ?? '')
    const start = (d: string) => d.match(/^M (-?[\d.]+) (-?[\d.]+)/)!.slice(1).map(Number)
    const [line, head] = paths('ab')
    expect(near({ x: start(line)[0], y: start(line)[1] }, ab[0])).toBeLessThan(0.05)
    expect(near({ x: start(head)[0], y: start(head)[1] }, ab[ab.length - 1])).toBeLessThan(0.05)
    const [plain] = paths('ac')
    const last = plain.match(/(-?[\d.]+) (-?[\d.]+)$/)!.slice(1).map(Number)
    expect(near({ x: last[0], y: last[1] }, ac[ac.length - 1])).toBeLessThan(0.05)
  })
})

describe('the name of a rotated shape', () => {
  it.each(TURNS)('is written level at %i degrees: its text stands under no rotate, and what is drawn of the shape turns as before', (rotation) => {
    const doc = turnedDocument(rotation)
    const svg = parse(renderSvg(doc).svg)
    for (const node of Object.values(doc.nodes)) {
      const group = svg.querySelector(`g[data-id="${node.id}"]`)!
      expect(group.getAttribute('transform'), node.id).toBe(`translate(${node.position.x} ${node.position.z})`)
      const words = [...group.querySelectorAll('text')]
      expect(words.map((text) => text.textContent).join('').replaceAll(' ', ''), node.id).toBe(node.label.replaceAll(' ', ''))
      for (const text of words) expect(text.closest('g[transform*="rotate"]'), node.id).toBeNull()
      const turn = standsUpright(node.kind) ? undefined : `rotate(${rotation})`
      for (const piece of group.querySelectorAll('path, image, rect, circle')) expect(piece.closest('g[transform*="rotate"]')?.getAttribute('transform'), node.id).toBe(turn)
    }
  })

  it.each(TURNS)('under a shape turned by %i degrees begins where the stage begins it, centred under the middle of the shape', (rotation) => {
    const doc = turnedDocument(rotation)
    const svg = parse(renderSvg(doc).svg)
    for (const id of ['image', 'art', 'actor']) {
      const node = doc.nodes[id]
      const first = svg.querySelector(`g[data-id="${id}"] text tspan`)!
      const { top } = nameOnStage(node)!
      expect(first.parentElement?.getAttribute('text-anchor'), id).toBe('middle')
      expect(Number(first.getAttribute('x')), id).toBe(0)
      // the first line of the name stands in the first line's room under that top
      const baseline = Number(first.getAttribute('y'))
      expect(baseline, id).toBeGreaterThan(top)
      expect(baseline, id).toBeLessThan(top + node.style.fontSize * LINE_HEIGHT)
    }
  })
})

describe('a word that is wider than its line', () => {
  const LONG = 'Pneumonoultramicroscopicsilicovolcanoconiosis'

  function drawing(): ArchDocument {
    const doc = createDocument('Long words')
    const layerId = doc.layers[0].id
    const shapes = [
      createNode({ id: 'picture', layerId, kind: 'image', label: 'Compliance', size: { width: 140, depth: 100, height: 4 }, style: { fontSize: 36 } }),
      createNode({ id: 'zone', layerId, kind: 'zone', label: LONG, x: 700, style: { fontSize: 36 } }),
      createNode({ id: 'box', layerId, label: LONG, z: 500 }),
      createNode({ id: 'far', layerId, label: 'Far', x: 700, z: 500 }),
    ]
    for (const shape of shapes) doc.nodes[shape.id] = shape
    doc.edges.line = createEdge({ id: 'line', source: 'box', target: 'far', label: LONG })
    return doc
  }

  /** The lines of text inside the elements that a selector finds, one string a line. */
  const linesOf = (svg: Document, selector: string) =>
    [...svg.querySelectorAll(`${selector} text`)].flatMap((text) => (text.querySelector('tspan') ? [...text.querySelectorAll('tspan')].map((line) => line.textContent) : [text.textContent]))

  it.each([
    ['as the export measures it', undefined],
    ['with a measure handed in', { measure: (text: string, size: number) => text.length * size * 0.6, fontFamily: () => 'Helvetica', styled: true }],
  ])('is one line of text under a picture, in the title of a zone, on a line and on the face of a box, %s', (_, measuredText) => {
    const svg = parse(renderFlatSvg(buildFlatDiagram(drawing()), measuredText ? { measuredText } : {}).svg)
    expect(linesOf(svg, 'g[data-id="picture"]')).toEqual(['Compliance'])
    expect(linesOf(svg, 'g[data-id="zone"]')).toEqual([LONG])
    expect(linesOf(svg, 'g[data-label-for="line"]')).toEqual([LONG])
    expect(linesOf(svg, 'g[data-id="box"]')).toEqual([LONG])
  })
})

describe('the text of a connector in colours of its own', () => {
  it('fills the plate of its label and its words with them', () => {
    const doc = createDocument('Two shapes')
    const layerId = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', layerId, label: 'A' })
    doc.nodes.b = createNode({ id: 'b', layerId, label: 'B', x: 400 })
    doc.edges.line = createEdge({ id: 'line', source: 'a', target: 'b', label: 'asks' })
    const label = (drawing: ArchDocument) => parse(renderFlatSvg(buildFlatDiagram(drawing)).svg).querySelector('g[data-label-for="line"]')!
    const usual = label(doc).outerHTML
    Object.assign(doc.edges.line.style, { textColor: '#ffe066', textBackground: '#101820' })
    const own = label(doc)
    expect(own.querySelector('rect')?.getAttribute('fill')).toBe('#101820')
    expect(own.outerHTML).toContain('fill="#ffe066"')
    // Nothing but the two colours differs from the label of a connector that says neither.
    const colours = /fill="#[0-9a-f]+"/g
    expect(own.outerHTML.replace(colours, '')).toBe(usual.replace(colours, ''))
  })
})

describe('the SVG of a drawing that has a cover and numbers of today', () => {
  it('carries nothing of the cover and nothing of who gave the numbers', () => {
    const doc = structuredClone(sample('ai-software-factory'))
    setCover(doc, { for: 'Zebrawood', by: 'Quillfeather', intro: 'Marblewick' })
    doc.factory = { ...factoryOf(doc), today: { perDay: 3, from: 'Thistledown' } }
    const { svg } = renderSvg(doc)
    expect(['Zebrawood', 'Quillfeather', 'Marblewick', 'Thistledown'].filter((word) => svg.includes(word))).toEqual([])
  })
})

describe('a zone that says a dash', () => {
  const zones = (count: number, dash?: 'dashed' | 'dotted') => {
    const doc = createDocument('Zones')
    for (let k = 0; k < count; k++) {
      const id = `zone${k}`
      doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind: 'zone', x: (k % 50) * 400, z: Math.floor(k / 50) * 300, size: { width: 300, depth: 200 }, label: `Zone ${k}`, ...(dash && { style: { dash } }) })
    }
    return doc
  }

  it.each(['dashed', 'dotted'] as const)('%s: is its floor with no line and one line of dashes over it, in the zone’s own colour, with no band', (dash) => {
    const paths = [...parse(renderSvg(zones(1, dash)).svg).querySelectorAll('[data-id="zone0"] path')]
    expect(paths).toHaveLength(2)
    const [floor, frame] = paths
    expect(floor.hasAttribute('stroke')).toBe(false)
    expect([frame.getAttribute('fill'), frame.getAttribute('stroke'), frame.getAttribute('stroke-width')]).toEqual(['none', floor.getAttribute('fill'), '6'])
    expect(Number(frame.getAttribute('stroke-opacity'))).toBeCloseTo(ZONE_WALL.line, 6)
    const [ink, gap] = frame.getAttribute('stroke-dasharray')!.split(' ').map(Number)
    expect(ink / gap).toBeCloseTo(dash === 'dashed' ? 5 / 3 : 1.3 / 2, 1)
  })

  it('leaves a solid zone with its band and its solid line', () => {
    const [wall, floor] = [...parse(renderSvg(zones(1)).svg).querySelectorAll('[data-id="zone0"] path')]
    expect([wall.hasAttribute('stroke'), floor.hasAttribute('stroke'), floor.hasAttribute('stroke-dasharray'), floor.hasAttribute('stroke-opacity')]).toEqual([false, true, false, false])
  })

  it('writes 2,000 dashed zones in fewer letters than one and a half times the same zones solid', () => {
    const solid = renderSvg(zones(2000)).svg.length
    expect(renderSvg(zones(2000, 'dashed')).svg.length).toBeLessThan(solid * 1.5)
    expect(renderSvg(zones(2000, 'dotted')).svg.length).toBeLessThan(solid * 1.5)
  })
})

describe('the line of a connector at its label', () => {
  function drawing(label = ''): ArchDocument {
    const doc = createDocument('Two shapes')
    const layerId = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', layerId, label: 'A' })
    doc.nodes.b = createNode({ id: 'b', layerId, label: 'B', x: 400 })
    doc.edges.line = createEdge({ id: 'line', source: 'a', target: 'b', label })
    return doc
  }
  /** The line of the connector: the x of every point of its one path, a list for each move. */
  function moves(svg: Document): number[][] {
    const d = svg.querySelector('g[data-id="line"] path')?.getAttribute('d') ?? ''
    return d.split('M').slice(1).map((move) => [...move.matchAll(/-?\d+(?:\.\d+)?/g)].map(Number).filter((_, i) => i % 2 === 0))
  }
  const wide = { measure: (text: string, size: number) => text.length * size * 0.9, fontFamily: () => 'Helvetica', styled: true }

  it.each([
    ['as the export measures it', undefined],
    ['with a measure handed in, which lays the plate anew', wide],
  ])('stops at the plate of the label and goes on after it, %s', (_, measuredText) => {
    const svg = parse(renderFlatSvg(buildFlatDiagram(drawing('asks the question')), measuredText ? { measuredText } : {}).svg)
    const rect = svg.querySelector('g[data-label-for="line"] rect')!
    const left = Number(rect.getAttribute('x'))
    const right = left + Number(rect.getAttribute('width'))
    const [before, after] = moves(svg)
    expect(moves(svg)).toHaveLength(2)
    expect(before[before.length - 1]).toBeCloseTo(left, 1)
    expect(after[0]).toBeCloseTo(right, 1)
    expect([...before, ...after].filter((x) => x > left + 0.01 && x < right - 0.01)).toEqual([])
  })

  it('cuts by the plate that it draws: a wider plate leaves a wider gap', () => {
    const gap = (measuredText?: typeof wide) => {
      const [before, after] = moves(parse(renderFlatSvg(buildFlatDiagram(drawing('asks')), measuredText ? { measuredText } : {}).svg))
      return after[0] - before[before.length - 1]
    }
    expect(gap(wide)).toBeGreaterThan(gap() + 5)
  })

  it('is one stroke from end to end for a connector that says nothing, with the ends of the one that says a text', () => {
    const bare = moves(parse(renderFlatSvg(buildFlatDiagram(drawing())).svg))
    const labelled = moves(parse(renderFlatSvg(buildFlatDiagram(drawing('asks'))).svg))
    expect(bare).toHaveLength(1)
    expect(bare[0][0]).toBe(labelled[0][0])
    expect(bare[0][bare[0].length - 1]).toBe(labelled[1][labelled[1].length - 1])
  })

  it('keeps its heads, its dashes and its one group where the line is cut', () => {
    const doc = drawing('asks')
    Object.assign(doc.edges.line.style, { dash: 'dashed', arrowStart: 'dot', arrowEnd: 'arrow' })
    const group = parse(renderFlatSvg(buildFlatDiagram(doc)).svg).querySelectorAll('g[data-id="line"]')
    expect(group).toHaveLength(1)
    const [line, ...heads] = [...group[0].querySelectorAll('path')]
    expect(line.getAttribute('d')?.split('M')).toHaveLength(3)
    expect(line.hasAttribute('stroke-dasharray')).toBe(true)
    expect(heads.map((head) => head.getAttribute('fill'))).toEqual([line.getAttribute('stroke'), line.getAttribute('stroke')])
  })
})
