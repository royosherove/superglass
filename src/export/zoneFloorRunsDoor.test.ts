import { describe, expect, it } from 'vitest'
import type { NodeStyle } from '../model/types'
import { renderSvg } from './svg'
import { coloursBehind, entryOfShape, kiln, ownPairs, withoutTheWords } from './testing/kilnsThatRun'
import { entriesOf, fillsNamed, idsOf } from './testing/lanterns'
import { inTheColourBehind, namesAGradient, pathsOfShape, saying, yards } from './testing/yardsThatRun'

/*
 * The two colours, the direction and the opacity of a zone reach the text of a saved SVG. Whatever a drawing
 * says there, the file holds gradients, ids, fills and strengths that the writer made itself.
 */

const svgOf = (doc: Parameters<typeof renderSvg>[0]): string => renderSvg(doc).svg

/** Markup that would end an attribute and open an element, made from its code points. */
const MARKUP = String.fromCodePoint(0x22, 0x3e, 0x3c, 0x73, 0x76, 0x67, 0x20, 0x6f, 0x6e, 0x6c, 0x6f, 0x61, 0x64, 0x3d, 0x71, 0x3e, 0x27, 0x26, 0x29)
/** The letters of that markup that no text of the app writes of itself. */
const ITS_LETTERS = MARKUP.slice(6, 14)

const A_GRADIENT = /^<linearGradient id="run-[0-9a-f]{12}" gradientUnits="userSpaceOnUse"(?: [xy][12]="-?[0-9.]+"){4}>(?:<stop offset="[01]" stop-color="#[0-9a-f]{6}"\/>){2}<\/linearGradient>$/

describe('a saved SVG of a zone that says markup where a gradient is said', () => {
  it.each(['fillFrom', 'fillTo'] as const)('writes a zone whose %s holds markup as the same zone in one colour, to the byte, with no letter of it', (end) => {
    const doc = saying(yards([{}]), { [end]: `#12305c${MARKUP}` })
    const svg = svgOf(doc)
    expect(entriesOf(svg)).toEqual([])
    expect(svg).not.toContain(ITS_LETTERS)
    expect(svg).toBe(svgOf(withoutTheWords(doc)))
  })

  it('draws the floor of a zone whose direction holds markup downward and writes no letter of it', () => {
    const downward = yards([{}])
    const svg = svgOf(saying(downward, { fillDirection: MARKUP } as Partial<NodeStyle>))
    expect(svg).not.toContain(ITS_LETTERS)
    expect(svg).toBe(svgOf(downward))
  })

  it('carries nothing of a name, a label or an id that holds markup into a gradient, into the id of one or into a fill', () => {
    const plain = svgOf(yards([{}, { direction: 'left' }]))
    const doc = yards([{}, { direction: 'left' }], kiln, MARKUP)
    doc.layers[0] = { ...doc.layers[0], name: MARKUP }
    doc.nodes = { k1: { ...doc.nodes.k1, label: MARKUP }, [MARKUP]: { ...doc.nodes.k2, id: MARKUP } }
    const svg = svgOf(doc)
    expect(entriesOf(svg)).toEqual(entriesOf(plain))
    for (const { text } of entriesOf(svg)) expect(text).toMatch(A_GRADIENT)
    expect(fillsNamed(svg)).toEqual(fillsNamed(plain))
    expect(coloursBehind(svg)).toEqual(coloursBehind(plain))
    expect(new Set(idsOf(svg)).size).toBe(idsOf(svg).length)
    expect(svg).not.toContain(MARKUP.slice(1, 6))
  })
})

describe('a saved SVG of a zone whose opacity is no opacity', () => {
  it.each<[string, number, string | null]>([
    ['a word', 'thick' as unknown as number, null],
    ['no number', Number.NaN, null],
    ['under nought', -3, '0.5'],
    ['over 1', 7, null],
    ['without end', Number.POSITIVE_INFINITY, null],
  ])('writes the floor of a zone whose opacity is %s at a strength from 0 to 1, or at none as the same zone in one colour does', (_which, opacity, strength) => {
    const doc = saying(yards([{}]), { opacity })
    const [floor] = pathsOfShape(svgOf(doc), 'k1').filter(namesAGradient)
    expect(/ fill-opacity="([^"]*)"/.exec(floor)?.[1] ?? null).toBe(strength)
    const cold = pathsOfShape(svgOf(withoutTheWords(doc)), 'k1')
    expect(strength !== null || cold.includes(inTheColourBehind(floor))).toBe(true)
  })
})

describe('a saved SVG of many zones that run', () => {
  it('gives 2,000 zones, each between a pair of colours of its own, 2,000 gradients, each id once, and each floor names its own', () => {
    const doc = yards(ownPairs(2000))
    const svg = svgOf(doc)
    const entries = new Map(entriesOf(svg).map(({ id, text }) => [id, text]))
    const named = fillsNamed(svg)
    expect(entriesOf(svg)).toHaveLength(2000)
    expect(entries.size).toBe(2000)
    expect(new Set(named).size).toBe(2000)
    expect(Object.values(doc.nodes).map((node, at) => entries.get(named[at]) === entryOfShape(node, named[at]))).toEqual(Array.from({ length: 2000 }, () => true))
  })
})
