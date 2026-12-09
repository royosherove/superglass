import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { readDecisionFields } from '../model/decisionsRead'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { cleanText, parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'

/**
 * A drawing's text holds no control after DEL (U+0080 to U+009F): a terminal obeys some of them as it obeys an
 * escape. The reader of a file takes them out, and an operation takes them out as it reads its fields. The one
 * of them that ends a line (U+0085) is a line's end: a blank in a name, a line break in a label.
 */

/** A terminal's escape of one unit, the control that ends a line, and the last control of the range. */
const MARKED = 'Pay\u009b2J\u0085ments\u009f'
const AS_A_NAME = 'Pay2J ments'
const AS_A_LABEL = 'Pay2J\nments'

/** DEL and the controls after it. */
// oxlint-disable-next-line no-control-regex -- checking that no control character is kept
const CONTROL_AFTER_DEL = /[\u007f-\u009f]/

/** Two shapes, a connector and a story of one step, with every text plain. */
const drawing = (): ArchDocument =>
  applyOps(createDocument('Plain'), [
    { op: 'addShape', id: 'a', label: 'A' },
    { op: 'addShape', id: 'b', label: 'B' },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
    { op: 'setScenario', scenario: 'A day', steps: [{ hop: 'ab', say: 'one' }] },
  ]).doc

describe('a control after DEL in the text of a drawing', () => {
  it('is taken out by the cleaner of a text, and the one that ends a line is a line\'s end', () => {
    expect(cleanText(MARKED, 'name')).toBe(AS_A_NAME)
    expect(cleanText(MARKED, 'line')).toBe(AS_A_NAME)
    expect(cleanText(MARKED, 'label')).toBe(AS_A_LABEL)
    expect(cleanText(Array.from({ length: 33 }, (_, at) => String.fromCharCode(0x7f + at)).join(''), 'label')).toBe('\n')
  })

  it('leaves what a person writes with to the byte: an accent, a blank that does not break, an emoji of several parts, a Persian word with its joiner', () => {
    for (const written of ['café au lait', '\u{1f469}‍\u{1f4bb} API', 'می‌خواهم']) {
      expect(cleanText(written, 'name')).toBe(written)
      expect(cleanText(written, 'label')).toBe(written)
    }
  })

  it('is taken out of a label, a layer\'s name and a step\'s words as a file is read, and the reading says so', () => {
    const file = JSON.parse(serializeDocument(drawing()))
    file.nodes.a.label = MARKED
    file.layers[0].name = MARKED
    file.factory.scenarios[0].steps[0].say = MARKED
    const { doc, warnings } = parseDocument(JSON.stringify(file))
    expect([doc.nodes.a.label, doc.layers[0].name, doc.factory?.scenarios[0].steps[0].say]).toEqual([AS_A_LABEL, AS_A_NAME, AS_A_LABEL])
    expect(warnings.filter((warning) => warning.includes('contained control characters, which were removed'))).toHaveLength(3)
  })

  it('is taken out of a decision\'s title', () => {
    expect(readDecisionFields({ title: MARKED }).fields?.title).toBe(AS_A_NAME)
  })

  it('is taken out by an operation as it reads a name, a label and a step\'s words: the file read again repairs nothing', () => {
    const { doc } = applyOps(drawing(), [
      { op: 'rename', name: MARKED },
      { op: 'addLayer', id: 'top', name: MARKED },
      { op: 'updateLayer', layer: 'Layer 1', name: `${MARKED} below` },
      { op: 'addShape', id: 'c', label: MARKED },
      { op: 'updateShape', shape: 'b', label: MARKED },
      { op: 'connect', id: 'bc', from: 'b', to: 'c', label: MARKED },
      { op: 'updateConnector', connector: 'ab', label: MARKED },
      { op: 'setScenario', scenario: 'A day', name: MARKED, about: MARKED, steps: [{ hop: 'ab', say: MARKED, title: MARKED, notes: MARKED }], whatIfs: [{ name: MARKED, about: MARKED, changes: [{ shape: 'b', set: { workers: 2 } }] }] },
      { op: 'wrapShapes', shapes: ['a', 'b'], label: MARKED },
    ])
    expect(JSON.stringify(doc)).not.toMatch(CONTROL_AFTER_DEL)
    expect([doc.name, doc.nodes.c.label, doc.layers.find((layer) => layer.id === 'top')?.name]).toEqual([AS_A_NAME, AS_A_LABEL, AS_A_NAME])
    const step = doc.factory?.scenarios[0].steps[0]
    expect([step?.say, step?.title, step?.notes]).toEqual([AS_A_LABEL, AS_A_NAME, AS_A_LABEL])
    expect(parseDocument(serializeDocument(doc)).warnings).toEqual([])
  })

  it('is taken out of the name that makes a new scenario and a new movie, and of a fact\'s value: the answer says none of them', () => {
    const { doc, results } = applyOps(drawing(), [
      { op: 'setScenario', scenario: MARKED, steps: [{ hop: 'ab', say: 'one' }] },
      { op: 'setMovie', movie: MARKED, run: 'A day', make: 'auto' },
      { op: 'updateShape', shape: 'a', factory: { facts: { model: MARKED } } },
    ])
    expect([doc.factory?.scenarios.at(-1)?.name, doc.factory?.movies?.[0].name, doc.nodes.a.factory?.facts?.model]).toEqual([AS_A_NAME, AS_A_NAME, AS_A_LABEL])
    expect(JSON.stringify(results)).not.toMatch(CONTROL_AFTER_DEL)
    expect(parseDocument(serializeDocument(doc)).warnings).toEqual([])
  })

  it('stands in none of the app\'s own examples: they are read as before', () => {
    for (const { id } of SAMPLES) expect(JSON.stringify(loadSample(id)), id).not.toMatch(CONTROL_AFTER_DEL)
    const examples = new URL('../../skills/superglass/examples/', import.meta.url)
    for (const name of readdirSync(examples)) expect(readFileSync(new URL(name, examples), 'utf8'), name).not.toMatch(CONTROL_AFTER_DEL)
  })
})
