import { describe, expect, it } from 'vitest'
import { labelOf, wordsOfHtml } from './label'
import { box, cell, drawn, geometry, holdsOfEveryFixture, opened, wrapped } from './testing/file'

const mark = (code: number): string => String.fromCodePoint(code)

/** Every text that a row hands to the walk, which the last row of the walk then holds too. */
const read: string[] = []

const words = (html: string): string => {
  read.push(html)
  return wordsOfHtml(html)
}

/** How many lines a text has. */
const lines = (text: string): number => text.split('\n').length

describe('the lines of an HTML label', () => {
  it('puts each block on a line of its own, in small and in capital letters, with attributes, one inside another', () => {
    expect(words('<div>Alpha</div><div>Beta</div>')).toBe('Alpha\nBeta')
    expect(words('<DIV CLASS="x">Alpha</DIV><P style="color:red">Beta</P>')).toBe('Alpha\nBeta')
    expect(words('<div><div><p>Alpha</p></div></div><div><p>Beta</p></div>')).toBe('Alpha\nBeta')
    expect(words('<h1>Alpha</h1>Beta<h6>Gamma</h6>')).toBe('Alpha\nBeta\nGamma')
    expect(words('<blockquote>Alpha</blockquote><pre>Beta</pre>Gamma')).toBe('Alpha\nBeta\nGamma')
    expect(words('Alpha<hr>Beta<HR/>Gamma')).toBe('Alpha\nBeta\nGamma')
  })

  it('breaks no line at a tag whose name only begins as a block does', () => {
    expect(words('Alpha<divx>Beta</divx><prefix>Gamma<h7>Delta')).toBe('AlphaBetaGammaDelta')
  })

  it('reads each br as a line break: two in a row leave an empty line', () => {
    expect(words('Alpha<br><br>Beta')).toBe('Alpha\n\nBeta')
    expect(words('<div>Alpha</div><div><br></div><div>Beta</div>')).toBe('Alpha\n\nBeta')
  })

  it('puts each list item on a line of its own with no mark in front of it, in a list with numbers as in one without', () => {
    expect(words('<ul><li>Alpha</li><li>Beta</li><li>Gamma</li></ul>')).toBe('Alpha\nBeta\nGamma')
    expect(words('<ol><li>Alpha</li><li>Beta</li><li>Gamma</li></ol>')).toBe('Alpha\nBeta\nGamma')
  })

  it('puts the cells of a table row side by side on one line', () => {
    expect(words('<table><tbody><tr><td>Alpha</td><td>Beta</td></tr><tr><th>Gamma</th><th>Delta</th></tr></tbody></table>')).toBe('Alpha Beta\nGamma Delta')
  })

  it('keeps the words of a link and nothing of an attribute, and nothing of an image', () => {
    const html = '<a href="https://links.example/page" title="Tip">Alpha</a> <img src="https://pictures.example/mark.png" alt="Mark"><span data-note="Zeta">Beta</span>'
    expect(words(html)).toBe('Alpha Beta')
  })

  it('ends a tag at its first closing mark, also inside a quoted attribute', () => {
    expect(words('<a title="x>y">Alpha</a>')).toBe('y">Alpha')
  })

  it('drops what stands in a script, in a style and in a comment, and keeps the words after their end', () => {
    expect(words('<script>var a = 1</script>Alpha')).toBe('Alpha')
    expect(words('<style>p { color: red }</style>Alpha')).toBe('Alpha')
    expect(words('Alpha<!-- a note -->Beta')).toBe('AlphaBeta')
    expect(words('<SCRIPT type="x">a</SCRIPT >Alpha')).toBe('Alpha')
    expect(words('<Style >a</sTyle\n>Alpha')).toBe('Alpha')
    expect(words('<script>a</scripts>b</script>Alpha')).toBe('Alpha')
  })

  it('drops everything after a script, a style or a comment that has no end', () => {
    expect(words('Alpha<script>a<b>Beta</b>')).toBe('Alpha')
    expect(words('Alpha<style>a<b>Beta</b>')).toBe('Alpha')
    expect(words('Alpha<!-- a <b>Beta</b>')).toBe('Alpha')
    expect(words('Alpha<script')).toBe('Alpha')
    expect(words('Alpha<style a')).toBe('Alpha')
    expect(words('Alpha<script>a</script')).toBe('Alpha')
  })

  it('lets whichever of a script, a style and a comment began first run to its own end', () => {
    expect(words('<script><!-- </script>Alpha-->Beta')).toBe('Alpha-->Beta')
    expect(words('<!-- <script> -->Alpha</script>Beta')).toBe('AlphaBeta')
    expect(words('<style><script></style>Alpha</script>Beta')).toBe('AlphaBeta')
  })

  it('reads an end tag of a script alone, a longer name and a tag that begins like a comment as tags like any other', () => {
    expect(words('Alpha</script>Beta</style>Gamma')).toBe('AlphaBetaGamma')
    expect(words('<scripts>Alpha</scripts><styled>Beta</styled>')).toBe('AlphaBeta')
    expect(words('<!DOCTYPE html>Alpha<!-x>Beta')).toBe('AlphaBeta')
  })

  it('reads a comment that is closed at once as a comment with nothing in it', () => {
    expect(words('<!-->Alpha')).toBe('Alpha')
    expect(words('<!--->Alpha')).toBe('Alpha')
  })

  it('makes one blank of a run of blanks and tabs, and begins and ends no line and no label with one', () => {
    expect(words('Alpha  \t  Beta')).toBe('Alpha Beta')
    expect(words('  Alpha\t')).toBe('Alpha')
    expect(words('Alpha &nbsp; &nbsp;Beta&nbsp;')).toBe('Alpha Beta')
    expect(words('Alpha <br> Beta <div> Gamma </div> ')).toBe('Alpha\nBeta\nGamma')
    expect(words('<b> Alpha</b> <i>Beta </i>')).toBe('Alpha Beta')
    expect(words(` \t <b> </b> <br> <p>&nbsp;</p>`)).toBe('')
    expect(words('<br><br>Alpha<br><p></p><br>')).toBe('Alpha')
  })

  it('keeps a character of space that is written raw under another number as it is', () => {
    const wide = `Alpha${mark(160)}${mark(160)}Beta${mark(0x3000)}`
    expect(words(wide)).toBe(wide)
  })

  it('reads a line feed, a carriage return with or without its line feed and the next-line control as one line break each', () => {
    expect(words('Alpha \n Beta')).toBe('Alpha\nBeta')
    expect(words('Alpha\r\nBeta\rGamma')).toBe('Alpha\nBeta\nGamma')
    expect(words(`Alpha${mark(133)}Beta`)).toBe('Alpha\nBeta')
    expect(words('Alpha\r\n\r\nBeta')).toBe('Alpha\n\nBeta')
    expect(words('<div>Alpha</div>\n<div>Beta</div>')).toBe('Alpha\n\nBeta')
  })

  it('keeps the blanks beside a character that the cleaning of a label takes out afterwards', () => {
    expect(labelOf(`Alpha ${mark(1)} Beta ${mark(1)}<br>Gamma`, true)).toBe('Alpha  Beta \nGamma')
  })

  it('reads a reference once: words that spell a script, a comment or a block after that stay words', () => {
    expect(words('&lt;script&gt;Alpha&lt;/script&gt;')).toBe('<script>Alpha</script>')
    expect(words('&lt;!--Alpha--&gt;')).toBe('<!--Alpha-->')
    expect(words('&lt;div&gt;Alpha&lt;/div&gt;&lt;div&gt;Beta')).toBe('<div>Alpha</div><div>Beta')
    expect(words('&amp;lt;b&amp;gt;')).toBe('&lt;b&gt;')
  })

  it('reads a label of 400,000 characters or more to its end in one pass, whatever is written again and again', () => {
    const again: Array<[html: string, alone: (out: string) => unknown, inATag: (out: string) => unknown]> = [
      ['<script>'.repeat(50_000), (out) => expect(out).toBe(''), (out) => expect(out).toBe('<')],
      ['<!--'.repeat(100_000), (out) => expect(out).toBe(''), (out) => expect(out).toBe('<')],
      ['</script>'.repeat(50_000), (out) => expect(out).toBe(''), (out) => expect(out).toBe('<>')],
      ['<li>a'.repeat(80_000), (out) => expect(lines(out)).toBe(80_000), (out) => expect(lines(out)).toBe(80_001)],
      [`${'<div>'.repeat(100_000)}Alpha${'</div>'.repeat(100_000)}`, (out) => expect(out).toBe('Alpha'), (out) => expect(out).toBe('<\nAlpha\n>')],
      [' <br> '.repeat(70_000), (out) => expect(out).toBe(''), (out) => expect(lines(out)).toBe(70_001)],
      [`${' '.repeat(400_000)}Alpha`, (out) => expect(out).toBe('Alpha'), (out) => expect(out).toBe('< Alpha>')],
    ]
    for (const [html, alone, inATag] of again) {
      expect(html.length).toBeGreaterThanOrEqual(400_000)
      alone(words(html))
      alone(words(`<i>${html}`))
      inATag(words(`<${html}>`))
    }
  })

  it('never makes a label longer than the text that it read, and never throws', () => {
    const dotted = mark(304)
    expect(words(`${dotted}<script>a</script>Alpha`)).toBe(`${dotted}Alpha`)
    for (const text of ['', '<', '&', mark(0xd83d).slice(0, 1), mark(0), `${mark(0x202e)}Alpha${mark(0x2066)}<b>${mark(0x200f)}`]) words(text)
    expect(words(mark(0x1f600).slice(0, 1))).toBe(mark(0x1f600).slice(0, 1))
    for (const text of read) expect(wordsOfHtml(text).length).toBeLessThanOrEqual(text.length)
  })
})

describe('the labels of a draw.io file that are written as HTML', () => {
  const HTML = 'html=1;'
  const BLOCKS = '&lt;div&gt;Alpha&lt;/div&gt;&lt;div&gt;Beta&lt;/div&gt;'

  it('gives each label its words on the lines that it had', async () => {
    const list = '&lt;ol&gt;&lt;li&gt;Alpha&lt;/li&gt;&lt;li&gt;Beta&lt;/li&gt;&lt;li&gt;Gamma&lt;/li&gt;&lt;/ol&gt;'
    const dropped = '&lt;style&gt;p { margin: 0 }&lt;/style&gt;&lt;script&gt;var z = 1&lt;/script&gt;&lt;!-- zz --&gt;Delta'
    const table = '&lt;table&gt;&lt;tr&gt;&lt;td&gt;Alpha&lt;/td&gt;&lt;td&gt;Beta&lt;/td&gt;&lt;/tr&gt;&lt;tr&gt;&lt;td&gt;Gamma&lt;/td&gt;&lt;td&gt;Delta&lt;/td&gt;&lt;/tr&gt;&lt;/table&gt;'
    const { labels, leftOut } = await opened(drawn(box('a', BLOCKS, 0, 0, HTML), box('b', list, 200, 0, HTML), box('c', dropped, 0, 200, HTML), box('d', table, 200, 200, HTML)))
    expect(labels).toEqual(['Alpha\nBeta', 'Alpha\nBeta\nGamma', 'Delta', 'Alpha Beta\nGamma Delta'])
    expect(leftOut).toEqual([])
  })

  it('keeps the same value to the letter, its tags as words, on a shape whose style does not say HTML', async () => {
    const { labels } = await opened(drawn(box('a', BLOCKS, 0, 0)))
    expect(labels).toEqual(['<div>Alpha</div><div>Beta</div>'])
  })

  it('gives a shape that the file wraps for a link or details the lines of the label of its wrapper', async () => {
    const shape = cell(`style="${HTML}" vertex="1" parent="1"`, geometry(0, 0))
    const { labels } = await opened(drawn(wrapped('UserObject', `label="${BLOCKS}" id="u"`, shape)))
    expect(labels).toEqual(['Alpha\nBeta'])
  })

  it('reads a list whose tags are written by numbers, with a line feed by its number between two items, as the list written by names', async () => {
    const byNumbers = '&#60;li&#62;Alpha&#60;/li&#62;&#10;&#60;li&#62;Beta&#60;/li&#62;'
    const byNames = '&lt;li&gt;Alpha&lt;/li&gt;\n&lt;li&gt;Beta&lt;/li&gt;'
    const { labels } = await opened(drawn(box('a', byNumbers, 0, 0, HTML), box('b', byNames, 200, 0, HTML)))
    expect(labels).toEqual(['Alpha\n\nBeta', 'Alpha\n\nBeta'])
  })

  holdsOfEveryFixture()
})
