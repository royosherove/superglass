import { describe, expect, it } from 'vitest'
import { tell } from '../../drop/tell'
import type { Lists } from '../../drop/tell'
import { drawio } from '../drawio/format'
import { excalidraw } from './format'
import { importer } from './index'
import { box, bytesOf, scene } from './testing/file'

/** What the one teller says of a file once Excalidraw's row stands in the list, and of the same file while it does not. */

const WITH: Lists = { formats: [drawio, excalidraw], neverRead: [] }
const WITHOUT: Lists = { formats: [drawio], neverRead: [] }
/** As many first bytes as the teller is handed. */
const HEAD = 1024

const told = (written: string | Uint8Array, name: string, lists = WITH): string => {
  const bytes = typeof written === 'string' ? bytesOf(written) : written
  return tell(bytes.subarray(0, HEAD), bytes.length, name, lists)
}

/** A drawing whose type is written behind its elements, past the first bytes. */
const TYPE_LAST = JSON.stringify({ elements: Array.from({ length: 12 }, (_, at) => box(`b${at}`, at * 200, 0)), type: 'excalidraw' })
/** A library as older files write one: no type. */
const OLD_LIBRARY = JSON.stringify({ version: 1, library: [[box('a', 0, 0)]] })
const DIAGRAM = '{"format":"superglass","version":7,"nodes":{}}'
const GLTF = '{"asset":{"version":"2.0","generator":"x"},"scenes":[]}'

describe('the teller with the row of Excalidraw', () => {
  it('tells a drawing, what is copied from one and a library by the type in the first bytes, whatever the file is named', () => {
    const files = [scene([box('a', 0, 0)]), scene([], { type: 'excalidraw/clipboard' }), scene([], { type: 'excalidrawlib', libraryItems: [] })]
    expect(files.flatMap((file) => ['plan.excalidraw', 'notes.txt', 'plan.json', ''].map((name) => told(file, name)))).toEqual(Array.from({ length: 12 }, () => 'excalidraw'))
  })

  it('tells a drawing whose type lies past the first bytes by the ending of its name, in any letter case, and by no other name', () => {
    expect(TYPE_LAST.indexOf('"type":"excalidraw"')).toBeGreaterThan(HEAD)
    expect([told(TYPE_LAST, 'plan.excalidraw'), told(TYPE_LAST, 'PLAN.EXCALIDRAW')]).toEqual(['excalidraw', 'excalidraw'])
    expect(['plan.json', 'plan.excalidraw.txt', 'excalidraw'].map((name) => told(TYPE_LAST, name))).toEqual(['plan.json', 'plan.excalidraw.txt', 'excalidraw'].map((name) => told(TYPE_LAST, name, WITHOUT)))
  })

  it('tells a library with no type by the ending of its name, so that its reader says what it is', async () => {
    expect([told(OLD_LIBRARY, 'kit.excalidrawlib'), told(OLD_LIBRARY, 'kit.json') === 'excalidraw']).toEqual(['excalidraw', false])
    expect(await importer.read(bytesOf(OLD_LIBRARY), 'kit.excalidrawlib')).toEqual({ refused: { kind: 'own', key: 'library' } })
  })

  it.each(['plan.excalidraw', 'kit.excalidrawlib'])('still tells a Superglass diagram and a glTF named %s what they are', (name) => {
    expect([told(DIAGRAM, name), told(GLTF, name)]).toEqual(['diagram', 'gltf'])
  })

  it.each(['plan.excalidraw', 'kit.excalidrawlib'])('tells bytes that are no text and are named %s what it told them before', (name) => {
    const bytes = new Uint8Array([0x7b, 0x00, 0x01, 0x02, 0xff, 0x00])
    expect([told(bytes, name), told(bytes, name) === 'excalidraw']).toEqual([told(bytes, name, WITHOUT), false])
  })

  it('tells a file with no byte empty, also under the ending', () => {
    expect(told('', 'plan.excalidraw')).toBe('empty')
  })
})
