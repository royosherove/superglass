import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkShapePicture, readIconSet } from './check'
import { parseArtwork } from './parse'

/** Names that every plain object answers to, though no table of the reader lists them. */
const OWN_TO_EVERY_OBJECT = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']

const BODY = '<rect x="10" y="10" width="80" height="80" fill="#336699" data-role="body"/>'
const picture = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${BODY}${inside}</svg>`

/** The name as a tag, in the cases a file may write it in, with a path's geometry and itself as an attribute. */
const asTags = (name: string): string[] => [name, name.toUpperCase()].map((tag) => `<${tag} d="M0 0L5 5" ${name}="1"/>`)

afterEach(() => vi.restoreAllMocks())

describe('a tag that is a name of every object', () => {
  it.each(OWN_TO_EVERY_OBJECT)('<%s> is no kind of geometry: the picture is read without it', (name) => {
    for (const tag of asTags(name)) {
      const { artwork, problems } = parseArtwork(picture(tag))
      expect(artwork?.elements.map((element) => element.tag)).toEqual(['rect'])
      for (const problem of problems) expect(problem.length).toBeLessThanOrEqual(80)
    }
  })

  it('gets the sentence of an unknown tag, lowered and cut', () => {
    expect(parseArtwork(picture('<Constructor d="M0 0L5 5"/>')).problems).toEqual(['<constructor> is not part of the artwork format and was ignored.'])
    const long = `constructor${'-x'.repeat(40)}`
    expect(parseArtwork(picture(`<${long}/>`)).problems).toEqual([`<${long.slice(0, 30)}> is not part of the artwork format and was ignored.`])
  })

  it.each(OWN_TO_EVERY_OBJECT)('<%s> in a picture of a shape theme is said as a fault, not thrown', (name) => {
    for (const tag of asTags(name)) {
      expect(() => checkShapePicture('agent', picture(tag))).not.toThrow()
      const read = readIconSet({ pictures: { agent: picture(tag) } })
      for (const problem of read.problems) expect(problem).not.toMatch(/iterable|TypeError|undefined/)
    }
  })

  it('refuses a shape theme whose picture has such a tag, with the sentence of an unknown tag', () => {
    expect(readIconSet({ pictures: { agent: picture('<constructor/>') } })).toMatchObject({ content: null, problems: [expect.stringContaining('<constructor> is not part of the artwork format')] })
  })

  it('asks the table of geometry once for each element, however many there are', () => {
    const asked = vi.spyOn(Object, 'hasOwn')
    for (const count of [1, 10, 40]) {
      asked.mockClear()
      parseArtwork(picture('<circle cx="5" cy="5" r="1" fill="#000000"/>'.repeat(count)))
      // The body and each circle.
      expect(asked.mock.calls.filter(([, key]) => key === 'circle' || key === 'rect')).toHaveLength(count + 1)
    }
  })
})
