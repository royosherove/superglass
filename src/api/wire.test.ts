import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The reader of what the server and its callers say to each other, over a made-up declaration: today's
 * technical word is `kit`, and the two before it are `quib` and, older, `zed`. Every spelling in these rows is
 * one that this declaration makes.
 */

const WAITING = ['healthName', 'header', 'pageMark']

/** The reader over the made-up declaration, in which these forms still wait. */
async function wireOf(notYet: string[] = WAITING): Promise<typeof import('./wire.mjs')> {
  const declared = await vi.importActual<typeof import('../name.mjs')>('../name.mjs')
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }) }))
  return import('./wire.mjs')
}

/** The exact question that finds a mark of this name. */
const question = (name: string): string => `meta[name="${name}"]`

/** A page that holds these marks: it answers each exact question, and keeps every question it was asked. */
function pageWith(...marks: string[]) {
  const asked: string[] = []
  const querySelector = (asks: string): object | null => {
    asked.push(asks)
    return marks.map(question).includes(asks) ? {} : null
  }
  return { asked, querySelector }
}

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('a header that the server or a caller sent', () => {
  it('reads who asks from the new header, and from the earlier one where the new is not sent', async () => {
    const { sentHeader } = await wireOf()
    expect(sentHeader({ 'x-kit-client': 'a script' }, 'client')).toBe('a script')
    expect(sentHeader({ 'x-quib-client': 'an older script' }, 'client')).toBe('an older script')
    expect(sentHeader({ 'x-zed-client': 'the oldest script' }, 'client')).toBe('the oldest script')
    expect(sentHeader({ 'x-other-client': 'nobody', client: 'nobody' }, 'client')).toBeUndefined()
  })

  it('takes the new header where both are sent, also where the new one says nothing', async () => {
    const { sentHeader } = await wireOf()
    expect(sentHeader({ 'x-kit-client': 'new', 'x-quib-client': 'earlier' }, 'client')).toBe('new')
    expect(sentHeader({ 'x-kit-client': '', 'x-quib-client': 'earlier' }, 'client')).toBe('')
    expect(sentHeader({ 'x-quib-client': 'earlier', 'x-zed-client': 'oldest' }, 'client')).toBe('earlier')
    const sentTwice = ['one', 'two']
    expect(sentHeader({ 'x-kit-client': sentTwice, 'x-quib-client': 'earlier' }, 'client')).toBe(sentTwice)
  })

  it('reads what an export said and its renderer under either name, the new one first', async () => {
    const { sentHeader } = await wireOf()
    const earlier = { 'x-quib-said': 'earlier%20words', 'x-quib-renderer': 'node' }
    expect([sentHeader(earlier, 'said'), sentHeader(earlier, 'renderer')]).toEqual(['earlier%20words', 'node'])
    const both = { ...earlier, 'x-kit-said': 'new%20words', 'x-kit-renderer': 'browser' }
    expect([sentHeader(both, 'said'), sentHeader(both, 'renderer')]).toEqual(['new%20words', 'browser'])
  })
})

describe('the name that a health answers', () => {
  it('takes today’s word and each earlier one as the health’s name, and no other: not in other capitals, not with a letter more, not what is no string', async () => {
    const { isHealthName } = await wireOf()
    expect(['kit', 'quib', 'zed'].map((name) => isHealthName(name))).toEqual([true, true, true])
    const others = ['Kit', 'QUIB', 'kits', 'akit', 'other', '', undefined, null, 7, ['kit'], { name: 'kit' }]
    expect(others.filter((name) => isHealthName(name))).toEqual([])
  })
})

describe('a mark in the page that the server hands out', () => {
  it('finds a page’s mark under today’s word and under each earlier one, by one exact question for each spelling', async () => {
    const { pageIsMarked } = await wireOf()
    const todays = pageWith('kit-server')
    expect([pageIsMarked(todays, 'server'), todays.asked]).toEqual([true, [question('kit-server')]])
    const earlier = pageWith('quib-packs')
    expect([pageIsMarked(earlier, 'packs'), earlier.asked]).toEqual([true, [question('kit-packs'), question('quib-packs')]])
    const oldest = pageWith('zed-extensions')
    expect([pageIsMarked(oldest, 'extensions'), oldest.asked]).toEqual([true, ['kit-extensions', 'quib-extensions', 'zed-extensions'].map(question)])
    const anothers = pageWith('kit-server', 'other-packs')
    expect([pageIsMarked(anothers, 'packs'), anothers.asked]).toEqual([false, ['kit-packs', 'quib-packs', 'zed-packs'].map(question)])
  })
})

describe('a form that waits, and one that has turned', () => {
  it.each([
    ['while its form waits', WAITING],
    ['once its form has turned', []],
  ])('reads every word’s spelling %s', async (_when, notYet) => {
    const { sentHeader, isHealthName, pageIsMarked } = await wireOf(notYet)
    expect(['x-kit-client', 'x-quib-client', 'x-zed-client'].map((header) => sentHeader({ [header]: 'a script' }, 'client'))).toEqual(['a script', 'a script', 'a script'])
    expect(['kit', 'quib', 'zed'].map((name) => isHealthName(name))).toEqual([true, true, true])
    expect(['kit-server', 'quib-server', 'zed-server'].map((mark) => pageIsMarked(pageWith(mark), 'server'))).toEqual([true, true, true])
  })
})

describe('what the server and a caller write', () => {
  it('says a thing in the header of every word, today’s first, each with the same value: who asks, and the three of an answer', async () => {
    const { headersSaying, headerNames } = await wireOf()
    expect(Object.entries(headersSaying({ client: 'cli' }))).toEqual([
      ['x-kit-client', 'cli'],
      ['x-quib-client', 'cli'],
      ['x-zed-client', 'cli'],
    ])
    const answer = headersSaying({ revision: '7', renderer: 'node', said: 'One%20picture' })
    expect(Object.entries(answer)).toEqual([
      ['x-kit-revision', '7'],
      ['x-quib-revision', '7'],
      ['x-zed-revision', '7'],
      ['x-kit-renderer', 'node'],
      ['x-quib-renderer', 'node'],
      ['x-zed-renderer', 'node'],
      ['x-kit-said', 'One%20picture'],
      ['x-quib-said', 'One%20picture'],
      ['x-zed-said', 'One%20picture'],
    ])
    expect(headersSaying({})).toEqual({})
    expect(headerNames('revision', 'renderer', 'said')).toEqual(Object.keys(answer))
    expect(headerNames()).toEqual([])
  })

  it('names a mark of the page under every word, today’s first', async () => {
    const { pageMarkNames } = await wireOf()
    expect((['server', 'extensions', 'packs'] as const).map((mark) => pageMarkNames(mark))).toEqual([
      ['kit-server', 'quib-server', 'zed-server'],
      ['kit-extensions', 'quib-extensions', 'zed-extensions'],
      ['kit-packs', 'quib-packs', 'zed-packs'],
    ])
  })

  it('writes the earlier word as the health’s name while its form waits, and today’s once it has turned', async () => {
    expect((await wireOf()).healthNameWritten()).toBe('quib')
    expect((await wireOf([])).healthNameWritten()).toBe('kit')
  })

  it('what a maker writes the reader reads, while a form waits and once it has turned', async () => {
    for (const notYet of [WAITING, []]) {
      const { headersSaying, sentHeader, healthNameWritten, isHealthName, pageMarkNames, pageIsMarked } = await wireOf(notYet)
      expect(sentHeader(headersSaying({ client: 'a script' }), 'client')).toBe('a script')
      expect(isHealthName(healthNameWritten())).toBe(true)
      expect(pageMarkNames('packs').map((name) => pageIsMarked(pageWith(name), 'packs'))).toEqual([true, true, true])
    }
  })
})
