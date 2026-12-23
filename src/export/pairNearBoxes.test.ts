// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, ArrowHead, DashStyle } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { renderSvg } from './svg'
import { paintedInPdf } from './testing/filesRead'
import { withFileReader } from './testing/glbFile'

/*
 * A connector that means trust between two boxes that nearly touch. Where nothing would be written of its
 * pair between its arrowheads and beside its label it is saved as the one line of a connector without the
 * word, so a saved SVG and PDF never hold less of it than of that connector.
 */

// A stand-in of the shipped sets: Reed says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['reed']) }))

interface Made {
  /** How far the second box stands from the first, middle to middle. */
  at: number
  heads: readonly [ArrowHead, ArrowHead]
  width: number
  dash: DashStyle
  set: 'classic' | 'reed'
  label: string
}

const HEADS: (readonly [ArrowHead, ArrowHead])[] = [['arrow', 'arrow'], ['none', 'arrow'], ['arrow', 'none']]

/** Two boxes side by side, from one over the other to a little apart, with one connector `lend` that has an arrowhead. */
function madeDrawings(places: readonly number[], widths: readonly number[], dashes: readonly DashStyle[], labels: readonly string[]): Made[] {
  const made: Made[] = []
  for (const at of places) for (const heads of HEADS) for (const width of widths) for (const dash of dashes) for (const set of ['classic', 'reed'] as const) for (const label of labels) made.push({ at, heads, width, dash, set, label })
  return made
}

function drawing({ at, heads, width, dash, set, label }: Made, means?: 'trusts'): ArchDocument {
  const doc = createDocument('Who lends to whom')
  const layerId = doc.layers[0].id
  doc.nodes.lender = createNode({ id: 'lender', kind: 'box', layerId, x: 0, z: 0, label: '' })
  doc.nodes.holder = createNode({ id: 'holder', kind: 'box', layerId, x: at, z: 0, label: '' })
  doc.edges.lend = { ...createEdge({ id: 'lend', source: 'lender', target: 'holder', style: { arrowStart: heads[0], arrowEnd: heads[1], width, dash }, label }), ...(means && { means }) }
  doc.settings.shapeTheme = set
  return doc
}

/** The group of the connector in the text of an SVG: empty where the file has none. */
function groupOf(svg: string): string {
  const from = svg.indexOf('data-id="lend"')
  return from < 0 ? '' : svg.slice(from, svg.indexOf('</g>', from))
}

/** How many paths the group of the connector strokes without filling them. */
const strokedIn = (svg: string): number => [...groupOf(svg).matchAll(/<path ([^>]*)\/>/g)].filter(([, said]) => said.includes('fill="none"')).length

const saysPair = (doc: ArchDocument): boolean => buildFlatDiagram(doc).layers.some((layer) => layer.connectors.some((connector) => connector.pair !== undefined))

/** Every 2.5 from 100 to 175: a box is 160 wide, so the two stand from over each other to 15 apart. */
const PLACES = Array.from({ length: 31 }, (_, step) => 100 + step * 2.5)

describe('a connector that means trusts between two boxes that nearly touch, in a saved SVG', () => {
  withFileReader()

  it('holds a line in a saved SVG wherever the same connector without the word holds one, over 2,232 made drawings', () => {
    const made = madeDrawings(PLACES, [0.1, 2.5, 100], ['solid', 'dotted'], ['', 'x'])
    expect(made).toHaveLength(2232)
    let noLine = 0
    let asOneLine = 0
    let otherThanOneLine = 0
    let asPair = 0
    for (const one of made) {
      const trusts = drawing(one, 'trusts')
      const saved = renderSvg(trusts).svg
      const plain = renderSvg(drawing(one)).svg
      if (strokedIn(saved) === 0 && strokedIn(plain) > 0) noLine++
      if (groupOf(saved) === '') continue
      if (saysPair(trusts)) asPair++
      else {
        asOneLine++
        // Without its pair it is written to the letter as the connector without the word.
        if (groupOf(saved) !== groupOf(plain)) otherThanOneLine++
      }
    }
    expect({ noLine, otherThanOneLine }).toEqual({ noLine: 0, otherThanOneLine: 0 })
    // The made drawings hold both kinds: a pair with room between its heads, and one with none.
    expect(asPair).toBeGreaterThan(300)
    expect(asOneLine).toBeGreaterThan(100)
  })
})

describe('a connector that means trusts between two boxes that nearly touch, in a PDF', () => {
  it('strokes no fewer lines in a PDF than the same connector without the word, over 8 made drawings', async () => {
    // The boxes 5 and 12.5 apart at the usual width, where a pair has no room: a PDF takes a second to make.
    const made = madeDrawings([165, 172.5], [2.5], ['solid'], ['']).filter(({ heads }) => heads[1] === 'arrow')
    expect(made).toHaveLength(8)
    let fewer = 0
    let asMany = 0
    for (const one of made) {
      const pair = await paintedInPdf(drawing(one, 'trusts'))
      const single = await paintedInPdf(drawing(one))
      if (pair.stroked < single.stroked) fewer++
      if (pair.stroked === single.stroked && pair.filled === single.filled) asMany++
    }
    // Six have no room for a pair and are painted as without the word; two have room and stroke one line more.
    expect({ fewer, asMany }).toEqual({ fewer: 0, asMany: 6 })
  }, 120_000)
})
