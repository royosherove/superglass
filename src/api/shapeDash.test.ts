import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * A shape's outline in dashes (`style.dash`): what a file and an operation may say, what is stored and what the
 * outline of the drawing says back.
 */

function shape(doc: ArchDocument, label: string): NodeItem {
  const found = Object.values(doc.nodes).find((node) => node.label === label)
  if (!found) throw new Error(`no shape named ${label}`)
  return found
}

/** Three zones inside one another, each with its own dashes, a box that says the word too, and a dashed connector. */
function trust(): ArchDocument {
  return applyOps(createDocument('Trust'), [
    { op: 'addShape', kind: 'zone', label: 'Outer', size: { width: 600, depth: 420 }, position: { x: 0, z: 0 }, style: { dash: 'dashed' } },
    { op: 'addShape', kind: 'zone', label: 'Middle', size: { width: 420, depth: 280 }, position: { x: 0, z: 0 }, style: { dash: 'dotted' } },
    { op: 'addShape', kind: 'zone', label: 'Inner', size: { width: 240, depth: 140 }, position: { x: 0, z: 0 }, style: { dash: 'dashed' } },
    { op: 'addShape', kind: 'zone', label: 'Plain', position: { x: 900, z: 0 } },
    { op: 'addShape', label: 'Box', position: { x: 900, z: 400 }, style: { dash: 'dashed' } },
    { op: 'addShape', label: 'Far', position: { x: 1300, z: 400 } },
    { op: 'connect', from: 'Box', to: 'Far', style: { dash: 'dashed' } },
  ]).doc
}

const says = (node: NodeItem) => Object.hasOwn(node.style, 'dash')

/** A word that is no dash, a number, and the name that every object answers to. */
const WRONG: unknown[] = ['wavy', 7, String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95)]

describe('a shape’s outline in dashes', () => {
  it('addShape says dashed or dotted, on a zone and on any other shape; a shape that says nothing has no such word', () => {
    const doc = trust()
    expect(shape(doc, 'Outer').style.dash).toBe('dashed')
    expect(shape(doc, 'Middle').style.dash).toBe('dotted')
    expect(shape(doc, 'Box').style.dash).toBe('dashed')
    expect(says(shape(doc, 'Plain'))).toBe(false)
    expect(says(shape(doc, 'Far'))).toBe(false)
  })

  it('updateShape turns the dashes and takes them off', () => {
    const { doc } = applyOps(trust(), [
      { op: 'updateShape', shape: 'Outer', style: { dash: 'dotted' } },
      { op: 'updateShape', shape: 'Middle', style: { dash: 'solid' } },
    ])
    expect(shape(doc, 'Outer').style.dash).toBe('dotted')
    expect(says(shape(doc, 'Middle'))).toBe(false)
  })

  it('solid is never stored: not by addShape, not by a file', () => {
    const { doc } = applyOps(createDocument('Solid'), [{ op: 'addShape', kind: 'zone', label: 'Said solid', style: { dash: 'solid' } }])
    expect(says(shape(doc, 'Said solid'))).toBe(false)
    const file = JSON.parse(serializeDocument(trust()))
    for (const node of Object.values(file.nodes) as NodeItem[]) (node.style as { dash?: string }).dash = 'solid'
    const read = parseDocument(file)
    expect(read.warnings).toEqual([])
    expect(Object.values(read.doc.nodes).filter(says)).toEqual([])
  })

  it('a file with the word opens and saves the same, with no repair and no word kept unknown', () => {
    const text = serializeDocument(trust())
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.kept).toEqual([])
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('zones three deep each keep their dashes through a file', () => {
    const { doc } = parseDocument(serializeDocument(trust()))
    expect(['Outer', 'Middle', 'Inner'].map((label) => shape(doc, label).style.dash)).toEqual(['dashed', 'dotted', 'dashed'])
  })

  it.each(WRONG)('%o is refused by an operation as a connector’s is', (wrong) => {
    const refusal = /"style\.dash" must be one of "solid", "dashed", "dotted"/
    expect(() => applyOps(trust(), [{ op: 'addShape', kind: 'zone', label: 'Wrong', style: { dash: wrong } }])).toThrow(refusal)
    expect(() => applyOps(trust(), [{ op: 'updateShape', shape: 'Outer', style: { dash: wrong } }])).toThrow(refusal)
    expect(() => applyOps(trust(), [{ op: 'connect', from: 'Far', to: 'Box', style: { dash: wrong } }])).toThrow(refusal)
  })

  it.each(WRONG)('%o in a file is dropped with a sentence, as a connector’s is', (wrong) => {
    const file = JSON.parse(serializeDocument(trust()))
    const outer = shape(file, 'Outer')
    ;(outer.style as { dash: unknown }).dash = wrong
    for (const edge of Object.values(file.edges) as Array<{ style: { dash: unknown } }>) edge.style.dash = wrong
    const read = parseDocument(file)
    const said = read.warnings.filter((line) => /style\.dash" was .*which is not allowed/.test(line))
    expect(said).toHaveLength(2)
    expect(says(read.doc.nodes[outer.id])).toBe(false)
    expect(Object.values(read.doc.edges).map((edge) => edge.style.dash)).toEqual(['solid'])
    expect(({} as { dash?: unknown }).dash).toBeUndefined()
  })

  it('the outline says the word after the shape, as it does for a connector', () => {
    const lines = describeDocument(trust()).split('\n')
    const line = (label: string) => lines.find((candidate) => candidate.includes(`"${label}"`)) ?? ''
    expect(line('Outer')).toMatch(/\bdashed\b/)
    expect(line('Middle')).toMatch(/\bdotted\b/)
    expect(line('Box')).toMatch(/\bdashed\b/)
    expect(line('Plain')).not.toMatch(/\b(dashed|dotted)\b/)
  })
})
