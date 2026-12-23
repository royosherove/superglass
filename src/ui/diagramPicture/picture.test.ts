import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildFlatDiagram } from '../../export/flat/build'
import { isFillLines } from '../../export/flat/freehand'
import { toSvgPath } from '../../export/flat/path'
import type { FlatBand } from '../../export/flat/types'
import { sankeyBesideCounted } from '../../export/testing/sankeyCounted'
import { freehandSet } from '../../freehand/on'
import { createDocument, createNode } from '../../model/defaults'
import { subDiagramsOf } from '../../model/diagrams'
import { withSankey } from '../../model/sankey'
import { BUDGET, budget, sankeyRecord } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { holding } from './testing/holding'
import { useDoc } from '../../store/docStore'
import { diagramPicture } from './picture'

const store = () => useDoc.getState()

/** A megabyte of a picture, as a file brings it. */
const BYTES = 'QUJD'.repeat(350_000)
const HUGE_PICTURE = `data:image/png;base64,${BYTES}`

/** A drawing whose one shape holds a diagram, drawn by `draw` while that diagram is open. Answers the diagram's id. */
function drawingWithInside(draw: (layer: ID) => void): ID {
  store().newDocument('Test')
  const holder = store().addNode({ layerId: store().doc.layers[0].id, label: 'Holder' })
  const diagram = store().createSubDiagram(holder, 'What is inside')
  store().enterDiagram(holder)
  draw(store().doc.layers[0].id)
  store().exitDiagram()
  return diagram ?? ''
}

function twoBoxesAndALine(layer: ID): void {
  const from = store().addNode({ layerId: layer, x: 0, z: 0, label: 'Planner' })
  const to = store().addNode({ layerId: layer, kind: 'cylinder', x: 400, z: 0, label: 'Memory', style: { strokeWidth: 6 } })
  store().addNode({ layerId: layer, kind: 'zone', x: 200, z: 0, size: { width: 700, depth: 300 }, label: 'Runtime' })
  store().addEdge({ source: from, target: to, label: 'reads', style: { width: 9 } })
  store().addHomeLoop({ home: from, end: to })
}

const picture = (diagram: ID): string => diagramPicture(store().doc, diagram) ?? ''

/** The viewBox of the picture: x, y, width, height. */
const boxOf = (svg: string): number[] => (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '').split(' ').map(Number)

const widthsOf = (svg: string): number[] => [...svg.matchAll(/stroke-width="([^"]+)"/g)].map((found) => Number(found[1]))

/** A hairline of the picture: one part in 122 of its width, a pixel where the picture is shown smallest. */
const hairlineOf = (svg: string): number => boxOf(svg)[2] / 122

describe('the small picture of a diagram inside the document', () => {
  it('is twice as wide as it is high, on the drawing’s own canvas colour', () => {
    const diagram = drawingWithInside(twoBoxesAndALine)
    store().updateSettings({ background: '#102030' })
    const [, , width, height] = boxOf(picture(diagram))
    expect(width / height).toBeCloseTo(2, 5)
    expect(picture(diagram)).toMatch(/<rect[^>]*fill="#102030"/)
  })

  it('holds no name: not a shape’s, a connector’s, a layer’s or the diagram’s', () => {
    const svg = picture(drawingWithInside(twoBoxesAndALine))
    expect(svg).not.toContain('<text')
    for (const name of ['Planner', 'Memory', 'Runtime', 'reads', 'Loop from', 'What is inside', store().doc.layers[0].name]) expect(svg).not.toContain(name)
  })

  it('draws every outline and every connector as a hairline, one part in 122 of the picture’s width, however heavy the drawing has them', () => {
    const svg = picture(drawingWithInside(twoBoxesAndALine))
    const hairline = hairlineOf(svg)
    expect(widthsOf(svg).length).toBeGreaterThan(3)
    for (const width of widthsOf(svg)) expect(width).toBeCloseTo(hairline, 1)
    // The loop between the two boxes is in the picture, as fine as every other line.
    expect(svg.match(/<g id="home-loop-[^>]*>\s*<path[^>]*stroke-width="([^"]+)"/)?.[1]).toBe(String(Number(hairline.toFixed(2))))
  })

  it('draws no line wider than a hairline in the diagrams inside "AI software factory": the finer lines of the shapes’ artwork stay as they are', () => {
    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('the example is gone')
    for (const diagram of Object.values(subDiagramsOf(doc))) {
      const svg = diagramPicture(doc, diagram.id) ?? ''
      const widths = widthsOf(svg)
      expect(widths.length).toBeGreaterThan(Object.keys(diagram.nodes).length)
      expect(Math.max(...widths)).toBeCloseTo(hairlineOf(svg), 1)
      expect(Math.min(...widths)).toBeLessThan(hairlineOf(svg) / 2)
    }
  })

  it('leaves out the short line of a connector between two shapes that stand one over the other on two layers', () => {
    const joined: Record<string, ID | null> = {}
    const svg = picture(
      drawingWithInside((layer) => {
        const below = store().addNode({ layerId: layer, x: 0, z: 0, label: 'Draft' })
        const beside = store().addNode({ layerId: layer, x: 400, z: 0, label: 'Review' })
        const above = store().addNode({ layerId: store().addLayer({ name: 'People' }), x: 0, z: 0, label: 'Writer' })
        joined.along = store().addEdge({ source: below, target: beside })
        joined.down = store().addEdge({ source: above, target: below })
      }),
    )
    expect(svg).toContain(`data-id="${joined.along}"`)
    expect(svg).not.toContain(`data-id="${joined.down}"`)
  })

  it('draws a shape that is a picture as its plate, with none of the picture’s bytes in the text', () => {
    const svg = picture(drawingWithInside((layer) => void store().addNode({ layerId: layer, kind: 'image', imageSrc: HUGE_PICTURE, label: 'Screenshot' })))
    expect(svg).not.toContain('<image')
    expect(svg).not.toContain(BYTES.slice(0, 64))
    expect(svg.length).toBeLessThan(5_000)
    expect(svg).toMatch(/data-kind="image"[^>]*>\s*<path[^>]*fill=/)
  })

  it('is null for an id the document lacks', () => {
    drawingWithInside(twoBoxesAndALine)
    expect(diagramPicture(store().doc, 'no-such-diagram')).toBeNull()
    expect(diagramPicture(store().doc, 'constructor')).toBeNull()
  })

  it('keeps what a file brings inside one picture: a name that closes the picture is not in it, artwork is drawn again from its parts', () => {
    const svg = picture(
      drawingWithInside((layer) => {
        store().addNode({ layerId: layer, label: '</svg><script>alert(1)</script>' })
        store().addNode({ layerId: layer, x: 300, artSvg: '<svg viewBox="0 0 10 10"><script>alert(2)</script><rect width="10" height="10" onload="alert(3)"/></svg>' })
      }),
    )
    expect(svg.split('</svg>')).toHaveLength(2)
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true)
    expect(svg).not.toMatch(/<script|alert|onload/)
  })

  it('draws each diagram inside "AI software factory" with its shapes and no words', () => {
    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('the example is gone')
    const inside = Object.values(subDiagramsOf(doc))
    expect(inside.map((diagram) => diagram.name).sort()).toEqual(['Inside CI', 'Inside an agent', 'Inside the production pipeline'])
    for (const diagram of inside) {
      const svg = diagramPicture(doc, diagram.id) ?? ''
      expect(svg.match(/data-kind=/g)).toHaveLength(Object.keys(diagram.nodes).length)
      expect(svg).not.toContain('<text')
      expect(svg).not.toContain(diagram.name)
    }
  })
})

describe('the small picture of a diagram under a set that draws lines by hand', () => {
  it('keeps plain fills: the fill lines of a saved file are not in it, and each of seven plain shapes is its fill and its line', () => {
    const inside = createDocument('Seven plain shapes')
    inside.settings.shapeTheme = freehandSet() ?? ''
    for (const [at, kind] of (['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud'] as const).entries()) {
      inside.nodes[`plain-${kind}`] = createNode({ id: `plain-${kind}`, kind, layerId: inside.layers[0].id, label: 'Intake', x: at * 400, z: 0 })
    }
    const fillLines = buildFlatDiagram(inside).layers.flatMap((layer) => layer.shapes.flatMap((shape) => shape.parts.filter(isFillLines)))
    expect(fillLines).toHaveLength(7)
    const svg = diagramPicture({ ...holding(inside), settings: inside.settings }, 'inner') ?? ''
    for (const part of fillLines) expect(svg).not.toContain(toSvgPath(part.path))
    expect(svg.match(/<path/g)).toHaveLength(14)
  })
})

/** The small picture of a drawing that stands as a diagram inside another. */
const pictureOfInside = (inside: ArchDocument): string => diagramPicture(holding(inside), 'inner') ?? ''

/** The bands that a saved SVG is handed for a drawing. */
const bandsSaved = (drawing: ArchDocument): FlatBand[] => buildFlatDiagram(drawing, { bands: true, background: 'document' }).layers.flatMap((layer) => layer.bands ?? [])

/** The budget in the style Paper: one colour a band, at full strength, with a fine line inside each long side. */
const paperBudget = (): ArchDocument => withSankey(budget(), { ...sankeyRecord(), style: 'paper' })

/** The budget with two bars in colours of their own: the band between them turns from the one colour to the other. */
function twoColourBudget(): ArchDocument {
  const doc = budget()
  doc.nodes.Salary.style.fill = '#1d4ed8'
  doc.nodes.Budget.style.fill = '#b45309'
  return doc
}

/** The text between the opening and the closing of each band of a picture. */
const bandTexts = (svg: string): string[] => [...svg.matchAll(/<g[^>]*data-band="[^"]+"[^>]*>([\s\S]*?)<\/g>/g)].map((found) => found[1])

/** Each band of a picture whole, from the opening of its group to its closing, with its id. */
const bandsWritten = (svg: string): { id: string; text: string }[] => [...svg.matchAll(/<g[^>]*data-id="([^"]+)"[^>]*data-band="[^"]+"[^>]*>[\s\S]*?<\/g>/g)].map((found) => ({ id: found[1], text: found[0] }))

/** A Sankey of so many bands, each between two bars of its own in two colours: a band wide enough to be drawn as one turns from the one colour to the other. */
function turningPairs(pairs: number): ArchDocument {
  const { doc } = sankeyBesideCounted(pairs)
  for (const bar of Object.values(doc.nodes)) bar.style.fill = bar.id.startsWith('from-') ? '#1d4ed8' : '#b45309'
  return doc
}

/** A picture without the id of its layer, which a new drawing makes up anew. */
const withoutLayerId = (svg: string): string => svg.replace(/ data-layer-id="[^"]*"/g, '')

/** The steps of a written outline: each with its letter and its numbers. */
const stepsOf = (outline: string): string[] => outline.split(/ (?=[A-Z])/)

/** A text as sixteen letters that change with any letter of it. */
const said = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16)

/** The letters that close a picture, as a file may bring them in a name. */
const CLOSES_A_PICTURE = String.fromCodePoint(60, 47, 115, 118, 103, 62)

describe('the small picture of a diagram that holds a Sankey', () => {
  it('draws each band as the filled outline that a saved SVG draws, with every fourth point of it and its corners, and no connector for it', () => {
    const svg = pictureOfInside(budget())
    const saved = bandsSaved(budget())
    expect(saved).toHaveLength(BUDGET.length)
    expect(bandTexts(svg)).toHaveLength(BUDGET.length)
    const written = new Map(bandsWritten(svg).map((band) => [band.id, stepsOf(/ d="([^"]*)"/.exec(band.text)?.[1] ?? '')]))
    for (const band of saved) {
      const whole = stepsOf(toSvgPath(band.path))
      const kept = written.get(band.id) ?? []
      // Its points are points of the saved outline, in their order: every fourth, and the four corners of its two ends.
      let from = 0
      for (const step of kept) expect((from = whole.indexOf(step, from) + 1)).toBeGreaterThan(0)
      const farEnd = (whole.length - 1) / 2
      expect(kept).toEqual(expect.arrayContaining([whole[0], whole[farEnd - 1], whole[farEnd], whole[whole.length - 2], 'Z']))
      expect(kept.length).toBeLessThan(whole.length / 3)
      expect(svg.split(`data-id="${band.id}"`)).toHaveLength(2)
    }
    // The bars are shapes, each with its hairlines.
    expect(svg.match(/data-kind=/g)).toHaveLength(Object.keys(budget().nodes).length)
  })

  it('keeps the colours, the blend and the strength of each band', () => {
    const svg = pictureOfInside(twoColourBudget())
    const saved = bandsSaved(twoColourBudget())
    const turning = saved.filter((band) => band.blend)
    expect(turning.length).toBeGreaterThan(0)
    expect(svg.match(/<linearGradient/g)).toHaveLength(turning.length)
    for (const band of saved) for (const colour of band.blend ?? [band.colour.from]) expect(svg).toContain(`"${colour}"`)
    const strengths = bandTexts(svg).map((text) => Number(/fill-opacity="([^"]+)"/.exec(text)?.[1] ?? 1))
    expect(strengths).toHaveLength(saved.length)
    for (const [nth, band] of saved.entries()) expect(strengths[nth]).toBeCloseTo(band.opacity, 2)
    expect(Math.max(...strengths)).toBeLessThan(1)
  })

  it('leaves out the fine line inside a band of a style that has one: each band is one outline', () => {
    expect(bandsSaved(paperBudget()).every((band) => band.edge && band.edge.paths.length > 0)).toBe(true)
    const texts = bandTexts(pictureOfInside(paperBudget()))
    expect(texts).toHaveLength(BUDGET.length)
    for (const text of texts) expect(text.match(/<path/g)).toHaveLength(1)
  })

  it('holds no word of a Sankey: no name of a bar, no amount, no name of a band, also where a name closes a picture', () => {
    const named = budget()
    for (const bar of Object.values(named.nodes)) bar.label = `${CLOSES_A_PICTURE}Wages of ${bar.id.length} letters`
    expect(bandsSaved(named).every((band) => band.name.includes('Wages'))).toBe(true)
    const svg = pictureOfInside(named)
    expect(bandTexts(svg)).toHaveLength(BUDGET.length)
    expect(svg).not.toContain('<text')
    expect(svg).not.toContain('Wages')
    expect(svg).not.toContain(' to ')
    expect(svg.split(CLOSES_A_PICTURE)).toHaveLength(2)
  })

  it('is framed on the bars and the bands, with no room for the words beside the bars: the same box with every name taken away', () => {
    const named = budget()
    for (const bar of Object.values(named.nodes)) bar.label = 'A long name of a bar that would take room beside it'
    const unnamed = budget()
    for (const bar of Object.values(unnamed.nodes)) bar.label = ''
    expect(bandTexts(pictureOfInside(named))).toHaveLength(BUDGET.length)
    expect(boxOf(pictureOfInside(named))).toEqual(boxOf(pictureOfInside(unnamed)))
  })

  it('draws every bar of a Sankey of 301 bands, of which it does not draw all', () => {
    const { doc } = sankeyBesideCounted(301)
    expect(bandsSaved(doc)).toHaveLength(301)
    const svg = pictureOfInside(doc)
    expect(bandsWritten(svg).length).toBeLessThan(301)
    expect(svg.match(/data-kind=/g)).toHaveLength(Object.keys(doc.nodes).length)
  })

  it('holds the bands of one picture in 120,000 characters at the most: of 300 bands it draws the first 137 that the flat drawing lays', () => {
    const doc = turningPairs(300)
    const drawn = bandsWritten(pictureOfInside(doc))
    expect(drawn.reduce((sum, band) => sum + band.text.length, 0)).toBeLessThanOrEqual(120_000)
    expect(drawn.map((band) => band.id)).toEqual(bandsSaved(doc).slice(0, 137).map((band) => band.id))
  })

  it('counts no band lighter than its text: its outline, its id, and at the most 128 characters around them, 512 where it turns', () => {
    for (const drawing of [twoColourBudget(), turningPairs(41)]) {
      const written = bandsWritten(pictureOfInside(drawing))
      expect(written.length).toBeGreaterThan(0)
      for (const { id, text } of written) {
        const outline = / d="([^"]*)"/.exec(text)?.[1] ?? ''
        expect(text.length - outline.length - id.length).toBeLessThanOrEqual(text.includes('<linearGradient') ? 512 : 128)
      }
    }
  })

  it('draws the budget, and the budget of two colours, as the text that it is today', () => {
    expect([budget(), twoColourBudget()].map((drawing) => said(withoutLayerId(pictureOfInside(drawing))))).toEqual(['480864b2409a9e3e', 'e11ceeae02eb7eda'])
  })
})

describe('the small picture of a diagram with no Sankey', () => {
  it('is the text that it was before a small picture drew bands: the diagrams inside "AI software factory"', () => {
    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('the example is gone')
    const drawn = Object.fromEntries(Object.values(subDiagramsOf(doc)).map((diagram) => [diagram.name, said(diagramPicture(doc, diagram.id) ?? '')]))
    expect(drawn).toMatchInlineSnapshot(`
      {
        "Inside CI": "6d5a67a4589e712e",
        "Inside an agent": "44e2fa529d4aa814",
        "Inside the production pipeline": "c0c12e6b938cb69e",
      }
    `)
  })
})
