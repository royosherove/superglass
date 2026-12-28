import { describe, expect, it } from 'vitest'
import { runSvgUnder } from '../art/run'
import type { Run } from '../art/run'
import { freehandSet } from '../freehand/on'
import { createEdge } from '../model/defaults'
import { FILL_DIRECTIONS, withFillRun } from '../model/fillRun'
import type { ArchDocument, NodeItem, NodeStyle, ShapeKind } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { renderFlatSvg, renderSvg } from './svg'
import { coldKiln, coloursBehind, DUSK, entryOfShape, fillsByShape, kiln, kilns, MARKED, ownPairs, runOfShape, SNOW, withEachFlatShape, withoutTheWords } from './testing/kilnsThatRun'
import type { Kiln } from './testing/kilnsThatRun'
import { drawingOfPictures, entriesOf, fillsNamed, idsOf, kite, lantern, ROSE_TO_NAVY, TEAL_TO_OCHRE } from './testing/lanterns'
import { inTheColourBehind, namesAGradient, pathsOfShape, saying, yards } from './testing/yardsThatRun'

/*
 * A saved SVG shows a fill that runs from one colour into another: the body of the shape names a gradient that
 * lies once in the head of the file, in the units of the shape, under an id made from the gradient itself.
 */

const svgOf = (doc: ArchDocument): string => renderSvg(doc).svg

/** Each id of a text once. */
const eachOnce = (ids: readonly string[]): boolean => new Set(ids).size === ids.length

const PLAIN_KINDS = ['box', 'roundedBox', 'ellipse', 'hexagon', 'diamond', 'parallelogram'] as const satisfies readonly ShapeKind[]

describe('a saved SVG of one shape whose fill runs', () => {
  it.each(PLAIN_KINDS)('names one gradient with the body of a shape of the kind "%s": the run of that shape, letter for letter', (kind) => {
    const doc = kilns([{ kind }])
    const svg = svgOf(doc)
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(entry.id).toMatch(MARKED)
    expect(entry.text).toBe(entryOfShape(doc.nodes.k1, entry.id))
    expect(fillsNamed(svg)).toEqual([entry.id])
    expect(fillsByShape(svg).get('k1')).toBe(entry.id)
  })

  it('writes the four directions on a box 200 by 100 as four gradients, each from the middle of one side to the middle of the side across', () => {
    const ends: Record<(typeof FILL_DIRECTIONS)[number], [number, number, number, number]> = { down: [0, -50, 0, 50], right: [-100, 0, 100, 0], up: [0, 50, 0, -50], left: [100, 0, -100, 0] }
    const svg = svgOf(kilns(FILL_DIRECTIONS.map((direction) => ({ direction }))))
    const entries = entriesOf(svg)
    expect(entries).toHaveLength(4)
    expect(eachOnce(entries.map(({ id }) => id))).toBe(true)
    FILL_DIRECTIONS.forEach((direction, at) => {
      const [x1, y1, x2, y2] = ends[direction]
      const run: Run = { kind: 'linear', x1, y1, x2, y2, stops: [{ offset: 0, color: SNOW }, { offset: 1, color: DUSK }] }
      expect(entries[at].text).toBe(runSvgUnder(run, entries[at].id))
      expect(fillsByShape(svg).get(`k${at + 1}`)).toBe(entries[at].id)
    })
  })

  it('lays the gradient in the head of the file, before the first layer, and not in the group of the shape', () => {
    const svg = svgOf(kilns([{}]))
    expect(svg.indexOf('<linearGradient')).toBeGreaterThan(0)
    expect(svg.indexOf('<linearGradient')).toBeLessThan(svg.indexOf('<g id="layer-'))
    expect(svg.match(/<defs>/g)).toHaveLength(1)
  })

  it.each(PLAIN_KINDS)('writes with the body of a shape of the kind "%s" the name of its gradient, one blank and the one colour of the same shape whose fill does not run', (kind) => {
    const svg = svgOf(kilns([{ kind }]))
    const { fill } = kilns([{ kind }], coldKiln).nodes.k1.style
    expect(fill).toMatch(/^#[0-9a-f]{6}$/)
    expect(svg).toContain(` fill="url(#${entriesOf(svg)[0].id}) ${fill}"`)
    expect(coloursBehind(svg)).toEqual([fill])
  })

  it('keeps the outline of the body and writes the one colour of the fill behind the name', () => {
    const cold = svgOf(kilns([{}], coldKiln))
    const svg = svgOf(kilns([{}]))
    const body = (text: string): string => /<path [^>]*>/.exec(text.slice(text.indexOf('data-id="k1"')))![0]
    const { fill } = kilns([{}], coldKiln).nodes.k1.style
    expect(body(svg)).toBe(body(cold).replace(` fill="${fill}"`, ` fill="url(#${entriesOf(svg)[0].id}) ${fill}"`))
  })
})

describe('a saved SVG of many shapes whose fills run', () => {
  it('holds one gradient for two boxes of one run and one size, and both name it', () => {
    const svg = svgOf(kilns([{}, {}]))
    const entries = entriesOf(svg)
    expect(entries).toHaveLength(1)
    expect(fillsNamed(svg)).toEqual([entries[0].id, entries[0].id])
  })

  it('holds two gradients for two boxes of one run and two sizes', () => {
    const svg = svgOf(kilns([{}, { depth: 140 }]))
    expect(entriesOf(svg)).toHaveLength(2)
    expect(new Set(fillsNamed(svg)).size).toBe(2)
  })

  it('holds one gradient for 2,000 boxes of one size and one run, named by 2,000 fills', () => {
    const svg = svgOf(kilns(Array.from({ length: 2000 }, () => ({}))))
    const entries = entriesOf(svg)
    expect(entries).toHaveLength(1)
    const fills = fillsNamed(svg)
    expect(fills).toHaveLength(2000)
    expect(new Set(fills)).toEqual(new Set([entries[0].id]))
  })

  it('holds 2,000 gradients for 2,000 boxes each between a pair of its own: every id once, each fill names the gradient of its own shape', () => {
    const doc = kilns(ownPairs(2000))
    const svg = svgOf(doc)
    const entries = new Map(entriesOf(svg).map(({ id, text }) => [id, text]))
    expect(entries.size).toBe(2000)
    expect(eachOnce(idsOf(svg))).toBe(true)
    const named = fillsByShape(svg)
    expect(named.size).toBe(2000)
    const wrong = Object.values(doc.nodes).filter((node) => entries.get(named.get(node.id) ?? '') !== entryOfShape(node, named.get(node.id) ?? 'none'))
    expect(wrong.map((node) => node.id)).toEqual([])
    expect([...entries.keys()].filter((id) => !MARKED.test(id))).toEqual([])
  })
})

describe('a saved SVG of a drawing in which no fill runs', () => {
  it('holds no gradient, no head for one and no id of one', () => {
    const svg = svgOf(kilns([{}, { kind: 'hexagon' }], coldKiln))
    expect(svg).not.toContain('Gradient')
    expect(svg).not.toContain('<defs>')
    expect(idsOf(svg).filter((id) => id.startsWith('run-'))).toEqual([])
  })

  /** The file of a kiln that wears the words is the file of the same kiln without them. */
  const asWithoutTheWords = (said: Kiln, worn: (node: NodeItem) => NodeItem = (node) => node): void => {
    const withWords = kilns([said], (doc, n, each) => worn(kiln(doc, n, each)))
    const svg = svgOf(withWords)
    expect(svg.length).toBeGreaterThan(300)
    expect(svg).toBe(svgOf(withoutTheWords(withWords)))
  }

  it('shows a fill that was chosen after the run in that one colour', () => {
    asWithoutTheWords({}, (node) => ({ ...node, style: { ...node.style, fill: '#3c8d5a' } }))
  })

  it.each(['cylinder', 'note', 'image'] as const satisfies readonly ShapeKind[])('shows a shape of the kind "%s" that wears the words in its one colour', (kind) => {
    asWithoutTheWords({ kind })
  })

  it('shows a shape made of a picture that wears the words as the same shape without them', () => {
    const plain = drawingOfPictures([{ text: kite(TEAL_TO_OCHRE).replace(/url\(#g1\)/, '#0b7285').replace(/<defs>.*<\/defs>/, '') }])
    const worn = { ...plain, nodes: { s1: { ...plain.nodes.s1, style: { ...withFillRun(plain.nodes.s1.style, { from: SNOW, to: DUSK }), fill: plain.nodes.s1.style.fill } } } }
    expect(svgOf(worn)).toBe(svgOf(plain))
  })

  it('shows a box whose ends lie past the reach of a gradient in the one colour', () => {
    asWithoutTheWords({ width: 40_000, direction: 'right' })
  })

  it('shows a fill with an end that is no colour in the one colour', () => {
    asWithoutTheWords({}, (node) => ({ ...node, style: { ...node.style, fillFrom: 'url(#elsewhere)' } }))
  })
})

describe('a saved SVG of a shape that runs and is turned, faded or drawn by hand', () => {
  it('names with a turned shape the gradient of the same shape unturned, on a path inside the group that turns', () => {
    const upright = svgOf(kilns([{ kind: 'hexagon' }]))
    const svg = svgOf(kilns([{ kind: 'hexagon', more: { rotation: 30 } }]))
    expect(entriesOf(svg)).toEqual(entriesOf(upright))
    expect(svg).not.toContain('gradientTransform')
    expect(svg).toMatch(new RegExp(`<g transform="rotate\\(30\\)">\\s*<path [^>]*fill="url\\(#${entriesOf(svg)[0].id}\\) #[0-9a-f]{6}"`))
  })

  it('keeps the opacity of a faded shape on its group', () => {
    const doc = kilns([{}])
    doc.nodes.k1 = { ...doc.nodes.k1, style: { ...doc.nodes.k1.style, opacity: 0.4 } }
    const svg = svgOf(doc)
    expect(svg).toMatch(new RegExp(`<g opacity="0.4">\\s*<path [^>]*fill="url\\(#${entriesOf(svg)[0].id}\\) #[0-9a-f]{6}"`))
    expect(svg).not.toContain('fill-opacity')
  })

  it('runs the fill of a shape whose line is drawn by hand, and draws that line in its one colour', () => {
    const doc = kilns([{}])
    doc.settings.shapeTheme = freehandSet()!
    const svg = svgOf(doc)
    const [entry] = entriesOf(svg)
    expect(entry.text).toBe(entryOfShape(doc.nodes.k1, entry.id))
    expect(fillsNamed(svg)).toEqual([entry.id])
    expect(svg).not.toMatch(/stroke="url\(/)
    expect(svg).toContain('stroke-linecap="round"')
  })

  it('draws a direction that this build does not know downward and never writes its word', () => {
    const doc = kilns([{}])
    const word = String.fromCodePoint(0x77, 0x69, 0x64, 0x64, 0x65, 0x72, 0x73, 0x22, 0x3e)
    doc.nodes.k1 = { ...doc.nodes.k1, style: { ...doc.nodes.k1.style, fillDirection: word } as NodeItem['style'] }
    const svg = svgOf(doc)
    expect(entriesOf(svg)).toEqual(entriesOf(svgOf(kilns([{}]))))
    expect(svg).not.toContain(word.slice(0, 7))
    expect(coloursBehind(svg)).toEqual(coloursBehind(svgOf(kilns([{}]))))
  })

  it('writes behind the name a colour of six digits that it made itself: #abc as #aabbcc, and nothing where the one colour of a part is no colour', () => {
    const words = String.fromCodePoint(0x22, 0x20, 0x6f, 0x6e, 0x6c, 0x6f, 0x61, 0x64, 0x3d, 0x22, 0x71)
    const flat = buildFlatDiagram(kilns([{}]))
    const painted = (fill: string): string => renderFlatSvg(withEachFlatShape(flat, (shape) => ({ ...shape, parts: shape.parts.map((part) => (part.run ? { ...part, fill } : part)) }))).svg
    expect(coloursBehind(painted(' #AbC '))).toEqual(['#aabbcc'])
    const svg = painted(words)
    expect(fillsNamed(svg)).toEqual([entriesOf(svg)[0].id])
    expect(coloursBehind(svg)).toEqual([])
    expect(svg).not.toContain(words.slice(2, 8))
  })
})

describe('a saved SVG of a zone whose fill runs', () => {
  /** What the yard k1 of a drawing writes: its floor (the one path that names a gradient) and its other paths, beside those of the same yard in one colour. */
  const written = (doc: ArchDocument): { svg: string; floor: string; others: string[]; coldFloor: string; coldOthers: string[] } => {
    const svg = svgOf(doc)
    const paths = pathsOfShape(svg, 'k1')
    const cold = pathsOfShape(svgOf(withoutTheWords(doc)), 'k1')
    const at = paths.findIndex(namesAGradient)
    const but = (list: string[]): string[] => list.filter((_, place) => place !== at)
    return { svg, floor: paths[at], others: but(paths), coldFloor: cold[at], coldOthers: but(cold) }
  }

  it('holds one gradient in its head, in the units of the zone, under a marked id, and its floor names it with the one colour behind it', () => {
    const doc = yards([{ width: 480, depth: 260, direction: 'right' }])
    const { svg, floor } = written(doc)
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(entry.id).toMatch(MARKED)
    expect(entry.text).toBe(entryOfShape(doc.nodes.k1, entry.id))
    expect(entry.text).toContain(' gradientUnits="userSpaceOnUse" x1="-240" y1="0" x2="240" y2="0"')
    expect(fillsNamed(svg)).toEqual([entry.id])
    expect(floor).toContain(` fill="url(#${entry.id}) ${doc.nodes.k1.style.fill}"`)
  })

  it.each([
    [0.16, '0.5'],
    [0.5, '0.5'],
    [0.8, '0.8'],
  ])('writes the floor of a zone that says %s at %s, and its wall and its line as the same zone in one colour writes them, letter for letter', (opacity, strength) => {
    const { floor, others, coldFloor, coldOthers } = written(saying(yards([{}]), { opacity }))
    expect(floor).toContain(` fill-opacity="${strength}"`)
    expect(inTheColourBehind(floor).replace(` fill-opacity="${strength}"`, ` fill-opacity="${opacity}"`)).toBe(coldFloor)
    expect(coldFloor).toContain(' stroke=')
    expect(others).toHaveLength(1)
    expect(others).toEqual(coldOthers)
  })

  it('runs the floor of a zone that says a dash, and leaves its dashes their paint and their strength', () => {
    const { floor, others, coldOthers } = written(saying(yards([{}]), { dash: 'dashed' }))
    expect(floor).toContain(' fill-opacity="0.5"')
    expect(others).toEqual(coldOthers)
    expect(others.filter((path) => path.includes(' fill="none"') && path.includes(' stroke-opacity=') && path.includes(' stroke-dasharray='))).toHaveLength(1)
  })

  it('runs the floor of a zone under a set that draws lines by hand, and leaves the line of the pen its one colour', () => {
    const doc = yards([{}])
    doc.settings.shapeTheme = freehandSet()!
    const { svg, floor, others, coldOthers } = written(doc)
    expect(floor).toContain(' fill-opacity="0.5"')
    expect(floor).not.toContain(' stroke=')
    expect(others).toEqual(coldOthers)
    // The line round the zone and its name are the two that the pen draws.
    expect(others.filter((path) => path.includes(' stroke-linecap="round"'))).toHaveLength(2)
    expect(svg).not.toMatch(/stroke="url\(/)
  })

  it('names with a turned zone the gradient of the same zone unturned, on a path inside the group that turns', () => {
    const svg = svgOf(yards([{ more: { rotation: 40 } }]))
    expect(entriesOf(svg)).toEqual(entriesOf(svgOf(yards([{}]))))
    expect(svg).not.toContain('gradientTransform')
    expect(svg).toMatch(new RegExp(`<g transform="rotate\\(40\\)">\\n(?: *<path [^\\n]*\\n)*? *<path [^>]*fill="url\\(#${entriesOf(svg)[0].id}\\) #[0-9a-f]{6}"`))
  })

  it('holds one gradient for two zones of one run and one size, and both floors name it', () => {
    const svg = svgOf(yards([{}, {}]))
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(fillsNamed(svg)).toEqual([entry.id, entry.id])
    for (const id of ['k1', 'k2']) expect(pathsOfShape(svg, id).filter(namesAGradient)).toHaveLength(1)
  })

  it.each<[string, Partial<NodeStyle>]>([
    ['whose fill was chosen after the run', { fill: '#3c8d5a' }],
    ['with an end that is no colour', { fillTo: 'deep blue' }],
  ])('writes a zone %s as the file of the same zone in one colour, to the byte', (_which, style) => {
    const doc = saying(yards([{}]), style)
    const svg = svgOf(doc)
    expect(entriesOf(svg)).toEqual([])
    expect(svg).toContain(' fill-opacity="0.16"')
    expect(svg).toBe(svgOf(withoutTheWords(doc)))
  })

  it('writes a zone whose two ends are one colour at the strength of the zone, as the same zone in one colour, to the byte', () => {
    const doc = yards([{ from: '#4a5f82', to: '#4a5f82' }])
    expect(runOfShape(doc.nodes.k1)).not.toBeNull()
    const svg = svgOf(doc)
    expect(svg).toContain(' fill-opacity="0.16"')
    expect(svg).toBe(svgOf(withoutTheWords(doc)))
  })
})

describe('the ids of the gradients of fills, where names meet', () => {
  /** A drawing of two kilns in which a shape, a layer, a connector and the drawing bear `name`. */
  const named = (name: string): ArchDocument => {
    const doc = kilns([{}, { direction: 'right' }], kiln, name)
    doc.layers[0] = { ...doc.layers[0], name }
    doc.nodes.k1 = { ...doc.nodes.k1, label: name }
    doc.edges.e1 = createEdge({ id: 'e1', source: 'k1', target: 'k2', label: name })
    return doc
  }

  it('gives every id of the file once where a shape, a layer, a connector and the drawing are named as a gradient is', () => {
    const [id] = entriesOf(svgOf(kilns([{}]))).map((entry) => entry.id)
    const svg = svgOf(named(id))
    expect(eachOnce(idsOf(svg))).toBe(true)
    expect(entriesOf(svg).map((entry) => entry.id)).toContain(id)
    expect([...fillsByShape(svg).values()]).toEqual(entriesOf(svg).map((entry) => entry.id))
  })

  it('carries nothing of a name or a label into an id of a gradient or into a gradient', () => {
    const hostile = String.fromCodePoint(0x22, 0x3e, 0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e, 0x27, 0x26, 0x29)
    const svg = svgOf(named(hostile))
    const plain = svgOf(kilns([{}, { direction: 'right' }]))
    expect(entriesOf(svg)).toEqual(entriesOf(plain))
    for (const { text } of entriesOf(svg)) {
      expect(text).toMatch(/^<linearGradient id="run-[0-9a-f]{12}" gradientUnits="userSpaceOnUse"(?: [xy][12]="-?[0-9.]+"){4}>(?:<stop offset="[01]" stop-color="#[0-9a-f]{6}"\/>){2}<\/linearGradient>$/)
    }
  })

  it('keeps the gradients of pictures under counted ids and those of fills under marks, each fill with the gradient of its own run', () => {
    const doc = drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }])
    doc.nodes.k1 = { ...kiln(doc, 1), position: { x: 0, z: 400 } }
    doc.nodes.k2 = { ...kiln(doc, 2, { direction: 'left' }), position: { x: 320, z: 400 } }
    const svg = svgOf(doc)
    const ids = entriesOf(svg).map(({ id }) => id)
    expect(eachOnce(idsOf(svg))).toBe(true)
    expect(ids.filter((id) => !MARKED.test(id))).toEqual(['run-fill', 'run-fill-2'])
    expect(ids.filter((id) => MARKED.test(id))).toHaveLength(2)
    const texts = new Map(entriesOf(svg).map(({ id, text }) => [id, text]))
    for (const id of ['k1', 'k2']) expect(texts.get(fillsByShape(svg).get(id)!)).toBe(entryOfShape(doc.nodes[id], fillsByShape(svg).get(id)!))
    expect(fillsNamed(svg).filter((id) => !MARKED.test(id))).toEqual(['run-fill', 'run-fill-2', 'run-fill-2'])
  })

  it('writes one run of a picture and of a fill as two gradients: one under a count, one under a mark', () => {
    const doc = drawingOfPictures([{ text: kite(TEAL_TO_OCHRE) }])
    const run = runOfShape(kiln(doc, 1, { from: TEAL_TO_OCHRE.stops[0].color, to: TEAL_TO_OCHRE.stops[1].color }))!
    const picture = drawingOfPictures([{ text: kite(run) }])
    picture.nodes.k1 = { ...kiln(picture, 1, { from: TEAL_TO_OCHRE.stops[0].color, to: TEAL_TO_OCHRE.stops[1].color }), position: { x: 0, z: 400 } }
    const entries = entriesOf(svgOf(picture))
    expect(entries.map(({ id }) => MARKED.test(id))).toEqual([false, true])
    expect(entries[0].text.replace(/ id="[^"]*"/, '')).toBe(entries[1].text.replace(/ id="[^"]*"/, ''))
  })

  it('leaves a gradient that the text of a picture names as a fill is named under the counted id of pictures', () => {
    const [id] = entriesOf(svgOf(kilns([{}]))).map((entry) => entry.id)
    const doc = drawingOfPictures([{ text: kite(ROSE_TO_NAVY).replaceAll('g1', id) }])
    doc.nodes.k1 = { ...kiln(doc, 1), position: { x: 0, z: 400 } }
    const svg = svgOf(doc)
    expect(eachOnce(idsOf(svg))).toBe(true)
    expect(entriesOf(svg).map((entry) => entry.id)).toEqual(['run-fill', id])
    expect(fillsNamed(svg)).toEqual(['run-fill', id])
  })
})

describe('the ids of the gradients of fills, across files', () => {
  it('gives two drawings of unlike runs no id of a gradient in common', () => {
    const one = entriesOf(svgOf(kilns(ownPairs(500)))).map(({ id }) => id)
    const other = new Set(entriesOf(svgOf(kilns(ownPairs(500, 500)))).map(({ id }) => id))
    expect(one).toHaveLength(500)
    expect(other.size).toBe(500)
    expect(one.filter((id) => other.has(id))).toEqual([])
  })

  it('writes a gradient that two files both hold as one text under one id, letter for letter', () => {
    const one = entriesOf(svgOf(kilns([{}, { direction: 'up' }], kiln, 'Morning')))
    const other = new Map(entriesOf(svgOf(kilns([{ direction: 'left' }, { kind: 'ellipse' }, {}], kiln, 'Evening'))).map(({ id, text }) => [id, text]))
    const shared = one.filter(({ id }) => other.has(id))
    expect(shared).toHaveLength(1)
    expect(other.get(shared[0].id)).toBe(shared[0].text)
  })

  it('makes one drawing twice as the same bytes', () => {
    const doc = kilns(ownPairs(40))
    expect(svgOf(doc)).toBe(svgOf(structuredClone(doc)))
  })
})
