import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ShapeDash, ShapeKind } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/** Copy and paste keep the dashes or the dots of a shape's outline: the word comes back from the clipboard as a file reads it. */

function lay(doc: ArchDocument, id: string, kind: ShapeKind, label: string, dash?: ShapeDash): void {
  const shape = createNode({ id, layerId: 'base', kind, x: Object.keys(doc.nodes).length * 400, z: 0, label })
  doc.nodes[id] = dash ? { ...shape, style: { ...shape.style, dash } } : shape
}

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  lay(doc, 'harbour', 'zone', 'Harbour', 'dashed')
  lay(doc, 'orchard', 'zone', 'Orchard', 'dotted')
  lay(doc, 'meadow', 'zone', 'Meadow')
  lay(doc, 'kiln', 'box', 'Kiln')
  lay(doc, 'loom', 'box', 'Loom', 'dashed')
  return doc
}

type Style = Record<string, unknown>

const copyOf = (ids: string[]): string => serializeFragment(buildFragment(sample(), ids, 'base')!)
const stylesByLabel = (text: string): Record<string, Style> => Object.fromEntries(parseFragment(text)!.nodes.map((node) => [node.label, { ...node.style }]))
const besideDash = (style: Style): Style => Object.fromEntries(Object.entries(style).filter(([word]) => word !== 'dash'))

describe('the dashes of a shape\'s outline, copied and pasted', () => {
  it.each([
    ['Harbour', 'dashed'],
    ['Orchard', 'dotted'],
  ])('the zone %s goes onto the clipboard and comes back %s', (label, dash) => {
    expect(stylesByLabel(copyOf([label.toLowerCase()]))[label].dash).toBe(dash)
  })

  it('a shape that is no zone keeps the word, as a file keeps it', () => {
    expect(stylesByLabel(copyOf(['loom'])).Loom.dash).toBe('dashed')
  })

  it('a zone and a box that say no word come back with no such word in their style', () => {
    const styles = stylesByLabel(copyOf(['meadow', 'kiln']))
    expect('dash' in styles.Meadow).toBe(false)
    expect('dash' in styles.Kiln).toBe(false)
  })
})

describe('a copy whose text says something else for the dashes', () => {
  const COPY = copyOf(['harbour'])
  /** The copy of the dashed zone with the word of its dashes turned, and one more entry of the style where a row names it. */
  function turned(dash: unknown, beside?: { key: string; value: unknown }): string {
    const copy = JSON.parse(COPY) as { nodes: { style: Style }[] }
    copy.nodes[0].style.dash = dash
    if (!beside) return JSON.stringify(copy)
    copy.nodes[0].style.standIn = beside.value
    return JSON.stringify(copy).replace('"standIn"', JSON.stringify(beside.key))
  }
  const WORDS_BESIDE = besideDash(stylesByLabel(COPY).Harbour)

  it('holds the word on the clipboard, with other words of the style beside it', () => {
    expect((JSON.parse(COPY) as { nodes: { style: Style }[] }).nodes[0].style.dash).toBe('dashed')
    expect(Object.keys(WORDS_BESIDE).length).toBeGreaterThan(3)
  })

  it.each<[string, unknown]>([
    ['solid, which no style stores', 'solid'],
    ['a word with a capital', 'Dashed'],
    ['a number', 7],
    ['true', true],
    ['null', null],
    ['a list', ['dashed']],
    ['an object', { dash: 'dashed' }],
    ['the name of the prototype', '__proto__'],
    ['a word of every object', 'constructor'],
    ['a text of 100,000 letters', 'd'.repeat(100_000)],
  ])('leaves the style without the word and every other word as it came: %s', (_said, dash) => {
    const style = stylesByLabel(turned(dash)).Harbour
    expect(style).toStrictEqual(WORDS_BESIDE)
    expect(Object.keys(style)).toHaveLength(Object.keys(WORDS_BESIDE).length)
  })

  it('takes no word from an entry of the style that is named as the prototype, and no object of the page gains one', () => {
    const text = turned('__proto__', { key: '__proto__', value: { dash: 'dotted' } })
    expect(text).toContain('"__proto__":{"dash":"dotted"}')
    expect(stylesByLabel(text).Harbour).toStrictEqual(WORDS_BESIDE)
    expect(Object.keys(Object.prototype)).toEqual([])
    expect(({} as Style).dash).toBeUndefined()
  })
})
