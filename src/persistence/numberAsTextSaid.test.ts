import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { parseDocument, serializeDocument } from '../model/validate'

/**
 * A number that a file writes as a text is read as that number, and the sentence of the reader says the text as
 * it was written: also where the number lies outside the bounds of its word and is held to them.
 */

/** What the reader says and keeps of a zone whose style says `written` under `word`. */
function read(word: string, written: unknown): { said: string[]; kept: unknown } {
  const doc = createDocument('Farm')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.paddock = createNode({ id: 'paddock', layerId: 'base', x: 0, z: 0, label: 'Paddock', kind: 'zone' })
  const file = JSON.parse(serializeDocument(doc)) as { nodes: Record<string, { style: Record<string, unknown> }> }
  file.nodes.paddock.style[word] = written
  const opened = parseDocument(JSON.stringify(file))
  return { said: opened.warnings, kept: { ...opened.doc.nodes.paddock.style }[word] }
}

describe.each(['fillOpacity', 'strokeOpacity', 'labelOpacity', 'opacity'])('a number written as a text under %s', (word) => {
  it.each([
    ['0x10', 1, 'limited to 1'],
    ['40', 1, 'limited to 1'],
    ['-3', 0, 'raised to 0'],
  ])('%j outside the bounds is held to %s, and the sentence says the text as it was written', (written, held, how) => {
    expect(read(word, written)).toEqual({ said: [`Shape "paddock": "style.${word}" was the text "${written}", ${how}.`], kept: held })
  })

  it('the sentence for a text in sixteens does not say the number that the text reads as', () => {
    expect(read(word, '0x10').said.join(' ')).not.toContain('16')
  })

  it('a text inside the bounds is said as before, and so is a number outside them', () => {
    expect(read(word, '0.4')).toEqual({ said: [`Shape "paddock": "style.${word}" was the text "0.4", read as a number.`], kept: 0.4 })
    expect(read(word, 7)).toEqual({ said: [`Shape "paddock": "style.${word}" was 7, limited to 1.`], kept: 1 })
    expect(read(word, -7)).toEqual({ said: [`Shape "paddock": "style.${word}" was -7, raised to 0.`], kept: 0 })
  })
})
