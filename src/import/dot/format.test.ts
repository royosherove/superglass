import { describe, expect, it } from 'vitest'
import type { ImportFormat } from '../format'
import { dot } from './format'
import { sample } from './testing/sample'

describe("DOT's row of the list of formats", () => {
  it('says what a DOT file is', () => {
    const row: ImportFormat = dot
    expect(row).toMatchObject({
      word: 'dot',
      name: 'DOT',
      article: 'a',
      thing: 'graph',
      counted: 'shapes and zones together',
      endings: ['.gv', '.dot'],
      nameTells: true,
      type: 'text/plain',
      fileBytes: 8 * 1024 * 1024,
      part: ['graph', 'graphs'],
      plainText: true,
      fences: ['dot', 'graphviz'],
    })
    expect(row.zip).toBeUndefined()
  })

  it('claims the type that names Graphviz while a file is held, and no other', () => {
    expect(dot.heldAs('text/vnd.graphviz')).toBe(true)
    expect(['text/plain', '', 'application/msword', 'text/vnd.graphviz2'].map((type) => dot.heldAs(type))).toEqual([false, false, false, false])
  })

  it('tells a DOT file by its head, and says no to a flowchart of another tool that begins with the same word', () => {
    expect(dot.head('// deps\nstrict digraph deps {\n a -> b\n}')).toBe(true)
    expect(dot.head('graph TD {')).toBe(true)
    expect(dot.head('graph TD\n  A --> B\n')).toBe(false)
    expect(dot.head('graph TD;\n  A --> B\n')).toBe(false)
  })

  it('tells its own sample, and its reader opens it with the counts that the sample says', async () => {
    expect(dot.head(new TextDecoder().decode(sample.bytes.slice(0, 1024)))).toBe(true)
    expect(dot.endings.some((ending) => sample.name.endsWith(ending))).toBe(true)
    const { importer } = await dot.load()
    const read = await importer.read(sample.bytes, sample.name)
    expect('doc' in read && read.counts).toEqual({ parts: 1, shapes: sample.shapes, connectors: sample.connectors })
    expect('doc' in read && Object.values(read.doc.nodes).some((node) => node.label === sample.word)).toBe(true)
  })
})
