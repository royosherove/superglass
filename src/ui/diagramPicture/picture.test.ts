import { describe, expect, it } from 'vitest'
import { subDiagramsOf } from '../../model/diagrams'
import type { ID } from '../../model/types'
import { loadSample } from '../../samples'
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
