import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../../name.mjs'
import { askIconSet, askIcons, askPacks, askShapes, ICONS_A_REQUEST, PACKS_ADDRESS, SHAPES_A_REQUEST } from './client'
import { withoutLoneHalves } from '../../model/line'
import { ownSentenceShown } from '../../ui/myShapes/packs'
import { EXTENSION_LIMITS } from '../format'
import { NO_MANIFEST, PACK_LIMITS, PACK_ROWS_MOST, readManifest } from './manifest'

/** A page the server marked: all the tab's side asks of a document. */
function markThePage(): void {
  vi.stubGlobal('document', { querySelector: (query: string) => (query === 'meta[name="superglass-packs"]' ? {} : null) })
}

/** The server stood in: every address asked is kept, and each gets `answer`. */
function serverAnswers(answer: unknown, ok = true): string[] {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (address: string) => {
    asked.push(address)
    return { ok, json: async () => answer }
  })
  return asked
}

/** A server that never answers: a request ends only where its own signal ends it. The signal of each request is kept. */
function serverNeverAnswers(): (AbortSignal | undefined)[] {
  const signals: (AbortSignal | undefined)[] = []
  vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
    signals.push(init.signal ?? undefined)
    return new Promise((_, refuse) => init.signal?.addEventListener('abort', () => refuse(init.signal?.reason)))
  })
  return signals
}

const HELLO = { id: 'hello', name: 'Hello pack', about: 'Three icons.', release: '1.0.0', from: null, mark: 'm1', icons: ['router', 'queue'], shapes: [], left: [], faults: [] }

/** Numbers from 0 to 1 that are the same row of numbers for the same seed. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** What a stranger may write a sentence with: letters and blanks, line breaks, controls, marks of direction, signs that draw nothing, quotation marks, letters written from the right, a picture, half of a pair, a tag letter, markup. */
const WRITTEN_WITH = [...'abc xyz .,<&'].map((letter) => letter.codePointAt(0)!).concat([0x09, 0x0a, 0x0d, 0x00, 0x1b, 0x85, 0x200b, 0x200c, 0x200d, 0x200f, 0x202e, 0x2028, 0x2068, 0x2069, 0x3164, 0x2800, 0xfff9, 0xfe0f, 0x201c, 0x201d, 0x05e9, 0x0628, 0x1f600, 0xd83d, 0xe0041])

/** A text of 1 to `most` such signs. */
const written = (random: () => number, most: number): string => Array.from({ length: 1 + Math.floor(random() * most) }, () => String.fromCodePoint(WRITTEN_WITH[Math.floor(random() * WRITTEN_WITH.length)])).join('')

/** What the tab keeps of each sentence that a server sends, asked as many rows at a time as a list has at the most. */
async function keptOf(sent: readonly string[]): Promise<(string | undefined)[]> {
  markThePage()
  const kept: (string | undefined)[] = []
  for (let from = 0; from < sent.length; from += PACK_ROWS_MOST) {
    serverAnswers({ folder: '/w/packs', packs: sent.slice(from, from + PACK_ROWS_MOST).map((about, at) => ({ ...HELLO, id: `pack-${from + at}`, about })) })
    kept.push(...((await askPacks())?.packs.map((pack) => pack.about) ?? []))
  }
  return kept
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the list of packs', () => {
  it('is not asked for on a page without the mark', async () => {
    const asked = serverAnswers({ folder: '/w/packs', packs: [HELLO] })
    expect(await askPacks()).toBeNull()
    expect(asked).toEqual([])
  })

  it('is null once its request has waited 15 seconds, as a list that failed is', async () => {
    markThePage()
    serverNeverAnswers()
    // The wait is stood in by a signal that the row ends itself: no clock is waited for.
    const waited = new AbortController()
    const waits = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(waited.signal)
    const list = askPacks()
    expect(waits.mock.calls).toEqual([[15_000]])
    waited.abort()
    expect(await list).toBeNull()
  })

  it('is asked once on a page with the mark, and holds of each pack what the list shows', async () => {
    markThePage()
    const asked = serverAnswers({ folder: '/w/packs', packs: [HELLO], left: ['2 pictures lie loose in "packs".'] })
    expect(await askPacks()).toEqual({ folder: '/w/packs', packs: [{ id: 'hello', name: 'Hello pack', about: 'Three icons.', byHand: true, icons: ['router', 'queue'], shapes: [], mark: 'm1', left: [], faults: [] }], left: ['2 pictures lie loose in "packs".'], unread: null })
    expect(asked).toEqual([PACKS_ADDRESS])
  })

  it('hands on unread what the server said of where a pack came from where it is an object, and leaves the word out for anything else', async () => {
    markThePage()
    const said = { host: 'github.com', owner: 'harborworks', repo: 'crane-shapes', folder: 'kits/quay', asked: null, commit: 'c0de9a71'.repeat(5), at: '2026-11-03T09:30:00.000Z' }
    const notParts = { host: 7, more: ['words'] }
    const from = (value: unknown) => ({ ...HELLO, from: value })
    const asked = serverAnswers({ folder: '/w/packs', packs: [from(said), from(notParts), from(null), from('github.com/harborworks/crane-shapes'), from([said]), from(7)] })
    const packs = (await askPacks())?.packs ?? []
    expect(packs.map((pack) => ('fromSaid' in pack ? pack.fromSaid : 'left out'))).toEqual([said, notParts, 'left out', 'left out', 'left out', 'left out'])
    expect(packs[0].fromSaid).toBe(said)
    // Every such pack is listed with everything else as a pack with no note is, and the list was asked once.
    const theRest = (pack: object) => Object.fromEntries(Object.entries(pack).filter(([key]) => key !== 'byHand' && key !== 'fromSaid'))
    expect(packs.map(theRest)).toEqual(Array.from({ length: 6 }, () => theRest(packs[2])))
    expect(theRest(packs[2])).toMatchObject({ id: 'hello', name: 'Hello pack', icons: ['router', 'queue'] })
    expect(packs.map((pack) => pack.byHand)).toEqual([false, false, true, false, false, false])
    expect(asked).toEqual([PACKS_ADDRESS])
  })

  it('holds the sentence of a pack as it came where it is a text that is not empty, and leaves it out for anything else', async () => {
    markThePage()
    const saying = (about: unknown) => ({ ...HELLO, about })
    serverAnswers({ folder: '/w/packs', packs: [saying('A first pack.'), saying(''), saying(7), saying(['A list.']), saying(null)] })
    expect((await askPacks())?.packs.map((pack) => ('about' in pack ? pack.about : 'left out'))).toEqual(['A first pack.', 'left out', 'left out', 'left out', 'left out'])
  })

  it('holds 200 units of the sentence of a pack at the most: one of 200 whole, a longer one cut and ended with the mark of a cut, after no half of a pair and no part of a flag', async () => {
    const face = String.fromCodePoint(0x1f600)
    const flag = String.fromCodePoint(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)
    const kept = await keptOf(['s'.repeat(100_000), 's'.repeat(200), `${'s'.repeat(199)}${face} and more`, `${'s'.repeat(190)}${flag} and more`])
    expect(kept).toEqual([`${'s'.repeat(199)}…`, 's'.repeat(200), `${'s'.repeat(199)}…`, `${'s'.repeat(190)}…`])
  })

  it('ends with the mark of a cut each of 3,000 seeded sentences that it cut, and holds each shorter one as it came', async () => {
    const random = seeded(731)
    const sent = Array.from({ length: 3000 }, () => written(random, 2000))
    const kept = await keptOf(sent)
    const cut = sent.flatMap((about, at) => (about.length > 200 ? [kept[at] ?? ''] : []))
    expect(cut.length).toBeGreaterThan(2500)
    expect(cut.filter((about) => about.endsWith('…') && about.length <= 200)).toHaveLength(cut.length)
    expect(kept.filter((about, at) => sent[at].length <= 200 && about !== sent[at])).toEqual([])
  })

  it('is shown with the mark of a cut where the tab cut it, also where so few of its signs draw that the page cuts nothing more', async () => {
    const [kept] = await keptOf([`Icons of a harbor.${String.fromCodePoint(0x3164).repeat(150)} Cranes, ships and containers, each in three sizes and two colours.`])
    expect(ownSentenceShown(kept)).toBe('Icons of a harbor. Cranes, ships and containers, …')
  })

  it('holds as it came every sentence that a server of the app sends: 3,000 seeded texts as the server reads them from the small file of a pack, and the sentence of a folder that has no small file', async () => {
    const random = seeded(2476)
    const asRead = (about: string): string => {
      const read = readManifest(JSON.stringify({ format: 'superglass-pack', version: 1, about, brings: { icons: { contract: 1 } } }))
      return read.ok ? read.said.about : ''
    }
    const sent = [NO_MANIFEST, ...Array.from({ length: 3000 }, () => asRead(written(random, 400)))].filter((about) => about !== '')
    expect(sent.length).toBeGreaterThan(2500)
    expect(await keptOf(sent)).toEqual(sent)
  })

  it('holds of 3,000 seeded sentences that are longer or dirtier than a server of the app sends what is shown as one line of 120 units at the most', async () => {
    const random = seeded(1569)
    const kept = await keptOf(Array.from({ length: 3000 }, () => written(random, 2000)))
    expect(kept).toHaveLength(3000)
    const notOneLine = new RegExp(`[${[0x00, 0x09, 0x0a, 0x0d, 0x1b, 0x85, 0x2028, 0x2029, 0x202e, 0x200f, 0x2068, 0x2069].map((sign) => `\\u{${sign.toString(16)}}`).join('')}]`, 'u')
    const faults = kept.map((about) => ownSentenceShown(about)).filter((shown) => shown.length > EXTENSION_LIMITS.about || notOneLine.test(shown) || withoutLoneHalves(shown) !== shown)
    expect(faults).toEqual([])
    expect(Math.max(...kept.map((about) => about?.length ?? 0))).toBeLessThanOrEqual(200)
  })

  it('is asked once on a page with the mark of today\'s word', async () => {
    const [todays] = TECH.pageMark.read
    vi.stubGlobal('document', { querySelector: (question: string) => (question === `meta[name="${todays}packs"]` ? {} : null) })
    const asked = serverAnswers({ folder: '/w/packs', packs: [] })
    await askPacks()
    expect(asked).toEqual([PACKS_ADDRESS])
  })

  it('leaves out what is no pack, and of a pack what is no text', async () => {
    markThePage()
    serverAnswers({ folder: '/w/packs', packs: [null, 'hello', { id: 7, name: 'No id' }, { id: 'bare', name: 'Bare', from: { repository: 'a/b' }, icons: ['a', 3, null], faults: 'none' }] })
    expect((await askPacks())?.packs).toEqual([{ id: 'bare', name: 'Bare', byHand: false, fromSaid: { repository: 'a/b' }, icons: ['a'], shapes: [], mark: '', left: [], faults: [] }])
  })

  it('holds the shapes a pack brings by their ids: the names the server lists, and none where it lists none', async () => {
    markThePage()
    serverAnswers({ folder: '/w/packs', packs: [{ ...HELLO, shapes: ['router', 'crate', 7] }, { ...HELLO, id: 'older', shapes: 'two' }] })
    expect((await askPacks())?.packs.map((pack) => pack.shapes)).toEqual([['router', 'crate'], []])
  })

  it('holds no sentence of the folder itself where the server says none, and none that is no text', async () => {
    markThePage()
    serverAnswers({ folder: '/w/packs', packs: [] })
    expect((await askPacks())?.left).toEqual([])
    serverAnswers({ folder: '/w/packs', packs: [], left: ['A sentence.', 7, null] })
    expect((await askPacks())?.left).toEqual(['A sentence.'])
  })

  it('takes four sentences of 200 characters at the most of whatever the server says, and ends one it cut with …: of the folder, and of a pack what was left and why it is not read', async () => {
    markThePage()
    const said = ['x'.repeat(300), 'Two.', 'Three.', 'Four.', 'Five.']
    serverAnswers({ folder: '/w/packs', packs: [{ ...HELLO, left: said, faults: said }], left: said })
    const list = await askPacks()
    const taken = [`${'x'.repeat(199)}…`, 'Two.', 'Three.', 'Four.']
    expect(list?.left).toEqual(taken)
    expect(list?.packs[0]).toMatchObject({ left: taken, faults: taken })
  })

  it('holds why no pack is read where the server says so, as one sentence of 200 characters at the most', async () => {
    markThePage()
    serverAnswers({ folder: '/w/packs', packs: [], left: [], unread: '"packs" of this workspace is a link.' })
    expect((await askPacks())?.unread).toBe('"packs" of this workspace is a link.')
    serverAnswers({ folder: '/w/packs', packs: [], left: [], unread: 'y'.repeat(300) })
    expect((await askPacks())?.unread).toBe(`${'y'.repeat(199)}…`)
    for (const none of [undefined, null, 7, '']) {
      serverAnswers({ folder: '/w/packs', packs: [], left: [], unread: none })
      expect((await askPacks())?.unread, String(none)).toBeNull()
    }
  })

  it('holds where the app\'s own folder and the workspace\'s extensions lie where the server says so; an answer that says neither (an older server), or no text for them, is read as before', async () => {
    markThePage()
    serverAnswers({ folder: '/w/packs', shipped: '/app/builtin', extensions: '/w/extensions', packs: [] })
    expect(await askPacks()).toEqual({ folder: '/w/packs', shipped: '/app/builtin', extensions: '/w/extensions', packs: [], left: [], unread: null })
    for (const none of [undefined, null, 7, '']) {
      serverAnswers({ folder: '/w/packs', shipped: none, extensions: none, packs: [] })
      const list = await askPacks()
      expect(list, String(none)).toEqual({ folder: '/w/packs', packs: [], left: [], unread: null })
      expect([list?.shipped, list?.extensions], String(none)).toEqual([undefined, undefined])
    }
  })

  it.each([['an answer that is no list', { packs: [HELLO] }, true], ['a refusal', { folder: '/w/packs', packs: [HELLO] }, false]])('is null for %s', async (_, answer, ok) => {
    markThePage()
    serverAnswers(answer, ok)
    expect(await askPacks()).toBeNull()
  })

  it('is null where the server does not answer', async () => {
    markThePage()
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
    expect(await askPacks()).toBeNull()
  })
})

describe('the icons of a pack', () => {
  const names = Array.from({ length: 30 }, (_, index) => `icon ${index}`)

  it(`are asked by their names, ${ICONS_A_REQUEST} at the most in one request, the pack by its folder's name`, async () => {
    const asked = serverAnswers({ icons: [] })
    await askIcons('hello & co', names)
    expect(asked).toHaveLength(1)
    const address = new URL(asked[0], 'http://127.0.0.1')
    expect(address.pathname).toBe('/api/packs/hello%20%26%20co/icons')
    expect(address.searchParams.getAll('name')).toEqual(names.slice(0, ICONS_A_REQUEST))
  })

  it('are the ones asked for and no other, in the order asked, each once', async () => {
    serverAnswers({ icons: [{ name: 'b', svg: '<svg id="b"/>' }, { name: 'never-asked', svg: '<svg/>' }, { name: 'a', svg: '<svg id="a"/>' }, { name: 'a', svg: '<svg id="again"/>' }, { name: 'c', svg: 7 }, null] })
    expect(await askIcons('hello', ['a', 'b', 'c'])).toEqual([
      { name: 'a', svg: '<svg id="a"/>' },
      { name: 'b', svg: '<svg id="b"/>' },
    ])
  })

  it('are null where no answer came', async () => {
    serverAnswers({ icons: [] }, false)
    expect(await askIcons('hello', ['a'])).toBeNull()
  })
})

describe('the shapes of a pack', () => {
  it(`are asked by their ids, ${SHAPES_A_REQUEST} at the most in one request, as its icons are`, async () => {
    const asked = serverAnswers({ shapes: [] })
    await askShapes('hello', Array.from({ length: 30 }, (_, index) => `shape-${index}`))
    const address = new URL(asked[0], 'http://127.0.0.1')
    expect(address.pathname).toBe('/api/packs/hello/shapes')
    expect(address.searchParams.getAll('name')).toHaveLength(SHAPES_A_REQUEST)
  })

  it('are the ones asked for and no other, each once, as text: a file\'s and its picture\'s, or no picture', async () => {
    serverAnswers({ shapes: [{ id: 'b', text: '{"b":1}', svg: 7 }, { id: 'never-asked', text: '{}', svg: null }, { id: 'a', text: '{"a":1}', svg: '<svg/>' }, { id: 'c', text: { c: 1 }, svg: null }, null] })
    expect(await askShapes('hello', ['a', 'b', 'c'])).toEqual([
      { id: 'a', text: '{"a":1}', picture: true, svg: '<svg/>' },
      { id: 'b', text: '{"b":1}', picture: false, svg: null },
    ])
  })

  it('say whether each has a picture of its own as the server says it, and by the picture\'s text where an older server says no such thing', async () => {
    // A server of today, asked for no picture: it says which shape has one and hands no text.
    serverAnswers({ shapes: [{ id: 'a', text: '{}', picture: true }, { id: 'b', text: '{}', picture: false, svg: null }] })
    expect(await askShapes('hello', ['a', 'b'])).toEqual([
      { id: 'a', text: '{}', picture: true, svg: null },
      { id: 'b', text: '{}', picture: false, svg: null },
    ])
    // A server from before: every picture's text at every request, and no word `picture`.
    serverAnswers({ shapes: [{ id: 'a', text: '{}', svg: '<svg/>' }, { id: 'b', text: '{}', svg: null }] })
    expect(await askShapes('hello', ['a', 'b'])).toEqual([
      { id: 'a', text: '{}', picture: true, svg: '<svg/>' },
      { id: 'b', text: '{}', picture: false, svg: null },
    ])
  })

  it('are asked for with their pictures\' text only where the caller says so: svg=1 after the names', async () => {
    const asked = serverAnswers({ shapes: [] })
    await askShapes('hello', ['router'])
    await askShapes('hello', ['router'], 5_000, true)
    expect(asked.map((address) => new URL(address, 'http://127.0.0.1').search)).toEqual(['?name=router', '?name=router&svg=1'])
  })

  it('are null once a request that says how long it waits has waited that long; one that says nothing waits as it did', async () => {
    const signals = serverNeverAnswers()
    expect(await askShapes('hello', ['a'], 30)).toBeNull()
    void askShapes('hello', ['a'])
    expect(signals.map((signal) => signal?.aborted)).toEqual([true, undefined])
  })

  it('are null where no answer came, or one that is no list of shapes', async () => {
    serverAnswers({ shapes: [] }, false)
    expect(await askShapes('hello', ['a'])).toBeNull()
    serverAnswers({ icons: [] })
    expect(await askShapes('hello', ['a'])).toBeNull()
  })
})

describe('the icon set of a pack', () => {
  it('is said in the row of a pack by the sentence of the server, within 200 characters, and not at all where the server says none', async () => {
    markThePage()
    serverAnswers({ folder: '/w/packs', packs: [{ ...HELLO, iconSet: 'Icon set: 12 pictures of its own.' }, { ...HELLO, id: 'long', iconSet: 'x'.repeat(300) }, { ...HELLO, id: 'none' }, { ...HELLO, id: 'empty', iconSet: '' }, { ...HELLO, id: 'strange', iconSet: { a: 1 } }] })
    const packs = (await askPacks())?.packs ?? []
    expect(packs.map((pack) => pack.iconSet?.length)).toEqual([33, 200, undefined, undefined, undefined])
    expect(packs.map((pack) => Object.hasOwn(pack, 'iconSet'))).toEqual([true, true, false, false, false])
  })

  it('reads what became of the words of the set from a field of its own, within 200 characters, and not at all where the server says none', async () => {
    markThePage()
    const set = { ...HELLO, iconSet: '12 pictures of its own.' }
    serverAnswers({ folder: '/w/packs', packs: [{ ...set, iconSetWords: '2 words were laid as paths.' }, { ...set, id: 'long', iconSetWords: 'x'.repeat(300) }, { ...set, id: 'none' }, { ...set, id: 'empty', iconSetWords: '' }, { ...set, id: 'strange', iconSetWords: ['a'] }] })
    const packs = (await askPacks())?.packs ?? []
    expect(packs.map((pack) => pack.iconSetWords?.length)).toEqual([27, 200, undefined, undefined, undefined])
    expect(packs.map((pack) => Object.hasOwn(pack, 'iconSetWords'))).toEqual([true, true, false, false, false])
    expect(packs.map((pack) => pack.iconSet)).toEqual(Array.from({ length: 5 }, () => '12 pictures of its own.'))
  })

  it('is asked for by the folder of its pack and answered as text: the grammar and each picture by its name', async () => {
    const asked = serverAnswers({ iconSet: { grammar: '{"paper":"#ffffff"}', pictures: [{ name: 'agent', svg: '<svg/>' }, { name: 7, svg: '<svg/>' }, { name: 'queue' }, 'no picture'] } })
    expect(await askIconSet('hello pack', 10)).toEqual({ grammar: '{"paper":"#ffffff"}', pictures: [{ name: 'agent', svg: '<svg/>' }] })
    expect(asked).toEqual([`${PACKS_ADDRESS}/hello%20pack/iconSet`])
  })

  it('takes no more pictures than it is told a set can hold, and a grammar that is no text as none', async () => {
    serverAnswers({ iconSet: { grammar: { paper: '#ffffff' }, pictures: Array.from({ length: 9 }, (_, index) => ({ name: `p${index}`, svg: '<svg/>' })) } })
    const set = await askIconSet('hello', 4)
    expect(set).toMatchObject({ grammar: null })
    expect(set !== null && set !== 'none' && set.pictures.map((picture) => picture.name)).toEqual(['p0', 'p1', 'p2', 'p3'])
  })

  it("is 'none' where the server says that the pack has no set, and null where no answer came or the answer is of another form", async () => {
    serverAnswers({ iconSet: null })
    expect(await askIconSet('hello', 4)).toBe('none')
    serverAnswers({ iconSet: null }, false)
    expect(await askIconSet('hello', 4)).toBeNull()
    serverAnswers({ icons: [] })
    expect(await askIconSet('hello', 4)).toBeNull()
    serverAnswers({ iconSet: { pictures: 'none' } })
    expect(await askIconSet('hello', 4)).toBeNull()
  })

  it('is given up once it has waited as long as it is told', async () => {
    serverNeverAnswers()
    const waited = new AbortController()
    const waits = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(waited.signal)
    const set = askIconSet('hello', 4, 5_000)
    expect(waits.mock.calls).toEqual([[5_000]])
    waited.abort()
    expect(await set).toBeNull()
  })
})

describe('what the tab takes of a list, whatever a server sends', () => {
  it("has the bounds of the server's own list: so many rows, and of each pack so many shapes and icons", async () => {
    markThePage()
    const names = (count: number): string[] => Array.from({ length: count }, (_, index) => `n${index}`)
    serverAnswers({ folder: '/w/packs', packs: Array.from({ length: 50 }, (_, index) => ({ ...HELLO, id: `p${index}`, icons: names(PACK_LIMITS.icons + 5), shapes: names(PACK_LIMITS.shapes + 5) })) })
    const list = await askPacks()
    expect(list?.packs).toHaveLength(PACK_ROWS_MOST)
    expect(list?.packs[0].shapes).toHaveLength(PACK_LIMITS.shapes)
    expect(list?.packs[0].icons).toHaveLength(PACK_LIMITS.icons)
  })
})
