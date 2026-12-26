import { beforeEach, describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { setNodeLabel } from '../../ui/inspector/edits'
import { LABEL_LIMIT } from '../../ui/inspector/limits'
import { commitLabel, keepLabel } from './labelCommit'

/**
 * A shape that says a prompt keeps it before its first line whatever is typed into its name: in the field on the
 * stage, while the words are typed and when the edit ends, and in the field of the side panel. `term` is the
 * Terminal of the pack "Text blocks" as it is added from now on; `old` is a Terminal as drawings held it before,
 * whose sign is the first letter of its label and no more. Every word here is of a made-up bakery.
 */

const TERMINAL = 'text-blocks-terminal'
const s = () => useDoc.getState()
const label = (id: string): string => s().doc.nodes[id].label
const onStage = (id: string) => ({ type: 'node', id }) as const

beforeEach(() => {
  s().newDocument('Bakery')
  const layerId = s().doc.layers[0].id
  const doc = structuredClone(s().doc)
  const term = createNode({ id: 'term', concept: TERMINAL, layerId })
  const { prompt: _prompt, ...before } = term.style
  doc.nodes = { term, old: { ...createNode({ id: 'old', concept: TERMINAL, layerId }), style: before } }
  s().setDocument(doc)
})

describe('a Terminal keeps its prompt before whatever is typed into its name', () => {
  it.each([
    ['typed over whole, it shows the sign before the new words', 'bakery status', '$ bakery status'],
    ['typed in several lines, its first line alone gets the sign', 'bakery status\n  oven    2 trays', '$ bakery status\n  oven    2 trays'],
    ['typed with the sign, it is left as typed', '$ls', '$ls'],
    ['emptied, it shows the sign alone', '', '$'],
  ])('%s', (_what, typed, kept) => {
    commitLabel(onStage('term'), typed)
    expect(label('term')).toBe(kept)
  })

  it('takes the words back in one step of Undo, to the sign alone', () => {
    commitLabel(onStage('term'), 'bakery status')
    s().undo()
    expect(label('term')).toBe('$')
  })

  it('keeps the sign before the words typed so far, and the whole edit is one step of Undo', () => {
    expect(keepLabel(onStage('term'), 'bak')).toBe(true)
    expect(label('term')).toBe('$ bak')
    keepLabel(onStage('term'), 'bakery status')
    expect(commitLabel(onStage('term'), 'bakery status', { from: '$' })).toBe('changed')
    expect(label('term')).toBe('$ bakery status')
    s().undo()
    expect(label('term')).toBe('$')
  })

  it('an edit that leaves the words as they were files no step, with the sign typed or not', () => {
    commitLabel(onStage('term'), 'bakery status')
    const steps = s().past.length
    expect(commitLabel(onStage('term'), '$ bakery status')).toBe('unchanged')
    commitLabel(onStage('term'), 'bakery status')
    expect([label('term'), s().past.length]).toEqual(['$ bakery status', steps])
  })

  it('an edit that is left puts back, to the letter, a label that a file brought without its sign, and files no step', () => {
    const doc = structuredClone(s().doc)
    doc.nodes.term.label = 'as a file had it'
    s().setDocument(doc)
    const steps = s().past.length
    expect(keepLabel(onStage('term'), 'as a file had it, and more')).toBe(true)
    expect(label('term')).toBe('$ as a file had it, and more')
    expect(commitLabel(onStage('term'), 'as a file had it', { from: 'as a file had it' })).toBe('unchanged')
    expect([label('term'), s().past.length]).toEqual(['as a file had it', steps])
  })

  it('an edit of such a label that ends with other words lays the sign before them, in one step of Undo back to the letter', () => {
    const doc = structuredClone(s().doc)
    doc.nodes.term.label = 'as a file had it'
    s().setDocument(doc)
    keepLabel(onStage('term'), 'bakery')
    commitLabel(onStage('term'), 'bakery status', { from: 'as a file had it' })
    expect(label('term')).toBe('$ bakery status')
    s().undo()
    expect(label('term')).toBe('as a file had it')
  })

  it('a name typed as long as a file holds one keeps the sign, and its end gives way: no longer than a file holds', () => {
    commitLabel(onStage('term'), 'x'.repeat(LABEL_LIMIT))
    expect(label('term')).toBe(`$ ${'x'.repeat(LABEL_LIMIT - 2)}`)
    commitLabel(onStage('old'), 'x'.repeat(LABEL_LIMIT))
    expect(label('old')).toHaveLength(LABEL_LIMIT)
  })

  it('keeps it where the field of the side panel names several shapes, and lays none on a shape that says no prompt', () => {
    setNodeLabel(['term', 'old'], 'bakery status')
    expect([label('term'), label('old')]).toEqual(['$ bakery status', 'bakery status'])
    s().undo()
    expect([label('term'), label('old')]).toEqual(['$', '$'])
  })

  it('a Terminal of before, typed over, loses its sign as before', () => {
    commitLabel(onStage('old'), 'bakery status')
    expect(label('old')).toBe('bakery status')
  })
})
