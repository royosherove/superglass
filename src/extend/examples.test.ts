import { describe, expect, it } from 'vitest'
import { TECH } from '../name.mjs'
import { registerBuiltInKinds } from './builtInKinds'
import { exampleFile, examplesIn } from './examples'
import { EXTENSION_SUFFIX, parseExtension, tooLongToRead } from './format'
import { kinds, workOf } from './kinds'
import { note } from './testKind'

describe('the examples a kind ships', () => {
  it('are offered under the name each file says, in the order of the files\' names, and read only when asked for', async () => {
    const read: string[] = []
    const file = (path: string, extension: unknown) => [path, async () => (read.push(path), extension)] as const
    const files = Object.fromEntries([file('./b-second.superglass-ext.json', { name: ' Second ' }), file('./a-first.superglass-ext.json', { name: 'First' })])
    expect(read).toEqual([])
    expect(await examplesIn(files)).toEqual([
      { name: 'First', extension: { name: 'First' } },
      { name: 'Second', extension: { name: ' Second ' } },
    ])
    expect(read).toEqual(['./a-first.superglass-ext.json', './b-second.superglass-ext.json'])
  })

  it('fall back on the file\'s own name where the file says none', async () => {
    const files = { './folder/plain.superglass-ext.json': async () => ({ name: 7 }), './bare.superglass-ext.json': async () => 'no object' }
    expect((await examplesIn(files)).map((one) => one.name)).toEqual(['bare', 'plain'])
  })

  it('names an example after its file under every ending of an extension’s file, where the file says no name', async () => {
    const files = Object.fromEntries(TECH.extension.read.map((end, at) => [`./folder/plain-${at}${end}`, async () => ({})]))
    expect((await examplesIn(files)).map((one) => one.name)).toEqual(TECH.extension.read.map((_end, at) => `plain-${at}`))
  })
})

/** Every example that the registered kinds ship, with the work of its kind at hand as the door needs it. */
async function shipped(): Promise<{ kind: string; name: string; extension: unknown }[]> {
  registerBuiltInKinds()
  const all: { kind: string; name: string; extension: unknown }[] = []
  for (const kind of kinds()) {
    await workOf(kind.id)
    for (const example of (await kind.examples?.()) ?? []) all.push({ kind: kind.id, ...example })
  }
  return all
}

const tideTable = () => note('x-tide-table', 'Tide table', 'low at six')
/** A text of so many characters that the door does not read it. */
const pastTheDoor = (): string => {
  let length = 1024
  while (tooLongToRead(length) === null) length *= 2
  return 'a'.repeat(length)
}

describe('an example as a file of its own', () => {
  it('is there for every example that the kinds ship, one at the least for each kind', async () => {
    const all = await shipped()
    for (const kind of kinds()) expect(all.filter((example) => example.kind === kind.id).length, kind.id).toBeGreaterThan(0)
    expect(all.filter((example) => exampleFile(example) === null).map((example) => example.name)).toEqual([])
  })

  it('names the file by the id of the example and the ending of an extension', async () => {
    for (const example of await shipped()) expect(exampleFile(example)?.fileName, example.name).toBe(`${(example.extension as { id: string }).id}${EXTENSION_SUFFIX}`)
  })

  it('writes the text with two spaces and one last line break, and read back it says what the example says', async () => {
    for (const example of await shipped()) {
      const text = exampleFile(example)!.text
      expect(text.endsWith('}\n'), example.name).toBe(true)
      expect(text.split('\n')[1], example.name).toMatch(/^ {2}"/)
      expect(JSON.parse(text), example.name).toEqual(example.extension)
    }
  })

  it('writes a text that the door takes with no fault and that is under the bound of the door', async () => {
    for (const example of await shipped()) {
      const text = exampleFile(example)!.text
      expect(parseExtension(text), example.name).toMatchObject({ ok: true })
      expect(tooLongToRead(text.length), example.name).toBeNull()
    }
  })

  it('writes what an extension says of itself, in the order of the example: no stamp of a keeper and no other key', () => {
    const stamped = { ...tideTable(), by: 'person', made: '2031-02-03T04:05:06Z', changed: '2031-02-03T04:05:06Z', accepted: true, on: true, remembered: { papers: 2 }, harbour: 'north' }
    expect(Object.keys(JSON.parse(exampleFile({ extension: stamped })!.text))).toEqual(Object.keys(tideTable()))
  })

  const slashAndDots = `x-a${String.fromCharCode(47)}${String.fromCharCode(46, 46)}${String.fromCharCode(47)}b`
  it.each([
    ['__proto__', '__proto__'],
    ['constructor', 'constructor'],
    ['an id with a slash and two dots', slashAndDots],
    ['an id of 81 letters', `x-${'a'.repeat(79)}`],
    ['an id with a line break', `x-tide${String.fromCharCode(10)}table`],
    ['a number', 7],
    ['no id at all', undefined],
  ])('answers nothing for an id that is no id of an extension: %s', (_said, id) => {
    expect(exampleFile({ extension: { ...tideTable(), id } })).toBeNull()
  })

  it.each([
    ['a text', () => 'low at six'],
    ['a list', () => [tideTable()]],
    ['null', () => null],
    [
      'a ring that holds itself',
      () => {
        const ring: Record<string, unknown> = tideTable()
        ring.content = ring
        return ring
      },
    ],
    [
      'a getter that throws',
      () =>
        Object.defineProperty(tideTable(), 'about', {
          enumerable: true,
          get: () => {
            throw new Error('not to be read')
          },
        }),
    ],
  ])('answers nothing for what is no plain data of one object: %s', (_said, make) => {
    expect(exampleFile({ extension: make() })).toBeNull()
  })

  it('answers nothing for a text longer than the door reads', () => {
    expect(exampleFile({ extension: note('x-tide-table', 'Tide table', pastTheDoor()) })).toBeNull()
  })

  it.each([
    [
      'a getter that counts',
      () => {
        let asked = 0
        return Object.defineProperty(tideTable(), 'id', { enumerable: true, get: () => (++asked === 1 ? 'x-first-asked' : 'x-asked-again') })
      },
    ],
    ['a way of its own to be written', () => ({ ...tideTable(), id: 'x-as-handed', toJSON: () => ({ ...tideTable(), id: 'x-as-written' }) })],
  ])('reads the id once: the name of the file and the id in its text are one, for %s', (_said, make) => {
    const file = exampleFile({ extension: make() })!
    expect(file.fileName).toBe(`${(JSON.parse(file.text) as { id: string }).id}${EXTENSION_SUFFIX}`)
  })
})
