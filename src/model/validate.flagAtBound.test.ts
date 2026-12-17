import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { hasTagMark, regionFlag } from './testing/tagBlock'
import { LIMITS, parseDocument, serializeDocument } from './validate'

describe('a text of a file that is cut to its bound inside a flag of a region', () => {
  const flag = regionFlag('gbeng')

  /** A drawing of one shape, written as a file, with that label on the shape and that name on its layer. */
  function fileWith(label: string, name: string): string {
    const doc = createDocument()
    doc.layers[0].name = name
    doc.nodes.a = { ...createNode({ layerId: doc.layers[0].id, id: 'a' }), label }
    return serializeDocument(doc)
  }

  it('leaves the flag out whole from a label and from a name: no tag letter stands at the end', () => {
    for (let kept = 1; kept < flag.length; kept += 1) {
      const label = 'a'.repeat(LIMITS.label - kept)
      const name = 'n'.repeat(LIMITS.name - kept)
      const { doc } = parseDocument(fileWith(`${label}${flag}`, `${name}${flag}`))
      expect(doc.nodes.a.label, String(kept)).toBe(label)
      expect(doc.layers[0].name, String(kept)).toBe(name)
      expect(hasTagMark(serializeDocument(doc)), String(kept)).toBe(false)
    }
  })

  it('keeps a flag that ends at the bound', () => {
    const label = `${'a'.repeat(LIMITS.label - flag.length)}${flag}`
    expect(parseDocument(fileWith(label, 'Layer')).doc.nodes.a.label).toBe(label)
  })
})
