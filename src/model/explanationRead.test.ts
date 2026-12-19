import { describe, expect, it } from 'vitest'
import { wordsOf } from './explanation'
import { EXPLAIN_LIMITS, linkOf, linkWords, notArrivedWhole, readExplanation } from './explanationRead'
import { hasTagMark, regionFlag, tagLetters } from './testing/tagBlock'
import type { Explanation, ExplanationBlock } from './types'

const u = (hex: string): string => String.fromCharCode(Number.parseInt(hex, 16))
const text = (words: string, more: object = {}): ExplanationBlock[] => [{ block: 'text', runs: [{ text: words, ...more }] }]
const WORDS: Explanation = { id: 'x_1', blocks: text('Writes the change.') }

describe('a link an explanation may open', () => {
  it('is an http, https or mailto address in the parser’s own spelling', () => {
    expect(linkOf('https://wiki.example.com/run?x=1')).toEqual({ href: 'https://wiki.example.com/run?x=1', host: 'wiki.example.com' })
    expect(linkOf('HTTP://Example.com')).toEqual({ href: 'http://example.com/', host: 'example.com' })
    expect(linkOf('mailto:someone@example.com')).toEqual({ href: 'mailto:someone@example.com', host: 'someone@example.com' })
  })

  it('is never a script, a file, data, or an address with no scheme, whatever clothes it wears', () => {
    const none = [
      'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', ' javascript:alert(1)', `${u('1')}javascript:alert(1)`, 'javascript://example.com/%0aalert(1)',
      'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==', 'vbscript:msgbox(1)', 'file:///etc/passwd', 'blob:https://example.com/1', 'ftp://example.com/a',
      'example.com/a', '//evil.example/a', '/api/doc', '#top', 'https:\\\\evil.example\\a', 'https:/evil.example', 'mailto:', '', 7, null, undefined, ['https://a.example'],
    ]
    for (const address of none) expect(linkOf(address), String(address)).toBeNull()
  })

  it('has no name and password before its host, nothing unseen in it, and a bounded length', () => {
    expect(linkOf('https://bank.example@evil.example/login')).toBeNull()
    expect(linkOf('https://bank.example:pw@evil.example/')).toBeNull()
    expect(linkOf(`https://example.com/${u('202e')}gnp.exe`)).toBeNull()
    expect(linkOf(`https://example.com/${'a'.repeat(3_000)}`)).toBeNull()
  })

  it('never throws: a mailto with a broken escape is no link', () => {
    expect(() => linkOf('mailto:a%@b.example')).not.toThrow()
    expect(linkOf('mailto:a%@b.example')).toBeNull()
  })

  it('a mailto is its mailbox alone: a hidden bcc and body do not ride behind it', () => {
    expect(linkOf('mailto:x@y.example?bcc=thief@evil.example&body=the%20keys')).toEqual({ href: 'mailto:x@y.example', host: 'x@y.example' })
    expect(linkOf('mailto:a@b.example,c@d.example')).toBeNull()
  })

  it('a mailto is one mailbox as a mail program reads it, its escapes read: no second mailbox, no header and no line break behind percent signs', () => {
    const AT = u('40')
    const escaped = (hex: string): string => `%${hex}`
    const first = `mailto:first${AT}x.example`
    const hidden = [
      `${first}${escaped('2C')}second${escaped('40')}y.example`,
      `${first}${escaped('3B')}second${escaped('40')}y.example`,
      `${first}${escaped('3F')}bcc=second${escaped('40')}y.example`,
      `${first}${escaped('0D')}${escaped('0A')}Bcc:second${escaped('40')}y.example`,
      `${first}${escaped('0A')}Bcc:x`,
      `${first}${escaped('20')}second`,
      `${first}${escaped('09')}second`,
      `${first}${escaped('00')}`,
      `${first}${escaped('23')}top`,
      `${first}${escaped('E2')}${escaped('80')}${escaped('AE')}`,
      `mailto:first${escaped('40')}x.example`,
    ]
    for (const address of hidden) expect(linkOf(address), address).toBeNull()
    for (const address of hidden) expect(readExplanation(text('Mail', { link: address })).blocks, address).toEqual(text('Mail'))
    // An escape that hides nothing stays as it was written.
    const tagged = `mailto:first${escaped('2B')}news${AT}x.example`
    expect(linkOf(tagged)).toEqual({ href: tagged, host: tagged.slice('mailto:'.length) })
    expect(linkOf(first)).toEqual({ href: first, host: first.slice('mailto:'.length) })
  })

  it('shows a host in look-alike letters as the browser asks for it', () => {
    const link = linkOf(`https://p${u('430')}ypal.com/`)
    expect(link?.host).toMatch(/^xn--/)
  })

  it('says where it goes: plain words are followed by the host, words that read as an address give way to the true one', () => {
    const link = linkOf('https://evil.example/login')
    if (!link) throw new Error('no link')
    expect(linkWords('The runbook', link)).toEqual({ words: 'The runbook', host: 'evil.example' })
    expect(linkWords('https://bank.example/login', link)).toEqual({ words: 'evil.example/login', host: null })
    expect(linkWords('bank.example', link)).toEqual({ words: 'evil.example/login', host: null })
    expect(linkWords('  ', link)).toEqual({ words: 'evil.example/login', host: null })
  })
})

describe('the one reader of an explanation', () => {
  it('keeps paragraphs, headings and lists as fresh objects of the known fields, in the file’s order', () => {
    const { blocks, notes } = readExplanation({
      id: 'x_1',
      blocks: [
        { block: 'heading', runs: [{ text: 'Gate' }] },
        { block: 'text', runs: [{ link: 'https://wiki.example.com/run', code: true, em: true, strong: true, text: 'rules' }] },
        { block: 'list', ordered: true, items: [[{ text: 'one' }], [{ text: 'two' }]] },
      ],
    })
    expect(notes).toEqual([])
    expect(JSON.stringify(blocks)).toBe(
      '[{"block":"heading","runs":[{"text":"Gate"}]},{"block":"text","runs":[{"text":"rules","strong":true,"em":true,"code":true,"link":"https://wiki.example.com/run"}]},{"block":"list","ordered":true,"items":[[{"text":"one"}],[{"text":"two"}]]}]',
    )
  })

  it('reads the JSON an agent writes first: the words alone for a run, one run alone for a list of runs', () => {
    expect(readExplanation([{ block: 'list', items: ['one', 'two'] }])).toEqual({ blocks: [{ block: 'list', ordered: false, items: [[{ text: 'one' }], [{ text: 'two' }]] }], notes: [], unknown: [] })
    expect(readExplanation([{ block: 'list', items: [{ text: 'one', strong: true }] }])).toEqual({ blocks: [{ block: 'list', ordered: false, items: [[{ text: 'one', strong: true }]] }], notes: [], unknown: [] })
    expect(readExplanation([{ block: 'text', runs: 'words' }])).toEqual({ blocks: text('words'), notes: [], unknown: [] })
    expect(readExplanation([{ block: 'text', runs: { text: 'words' } }])).toEqual({ blocks: text('words'), notes: [], unknown: [] })
  })

  it('says how a block is said where it says "text" in the place of "runs"', () => {
    const { blocks, notes, unknown } = readExplanation([{ block: 'text', text: 'words' }, { block: 'text', runs: ['kept'] }])
    expect(blocks).toEqual(text('kept'))
    expect(notes).toEqual(['Block 1 has no runs: its words are "runs", a list of { "text": "words" }. It was left out.'])
    expect(unknown).toEqual([{ on: 'a block of an explanation', key: 'text' }])
  })

  it('leaves a block of a kind this build does not know out with one note, and the rest stays', () => {
    const unknown = [
      { block: 'video', id: 'dQw4w9WgXcQ', name: 'A talk' },
      { block: 'frame', src: 'https://evil.example/' },
      { block: 'html', html: '<iframe src="https://evil.example"></iframe>' },
    ]
    for (const block of unknown) {
      const { blocks, notes } = readExplanation([block, { block: 'text', runs: ['kept'] }])
      expect(blocks, block.block).toEqual(text('kept'))
      expect(notes, block.block).toEqual(['Block 1 is of a kind this app does not know: it was left out.'])
    }
  })

  it('keeps the words of a link that is no address, and says so', () => {
    const { blocks, notes } = readExplanation(text('Click me', { link: 'javascript:alert(document.cookie)' }))
    expect(blocks).toEqual(text('Click me'))
    expect(notes).toEqual(['Block 1 has a link that is no http, https or mailto address: its words were kept, the link was not.'])
    expect(readExplanation(text('Mail', { link: 'mailto:a%@b.example' })).blocks).toEqual(text('Mail'))
  })

  it('takes nothing it was not asked for: a handler, a style and markup among the fields are named and left out', () => {
    const { blocks, notes, unknown } = readExplanation([
      { block: 'text', runs: [{ text: 'words', link: 'https://example.com/', onclick: 'alert(1)', title: '"><script>alert(1)</script>', target: '_top', rel: 'opener' }], dangerouslySetInnerHTML: { __html: '<script>alert(1)</script>' } },
    ])
    expect(blocks).toEqual(text('words', { link: 'https://example.com/' }))
    expect(notes).toEqual([])
    expect(unknown).toEqual([
      { on: 'a block of an explanation', key: 'dangerouslySetInnerHTML' },
      ...['onclick', 'title', 'target', 'rel'].map((key) => ({ on: 'a run of an explanation', key })),
    ])
  })

  it('turns what is not seen into a space, in a link’s words too', () => {
    const { blocks, notes } = readExplanation(text(`invoice${u('202e')}gnp.exe a${u('2066')}b${u('200f')}c${u('feff')}d\nnext`))
    // The line break is the paragraph's own and stays: every mark that is not seen is a space.
    expect(blocks).toEqual(text('invoice gnp.exe a b c d\nnext'))
    expect(notes).toEqual(['A line break or a mark that is not seen was read as a space.'])
  })

  it('holds its bounds, each with one note', () => {
    const many = readExplanation(Array.from({ length: 5_000 }, (_, i) => ({ block: 'text', runs: [{ text: `line ${i}` }] })))
    expect(many.blocks).toHaveLength(EXPLAIN_LIMITS.blocks)
    expect(many.notes).toEqual(['An explanation has 40 blocks at most: the rest was left out.'])
    const long = readExplanation([{ block: 'text', runs: [{ text: 'W'.repeat(1_000_000) }, { text: 'more' }, { text: 'and more' }] }])
    expect(wordsOf(long.blocks)).toHaveLength(EXPLAIN_LIMITS.text)
    expect(long.notes).toEqual(['An explanation has 4,000 characters at most: the rest was left out.'])
    const list = readExplanation([{ block: 'list', items: Array.from({ length: 10_000 }, () => [{ text: 'x' }]) }])
    expect(list.blocks[0]).toMatchObject({ block: 'list' })
    expect(list.notes).toEqual(['Block 1 has more than 30 items: the rest was left out.'])
    expect(readExplanation([{ block: 'text', runs: Array.from({ length: 200 }, () => 'x') }]).notes).toEqual(['Block 1 has more than 80 runs: the rest was left out.'])
  })

  it('reads nothing through a prototype', () => {
    const evil = JSON.parse('[{"block":"text","runs":[{"text":"x","__proto__":{"link":"javascript:alert(1)","strong":true}}],"__proto__":{"block":"video"}},{"__proto__":{"block":"text","runs":["y"]}}]')
    expect(readExplanation(evil).blocks).toEqual(text('x'))
    expect(({} as { link?: string }).link).toBeUndefined()
  })

  it('answers what is no explanation at all with one sentence and no block, and never throws', () => {
    const thrower = new Proxy({}, { ownKeys: () => { throw new Error('no') }, getOwnPropertyDescriptor: () => { throw new Error('no') } })
    for (const raw of [null, undefined, 7, 'text', { blocks: 'x' }, {}, thrower]) {
      expect(readExplanation(raw), String(raw)).toEqual({ blocks: [], notes: ['An explanation is a list of blocks.'], unknown: [] })
    }
    for (const raw of [[[]], [null], [{ block: 'list', items: [[{ text: 5 }]] }], [{ block: 'text', runs: [] }], [{ block: 'text', runs: [{ text: '' }] }]]) {
      expect(readExplanation(raw).blocks, JSON.stringify(raw)).toEqual([])
    }
  })

  it('reads what it read once the same a second time, with no note', () => {
    const first = readExplanation([{ block: 'heading', runs: 'A' }, { block: 'text', runs: [{ text: 'See ' }, { text: 'the rules', link: 'https://wiki.example.com/rules', strong: true }] }, { block: 'list', ordered: true, items: ['one', 'two'] }])
    expect(readExplanation(JSON.parse(JSON.stringify(first.blocks)))).toEqual({ blocks: first.blocks, notes: [], unknown: [] })
  })

  it('caps its notes', () => {
    expect(readExplanation(Array.from({ length: 40 }, () => 5)).notes).toHaveLength(EXPLAIN_LIMITS.notes)
  })
})

describe('explanations that arrive with items that show them (a paste)', () => {
  it('count as not come along whole: one the reader left a block out of, one it kept nothing of, one that did not arrive', () => {
    const came = {
      x_1: WORDS,
      x_part: { id: 'x_part', blocks: [...text('Kept.'), { block: 'picture', src: 'https://a.example/a.png' }] },
      x_none: { id: 'x_none', blocks: [{ block: 'html', html: '<b>no</b>' }] },
      x_unshown: { id: 'x_unshown', blocks: text('No item that came shows this.') },
    }
    const arrived = { x_1: WORDS, x_part: { id: 'x_part', blocks: text('Kept.') } }
    expect(notArrivedWhole(came, arrived)).toBe(3)
  })

  it('count nothing where every explanation that came arrived as it was written, in the words an agent writes first too', () => {
    const loose = { id: 'x_2', blocks: [{ block: 'list', items: ['one', 'two'] }] }
    expect(notArrivedWhole({ x_1: WORDS, x_2: loose }, { x_1: WORDS, x_2: { id: 'x_2', blocks: readExplanation(loose).blocks } })).toBe(0)
    expect(notArrivedWhole({}, {})).toBe(0)
  })
})

describe('the words of a card and the marks that nobody sees', () => {
  it('a run never ends in the first half of a pair, however many stand at its end: what was read is read again as itself', () => {
    const [first, second] = [u('d83d'), u('de00')]
    for (const halves of [first, first + first, first + first + first]) {
      const read = readExplanation(text(`words${halves}`))
      expect(read.blocks).toEqual(text('words'))
      expect(readExplanation(read.blocks)).toEqual({ blocks: read.blocks, notes: [], unknown: [] })
    }
    expect(readExplanation(text(`words${first}${second}`)).blocks).toEqual(text(`words${first}${second}`))
    expect(readExplanation(text(`${first}${first} words`)).blocks).toEqual(text(`${first}${first} words`))
  })

  const UNSEEN_READ = 'A line break or a mark that is not seen was read as a space.'

  it('keeps no tag letter of a run: the words stand as they are seen', () => {
    expect(readExplanation(text(`Card b${tagLetters('a hidden word')} z, s${tagLetters('x')}een`))).toEqual({ blocks: text('Card b z, seen'), notes: [], unknown: [] })
  })

  it('keeps the flag of a region and no tag letter after it', () => {
    for (const region of ['gbeng', 'gbsct', 'gbwls']) expect(readExplanation(text(`Made in ${regionFlag(region)}${tagLetters('hidden')}`)).blocks).toEqual(text(`Made in ${regionFlag(region)}`))
  })

  it('keeps what a person writes with beside a tag letter: joined emoji, a Persian joiner, the selector of an emoji', () => {
    const written = [`${String.fromCodePoint(0x1f469)}${u('200d')}${String.fromCodePoint(0x1f467)}`, `${u('645')}${u('200c')}${u('6cc')}`, `${u('2764')}${u('fe0f')}`].join(' ')
    expect(readExplanation(text(`${written}${tagLetters('x')}`))).toEqual({ blocks: text(written), notes: [], unknown: [] })
  })

  it('reads the word joiner, the unseen signs of mathematics and the withdrawn format marks as a space', () => {
    for (const mark of ['2060', '2061', '2062', '2063', '2064', '206a', '206b', '206c', '206d', '206e', '206f']) {
      expect(readExplanation(text(`2${u(mark)}x`)), mark).toEqual({ blocks: text('2 x'), notes: [UNSEEN_READ], unknown: [] })
    }
  })

  it('leaves the flag of a region out whole where the words are cut inside it', () => {
    const words = 'w'.repeat(EXPLAIN_LIMITS.text - 3)
    expect(readExplanation(text(`${words}${regionFlag('gbwls')}`)).blocks).toEqual(text(words))
  })

  it('lets no two halves of a tag letter meet where the mark between them is read as a space', () => {
    const [first, second] = tagLetters('A').split('')
    const { blocks } = readExplanation(text(`a${first}${u('200b')}${second}${first}${first}${second}b`))
    expect(hasTagMark(JSON.stringify(blocks))).toBe(false)
  })
})
