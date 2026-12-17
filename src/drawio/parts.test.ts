import { describe, expect, it } from 'vitest'
import { wordsOfHtml } from './label'
import { styleOf } from './style'

describe('the words of an HTML label', () => {
  it('drops tags, reads a br as a line break and leaves what only looks like a tag', () => {
    expect(wordsOfHtml('<p style="x">Alpha</p><BR/>Beta<br >Gamma<brx>Delta')).toBe('Alpha\n\nBeta\nGammaDelta')
    expect(wordsOfHtml('1 < 2 and 3 > 2, a <= b')).toBe('1 < 2 and 3 > 2, a <= b')
  })

  it('reads a reference once: words that spell a tag or a reference after that stay words', () => {
    expect(wordsOfHtml('&lt;b&gt; &amp;lt; &amp;amp; &nbsp;&quot;&apos; &copy; &')).toBe('<b> &lt; &amp; "\' &copy; &')
  })

  it('leaves a tag that never closes as words, in one pass however many begin', () => {
    const open = '<a href='.repeat(50_000)
    expect(wordsOfHtml(open)).toBe(open)
    expect(wordsOfHtml(`<i>${open}`)).toBe(open)
  })
})

describe('the style of a cell', () => {
  it('takes the outline from the key shape, or else from the first word', () => {
    expect(styleOf('whiteSpace=wrap;html=1;', true)).toMatchObject({ outline: 'plain', rounded: false, html: true })
    expect(styleOf('text;ellipse;', true).outline).toBe('text')
    expect(styleOf('trapezoid;ellipse;', true).outline).toBe('other')
    expect(styleOf('rhombus;shape=ellipse;', true).outline).toBe('ellipse')
    expect(styleOf('shape=mxgraph.flowchart.start', true).outline).toBe('icon')
    expect(styleOf('group', true).outline).toBe('group')
    expect(styleOf('rounded=1;image=x', true).outline).toBe('picture')
  })

  it('reads a style that is not whole up to its last whole key', () => {
    expect(styleOf('rounded=1;ellip', false)).toMatchObject({ outline: 'plain', rounded: true })
    expect(styleOf('ellipse', false).outline).toBe('plain')
  })
})
