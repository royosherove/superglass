import { describe, expect, it } from 'vitest'
import type { EdgeItem, NodeItem } from '../model/types'
import { checkDocument } from './check'
import { name, nameConnector, saidTo } from './checkShared'
import { createFromOps } from './ops'

/** How a sentence of the check names a shape and a connector. The drawings are of a made-up bakery. */

const text = (...codes: number[]): string => String.fromCodePoint(...codes)
/** One letter to a person, eleven characters: a family of four, joined. */
const FAMILY = text(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467, 0x200d, 0x1f466)
/** The letter e with an accent laid on it, two characters. */
const ACCENTED = text(0x65, 0x301)

const shape = (label: string): string => name({ id: 'oven', label } as NodeItem)
const connector = (label: string): string => nameConnector({ nodes: {}, edges: {}, layers: [], groundLayerId: '' } as never, { id: 'bread', label, source: { nodeId: 'oven' }, target: { nodeId: 'shop' } } as EdgeItem)

describe('the label of a shape and of a connector in a sentence', () => {
  it.each([
    ['a short one is whole, on one line', ' rye\n bread ', '"rye bread"'],
    ['one of forty characters is whole', 'r'.repeat(40), `"${'r'.repeat(40)}"`],
    ['of a longer one the first forty characters stand there', 'r'.repeat(10_000), `"${'r'.repeat(40)}…"`],
    ['a letter of several characters is kept whole or left out', `${'r'.repeat(35)}${FAMILY}${FAMILY}`, `"${'r'.repeat(35)}…"`],
    ['an accent stays on its letter', `${'r'.repeat(39)}${ACCENTED}${ACCENTED}`, `"${'r'.repeat(39)}…"`],
    ['a letter that is longer than all that is said is cut', `e${text(0x301).repeat(100)}`, `"e${text(0x301).repeat(39)}…"`],
  ])('%s', (_, label, said) => {
    expect([shape(label), connector(label)]).toEqual([`${said} (oven)`, `bread ${said} (oven to shop)`])
  })

  it('an item with no label is named by its id', () => {
    expect([shape(' \n '), connector('')]).toEqual(['oven', 'bread (oven to shop)'])
  })

  it('no line of a check grows with the words of a connector', () => {
    const made = (label: string) =>
      createFromOps('Bakery', [
        ...['mill', 'oven', 'shop'].map((id, at) => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x: at * 400, z: 0 }, size: { width: 120, depth: 80 } })),
        { op: 'connect', id: 'flour', from: 'mill', to: 'shop', routing: 'straight', label },
      ] as never).doc
    const through = (label: string): string => checkDocument(made(label)).find(({ kind }) => kind === 'through')!.message
    expect(through('w'.repeat(10_000))).toBe(`Connector flour "${'w'.repeat(40)}…" ("mill" (mill) to "shop" (shop)) runs through "oven" (oven).${through('').split('runs through "oven" (oven).')[1]}`)
  })
})

describe('the step that takes a picture in parts', () => {
  it.each([
    ['("shapes" or "layer")', '(--shapes ... or --layer ...)'],
    ['("shapes", some at a time)', '(--shapes ..., some at a time)'],
  ])('%s is said in the fields of the tool, and to whoever typed the command in its options', (fields, options) => {
    const said = `Take the picture in parts ${fields}.`
    expect(saidTo('tool', said)).toBe(said)
    expect(saidTo('command', said)).toBe(`Take the picture in parts ${options}.`)
  })
})
