import { describe, expect, it } from 'vitest'
import { scanner, type Token } from './scan'

/** Every part of a text, as the word that it is or the sign. */
function parts(text: string): string[] {
  const scan = scanner(text, 0)
  const out: string[] = []
  for (let token: Token = scan.next(); token.is !== 'end'; token = scan.next()) {
    out.push(token.is === 'id' ? `${token.how}:${token.text}` : token.is === 'sign' ? token.sign : 'broken')
    if (token.is === 'broken') break
  }
  return out
}

describe('the parts of a DOT text', () => {
  it('reads bare words, numbers and the signs, with or without blanks between them', () => {
    expect(parts('a->b--c_1[k=v,x=-1.5;y=.5];{a:p}')).toEqual([
      'bare:a', '->', 'bare:b', '--', 'bare:c_1', '[', 'bare:k', '=', 'bare:v', ',', 'bare:x', '=', 'bare:-1.5', ';', 'bare:y', '=', 'bare:.5', ']', ';', '{', 'bare:a', ':', 'bare:p', '}',
    ])
  })

  it('takes a letter past the ASCII ones as part of a bare word', () => {
    expect(parts(`caf${String.fromCodePoint(0xe9)} -> b`)).toEqual([`bare:caf${String.fromCodePoint(0xe9)}`, '->', 'bare:b'])
  })

  it('reads a quoted string with a quote inside, lines joined by a backslash, and every other backslash as it is written', () => {
    expect(parts('"say \\"hi\\"" "one \\\ntwo" "one \\\r\nthree" "a\\nb\\\\" "end\\\\"')).toEqual([
      'quoted:say "hi"', 'quoted:one two', 'quoted:one three', 'quoted:a\\nb\\\\', 'quoted:end\\\\',
    ])
  })

  it('steps over a string between angle brackets by a count of its brackets', () => {
    expect(parts('a [label=<<table><tr><td>x</td></tr></table>>]; b; c')).toEqual([
      'bare:a', '[', 'bare:label', '=', 'angled:<table><tr><td>x</td></tr></table>', ']', ';', 'bare:b', ';', 'bare:c',
    ])
  })

  it('reads past the three comments', () => {
    expect(parts('a // one\n# two\n/* three\n */ b')).toEqual(['bare:a', 'bare:b'])
  })

  it.each([
    ['"never closed', 'a quote'],
    ['a /* never closed', 'a comment'],
    ['<b never closed', 'an angle bracket'],
    ['a > b', 'a closing bracket alone'],
    ['a @ b', 'a sign that DOT does not know'],
    ['a - b', 'a lone minus'],
  ])('says that %j is broken (%s), and so is everything after it', (text) => {
    const scan = scanner(text, 0)
    const read: Token[] = []
    for (let step = 0; step < 4; step++) read.push(scan.next())
    expect(read.at(-1)).toEqual({ is: 'broken' })
    expect(read.some((token) => token.is === 'end')).toBe(false)
  })
})
