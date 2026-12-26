import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { useDoc } from './docStore'

/**
 * A shape that says a prompt keeps it before its first line whatever a hand types: the Terminal of the pack "Text
 * blocks" as it is added from now on (`term`), beside a Terminal as drawings held it before, whose sign is the
 * first letter of its label and no more (`old`), and a box (`box`).
 */

const TERMINAL = 'text-blocks-terminal'
const s = () => useDoc.getState()
const label = (id: string): string => s().doc.nodes[id].label

beforeEach(() => {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  const term = createNode({ id: 'term', concept: TERMINAL, layerId })
  const { prompt: _prompt, ...before } = term.style
  doc.nodes = { term, old: { ...createNode({ id: 'old', concept: TERMINAL, layerId }), style: before }, box: createNode({ id: 'box', kind: 'box', label: 'Oven', layerId }) }
  s().setDocument(doc)
})

describe('a Terminal keeps its prompt before whatever a hand types', () => {
  it('lands with the sign as its label and the prompt in its style, by the hand as well', () => {
    const id = s().addNode({ concept: TERMINAL, layerId: s().doc.layers[0].id, x: 0, z: 0 })
    expect([label('term'), s().doc.nodes.term.style.prompt, label(id), s().doc.nodes[id].style.prompt]).toEqual(['$', '$', '$', '$'])
  })

  it.each([
    ['typed over whole, it shows the sign before the new words', 'bakery status', '$ bakery status'],
    ['emptied, it shows the sign alone', '', '$'],
    ['typed with the sign, it is left as typed', '$ls', '$ls'],
    ['typed in several lines, its first line alone gets the sign', 'bakery status\n  oven    2 trays', '$ bakery status\n  oven    2 trays'],
  ])('%s', (_what, typed, kept) => {
    s().updateNode('term', { label: typed })
    expect(label('term')).toBe(kept)
  })

  it('takes the words back in one undo step', () => {
    s().updateNode('term', { label: 'bakery status' })
    s().undo()
    expect(label('term')).toBe('$')
  })

  it('keeps it where several shapes are named at once, and lays none on a shape that says no prompt', () => {
    s().updateNodes(['term', 'old', 'box'], { label: 'bakery status' })
    expect([label('term'), label('old'), label('box')]).toEqual(['$ bakery status', 'bakery status', 'bakery status'])
    s().updateNodes(['term', 'old'], (node) => ({ label: `${node.id} up` }))
    expect([label('term'), label('old')]).toEqual(['$ term up', 'old up'])
  })

  it('a Terminal of before, typed over, loses its sign as before', () => {
    s().updateNode('old', { label: 'bakery status' })
    expect(label('old')).toBe('bakery status')
    s().updateNode('old', { label: '' })
    expect(label('old')).toBe('')
  })

  it('a change that names no label lays no sign, also where the label has none', () => {
    const doc = structuredClone(s().doc)
    doc.nodes.term.label = 'as a file had it'
    s().setDocument(doc)
    s().updateNode('term', { locked: true, style: { bold: true } })
    expect(label('term')).toBe('as a file had it')
  })
})
