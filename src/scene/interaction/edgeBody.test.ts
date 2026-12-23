import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge } from '../../model/defaults'
import { connectorTextSize } from '../../model/textSize'
import { MONO_ADVANCE } from '../../look/mono'
import type { EdgeStyle, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { EDGE_LABEL, estimateLabel } from '../edges/look'
import { ON_LINE_PX, onConnectorOverWork, onDrawnConnector, onLabel } from './edgeBody'
import type { DrawnConnector } from './edgeBody'
import type { Approach } from './pick'

/** A connector 400 long from west to east. */
function connector(style: Partial<EdgeStyle> = {}, label = ''): DrawnConnector {
  const edge = createEdge({ id: 'e', source: 'a', target: 'b' })
  return {
    edge: { label, style: { ...edge.style, width: 2, arrowStart: 'none', arrowEnd: 'none', ...style } },
    source: { x: 0, y: 5, z: 0 },
    target: { x: 400, y: 5, z: 0 },
  }
}

/** The pointer ray comes nearest to the line at `point`, `distance` away from it. */
const near = (point: Vec3, distance: number, atEnd = false): Approach => ({ t: 1000, distance, point, atEnd })
const at = (x: number): Vec3 => ({ x, y: 5, z: 0 })

describe('what is drawn of a connector, over a shape', () => {
  it('is its line, and a few pixels either side of it', () => {
    const plain = connector()
    // One world unit to the pixel: half the line's width and ON_LINE_PX more.
    expect(onDrawnConnector(plain, near(at(100), 0), 1)).toBe(true)
    expect(onDrawnConnector(plain, near(at(100), 1 + ON_LINE_PX), 1)).toBe(true)
    expect(onDrawnConnector(plain, near(at(100), 1 + ON_LINE_PX + 0.5), 1)).toBe(false)
    // The slack the scene gives a thin line (7 px) is not part of it.
    expect(onDrawnConnector(plain, near(at(100), 6), 1)).toBe(false)
  })

  it('is measured in screen pixels: zoomed out, the same few pixels are more of the diagram', () => {
    const plain = connector()
    expect(onDrawnConnector(plain, near(at(100), 8), 3)).toBe(true)
    expect(onDrawnConnector(plain, near(at(100), 8), 1)).toBe(false)
  })

  it('ends where the line ends: beyond its end there is nothing of it', () => {
    const plain = connector()
    expect(onDrawnConnector(plain, near(at(0), 0.5, true), 1)).toBe(false)
    expect(onDrawnConnector(plain, near(at(400), 2, true), 1)).toBe(false)
  })

  it('is as wide as its arrowhead where it has one', () => {
    const arrow = connector({ arrowEnd: 'arrow' })
    // Six units off the line is on the head near the target, and off the line anywhere else.
    expect(onDrawnConnector(arrow, near(at(395), 6), 1)).toBe(true)
    expect(onDrawnConnector(arrow, near(at(300), 6), 1)).toBe(false)
    expect(onDrawnConnector(arrow, near(at(5), 6), 1)).toBe(false)
    expect(onDrawnConnector(connector({ arrowStart: 'dot' }), near(at(2), 5), 1)).toBe(true)
  })

  it('keeps all of its reach on its label, which is far wider than the line', () => {
    const labelled = connector({}, 'publishes orders')
    // The pointer is on the plate, 30 units along from its middle and 6 up: well off the line.
    expect(onDrawnConnector(labelled, near(at(230), 6.5), 1, { across: 30, up: -6 })).toBe(true)
    expect(onDrawnConnector(labelled, near(at(200), 6.5, true), 1, { across: 0, up: 6 })).toBe(true)
    // Above or beside the plate it is a line like any other: also near its ends, however short the connector.
    expect(onDrawnConnector(labelled, near(at(230), 6.5), 1, { across: 30, up: -20 })).toBe(false)
    expect(onDrawnConnector(labelled, near(at(20), 6.5), 1, { across: -180, up: 0 })).toBe(false)
    expect(onDrawnConnector(labelled, near(at(0), 2, true), 1, { across: -46, up: -16 })).toBe(false)
    // Without a label there is nothing to be on, and where the label is may not be known.
    expect(onDrawnConnector(connector({}, '   '), near(at(230), 6.5), 1, { across: 30, up: -6 })).toBe(false)
    expect(onDrawnConnector(labelled, near(at(230), 6.5), 1)).toBe(false)
  })
})

describe('what is drawn of a connector, where a piece of work is under the pointer as well', () => {
  it('is its line at its own width, with nothing to spare', () => {
    const plain = connector()
    expect(onConnectorOverWork(plain, near(at(100), 0))).toBe(true)
    expect(onConnectorOverWork(plain, near(at(100), 1))).toBe(true)
    // The few pixels a line is given over a shape are, on a tile, a good part of the tile.
    expect(onConnectorOverWork(plain, near(at(100), 1.2))).toBe(false)
    expect(onConnectorOverWork(plain, near(at(100), 1 + ON_LINE_PX))).toBe(false)
    expect(onConnectorOverWork(connector({ width: 6 }), near(at(100), 2.9))).toBe(true)
    expect(onConnectorOverWork(connector({ width: 6 }), near(at(100), 3.1))).toBe(false)
  })

  it('is not its arrowhead or its dot: those lie flat on the sheet, under the first tile at a door', () => {
    expect(onConnectorOverWork(connector({ arrowEnd: 'arrow' }), near(at(395), 4))).toBe(false)
    expect(onConnectorOverWork(connector({ arrowStart: 'dot' }), near(at(2), 3))).toBe(false)
    // Its line runs through them all the same.
    expect(onConnectorOverWork(connector({ arrowEnd: 'arrow' }), near(at(395), 0.5))).toBe(true)
  })

  it('ends where the line ends, and keeps its label', () => {
    expect(onConnectorOverWork(connector(), near(at(400), 0.5, true))).toBe(false)
    const labelled = connector({}, 'publishes orders')
    expect(onConnectorOverWork(labelled, near(at(230), 6.5), { across: 30, up: -6 })).toBe(true)
    expect(onConnectorOverWork(labelled, near(at(200), 6.5, true), { across: 0, up: 6 })).toBe(true)
    expect(onConnectorOverWork(labelled, near(at(230), 6.5), { across: 30, up: -20 })).toBe(false)
    expect(onConnectorOverWork(labelled, near(at(230), 6.5))).toBe(false)
  })
})

describe('the plate of a connector’s text, as far as a pointer finds it', () => {
  afterEach(() => useDoc.getState().setDocument(createDocument()))

  it('is as wide as the letters of the monospace font where the connector says that font', () => {
    const words = 'ten letter'
    const size = connectorTextSize(undefined, useDoc.getState().doc.settings)
    const usual = estimateLabel(words, size).width / 2 + EDGE_LABEL.padX
    const wide = (words.length * size * MONO_ADVANCE) / 2 + EDGE_LABEL.padX
    expect(wide).toBeGreaterThan(usual + 5)
    const inMono = connector({ font: 'mono' }, words).edge
    expect(onLabel(inMono, { across: wide - 0.01, up: 0 }, 0)).toBe(true)
    expect(onLabel(inMono, { across: wide + 0.01, up: 0 }, 0)).toBe(false)
    expect(onLabel(connector({}, words).edge, { across: usual + 0.01, up: 0 }, 0)).toBe(false)
  })

  it.each([
    ['the usual size where neither the connector nor its drawing says one', undefined, undefined],
    ['the size its drawing says for every connector', undefined, 20],
    ['its own size where it says one', 26, 20],
  ])('is as wide and as high as a block of the text at %s, with the padding of the plate', (_, own, ofDrawing) => {
    const doc = createDocument()
    if (ofDrawing !== undefined) doc.settings.connectorFontSize = ofDrawing
    useDoc.getState().setDocument(doc)
    const { edge } = connector(own === undefined ? {} : { fontSize: own }, 'reads')
    const block = estimateLabel('reads', connectorTextSize(edge, doc.settings))
    const [halfWidth, halfHeight] = [block.width / 2 + EDGE_LABEL.padX, block.height / 2 + EDGE_LABEL.padY]
    // The plate as it is drawn, with nothing to spare round it.
    expect(onLabel(edge, { across: halfWidth - 0.01, up: halfHeight - 0.01 }, 0)).toBe(true)
    expect(onLabel(edge, { across: halfWidth + 0.01, up: 0 }, 0)).toBe(false)
    expect(onLabel(edge, { across: 0, up: halfHeight + 0.01 }, 0)).toBe(false)
  })
})
