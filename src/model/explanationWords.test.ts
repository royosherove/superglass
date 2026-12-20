import { describe, expect, it } from 'vitest'
import { jpegComment, jpegHead, photoAddress, SMALL_JPEG } from '../art/testing/madePhotos'
import { PICTURE_TOO_LARGE, PICTURE_UNSIZED } from '../art/notHandedSays'
import { EXPLAIN_LIMITS, linkOf } from './explanationRead'
import { explanationHtml, explanationLines, explanationMarkdown } from './explanationWords'
import type { ExplanationBlock } from './types'

/** Escapers that show where a person's words went: every word is wrapped, so a missed one is seen. */
const md = { level: 4, text: (words: string) => words.replace(/[*<]/g, (mark) => `\\${mark}`) }
const html = { level: 4, text: (words: string) => words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;') }

const PNG = `data:image/png;base64,iVBORw0KGgo${'A'.repeat(40)}`

const text = (...runs: Array<string | { text: string; strong?: true; em?: true; code?: true; link?: string }>): ExplanationBlock => ({
  block: 'text',
  runs: runs.map((run) => (typeof run === 'string' ? { text: run } : run)),
})

/**
 * The first link of a written line as a reader of Markdown takes it: a sign behind a backslash is the address's
 * own, a bracket that opens is closed again, and the first bracket that closes none ends the link. The address
 * as it is read, and what the reader finds after the link.
 */
function linkRead(line: string): { address: string; after: string } {
  let address = ''
  let open = 0
  let at = line.indexOf('](') + 2
  for (; at < line.length; at++) {
    const mark = line[at]
    if (mark === '\\' && /[!-/:-@[-`{-~]/.test(line[at + 1] ?? '')) address += line[++at]
    else if (mark === ')' && open-- === 0) break
    else {
      if (mark === '(') open++
      address += mark
    }
  }
  return { address, after: line.slice(at + 1) }
}

describe('an explanation as Markdown', () => {
  it('writes a paragraph as its words', () => {
    expect(explanationMarkdown([text('Routes every call.')], md)).toEqual(['Routes every call.'])
  })

  it('sets a heading at the level it was asked for', () => {
    expect(explanationMarkdown([{ block: 'heading', runs: [{ text: 'Why' }] }], md)).toEqual(['#### Why'])
  })

  it('never writes a heading past the sixth level', () => {
    expect(explanationMarkdown([{ block: 'heading', runs: [{ text: 'Why' }] }], { ...md, level: 9 })).toEqual(['###### Why'])
  })

  it('writes a list with a dash an item', () => {
    expect(explanationMarkdown([{ block: 'list', ordered: false, items: [[{ text: 'one' }], [{ text: 'two' }]] }], md)).toEqual(['- one\n- two'])
  })

  it('numbers an ordered list', () => {
    expect(explanationMarkdown([{ block: 'list', ordered: true, items: [[{ text: 'one' }], [{ text: 'two' }]] }], md)).toEqual(['1. one\n2. two'])
  })

  it('marks bold and italic words, the marks hugging the words', () => {
    expect(explanationMarkdown([text({ text: 'bold ', strong: true }, { text: 'slanted', em: true })], md)).toEqual(['**bold** *slanted*'])
  })

  it('writes code between backticks', () => {
    expect(explanationMarkdown([text({ text: 'npm test', code: true })], md)).toEqual(['`npm test`'])
  })

  it('writes code that holds a backtick as escaped words', () => {
    expect(explanationMarkdown([text({ text: 'a`*b', code: true })], md)).toEqual(['a`\\*b'])
  })

  it('keeps a link to a web address as a link', () => {
    expect(explanationMarkdown([text({ text: 'the wiki', link: 'https://wiki.example.com/a' })], md)).toEqual(['[the wiki](https://wiki.example.com/a)'])
  })

  it('writes one link for neighbours of one address', () => {
    expect(explanationMarkdown([text({ text: 'the ', link: 'https://x.example/' }, { text: 'wiki', link: 'https://x.example/', strong: true })], md)).toEqual(['[the **wiki**](https://x.example/)'])
  })

  it('keeps only the words of a link no reader may follow', () => {
    expect(explanationMarkdown([text({ text: 'press', link: 'javascript:alert(1)' })], md)).toEqual(['press'])
  })

  it('writes a backslash of an address behind a backslash of its own, as it writes a bracket', () => {
    expect(explanationMarkdown([text({ text: 'write to us', link: 'mailto:a@b.example\\)c' }, ' today')], md)).toEqual(['[write to us](mailto:a@b.example\\\\\\)c) today'])
  })

  it.each([
    ['a backslash before a bracket that closes, in a mailbox', 'mailto:a@b.example\\)c'],
    ['a backslash before a bracket that closes, in a web address', 'https://a.example/?q=\\)c'],
    ['two backslashes before a bracket that closes', 'mailto:a@b.example\\\\)c'],
    ['a backslash before a bracket that opens', 'https://a.example/#f\\(c'],
    ['a backslash at its end', 'mailto:a@b.example\\'],
    ['a backslash between two letters', 'https://a.example/?q=a\\b'],
    ['a pair of brackets', 'https://a.example/wiki/Factory_(plant)'],
    ['a mailbox', 'mailto:team@a.example'],
  ])('a reader of Markdown ends the link where the address ends: %s', (_, address) => {
    const [line] = explanationMarkdown([text({ text: 'the words', link: address }, ' and the rest')], md)
    expect(linkRead(line)).toEqual({ address: linkOf(address)?.href, after: ' and the rest' })
  })

  it('writes an address that holds no backslash as before: a bracket behind a backslash, a mailbox as it is', () => {
    const blocks = [text({ text: 'the page', link: 'https://a.example/wiki/Factory_(plant)' }, ' ', { text: 'the team', link: 'mailto:team@a.example' })]
    expect(explanationMarkdown(blocks, md)).toEqual(['[the page](https://a.example/wiki/Factory_\\(plant\\)) [the team](mailto:team@a.example)'])
  })

  it('escapes a person\'s marks through the format\'s own writer', () => {
    expect(explanationMarkdown([text('*x* <b>')], md)).toEqual(['\\*x\\* \\<b>'])
  })

  it('says a picture by what it shows', () => {
    expect(explanationMarkdown([{ block: 'picture', src: PNG, alt: 'The gateway' }], md)).toEqual(['(picture: The gateway)'])
  })

  it('leaves out a block with no words', () => {
    expect(explanationMarkdown([text(''), text('Said.')], md)).toEqual(['Said.'])
  })

  it('writes an explanation at its limits', () => {
    const full: ExplanationBlock[] = Array.from({ length: EXPLAIN_LIMITS.blocks }, () => text('w'.repeat(EXPLAIN_LIMITS.text / EXPLAIN_LIMITS.blocks)))
    expect(explanationMarkdown(full, md)).toHaveLength(EXPLAIN_LIMITS.blocks)
  })
})

describe('an explanation as HTML', () => {
  it('writes a paragraph, a heading and a list as elements', () => {
    const blocks: ExplanationBlock[] = [{ block: 'heading', runs: [{ text: 'Why' }] }, text('Because.'), { block: 'list', ordered: true, items: [[{ text: 'one' }]] }]
    expect(explanationHtml(blocks, html)).toEqual(['<h4>Why</h4>', '<p>Because.</p>', '<ol><li>one</li></ol>'])
  })

  it('marks bold, italic and code', () => {
    expect(explanationHtml([text({ text: 'a', strong: true }, { text: 'b', em: true }, { text: 'c', code: true })], html)).toEqual(['<p><strong>a</strong><em>b</em><code>c</code></p>'])
  })

  it('keeps a link to a mailbox as a link', () => {
    expect(explanationHtml([text({ text: 'write', link: 'mailto:a@example.com' })], html)).toEqual(['<p><a href="mailto:a@example.com">write</a></p>'])
  })

  it('makes no link of an address no reader may follow', () => {
    expect(explanationHtml([text({ text: 'press', link: 'javascript:alert(1)' })], html)).toEqual(['<p>press</p>'])
  })

  it('makes no element of a person\'s words', () => {
    expect(explanationHtml([text('<script>alert(1)</script>')], html)).toEqual(['<p>&lt;script>alert(1)&lt;/script></p>'])
  })

  it('shows an embedded picture as itself, with what it shows', () => {
    expect(explanationHtml([{ block: 'picture', src: PNG, alt: 'The "gateway"' }], html)).toEqual([`<p><img src="${PNG}" alt="The &quot;gateway&quot;"></p>`])
  })

  it('says a picture that is not there by its words', () => {
    expect(explanationHtml([{ block: 'picture', alt: 'The gateway' }], html)).toEqual(['<p>(picture: The gateway)</p>'])
  })

  it('never shows a picture from an address', () => {
    expect(explanationHtml([{ block: 'picture', src: 'https://example.com/a.png', alt: '' }], html)).toEqual(['<p>(picture)</p>'])
  })

  it('writes no picture that says no size and none of more pixels than a page draws: its words, and what the page says in its place', () => {
    const unsized = photoAddress(Uint8Array.from([0xff, 0xd8, ...jpegComment(40), ...jpegComment(40)]), 'image/jpeg')
    const huge = photoAddress(jpegHead(20_000, 20_000), 'image/jpeg')
    expect(explanationHtml([{ block: 'picture', src: unsized, alt: 'The "gateway"' }], html)).toEqual([`<p>(picture: The &quot;gateway&quot;) ${PICTURE_UNSIZED}</p>`])
    expect(explanationHtml([{ block: 'picture', src: huge, alt: '' }], html)).toEqual([`<p>(picture) ${PICTURE_TOO_LARGE}</p>`])
  })

  it('writes a photo that says a size within that bound', () => {
    expect(explanationHtml([{ block: 'picture', src: SMALL_JPEG, alt: 'The gateway' }], html)).toEqual([`<p><img src="${SMALL_JPEG}" alt="The gateway"></p>`])
  })
})

describe('an explanation as plain lines', () => {
  it('writes a line a paragraph, a heading and a list\'s item, with no mark', () => {
    const blocks: ExplanationBlock[] = [
      { block: 'heading', runs: [{ text: 'Why' }] },
      text({ text: 'bold', strong: true }, ' words'),
      { block: 'list', ordered: false, items: [[{ text: 'one' }], [{ text: 'two' }]] },
      { block: 'list', ordered: true, items: [[{ text: 'first' }]] },
      { block: 'picture', src: PNG, alt: 'The gateway' },
    ]
    expect(explanationLines(blocks)).toEqual(['Why', 'bold words', '- one', '- two', '1. first', '(picture: The gateway)'])
  })
})
