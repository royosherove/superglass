import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkReport, describeCheck } from './check'

/**
 * The check says one note for the shapes whose style says a prompt and whose first line does not begin with it:
 * a file may bring such a label. It is a note, not a finding: nothing is wrong with the drawing. Every word is
 * of a made-up bakery.
 */

const TERMINAL = 'text-blocks-terminal'

function bakery(labels: readonly string[]): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  labels.forEach((label, at) => {
    doc.nodes[`t${at}`] = createNode({ id: `t${at}`, concept: TERMINAL, label, layerId, x: at * 600 })
  })
  doc.nodes.box = createNode({ id: 'box', kind: 'box', label: 'Oven', layerId, x: -600 })
  return doc
}

const notes = (doc: ArchDocument) => (checkReport(doc).notes ?? []).filter((note) => note.kind === 'prompt-missing')

describe('the note of a prompt that a first line lost', () => {
  it('says nothing where every such line begins with its sign, or says the sign alone', () => {
    expect(notes(bakery(['$ bakery status', '$', '\n\n$ls']))).toEqual([])
  })

  it('names the one shape whose first line lost its sign, and how it comes back or goes', () => {
    const [note, ...rest] = notes(bakery(['$ bakery status', 'bakery bake']))
    expect(rest).toEqual([])
    expect(note.shapes).toEqual(['t1'])
    expect(note.message).toBe('The first line of "bakery bake" (t1) does not begin with the prompt that the style of the shape says (style.prompt). Send its label again and the prompt is laid before it, or send "prompt": null in its style to take the prompt off.')
  })

  it('is one note for many shapes: three are named and the rest counted', () => {
    const [note, ...rest] = notes(bakery(['one', 'two', 'three', 'four', 'five']))
    expect(rest).toEqual([])
    expect(note.shapes).toEqual(['t0', 't1', 't2', 't3', 't4'])
    expect(note.message).toContain('"one" (t0), "two" (t1), "three" (t2) and 2 more does not begin')
  })

  it('is no finding, and the report says it in its words', () => {
    const report = checkReport(bakery(['bakery bake']))
    expect(report.findings.filter((finding) => finding.shapes.includes('t0') && finding.message.includes('prompt'))).toEqual([])
    expect(describeCheck(report)).toContain('does not begin with the prompt')
  })
})
