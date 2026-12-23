import { describe, expect, it } from 'vitest'
import { EXTENSION_LIMITS } from '../../extend/format'
import { ICONS_A_REQUEST } from '../../extend/packs/client'
import type { Pack } from '../../extend/packs/client'
import { cardLines, packCard } from '../../extend/packs/card'
import { pictureCount, NO_TILES, noPackYet, ownNameShown, ownSentenceShown, packBrings, packNameAmong, packNameOf, packsAreReadFrom, packSays, packTitle, readWaiting, tilesSay, withMoreIcons } from './packs'
import type { IconRoads } from './packs'

const pack = (over: Partial<Pack> = {}): Pack => ({ id: 'hello', name: 'Hello pack', byHand: true, icons: [], shapes: [], mark: 'm1', left: [], faults: [], ...over })

const LARGE = pack({ icons: Array.from({ length: 300 }, (_, index) => `icon-${index}`) })

/**
 * The server and the importer stood in. The server hands each name's file as text; the importer writes artwork
 * of its own for it, takes a moment over each, and keeps what it was handed and how many it had in hand at once.
 */
function standIns(refuse: (text: string) => 'nothing' | 'throws' | undefined = () => undefined) {
  const requests: Array<{ id: string; names: string[] }> = []
  const imported: string[] = []
  let inHand = 0
  let mostInHand = 0
  const roads: IconRoads = {
    ask: async (id, names) => {
      requests.push({ id, names: [...names] })
      return names.map((name) => ({ name, svg: `<svg>stranger's ${name}</svg>` }))
    },
    read: async (text) => {
      inHand += 1
      mostInHand = Math.max(mostInHand, inHand)
      await new Promise((resolve) => setTimeout(resolve, 0))
      inHand -= 1
      imported.push(text)
      const refusal = refuse(text)
      if (refusal === 'throws') throw new Error('the importer broke')
      return refusal === 'nothing' ? null : { svg: `artwork of ${text}`, problems: [] }
    },
    // A clock that stands still: no reading of these cases runs out of time.
    now: () => 0,
  }
  return { roads, requests, imported, mostInHand: () => mostInHand }
}

describe('the icons of a pack as tiles', () => {
  it(`of 300 names ${ICONS_A_REQUEST} are imported in one request, one after another`, async () => {
    const { roads, requests, imported, mostInHand } = standIns()
    const tiles = await withMoreIcons(LARGE, NO_TILES, roads)
    expect(requests).toEqual([{ id: 'hello', names: LARGE.icons.slice(0, ICONS_A_REQUEST) }])
    expect(imported).toEqual(LARGE.icons.slice(0, ICONS_A_REQUEST).map((name) => `<svg>stranger's ${name}</svg>`))
    expect(mostInHand()).toBe(1)
    expect(tiles).toMatchObject({ asked: ICONS_A_REQUEST, unread: 0, failed: false })
    expect(tiles.shapes).toHaveLength(ICONS_A_REQUEST)
  })

  it('"Show more" reads the next ones and keeps the tiles that stand', async () => {
    const { roads, requests } = standIns()
    const first = await withMoreIcons(LARGE, NO_TILES, roads)
    const second = await withMoreIcons(LARGE, first, roads)
    expect(requests[1].names).toEqual(LARGE.icons.slice(ICONS_A_REQUEST, 2 * ICONS_A_REQUEST))
    expect(second.shapes.slice(0, ICONS_A_REQUEST)).toEqual(first.shapes)
    expect(second).toMatchObject({ asked: 2 * ICONS_A_REQUEST, unread: 0 })
    expect(second.shapes).toHaveLength(2 * ICONS_A_REQUEST)
  })

  it('a tile holds what the importer wrote and nothing of the text the pack sent, under the name its file gives it', async () => {
    const { roads } = standIns()
    const tiles = await withMoreIcons(pack({ icons: ['message-router', 'node.js'] }), NO_TILES, roads)
    expect(tiles.shapes).toEqual([
      { name: 'Message router', body: { artSvg: "artwork of <svg>stranger's message-router</svg>" } },
      { name: 'Node.js', body: { artSvg: "artwork of <svg>stranger's node.js</svg>" } },
    ])
  })

  it('two packs that each bring a picture "server" are two tiles: each is asked of its own pack and holds its own picture', async () => {
    const roads: IconRoads = { ...standIns().roads, ask: async (id, names) => names.map((name) => ({ name, svg: `<svg>${id}'s ${name}</svg>` })) }
    const [first, second] = await Promise.all(['twin-a', 'twin-b'].map((id) => withMoreIcons(pack({ id, icons: ['server'] }), NO_TILES, roads)))
    expect(first.shapes).toEqual([{ name: 'Server', body: { artSvg: "artwork of <svg>twin-a's server</svg>" } }])
    expect(second.shapes).toEqual([{ name: 'Server', body: { artSvg: "artwork of <svg>twin-b's server</svg>" } }])
  })

  it('a picture the importer makes no shape of, or breaks on, is no tile and is counted', async () => {
    const { roads } = standIns((text) => (text.includes('empty') ? 'nothing' : text.includes('broken') ? 'throws' : undefined))
    const tiles = await withMoreIcons(pack({ icons: ['empty', 'router', 'broken'] }), NO_TILES, roads)
    expect(tiles.shapes.map((shape) => shape.name)).toEqual(['Router'])
    expect(tiles).toMatchObject({ asked: 3, unread: 2, failed: false })
  })

  it('a name the server has no file for is counted with them', async () => {
    const { roads } = standIns()
    const tiles = await withMoreIcons(pack({ icons: ['gone', 'router'] }), NO_TILES, { ...roads, ask: async () => [{ name: 'router', svg: '<svg/>' }] })
    expect(tiles).toMatchObject({ asked: 2, unread: 1 })
  })

  it('gives the page a turn before each picture: what the page has waiting is done between two', async () => {
    const order: string[] = []
    const roads: IconRoads = {
      ask: async (_, names) => names.map((name) => ({ name, svg: name })),
      read: async (text) => {
        order.push(`reads ${text}`)
        // What a page has waiting while a picture is read: a key, a press, a frame.
        setTimeout(() => order.push(`the page's turn after ${text}`))
        return { svg: `artwork of ${text}`, problems: [] }
      },
      now: () => 0,
    }
    await withMoreIcons(pack({ icons: ['a', 'b', 'c'] }), NO_TILES, roads)
    expect(order.slice(0, 5)).toEqual(['reads a', "the page's turn after a", 'reads b', "the page's turn after b", 'reads c'])
  })

  it('ends a reading once its pictures took two seconds together: what it did not reach is no tile yet, and the next reading begins with it', async () => {
    const { roads, requests, imported } = standIns()
    // Each picture takes 900 ms by the clock a reading is held to.
    let clock = 0
    const slow: IconRoads = {
      ...roads,
      read: async (text) => {
        clock += 900
        return roads.read(text)
      },
      now: () => clock,
    }
    const first = await withMoreIcons(LARGE, NO_TILES, slow)
    expect(imported).toHaveLength(3)
    expect(first).toMatchObject({ asked: 3, unread: 0, failed: false })
    expect(first.shapes).toHaveLength(3)
    const second = await withMoreIcons(LARGE, first, slow)
    expect(requests[1].names[0]).toBe('icon-3')
    expect(second).toMatchObject({ asked: 6, unread: 0 })
    expect(second.shapes).toHaveLength(6)
  })

  it('a request that brings no answer leaves the tiles as they stand and says so; the next one asks for the same names', async () => {
    const { roads, requests } = standIns()
    const first = await withMoreIcons(LARGE, NO_TILES, roads)
    const failed = await withMoreIcons(LARGE, first, { ...roads, ask: async () => null })
    expect(failed).toEqual({ ...first, failed: true })
    const again = await withMoreIcons(LARGE, failed, roads)
    expect(requests.at(-1)?.names).toEqual(LARGE.icons.slice(ICONS_A_REQUEST, 2 * ICONS_A_REQUEST))
    expect(again).toMatchObject({ asked: 2 * ICONS_A_REQUEST, failed: false })
  })
})

describe('what a pack is called in the list', () => {
  /** What the one pack of a list is called. */
  const titleAlone = (one: Pack): string => packTitle(one, [one])

  it('its name alone, whatever the server says of where it came from', () => {
    expect(titleAlone(pack())).toBe('Hello pack')
    expect(titleAlone(pack({ byHand: false }))).toBe('Hello pack')
  })

  it('one line of 40 characters at the most, with no mark that turns the text after it; a longer name ends with the mark of the cut', () => {
    const turned = 'Ic\u202eons\nof a very long name that goes on and on and on and on'
    const title = titleAlone(pack({ name: turned, byHand: false }))
    expect(title).toBe('Icons of a very long name that goes on \u2026')
    expect(title).toHaveLength(40)
  })

  it('a name of exactly 40 characters whole, with no mark of a cut, and one of 41 as 39 and the mark', () => {
    expect(titleAlone(pack({ name: 'n'.repeat(40) }))).toBe('n'.repeat(40))
    expect(titleAlone(pack({ name: 'n'.repeat(41) }))).toBe(`${'n'.repeat(39)}\u2026`)
  })

  it('a name of 40 characters or fewer that ends with a mark of its own as it is', () => {
    expect(titleAlone(pack({ name: 'Icons and so on\u2026' }))).toBe('Icons and so on\u2026')
  })

  it('a name that the cut would part inside a sign of two units without that sign: 39 characters, no half of it before the mark', () => {
    const title = titleAlone(pack({ name: `${'n'.repeat(38)}\u{1f600}${'n'.repeat(10)}` }))
    expect(title).toBe(`${'n'.repeat(38)}\u2026`)
    expect(title).toHaveLength(39)
  })

  it("a pack with no name left is said by its folder's name", () => {
    expect(titleAlone(pack({ name: ' \u200f ' }))).toBe('hello')
  })

  it('its folder after its name where another listed pack shows the same name, capitals aside', () => {
    const twin = pack({ id: 'twin-a', name: 'Twin pack' })
    const other = pack({ id: 'other', name: 'Other' })
    const listed = [twin, pack({ id: 'twin-b', name: 'TWIN PACK', byHand: false }), other]
    expect(listed.map((one) => packTitle(one, listed))).toEqual(['Twin pack (twin-a)', 'TWIN PACK (twin-b)', 'Other'])
    expect(packTitle(twin, [twin, other])).toBe('Twin pack')
  })

  it('two packs with no name are each said by their folder', () => {
    const listed = [pack({ id: 'one', name: '' }), pack({ id: 'two', name: '\u200b' })]
    expect(listed.map((one) => packTitle(one, listed))).toEqual(['one', 'two'])
  })

  it("a name that is the folder's own is said once, beside a twin that says its folder", () => {
    const listed = [pack({ id: 'acme', name: 'acme' }), pack({ id: 'acme-v2', name: 'acme' })]
    expect(listed.map((one) => packTitle(one, listed))).toEqual(['acme', 'acme (acme-v2)'])
  })

  it("a folder's name is shown as a pack's name is: one line of 40 characters at the most, with no mark that turns the text after it", () => {
    const listed = [pack({ id: 'tw\u202ein\nof a very long name that goes on and on and on and on', name: 'Twin pack' }), pack({ id: 'twin-b', name: 'Twin pack' })]
    expect(packTitle(listed[0], listed)).toBe('Twin pack (twin of a very long…and on and on and on)')
  })

  describe('in a folder with a name of more than 40 characters', () => {
    /** 40 characters: two folders that begin with them show alike where a folder's name is cut at its end. */
    const BEGIN = 'icons-of-my-team-for-the-warehouse-floor'
    const twins = (name: string): Pack[] => [pack({ id: `${BEGIN}-east`, name }), pack({ id: `${BEGIN}-west`, name })]

    it('two packs of one name whose folders begin alike are told apart: each shows the beginning and the end of its folder, 40 characters in all, with the mark of a cut between them', () => {
      const listed = twins('Twin pack')
      expect(listed.map((one) => packTitle(one, listed))).toEqual([
        'Twin pack (icons-of-my-team-fo…warehouse-floor-east)',
        'Twin pack (icons-of-my-team-fo…warehouse-floor-west)',
      ])
    })

    it("the folder is said also where the pack's name is the folder's first 40 characters, as the server names a folder of pictures alone: the whole folder is held against the name", () => {
      const listed = twins(BEGIN)
      expect(listed.map((one) => packTitle(one, listed))).toEqual([
        `${BEGIN} (icons-of-my-team-fo…warehouse-floor-east)`,
        `${BEGIN} (icons-of-my-team-fo…warehouse-floor-west)`,
      ])
    })

    it('no half of a sign of two units stands beside the mark of a cut', () => {
      const listed = [pack({ id: `${'a'.repeat(18)}😀${'b'.repeat(10)}😀${'c'.repeat(19)}`, name: 'Twin pack' }), pack({ id: 'twin-b', name: 'Twin pack' })]
      expect(packTitle(listed[0], listed)).toBe(`Twin pack (${'a'.repeat(18)}…${'c'.repeat(19)})`)
    })

    it('a folder of exactly 40 characters is shown whole, with no mark', () => {
      const listed = [pack({ id: BEGIN, name: 'Twin pack' }), pack({ id: 'twin-b', name: 'Twin pack' })]
      expect(packTitle(listed[0], listed)).toBe(`Twin pack (${BEGIN})`)
    })
  })

  it('how many pictures it has, in words', () => {
    expect([pictureCount(0), pictureCount(1), pictureCount(2000)]).toEqual(['0 pictures', '1 picture', '2,000 pictures'])
  })
})

describe('what a pack\'s row says after its name', () => {
  it('how many pictures it brings', () => {
    expect([packBrings(pack()), packBrings(pack({ icons: ['router', 'queue'] }))]).toEqual(['0 pictures', '2 pictures'])
  })

  it.each([
    ['a small file that is not JSON', 'superglass-pack.json is not JSON, so nothing of this pack was read. It looks like { "format": "superglass-pack" }.', 'not read: superglass-pack.json is not JSON'],
    ['a small file that is too large', 'superglass-pack.json is 30,000 bytes; 20,000 is the most the small file may be.', 'not read: superglass-pack.json is 30,000 bytes'],
    ['a small file of another format', 'This is not a pack\'s file: "format" must be "superglass-pack"; it is "other".', 'not read: This is not a pack\'s file'],
    ['a sentence of one clause', 'superglass-pack.json cannot be read.', 'not read: superglass-pack.json cannot be read'],
    ['a folder that is a link, its name with marks of its own', '"a, b: c." is a link, and a pack is a folder of its own: copy the folder itself into "packs".', 'not read: "a, b: c." is a link'],
  ])('in one short clause why nothing of it is read: %s', (_, fault, says) => {
    expect(packBrings(pack({ faults: [fault, 'A second reason.'] }))).toBe(says)
  })

  it('80 characters of a reason at the most, and one that is cut says so by its last character', () => {
    expect(packBrings(pack({ faults: ['x'.repeat(300)] }))).toBe(`not read: ${'x'.repeat(79)}…`)
    expect(packBrings(pack({ faults: ['x'.repeat(80)] }))).toBe(`not read: ${'x'.repeat(80)}`)
  })

  it.each([
    ['a kind this app does not take', 'This pack brings "sounds", which this Superglass does not know: it was left. Update Superglass to take it.', 'nothing taken: This pack brings "sounds"'],
    ['a folder that cannot be listed', 'This folder cannot be listed: give yourself the right to read it.', 'nothing taken: This folder cannot be listed'],
  ])('in one short clause why it brings nothing, where the server left something of it: %s', (_, left, says) => {
    expect(packBrings(pack({ left: [left, 'A second sentence.'] }))).toBe(says)
  })

  it('how many shapes it brings, beside its pictures and alone', () => {
    expect(packBrings(pack({ icons: ['crate', 'lighthouse', 'router'], shapes: ['router', 'crate'] }))).toBe('3 pictures, 2 shapes')
    expect(packBrings(pack({ shapes: ['router'], left: ['"shapes/odd.json" was left: it is not JSON.'] }))).toBe('1 shape')
    expect(packBrings(pack({ shapes: Array.from({ length: 2000 }, (_, index) => `shape-${index}`) }))).toBe('2,000 shapes')
  })

  it('an icon set that was taken, last, in the words a card at a terminal says it by', () => {
    const iconSet = '12 pictures of its own, 178 from its grammar.'
    expect(packBrings(pack({ icons: ['crate', 'lighthouse', 'router'], shapes: ['router', 'crate'], iconSet }))).toBe('3 pictures, 2 shapes, an icon set')
    expect(packBrings(pack({ shapes: ['router'], iconSet }))).toBe('1 shape, an icon set')
    expect(packBrings(pack({ icons: ['crate'], iconSet }))).toBe('1 picture, an icon set')
    const card = cardLines(packCard({ id: 'hello', name: 'Hello pack', about: '', release: '', icons: ['crate'], iconSet, left: [], faults: [] }, {}, []))
    expect(card.find((line) => line.includes('Brings'))).toBe('  Brings 0 shapes, 1 picture and an icon set.')
  })

  it('an icon set alone where nothing else of the pack was taken, and no word of it where the pack is not read', () => {
    const iconSet = '3 pictures of its own.'
    expect(packBrings(pack({ iconSet }))).toBe('an icon set')
    expect(packBrings(pack({ iconSet, left: ['1 link was passed over: a pack brings its own files.'] }))).toBe('an icon set')
    expect(packBrings(pack({ iconSet, faults: ['Its small file is not JSON.'] }))).toBe('not read: Its small file is not JSON')
  })

  it('how many pictures it brings where it brings some, whatever was left of it', () => {
    expect(packBrings(pack({ icons: ['router'], left: ['1 link was passed over: a pack brings its own files.'] }))).toBe('1 picture')
  })
})

describe('what an open pack says of itself, a sentence each', () => {
  it('nothing where it brings pictures and nothing of it was left', () => {
    expect(packSays(pack({ icons: ['router'] }))).toEqual([])
  })

  it('that it has no pictures to place, where the server says no reason', () => {
    expect(packSays(pack())).toEqual(['This pack has no pictures to place.'])
  })

  it('what the server left of it, whole, in place of that and under its icons', () => {
    const left = ['This pack brings "sounds", which this Superglass does not know: it was left. Update Superglass to take it.', 'Ignored the unknown property "licence".']
    expect(packSays(pack({ left }))).toEqual(left)
    expect(packSays(pack({ icons: ['router'], left }))).toEqual(left)
  })

  it('where its shapes are found, by the key that adds a shape by its name, before what was left of it', () => {
    expect(packSays(pack({ shapes: ['router', 'crate'] }))).toEqual(['The 2 shapes of this pack are in the list of commands: press / and type a shape\'s name.'])
    expect(packSays(pack({ icons: ['router'], shapes: ['router'], left: ['One left.'] }))).toEqual(['The shape of this pack is in the list of commands: press / and type its name.', 'One left.'])
  })

  it('why nothing of it is read: the first reason, whole', () => {
    expect(packSays(pack({ faults: ['superglass-pack.json cannot be read.', 'A second reason.'], left: ['Something left.'] }))).toEqual(['superglass-pack.json cannot be read.'])
  })
})

describe('what the list says of packs', () => {
  it('nothing under the tiles where every picture asked for is one', () => {
    expect(tilesSay({ ...NO_TILES, asked: 24 }, false)).toBe('')
  })

  it('that it is reading, before anything else', () => {
    expect(tilesSay({ ...NO_TILES, failed: true, unread: 2 }, true)).toBe('Reading the pictures…')
  })

  it('that the server did not answer', () => {
    expect(tilesSay({ ...NO_TILES, failed: true }, false)).toBe('The pictures of this pack could not be read: the server did not answer.')
  })

  it('how many pictures are left out, and why', () => {
    expect(tilesSay({ ...NO_TILES, asked: 3, unread: 1 }, false)).toBe('1 picture of this pack is left out: no shape could be made of it.')
    expect(tilesSay({ ...NO_TILES, asked: 24, unread: 5 }, false)).toBe('5 pictures of this pack are left out: no shape could be made of them.')
  })

  it('where a pack is copied to, while there is none', () => {
    expect(noPackYet('/home/me/superglass-diagrams/packs')).toBe('No pack here yet. Copy a folder of SVG pictures into /home/me/superglass-diagrams/packs and open this list again: its pictures stand here.')
  })

  it('where packs are read from, while there are some', () => {
    expect(packsAreReadFrom('/home/me/superglass-diagrams/packs')).toBe('Packs are read from /home/me/superglass-diagrams/packs: copy a folder of SVG pictures there and open this list again.')
  })
})

describe("a pack's name of which nothing shows", () => {
  const named = (name: string, id = 'quiet'): string => packNameOf(pack({ id, name }))
  const JOINER = '\u200d'
  const FILLER = '\u3164'
  const NO_DOT = '\u2800'

  it("is said as the folder's name where it is letters that a line leaves out", () => {
    expect(named('\u200b\u2060\ufeff')).toBe('quiet')
  })

  it.each([
    ['the sign that joins signs (U+200D)', JOINER],
    ['the filler of Hangul (U+3164)', FILLER],
    ['the Braille pattern with no dot (U+2800)', NO_DOT],
  ])("is said as the folder's name where it is %s, once or repeated", (_, sign) => {
    expect(named(sign)).toBe('quiet')
    expect(named(sign.repeat(5))).toBe('quiet')
  })

  it("is said as the folder's name where it is a mix of them with blanks", () => {
    expect(named(` ${JOINER} ${FILLER}${NO_DOT}\u00a0${JOINER}\u3000 `)).toBe('quiet')
  })

  it("is said as the folder's name where it is other signs that are ignored where they stand: fillers, joiners, separators, a selector of variation, a tag", () => {
    for (const sign of [0x115f, 0x1160, 0xffa0, 0x034f, 0x2063, 0x180e, 0xfe0f, 0xe0100, 0xe0041]) expect(named(String.fromCodePoint(sign).repeat(3))).toBe('quiet')
  })

  it("is said as the folder's name where it is the three signs of an annotation between lines (U+FFF9, U+FFFA, U+FFFB): once, repeated, together, and mixed with blanks and with the other signs that show nothing", () => {
    for (const sign of ['\ufff9', '\ufffa', '\ufffb']) expect([named(sign), named(sign.repeat(5))]).toEqual(['quiet', 'quiet'])
    expect(named('\ufff9\ufffa\ufffb')).toBe('quiet')
    expect(named(` \ufff9 ${JOINER}\ufffa${FILLER}\u00a0\ufffb${NO_DOT}\u3000 `)).toBe('quiet')
  })

  it('is "Unnamed pack" where it is those three signs and the folder is too', () => {
    expect(named('\ufff9\ufffa\ufffb', '\ufffb\ufffa\ufff9')).toBe('Unnamed pack')
  })

  it('is said by the letters of it that show: the signs of an annotation between lines are left out where they stand', () => {
    expect(named('\ufff9a\ufffab\ufffb')).toBe('ab')
  })

  it('is said by its letters where forty signs that draw nothing stand before them', () => {
    expect(named(`${FILLER.repeat(40)}Late letters`)).toBe('Late letters')
  })

  it('is said as it is where one sign of it shows, a sign that joins signs kept', () => {
    expect(named(`a${JOINER}b`)).toBe(`a${JOINER}b`)
  })

  it('is said by its letter where a filler and the Braille pattern with no dot stand beside it', () => {
    expect(named(`${FILLER}x${NO_DOT}`)).toBe('x')
  })

  it("is said as a folder is shown beside a twin: a long folder's name by its beginning and its end, 40 characters in all", () => {
    expect(named(FILLER, 'f'.repeat(60))).toBe(`${'f'.repeat(19)}\u2026${'f'.repeat(20)}`)
  })

  it('is "Unnamed pack" only where nothing of the folder\'s name shows either', () => {
    expect(named(JOINER, FILLER.repeat(3))).toBe('Unnamed pack')
    expect(named('', ' ')).toBe('Unnamed pack')
  })
})

describe('the signs that draw nothing, in the name and the sentence of a pack', () => {
  const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
  const JOINER = sign(0x200d)
  const FILLER = sign(0x3164)
  const DRAWS_NOTHING = /[\p{Default_Ignorable_Code_Point}\u2800\ufff9-\ufffb]/u
  /** Every sign that Unicode says is ignored where it stands, the Braille pattern with no dot and the three signs of an annotation. */
  const swept = (): string[] => {
    const signs: string[] = []
    for (let code = 0; code <= 0x10ffff; code += 1) {
      const one = code >= 0xd800 && code <= 0xdfff ? '' : sign(code)
      if (one !== '' && DRAWS_NOTHING.test(one)) signs.push(one)
    }
    return signs
  }
  const FAMILY = sign(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)
  const HINDI = sign(0x0915, 0x094d, 0x200d, 0x0937)
  /** What an honest pack writes with such signs: each draws as it is written only with them. */
  const HONEST: [what: string, written: string][] = [
    ['an emoji of several pictures', FAMILY],
    ['a heart drawn as a picture', sign(0x2764, 0xfe0f)],
    ['a key cap', sign(0x31, 0xfe0f, 0x20e3)],
    ['the flag of Scotland', sign(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)],
    ['a Hindi word with a joiner', HINDI],
    ['a Mongolian word with its vowel separator and a selector', sign(0x1830, 0x1820, 0x1837, 0x180e, 0x1820, 0x182d, 0x180b)],
    ['a name in ideographs with a selector of a variant', sign(0x845b, 0xe0100, 0x98fe)],
    ['two words of braille with the pattern with no dot between them', sign(0x2813, 0x2811, 0x2800, 0x2807, 0x2815)],
  ]

  it('are left out wherever they stand: of more than 4,000 such signs, each between two letters, before them and after them, none stays in a name or a sentence but a joiner (U+200C, U+200D) between the two letters', () => {
    const signs = swept()
    expect(signs.length).toBeGreaterThan(4000)
    const stays: string[] = []
    for (const one of signs) {
      for (const [where, text] of [['between', `a${one}b`], ['before', `${one}ab`], ['after', `ab${one}`]]) {
        for (const [what, said] of [['name', ownNameShown(text)], ['sentence', ownSentenceShown(text)]]) if (said !== 'ab') stays.push(`${one.codePointAt(0)!.toString(16)} ${where} in a ${what}`)
      }
    }
    expect(stays).toEqual(['200c between in a name', '200c between in a sentence', '200d between in a name', '200d between in a sentence'])
  })

  it.each(HONEST)('stay where an honest pack writes them: %s is shown as it is written', (_, written) => {
    expect(ownSentenceShown(`Made of ${written} here.`)).toBe(`Made of ${written} here.`)
    expect(ownNameShown(`Pack ${written}`)).toBe(`Pack ${written}`)
  })

  it('keep a joiner between two letters and between two pictures; a joiner at an end, beside a blank or among several in a row is left out', () => {
    expect(ownSentenceShown(HINDI)).toBe(HINDI)
    expect(ownSentenceShown(FAMILY)).toBe(FAMILY)
    expect(ownSentenceShown(`${JOINER}ab${JOINER}`)).toBe('ab')
    expect(ownSentenceShown(`a ${JOINER}b${JOINER} c`)).toBe('a b c')
    expect(ownSentenceShown(`a${JOINER.repeat(3)}b`)).toBe('ab')
    expect(ownSentenceShown(`a${FILLER}${JOINER}b`)).toBe('ab')
  })

  it('leave the Arabic signs that show a number or a mark where they stand', () => {
    for (const code of [0x0600, 0x0601, 0x0602, 0x0603, 0x0604, 0x0605, 0x06dd, 0x070f, 0x0890, 0x0891, 0x08e2]) expect(ownSentenceShown(`a${sign(code)}b`), code.toString(16)).toBe(`a${sign(code)}b`)
  })

  it('leave no blank at an end and no second blank where one stood between two; a blank stays the blank that it is', () => {
    expect(ownSentenceShown(`${FILLER} Gates ${FILLER} and${FILLER} walls ${sign(0x2800)}`)).toBe('Gates and walls')
    expect(ownSentenceShown(`Gates${sign(0xa0)}and  walls`)).toBe(`Gates${sign(0xa0)}and  walls`)
  })

  it('go with half of a pair of surrogates, so that no two halves meet where a sign stood between them', () => {
    expect(ownSentenceShown(`a${String.fromCharCode(0xd83d)}b`)).toBe('ab')
    expect(ownNameShown(`a${String.fromCharCode(0xd83d)}${FILLER}${String.fromCharCode(0xde00)}b`)).toBe('ab')
  })

  it('are out before the cut: 119 of them and a word show the word, and a sentence cut inside a joined emoji ends in a picture and the mark of the cut', () => {
    expect(ownSentenceShown(`${FILLER.repeat(119)}Word`)).toBe('Word')
    expect(ownNameShown(`${FILLER.repeat(119)}Word`)).toBe('Word')
    const cut = ownSentenceShown(`${'s'.repeat(EXTENSION_LIMITS.about - 4)}${FAMILY} and more`)
    expect(cut).toBe(`${'s'.repeat(EXTENSION_LIMITS.about - 4)}${sign(0x1f468)}\u2026`)
  })

  it('tell two packs of one name apart by their folders where one name has a sign more that draws nothing', () => {
    const listed = [pack({ id: 'one', name: 'Kiln' }), pack({ id: 'two', name: `Kiln${FILLER}` })]
    expect(listed.map((one) => packNameAmong(one, listed))).toEqual(['Kiln (one)', 'Kiln (two)'])
  })

  /** What two packs in the folders one and two are called, each beside the other. */
  const calledBeside = (first: string, second: string): string[] => {
    const listed = [pack({ id: 'one', name: first }), pack({ id: 'two', name: second })]
    return listed.map((one) => packNameAmong(one, listed))
  }

  it.each([
    ['a joiner between two letters', 'Kiln', `Ki${JOINER}ln`],
    ['a joiner between every two letters', 'Kiln', ['K', 'i', 'l', 'n'].join(JOINER)],
    ['a selector after an ideograph', `${sign(0x4e00)} pack`, `${sign(0x4e00, 0xfe05)} pack`],
    ['a selector of the fourteenth plane after an ideograph', `${sign(0x4e00)} pack`, `${sign(0x4e00, 0xe0100)} pack`],
    ['the vowel separator after a Mongolian letter', `${sign(0x1820)} pack`, `${sign(0x1820, 0x180e)} pack`],
    ['the selector inside a key cap', `1${sign(0x20e3)} pack`, `1${sign(0xfe0f, 0x20e3)} pack`],
    ['the selector of a picture after a heart', `${sign(0x2764)} pack`, `${sign(0x2764, 0xfe0f)} pack`],
    ['the tag letters of a flag after its black flag', `Kiln ${sign(0x1f3f4)}`, `Kiln ${sign(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)}`],
  ])('tell two packs apart by their folders where their names differ by %s alone, each name shown as it is shown alone', (_, first, second) => {
    expect(calledBeside(first, second)).toEqual([`${first} (one)`, `${second} (two)`])
  })

  it.each([
    ['a Persian name of two joined words', sign(0x0645, 0x06cc, 0x200c, 0x062e, 0x0648, 0x0627, 0x0647, 0x0645), sign(0x06a9, 0x062a, 0x0627, 0x0628)],
    ['a Hindi name with a joiner after its virama', sign(0x0915, 0x094d, 0x200d, 0x0937), sign(0x0915, 0x092e)],
    ['a name of one joined picture', FAMILY, sign(0x1f468)],
  ])('call %s and a plain name beside it by their names alone', (_, honest, plain) => {
    expect(calledBeside(honest, plain)).toEqual([ownNameShown(honest), plain])
  })

  it('show a Persian word of two parts with the non-joiner between them to the unit, as a name and as a sentence', () => {
    const persian = sign(0x06a9, 0x062a, 0x0627, 0x0628, 0x200c, 0x0647, 0x0627)
    expect([ownNameShown(persian), ownSentenceShown(persian)]).toEqual([persian, persian])
  })

  it('tell two packs apart by their folders where their names differ by a non-joiner between two letters alone', () => {
    const joined = `Kiln${sign(0x200c)}yard`
    expect(calledBeside('Kilnyard', joined)).toEqual(['Kilnyard (one)', `${joined} (two)`])
  })
})

describe('the pictures that wait for their reading', () => {
  const waitingOf = (...texts: string[]) => texts.map((text) => ({ of: text.toUpperCase(), text }))

  it('are read one after another in their order, the page given a turn before each and before the first; each artwork that the importer wrote is laid with what it is the picture of, and nothing for a picture that it refused or broke on', async () => {
    const { roads, imported, mostInHand } = standIns((text) => (text === 'b' ? 'nothing' : text === 'c' ? 'throws' : undefined))
    const order: string[] = []
    const laid: string[] = []
    setTimeout(() => order.push('what the page had waiting'))
    await readWaiting(waitingOf('a', 'b', 'c', 'd'), (of, artSvg) => laid.push(`${of}: ${artSvg}`), {
      ...roads,
      read: async (text) => {
        order.push(`reads ${text}`)
        setTimeout(() => order.push(`the page's turn after ${text}`))
        return roads.read(text)
      },
    })
    expect(order.slice(0, 4)).toEqual(['what the page had waiting', 'reads a', "the page's turn after a", 'reads b'])
    expect([imported, mostInHand(), laid]).toEqual([['a', 'b', 'c', 'd'], 1, ['A: artwork of a', 'D: artwork of d']])
  })

  it('let each text go when its turn comes, and no further picture is read once the list is emptied', async () => {
    const waiting = waitingOf('a', 'b', 'c', 'd')
    const { roads, imported } = standIns()
    const stillWaited: number[] = []
    await readWaiting(
      waiting,
      () => {
        stillWaited.push(waiting.length)
        if (stillWaited.length === 2) waiting.length = 0
      },
      roads,
    )
    expect([imported, stillWaited]).toEqual([['a', 'b'], [3, 2]])
  })

  it('end once they took two seconds together: of five pictures of 900 ms each the importer is handed three, and those it did not reach are let go', async () => {
    const waiting = waitingOf('a', 'b', 'c', 'd', 'e')
    const { roads, imported } = standIns()
    let clock = 0
    await readWaiting(waiting, () => undefined, {
      ...roads,
      read: async (text) => {
        clock += 900
        return roads.read(text)
      },
      now: () => clock,
    })
    expect([imported, waiting]).toEqual([['a', 'b', 'c'], []])
  })
})

describe('the sentence of a pack as it is shown', () => {
  const MOST = EXTENSION_LIMITS.about

  it('is one line of what a person sees: no line break, no letter that nobody sees and no mark that turns the words after it', () => {
    expect(ownSentenceShown('A first\u200b pack\nto \u202ecopy.')).toBe('A first pack to copy.')
  })

  it('is as long as the server takes one at the most, whatever a server sends: a longer one is cut and says so by its last character', () => {
    expect(ownSentenceShown('s'.repeat(MOST))).toBe('s'.repeat(MOST))
    const cut = ownSentenceShown('s'.repeat(100_000))
    expect([cut.length, cut]).toEqual([MOST, `${'s'.repeat(MOST - 1)}\u2026`])
  })

  it('is none where nothing of it shows, and where what came is no text', () => {
    for (const nothing of ['', '   ', '\u200b\u2060', '\u2800', 7, null, undefined, ['A list.'], { about: 'A record.' }]) expect(ownSentenceShown(nothing), JSON.stringify(nothing)).toBe('')
  })
})
