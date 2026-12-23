// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { seeded } from '../geometry/testing/sankeysByHand'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { cleanText, nameTyped } from '../model/line'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { copySelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'
import { parseFragment } from './fragment'

vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * The words that a pasted text brings (the label of a shape, of a connector, the name of a layer) are read as
 * the reader of a file reads them, so that a paste lays what its own file reads back with nothing to put right.
 */

const mark = (...codes: number[]): string => String.fromCodePoint(...codes)
/** An escape with its colour, a bell, a word joiner and two letters of the tag block: marks that no file keeps in a label. */
const UNSEEN = `${mark(0x1b)}[31m${mark(0x07)}`
const JOINED = mark(0x2060, 0xe0041, 0xe0042)
const BY_HAND = `Pay${UNSEEN}ments${JOINED} gateway`
const AS_A_LABEL = cleanText(BY_HAND, 'label')
const AS_A_NAME = nameTyped(BY_HAND)
const PAIR = mark(0x1f6f0)

type Said = Record<string, unknown>
interface Copy extends Said {
  nodes: Said[]
  edges: Said[]
  layerLooks: Record<string, Said>
}

/** Two storeys: two shapes and a connector below, one shape above. */
function twoStoreys(labels: readonly string[], names: readonly string[]): ArchDocument {
  const drawing = createDocument('Storeys')
  drawing.layers = [createLayer(names[0], 0, 'low'), createLayer(names[1], 1, 'high')]
  drawing.groundLayerId = 'low'
  for (const shape of [
    createNode({ id: 'p', layerId: 'low', x: 0, z: 0, label: labels[0] }),
    createNode({ id: 'q', layerId: 'low', x: 300, z: 0, label: labels[1] }),
    createNode({ id: 'r', layerId: 'high', x: 0, z: 0, label: labels[2] }),
  ]) {
    drawing.nodes[shape.id] = shape
  }
  drawing.edges.pq = createEdge({ id: 'pq', source: 'p', target: 'q', label: labels[3] })
  return drawing
}

/** The text that the app puts on the clipboard for the whole of a drawing of two storeys. */
function copyOf(drawing: ArchDocument): string {
  resetApp(drawing)
  select(['p', 'q', 'r'], ['pq'])
  return copySelection()!
}

/** The same copy with every label and every name of a layer written by another hand. */
function byHand(words: string): string {
  const copy = JSON.parse(copyOf(twoStoreys(['Pay', 'Ship', 'Bill', 'asks'], ['Low', 'High']))) as Copy
  for (const item of [...copy.nodes, ...copy.edges, ...Object.values(copy.layerLooks)]) item['label' in item ? 'label' : 'name'] = words
  return JSON.stringify(copy)
}

/** A drawing of one storey, where a paste of two storeys adds a layer. */
function oneStorey(): ArchDocument {
  const drawing = createDocument('One storey')
  drawing.layers = [createLayer('Ground', 0, 'ground')]
  drawing.groundLayerId = 'ground'
  return drawing
}

const labelsOf = (drawing: ArchDocument): string[] => [...Object.values(drawing.nodes), ...Object.values(drawing.edges)].map((item) => item.label).sort()

/** What an honest label is made of: letters of several scripts, a pair, a line break, blanks and a mark that turns the reading order. */
const HONEST = ['a', 'Z', ' ', '  ', '\n', '-', '9', mark(0xe9), mark(0x5e9), mark(0x4e2d), PAIR, mark(0x202e), mark(0x1f1e8, 0x1f1ed), '“', '/']
const DRAWINGS = 200

function honestWords(next: () => number, most: number): string {
  const length = 1 + Math.floor(next() * most)
  return Array.from({ length }, () => HONEST[Math.floor(next() * HONEST.length)]).join('')
}

describe('the words that a pasted text brings', () => {
  it('reads the label of a pasted shape, of a pasted connector and the name of a layer as a file reads them', () => {
    const fragment = parseFragment(byHand(BY_HAND))!
    expect(AS_A_LABEL).toBe('Pay[31mments gateway')
    expect(fragment.nodes.map((shape) => shape.label)).toEqual([AS_A_LABEL, AS_A_LABEL, AS_A_LABEL])
    expect(fragment.edges.map((connector) => connector.label)).toEqual([AS_A_LABEL])
    expect(Object.values(fragment.layerLooks!).map((look) => look.name)).toEqual([AS_A_NAME, AS_A_NAME])
  })

  it('keeps a name of a layer on one line with no blank at either end', () => {
    const fragment = parseFragment(byHand(`  Billing\r\n\tsystems  `))!
    expect(Object.values(fragment.layerLooks!).map((look) => look.name)).toEqual(['Billing systems', 'Billing systems'])
  })

  it('cuts a label at 4,000 characters and a name at 200 after they are cleaned, never through a pair', () => {
    const label = parseFragment(byHand(`${UNSEEN.repeat(40)}${'b'.repeat(3999)}${PAIR}tail`))!.nodes[0].label
    expect(label).toBe('[31m'.repeat(40) + 'b'.repeat(4000 - 40 * 4))
    expect(parseFragment(byHand(`${'b'.repeat(3999)}${PAIR}tail`))!.nodes[0].label).toBe('b'.repeat(3999))
    const name = Object.values(parseFragment(byHand(`${'n'.repeat(199)}${PAIR}tail`))!.layerLooks!)[0].name
    expect(name).toBe('n'.repeat(199))
  })

  it('lays a text made by hand as a drawing that its own file reads back with nothing to put right', () => {
    const text = byHand(BY_HAND)
    resetApp(oneStorey())
    expect(pasteText(text)).toBe(true)
    expect(labelsOf(doc())).toEqual([AS_A_LABEL, AS_A_LABEL, AS_A_LABEL, AS_A_LABEL])
    expect(doc().layers.map((layer) => layer.name)).toEqual(['Ground', AS_A_NAME])
    expect(toasts().join(' ')).toContain(`Added the layer “${AS_A_NAME}”`)
    expect(parseDocument(serializeDocument(doc())).warnings).toEqual([])
  })

  it(`pastes ${DRAWINGS} copies that the app made with every label and every name of a layer as it was copied`, () => {
    for (let seed = 1; seed <= DRAWINGS; seed += 1) {
      const next = seeded(seed)
      const labels = Array.from({ length: 4 }, () => honestWords(next, seed % 20 === 0 ? 3000 : 40))
      const names = ['Low', 'High'].map((storey) => `${storey} ${honestWords(next, 30).replaceAll('\n', '-')}`.trim())
      const text = copyOf(twoStoreys(labels, names))
      resetApp(oneStorey())
      expect(pasteText(text), `seed ${seed}`).toBe(true)
      expect(labelsOf(doc()), `seed ${seed}`).toEqual([...labels].sort())
      expect(doc().layers.map((layer) => layer.name), `seed ${seed}`).toEqual(['Ground', names[1]])
    }
  })
})
