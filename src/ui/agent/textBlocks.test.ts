import { describe, expect, it } from 'vitest'
import { parseRichText, parseSpans } from './textBlocks'

describe('what the agent wrote, as blocks', () => {
  it('splits paragraphs on blank lines and joins wrapped lines', () => {
    expect(parseRichText('I added a review agent\nbetween the two.\n\nAsk me for more.')).toEqual([
      { type: 'paragraph', spans: [{ text: 'I added a review agent between the two.' }] },
      { type: 'paragraph', spans: [{ text: 'Ask me for more.' }] },
    ])
    expect(parseRichText('')).toEqual([])
    expect(parseRichText('\n\n  \n')).toEqual([])
  })

  it('reads simple lists, bulleted and numbered', () => {
    expect(parseRichText('What changed:\n- `n14` Review agent\n* a connector\n  from Pull request\n\n3. third\n4) fourth')).toEqual([
      { type: 'paragraph', spans: [{ text: 'What changed:' }] },
      { type: 'list', ordered: false, start: 1, items: [[{ text: 'n14', code: true }, { text: ' Review agent' }], [{ text: 'a connector' }, { text: ' from Pull request' }]] },
      { type: 'list', ordered: true, start: 3, items: [[{ text: 'third' }], [{ text: 'fourth' }]] },
    ])
  })

  it('keeps code as it was typed, fenced or inline, finished or still arriving', () => {
    expect(parseRichText('Run:\n```bash\nsuperglass undo checkout\n  --all\n```\nDone.')).toEqual([
      { type: 'paragraph', spans: [{ text: 'Run:' }] },
      { type: 'code', text: 'superglass undo checkout\n  --all' },
      { type: 'paragraph', spans: [{ text: 'Done.' }] },
    ])
    // The closing fence has not arrived yet: everything so far is code.
    expect(parseRichText('```\n- not a list\n**not bold**')).toEqual([{ type: 'code', text: '- not a list\n**not bold**' }])
  })

  it('turns headings into small titles', () => {
    expect(parseRichText('## What changed ##\nTwo things.')).toEqual([
      { type: 'heading', spans: [{ text: 'What changed' }] },
      { type: 'paragraph', spans: [{ text: 'Two things.' }] },
    ])
  })

  it('marks code and strong runs, and leaves stray marks alone', () => {
    expect(parseSpans('Use `layout` on **every layer** now')).toEqual([{ text: 'Use ' }, { text: 'layout', code: true }, { text: ' on ' }, { text: 'every layer', strong: true }, { text: ' now' }])
    expect(parseSpans('a ` b')).toEqual([{ text: 'a ` b' }])
    expect(parseSpans('2 ** 3 ** 4')).toEqual([{ text: '2 ** 3 ** 4' }])
    expect(parseSpans('`**kept**`')).toEqual([{ text: '**kept**', code: true }])
  })

  it('never produces markup: tags are text like any other', () => {
    const blocks = parseRichText('<img src=x onerror=alert(1)>\n\n<script>alert(1)</script>')
    expect(blocks).toEqual([
      { type: 'paragraph', spans: [{ text: '<img src=x onerror=alert(1)>' }] },
      { type: 'paragraph', spans: [{ text: '<script>alert(1)</script>' }] },
    ])
  })
})
