import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'

/** Names that every plain object answers to. */
const OWN_TO_EVERY_OBJECT = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']

const picture = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80" fill="#336699"/>${inside}</svg>`

/** A drawing of two shapes as a file, the first wearing this picture as the file says it. */
function fileWearing(artSvg: string): unknown {
  const { doc } = applyOps(createDocument('Two'), [{ op: 'addShape', id: 'a', label: 'A', artSvg: picture('') }, { op: 'addShape', id: 'b', label: 'B' }])
  const file = JSON.parse(serializeDocument(doc)) as unknown
  let laid = 0
  const lay = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return
    for (const [key, inner] of Object.entries(value)) {
      if (key === 'artSvg' && typeof inner === 'string') {
        ;(value as Record<string, unknown>)[key] = artSvg
        laid += 1
      } else lay(inner)
    }
  }
  lay(file)
  expect(laid).toBe(1)
  return file
}

describe('a picture with a tag that is a name of every object', () => {
  it.each(OWN_TO_EVERY_OBJECT)('<%s>: the drawing is read with both shapes', (name) => {
    const { doc } = parseDocument(fileWearing(picture(`<${name} d="M0 0L5 5"/>`)))
    expect(Object.values(doc.nodes).map((node) => node.label).sort()).toEqual(['A', 'B'])
  })

  it('the drawing says the unknown tag once, as it says any other', () => {
    const { doc, warnings } = parseDocument(fileWearing(picture('<CONSTRUCTOR d="M0 0L5 5"/>')))
    expect(warnings).toEqual(['Shape "a": "artSvg" was rewritten as plain artwork: <constructor> is not part of the artwork format and was ignored.'])
    expect(Object.values(doc.nodes).find((node) => node.label === 'A')?.artSvg).not.toContain('constructor')
  })

  it.each(OWN_TO_EVERY_OBJECT)('<%s>: an operation that adds the shape answers', (name) => {
    const { doc } = applyOps(createDocument('One'), [{ op: 'addShape', id: 'a', label: 'A', artSvg: picture(`<${name} d="M0 0L5 5"/>`) }])
    expect(Object.values(doc.nodes).map((node) => node.label)).toEqual(['A'])
  })

  it('the operation says the unknown tag as a warning', () => {
    const { warnings } = applyOps(createDocument('One'), [{ op: 'addShape', id: 'a', label: 'A', artSvg: picture('<constructor/>') }])
    expect(warnings).toEqual(['ops[0] (addShape): "artSvg": <constructor> is not part of the artwork format and was ignored.'])
  })
})
