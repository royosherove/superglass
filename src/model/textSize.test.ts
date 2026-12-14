import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { createDocument, createEdge, createNode } from './defaults'
import { CONNECTOR_TEXT_SIZE, connectorTextSize, TEXT_SIZE_BOUNDS } from './textSize'
import type { ArchDocument } from './types'
import { knownEdgeStyle, parseDocument, serializeDocument } from './validate'

const { least, most } = TEXT_SIZE_BOUNDS

describe('the size of the text on a connector', () => {
  it('is the connector’s own where it says one, else the one its drawing says for every connector, else the usual one', () => {
    expect(connectorTextSize({ style: { fontSize: 26 } }, { connectorFontSize: 20 })).toBe(26)
    expect(connectorTextSize({ style: {} }, { connectorFontSize: 20 })).toBe(20)
    expect(connectorTextSize(undefined, { connectorFontSize: 20 })).toBe(20)
    expect(connectorTextSize({ style: {} }, {})).toBe(CONNECTOR_TEXT_SIZE)
  })

  it('takes a size at either bound as it is said, of the connector and of the drawing', () => {
    for (const size of [least, most]) {
      expect(connectorTextSize({ style: { fontSize: size } }, {})).toBe(size)
      expect(connectorTextSize({ style: {} }, { connectorFontSize: size })).toBe(size)
    }
  })
})

/** A drawing of two shapes and one connector, "e". */
function drawing(): ArchDocument {
  const doc = createDocument('Two shapes')
  const layerId = doc.layers[0].id
  for (const [id, x] of [['a', 0], ['b', 300]] as const) doc.nodes[id] = createNode({ id, kind: 'box', x, z: 0, layerId })
  doc.edges.e = createEdge({ id: 'e', source: 'a', target: 'b', label: 'asks' })
  return doc
}

/** The drawing as a file, with these values where a file says the size of the connector's text and of the drawing's. */
function fileSaying(own: unknown, ofDrawing: unknown): { edges: { e: { style: Record<string, unknown> } }; settings: Record<string, unknown> } {
  const file = JSON.parse(serializeDocument(drawing()))
  file.edges.e.style.fontSize = own
  file.settings.connectorFontSize = ofDrawing
  return file
}

describe('a file that says a size for the text on connectors', () => {
  it.each([
    ['nought', 0, least, `raised to ${least}`],
    ['a million', 1_000_000, most, `limited to ${most}`],
    ['a number under nought', -5, least, `raised to ${least}`],
    ['a number as a text', '26', 26, 'read as a number'],
    ['a text that is no number', 'large', undefined, 'ignored'],
    ['null, which a file says for nothing', null, undefined, null],
    ['true', true, undefined, 'ignored'],
    ['an object', { size: 26 }, undefined, 'ignored'],
  ])('%s is read within the bounds or left out, of a connector and of the drawing alike, and the reading says so', (_, said, read, note) => {
    const { doc, warnings } = parseDocument(fileSaying(said, said))
    expect([doc.edges.e.style.fontSize, doc.settings.connectorFontSize]).toEqual([read, read])
    expect(['fontSize' in doc.edges.e.style, 'connectorFontSize' in doc.settings]).toEqual([read !== undefined, read !== undefined])
    for (const name of ['style.fontSize', 'connectorFontSize']) expect(warnings.filter((sentence) => sentence.includes(`${name}"`) && sentence.includes(note ?? ''))).toHaveLength(note === null ? 0 : 1)
  })

  it('a connector and a drawing that say no size have no such property, in memory and in the file', () => {
    const text = serializeDocument(drawing())
    const { doc, warnings } = parseDocument(JSON.parse(text))
    expect(['fontSize' in doc.edges.e.style, 'connectorFontSize' in doc.settings, warnings]).toEqual([false, false, []])
    expect(Object.keys(JSON.parse(text).edges.e.style)).toEqual(['color', 'width', 'dash', 'arrowStart', 'arrowEnd', 'opacity'])
    expect(Object.keys(JSON.parse(text).settings)).not.toContain('connectorFontSize')
  })

  it('writes the size of a connector last in its style and the size of the drawing before the data flow settings, and the file read again gives the same file', () => {
    const { doc, warnings } = parseDocument(fileSaying(26, 20))
    const text = serializeDocument(doc)
    expect(warnings).toEqual([])
    expect(Object.keys(JSON.parse(text).edges.e.style).at(-1)).toBe('fontSize')
    expect(Object.keys(JSON.parse(text).settings).slice(-2)).toEqual(['connectorFontSize', 'sim'])
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })

  it('a size that an earlier build kept as written without knowing it is read by the bounds, and is not named as kept', () => {
    const { doc, kept } = parseDocument(fileSaying(5000, 0.5))
    expect([doc.edges.e.style.fontSize, doc.settings.connectorFontSize, kept]).toEqual([most, least, []])
  })

  it('a look that one connector takes from another carries the size as it carries the width: after the look of a connector that says none, a connector says none', () => {
    const none = drawing().edges.e.style
    const own = { ...none, fontSize: 26 }
    expect('fontSize' in knownEdgeStyle(none, own)).toBe(false)
    expect(knownEdgeStyle(own, none).fontSize).toBe(26)
  })
})

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
/** Every source file under `src` that is no test, with its text. */
const SOURCES: ReadonlyArray<readonly [file: string, text: string]> = sourcesOf('src').map((file) => [file, readFileSync(resolve(ROOT, file), 'utf8')])
/** The 3D model draws the text of a connector at the usual size: the one file that still reads it from the stage's table. */
const THE_3D_MODEL = 'src/export/glb.ts'

describe('the sources and the size of the text on a connector', () => {
  it('no file but the 3D model’s reads the size from the stage’s table of a label: each asks the one function', () => {
    expect(SOURCES.filter(([, text]) => text.includes('EDGE_LABEL.fontSize')).map(([file]) => file)).toEqual([THE_3D_MODEL])
  })

  it('no table of a connector’s label types a size: the usual one stands once, beside the one function', () => {
    const tables = SOURCES.flatMap(([file, text]) => [...text.matchAll(/\bEDGE_LABEL = \{[^}]*\}/g)].map(([table]) => [file, table] as const))
    expect(tables.length).toBeGreaterThan(1)
    expect(tables.filter(([, table]) => /fontSize:\s*\d/.test(table)).map(([file]) => file)).toEqual([])
  })

  it('the reader of a file names the bounds of a text size nowhere but through their one place', () => {
    const reader = SOURCES.find(([file]) => file === 'src/model/validate.ts')?.[1] ?? ''
    expect(reader).toContain('number(TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most)')
    expect(reader).not.toMatch(/fontSize'?, number\(/i)
  })
})
