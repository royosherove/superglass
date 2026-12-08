// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OUTCOME_SIGNS } from '../../factory/words/lineSigns'
import { markNodes, UNKNOWN_MARK } from '../../scene/factory/marks'
import { DRAWING_SHARE, DRAWING_STROKE, RING_LINE } from '../../scene/factory/signRules'
import { SignPicture } from './SignPicture'

/**
 * The icon of an outcome on a page: the stage's drawing for every row of the table, by the stage's numbers. Its
 * colours are held by lineSigns.css.test.ts, what it loads by firstDownload.test.ts.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The table as it is, with one row more that names a drawing nobody has: a row with a mistyped id. */
vi.mock('../../factory/words/lineSigns', async (importOriginal) => {
  const table = await importOriginal<typeof import('../../factory/words/lineSigns')>()
  return { ...table, outcomeSign: (name: string) => (name === 'a mistyped row' ? { glyph: 'no-such-drawing', tone: 'plain' } : table.outcomeSign(name)) }
})

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

/** The picture of an outcome as the page holds it. */
function picture(outcome: string, size?: number): SVGSVGElement {
  act(() => root.render(<SignPicture outcome={outcome} size={size} />))
  return host.querySelector<SVGSVGElement>('svg.line-sign')!
}

const ring = (svg: SVGSVGElement) => svg.querySelector(':scope > circle')!
const drawing = (svg: SVGSVGElement) => svg.querySelector(':scope > svg')!

describe('the drawing: the one the stage paints', () => {
  it.each(Object.entries(OUTCOME_SIGNS))('"%s" is drawn as "%s", element by element', (name, id) => {
    const nodes = markNodes(id)
    expect(nodes, id).not.toBeNull()
    const svg = picture(name)
    expect(svg.dataset.drawing).toBe(id)
    const drawn = [...drawing(svg).children]
    expect(drawn.map((element) => element.tagName)).toEqual(nodes!.map(([tag]) => tag))
    nodes!.forEach(([, attrs], at) => {
      for (const [attribute, value] of Object.entries(attrs)) expect(drawn[at].getAttribute(attribute), `${id} ${attribute}`).toBe(value)
    })
  })

  it('a name a person typed is the plain dot, in the page’s ink', () => {
    const svg = picture('escalated')
    expect(svg.dataset.drawing).toBe('run:dot')
    expect([...drawing(svg).children].map((element) => element.tagName)).toEqual(['circle'])
    expect(svg.getAttribute('style')).toBeNull()
  })

  it('a drawing nobody has is the plain dot, as the stage paints it', () => {
    const drawn = [...drawing(picture('a mistyped row')).children]
    const dot = markNodes(UNKNOWN_MARK)!
    expect(drawn.map((element) => element.tagName)).toEqual(dot.map(([tag]) => tag))
    dot.forEach(([, attrs], at) => {
      for (const [attribute, value] of Object.entries(attrs)) expect(drawn[at].getAttribute(attribute), attribute).toBe(value)
    })
  })

  it('is hidden from a screen reader: the words beside it say it', () => {
    expect(picture('passed').getAttribute('aria-hidden')).toBe('true')
  })
})

describe('the numbers: the stage’s own, at every size', () => {
  it.each([16, 22])('at %i px: the ring’s line, the share of the drawing and its stroke', (size) => {
    const svg = picture('failed', size)
    expect([svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('viewBox')]).toEqual([`${size}`, `${size}`, `0 0 ${size} ${size}`])
    // The ring's line lies inside the picture: its outer edge is the picture's.
    expect(Number(ring(svg).getAttribute('r')) + RING_LINE / 2).toBe(size / 2)
    expect(Number(ring(svg).getAttribute('stroke-width'))).toBe(RING_LINE)
    expect([ring(svg).getAttribute('cx'), ring(svg).getAttribute('cy')]).toEqual([`${size / 2}`, `${size / 2}`])
    // The drawing: its share of the ring, in the middle, on the glyphs' grid with the stage's stroke.
    const inner = drawing(svg)
    expect(Number(inner.getAttribute('width'))).toBeCloseTo(size * DRAWING_SHARE, 10)
    expect(Number(inner.getAttribute('height'))).toBeCloseTo(size * DRAWING_SHARE, 10)
    expect(Number(inner.getAttribute('x')) * 2 + Number(inner.getAttribute('width'))).toBeCloseTo(size, 10)
    expect(Number(inner.getAttribute('y')) * 2 + Number(inner.getAttribute('height'))).toBeCloseTo(size, 10)
    expect(inner.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(Number(inner.getAttribute('stroke-width'))).toBe(DRAWING_STROKE)
  })

  it('beside the words of a row it is 16 px, where nothing says a size', () => {
    expect(picture('passed').getAttribute('width')).toBe('16')
  })
})
