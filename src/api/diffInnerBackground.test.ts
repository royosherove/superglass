import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { AS_DRAWN, describeChanges } from './diff'

/** What changed, where a diagram inside a shape gets a background of its own, another one, or loses it. */

function kiln(background?: string, more: Partial<ArchDocument['settings']> = {}): ArchDocument {
  const doc = createDocument('Kiln')
  doc.id = 'kiln'
  doc.settings = { ...doc.settings, ...more }
  doc.layers[0].id = doc.groundLayerId = 'l_1'
  doc.nodes.kiln = { ...createNode({ id: 'kiln', layerId: 'l_1', label: 'Kiln' }), explodesTo: 'g_kiln' }
  const inside = newSubDiagram('Inside the kiln', 'g_kiln')
  inside.layers[0].id = inside.groundLayerId = 'l_2'
  doc.diagrams = { g_kiln: { ...inside, ...(background && { background }) } }
  return doc
}

const WHERE = 'in sub-diagram g_kiln "Inside the kiln": '

describe('what changed says the background of a diagram inside a shape', () => {
  it.each([
    ['it gets one', undefined, '#14202e', 'background is now #14202e'],
    ['it gets another', '#14202e', '#efe6d2', 'background is now #efe6d2'],
    ['it loses its own', '#14202e', undefined, 'background is that of the drawing again'],
  ])('%s: one line, with the name of the diagram', (_, was, is, said) => {
    expect(describeChanges(kiln(was), kiln(is))).toEqual([WHERE + said])
  })

  it('nothing where it is the same', () => {
    expect(describeChanges(kiln('#14202e'), kiln('#14202e'))).toEqual([])
    expect(describeChanges(kiln(), kiln())).toEqual([])
  })

  it('apart from the background of the document, which has a line of its own', () => {
    expect(describeChanges(kiln('#14202e', { background: '#ffffff' }), kiln('#101418', { background: '#f4f1e8' }))).toEqual(['background is now #f4f1e8', `${WHERE}background is now #101418`])
  })

  it('under a look of the drawing with the words that the look shows its own', () => {
    expect(describeChanges(kiln(undefined, { palette: 'dark' }), kiln('#14202e', { palette: 'dark' }))).toEqual([`${WHERE}background is now #14202e${AS_DRAWN}`])
  })
})
