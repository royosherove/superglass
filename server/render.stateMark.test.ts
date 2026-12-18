import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'

/**
 * The SVG that the server makes carries the mark of a shape's state, as the app's own export does. No server
 * and no browser is started: the exporter is given no built app, and an SVG needs none.
 */

/** Two shapes, the first with a state where one is given. */
function drawing(state?: string): ArchDocument {
  const doc = createDocument('States')
  doc.nodes.one = { ...createNode({ id: 'one', layerId: doc.layers[0].id, label: 'One' }), ...(state !== undefined && { state }) }
  doc.nodes.two = createNode({ id: 'two', layerId: doc.layers[0].id, label: 'Two', x: 400 })
  return doc
}

async function svgOf(doc: ArchDocument): Promise<string> {
  return new TextDecoder().decode((await new Exporter({ appUrl: () => null }).export(doc, 'svg', {})).bytes)
}

describe('the SVG of the server and the state of a shape', () => {
  it('names no state in the SVG of a drawing that has none', async () => {
    const svg = await svgOf(drawing())
    expect(svg).not.toContain('data-state')
    expect(svg).not.toContain('State:')
  })

  it('draws the mark of the one shape that has a state, with a title that says it', async () => {
    const svg = await svgOf(drawing('tested'))
    expect(svg.match(/data-state="tested"/g)).toHaveLength(1)
    expect(svg.match(/<title>State: tested<\/title>/g)).toHaveLength(1)
  })

  it('ends the SVG with the key of the states that it shows, and writes none into a drawing with no state', async () => {
    const svg = await svgOf(drawing('tested'))
    expect(svg.match(/data-key="states"/g)).toHaveLength(1)
    expect(svg).toContain('<g data-row="tested">')
    expect(svg).toMatch(/<tspan[^>]*>tested \(1\)<\/tspan>/)
    expect(svg.indexOf('data-key="states"')).toBeGreaterThan(svg.lastIndexOf('data-state='))
    expect(await svgOf(drawing())).not.toContain('data-key')
  })

  it('writes a word of a stranger as text, on one line and cut where a state ends', async () => {
    // A mark that turns the text, a quotation mark, a tag's opening and a break of a line, by their numbers.
    const hostile = [0x202e, 0x22, 0x3c, 0x0a].map((code) => String.fromCodePoint(code)).join('') + 'q'.repeat(60)
    const svg = await svgOf(drawing(hostile))
    expect(svg).toContain(`data-state="&quot;&lt; ${'q'.repeat(21)}"`)
    expect(svg).toContain(`<title>State: "&lt; ${'q'.repeat(21)}</title>`)
    expect(svg).not.toContain(String.fromCodePoint(0x202e))
    expect(svg).not.toContain('q'.repeat(22))
  })
})
