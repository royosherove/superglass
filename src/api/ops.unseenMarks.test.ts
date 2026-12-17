import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { cleanText } from '../model/line'
import { parseDocument, serializeDocument } from '../model/validate'
import { SAMPLES, loadSample } from '../samples'
import { applyOps } from './ops'

/** Four thousand letters of the tag block (U+E0041), made from the code point: none of them is seen. */
const TAGS = String.fromCodePoint(0xe0041).repeat(4_000)
const tagLetters = (text: string): number => [...text].filter((letter) => letter.codePointAt(0)! >= 0xe0000 && letter.codePointAt(0)! <= 0xe007f).length

const drawing = () => applyOps(createDocument('Plan'), [{ op: 'addShape', id: 'plan', label: 'Plan' }, { op: 'saveView', name: 'Front' }]).doc

/** The file of the drawing with the tag letters in the label of its shape and in the names of its layer and of its view. */
function fileWithTags(): Record<string, unknown> {
  const file = JSON.parse(serializeDocument(drawing()))
  file.nodes.plan.label = `Plan${TAGS}`
  file.layers[0].name = `${TAGS}Layer 1`
  file.views[0].name = `Fr${TAGS}ont`
  return file
}

describe('a file whose label, layer name and view name hold 4,000 letters of the tag block', () => {
  it('is read with none of them, each text as it reads without them', () => {
    const { doc } = parseDocument(fileWithTags())
    expect(tagLetters(JSON.stringify(doc))).toBe(0)
    expect([doc.nodes.plan.label, doc.layers[0].name, doc.views[0].name]).toEqual(['Plan', 'Layer 1', 'Front'])
  })

  it('names each of the three among its repairs in one line of 200 letters at the most, with no tag letter in it', () => {
    const { warnings, repairs } = parseDocument(fileWithTags())
    expect(repairs).toBe(3)
    expect(warnings).toHaveLength(3)
    for (const warning of warnings) {
      expect(warning).toContain('which were removed')
      expect(warning.length).toBeLessThanOrEqual(200)
      expect(tagLetters(warning)).toBe(0)
    }
  })

  it('is the same bytes when it is read and written a second time, with nothing left to repair', () => {
    const once = serializeDocument(parseDocument(fileWithTags()).doc)
    const again = parseDocument(JSON.parse(once))
    expect(again.repairs).toBe(0)
    expect(serializeDocument(again.doc)).toBe(once)
  })
})

describe('an operation that sets a text with letters of the tag block', () => {
  const short = TAGS.slice(0, 80)
  const texts = (ops: unknown[]): string => JSON.stringify(applyOps(drawing(), ops).doc)

  it('keeps none of them in the label of a shape, new or changed', () => {
    expect(tagLetters(texts([{ op: 'addShape', label: `Review${short}` }]))).toBe(0)
    expect(tagLetters(texts([{ op: 'updateShape', shape: 'plan', label: `Pl${short}an` }]))).toBe(0)
    expect(texts([{ op: 'updateShape', shape: 'plan', label: `Pl${short}an two` }])).toContain('"Plan two"')
  })

  it('keeps none of them in the name of a layer, of a view or of the drawing', () => {
    expect(tagLetters(texts([{ op: 'addLayer', name: `Data${short}` }]))).toBe(0)
    expect(tagLetters(texts([{ op: 'saveView', name: `Side${short}` }]))).toBe(0)
    expect(tagLetters(texts([{ op: 'rename', name: `Plan${short} B` }]))).toBe(0)
  })

  it('keeps none of them in the words of a decision, which is taken without them', () => {
    const taken = texts([{ op: 'setDecision', title: `Ship${short}it`, why: `Be${short}cause` }])
    expect(tagLetters(taken)).toBe(0)
    expect(taken).toContain('"Shipit"')
  })
})

describe('what ships', () => {
  const strings = (value: unknown, found: string[] = []): string[] => {
    if (typeof value === 'string') found.push(value)
    else if (value && typeof value === 'object') for (const one of Object.values(value)) strings(one, found)
    return found
  }
  const asCleaned = (texts: string[]): string[] => texts.filter((text) => cleanText(text, 'label').length !== text.replace(/\r\n?/g, '\n').length)

  it('holds no mark that a cleaned text loses, in any text of the examples', () => {
    expect(SAMPLES.length).toBeGreaterThan(40)
    for (const { id } of SAMPLES) expect(asCleaned(strings(JSON.parse(serializeDocument(loadSample(id)!)))), id).toEqual([])
  })

  it('holds no such mark in any file of a builtin pack', () => {
    const builtin = join(process.cwd(), 'builtin')
    const files = readdirSync(builtin, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.json'))
    expect(files.length).toBeGreaterThan(300)
    for (const name of files) expect(asCleaned(strings(JSON.parse(readFileSync(join(builtin, name), 'utf8')))), name).toEqual([])
  })
})
