import { describe, expect, it } from 'vitest'
import { become } from './become'
import { createNode } from './defaults'
import type { NodeItem } from './types'

/**
 * Change shape and the prompt: a shape that becomes a ready-made shape whose file says a prompt gets the sign
 * before its first line, and a shape that stops being that ready-made shape loses the prompt that the file laid
 * and keeps its words. Every word is of a made-up bakery.
 */

const TERMINAL = 'text-blocks-terminal'
const THEME = 'classic'

const made = (node: NodeItem, choice: Parameters<typeof become>[2]): [label: string, prompt: string | undefined] => {
  expect(become(THEME, node, choice)).toBe(true)
  return [node.label, node.style.prompt]
}
const terminal = (label?: string): NodeItem => createNode({ concept: TERMINAL, layerId: 'l', ...(label === undefined ? {} : { label }) })

describe('a shape that becomes a Terminal gets its sign', () => {
  it('before the words that it has', () => {
    expect(made(createNode({ kind: 'box', label: 'Oven', layerId: 'l' }), { concept: TERMINAL })).toEqual(['$ Oven', '$'])
  })

  it('a shape that still has the label it was made with becomes the sign alone', () => {
    expect(made(createNode({ kind: 'box', layerId: 'l' }), { concept: TERMINAL })).toEqual(['$', '$'])
  })

  it('words that begin with the sign already are left', () => {
    expect(made(createNode({ kind: 'note', label: '$ bakery status', layerId: 'l' }), { concept: TERMINAL })).toEqual(['$ bakery status', '$'])
  })

  it('a shape that says a prompt of its own keeps it and its label', () => {
    const note = createNode({ kind: 'note', label: 'quay ~ > ls', layerId: 'l', style: { font: 'mono', prompt: 'quay ~ >' } })
    expect(made(note, { concept: TERMINAL })).toEqual(['quay ~ > ls', 'quay ~ >'])
  })

  it('a label at its longest gives way at its end, as a typed one does', () => {
    const [label] = made(createNode({ kind: 'box', label: 'x'.repeat(10_000), layerId: 'l' }), { concept: TERMINAL })
    expect([label.length, label.slice(0, 3)]).toEqual([10_000, '$ x'])
  })
})

describe('a Terminal that becomes another shape: the prompt goes with the ready-made shape, and its sign with it', () => {
  it.each<[what: string, choice: Parameters<typeof become>[2]]>([
    ['another ready-made shape', { concept: 'client' }],
    ['a plain outline', { kind: 'box' }],
  ])('%s', (_what, choice) => {
    expect(made(terminal('$ bakery status'), choice)).toEqual(['bakery status', undefined])
  })

  it.each<[what: string, back: Parameters<typeof become>[2]]>([
    ['a plain outline', { kind: 'box' }],
    ['another ready-made shape', { concept: 'client' }],
  ])('a box that is made a Terminal and then %s has its words again', (_what, back) => {
    for (const label of ['Oven', 'Fresh bread\nfrom 6', '$5 fee']) {
      const node = createNode({ kind: 'box', layerId: 'l', label })
      become(THEME, node, { concept: TERMINAL })
      expect(node.style.prompt).toBe('$')
      expect(made(node, back)).toEqual([label, undefined])
    }
  })

  it('a sign with no blank behind it is the words of the person and stays', () => {
    expect(made(terminal('$5 fee'), { kind: 'box' })).toEqual(['$5 fee', undefined])
  })

  it('a prompt that was changed since stays with the shape, as an outline', () => {
    const node = terminal('> bakery status')
    node.style.prompt = '>'
    expect(made(node, { kind: 'box' })).toEqual(['> bakery status', '>'])
  })

  it('and back again in two steps: the sign is laid once', () => {
    const node = terminal('$ bakery status')
    become(THEME, node, { kind: 'box' })
    expect(made(node, { concept: TERMINAL })).toEqual(['$ bakery status', '$'])
  })
})
