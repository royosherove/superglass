import { describe, expect, it } from 'vitest'
import { ICON_MODES } from '../model/choices'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'

const SHAPE = 'n_a'

/** The fixture with the way one shape's icon is drawn written as `value`; left out for undefined. */
function withMode(value: unknown): ReturnType<typeof full> {
  const doc = full()
  if (value === undefined) delete at(doc, 'nodes', SHAPE, 'style').iconMode
  else at(doc, 'nodes', SHAPE, 'style').iconMode = value
  return doc
}
const read = (value: unknown) => {
  const { doc, warnings } = parseDocument(withMode(value))
  return { iconMode: doc.nodes[SHAPE].style.iconMode, said: warnings.filter((warning) => warning.includes('iconMode"')) }
}
const written = (value: unknown) => at(JSON.parse(serializeDocument(parseDocument(withMode(value)).doc)), 'nodes', SHAPE, 'style')

describe('the way a shape\'s icon is drawn, in a file', () => {
  it.each(ICON_MODES)('"%s" is kept as it is written, and written again as it is kept', (mode) => {
    expect(read(mode)).toEqual({ iconMode: mode, said: [] })
    expect(written(mode).iconMode).toBe(mode)
  })

  it('nothing written stays nothing: the shape keeps no way, nothing is said, and the file gets no key', () => {
    expect(read(undefined)).toEqual({ iconMode: undefined, said: [] })
    expect('iconMode' in parseDocument(withMode(undefined)).doc.nodes[SHAPE].style).toBe(false)
    expect('iconMode' in written(undefined)).toBe(false)
  })

  it('a way that is not one of the two is dropped, and said', () => {
    const { iconMode, said } = read('neon')
    expect(iconMode).toBeUndefined()
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"style.iconMode" was "neon", which is not allowed; ignored.')
    expect(read(7).iconMode).toBeUndefined()
    expect('iconMode' in written('neon')).toBe(false)
  })

  it('the judge of a kept document refuses a way that is not one of the two', () => {
    const kept = parseDocument(withMode('mono')).doc
    expect(problems(kept)).toEqual([])
    const shape = kept.nodes[SHAPE]
    for (const wrong of ['neon', '', null]) {
      const other = { ...kept, nodes: { ...kept.nodes, [SHAPE]: { ...shape, style: { ...shape.style, iconMode: wrong as 'mono' } } } }
      expect(problems(other).length, String(wrong)).toBeGreaterThan(0)
    }
  })
})
