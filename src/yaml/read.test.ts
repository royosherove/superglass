import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf } from '../testing/time'
import { readYaml, YAML_LIMITS, yamlRefusedSaid } from './index'
import type { YamlLimits, YamlRefused, YamlValue } from './index'

/** What a value holds, for a case to read: a text as itself, a list as its items, a mapping as its pairs in order. */
type Held = string | Held[] | { [pair: string]: never } | Array<[key: string, value: Held]>
const held = (value: YamlValue): Held => (value.kind === 'text' ? value.text : value.kind === 'list' ? value.items.map(held) : value.entries.map((entry): [string, Held] => [entry.key, held(entry.value)]))

/** What a text holds; it fails the case where the text is refused. */
function read(text: string): Held | null {
  const answer = readYaml(text)
  if ('refused' in answer) throw new Error(`refused: ${JSON.stringify(answer)}`)
  return answer.value === null ? null : held(answer.value)
}

/** Why a text is refused; it fails the case where the text is read. */
function refused(text: string, limits?: YamlLimits): YamlRefused {
  const answer = readYaml(text, limits)
  if (!('refused' in answer)) throw new Error('read')
  return answer
}

describe('the forms of YAML that are read', () => {
  it('reads a mapping in the order of its keys, with a mapping and a list inside', () => {
    expect(read('name: ticket-line\nblueprint:\n  start:\n    to: triage\n  stages:\n    - a\n    - b\n')).toEqual([
      ['name', 'ticket-line'],
      ['blueprint', [['start', [['to', 'triage']]], ['stages', ['a', 'b']]]],
    ])
  })

  it('reads a list under a key at the key\'s own indentation, and goes on with the next key', () => {
    expect(read('a:\n- 1\n- 2\nb: 3\n')).toEqual([['a', ['1', '2']], ['b', '3']])
  })

  it('reads a mapping that begins on the line of a dash, a dash inside a dash, and a dash with its value on the next line', () => {
    expect(read('- a: 1\n  b: 2\n- c: 3\n')).toEqual([[['a', '1'], ['b', '2']], [['c', '3']]])
    expect(read('- - a\n  - b\n- c\n')).toEqual([['a', 'b'], 'c'])
    expect(read('-\n  a: 1\n-\n  - x\n-\n')).toEqual([[['a', '1']], ['x'], ''])
  })

  it('reads a text on one line: plain, in double and in single quotation marks', () => {
    const answer = readYaml('a: plain words\nb: "say \\"hi\\", \\u00e9 \\x41 \\\\ \\n"\nc: \'it\'\'s\'\nd: http://x.y/z\ne: a:b\n')
    expect(answer).toEqual({
      value: {
        kind: 'map',
        line: 1,
        entries: [
          { key: 'a', line: 1, value: { kind: 'text', text: 'plain words', plain: true, line: 1 } },
          { key: 'b', line: 2, value: { kind: 'text', text: 'say "hi", \u00e9 A \\ \n', plain: false, line: 2 } },
          { key: 'c', line: 3, value: { kind: 'text', text: "it's", plain: false, line: 3 } },
          { key: 'd', line: 4, value: { kind: 'text', text: 'http://x.y/z', plain: true, line: 4 } },
          { key: 'e', line: 5, value: { kind: 'text', text: 'a:b', plain: true, line: 5 } },
        ],
      },
    })
  })

  it('reads a block text after | with its line breaks, and after |- without the last one', () => {
    expect(read('a: |\n  x\n\n    y\n  z\n\n\nb: |-\n  x\n\n')).toEqual([['a', 'x\n\n  y\nz\n'], ['b', 'x']])
    expect(read('a: |\n  x\n  \ty\n')).toEqual([['a', 'x\n\ty\n']])
  })

  it('reads a block text after > and >- as one line where its lines begin alike, and keeps an empty line and a deeper line', () => {
    expect(read('a: >\n  one\n  two\n\n  three\n    more\n  four\n\n\nb: >-\n  x\n  y\n')).toEqual([['a', 'one two\nthree\n  more\nfour\n'], ['b', 'x y']])
    expect(read('a: >-\n\n  x\n\n\n  y\n')).toEqual([['a', '\nx\n\ny']])
  })

  it('reads a block text as an item of a list, and one with a comment after its header', () => {
    expect(read('- |\n  x\n  y\n- >-\n  a\n  b\n')).toEqual(['x\ny\n', 'a b'])
    expect(read('a: | # as it stands\n  x\n')).toEqual([['a', 'x\n']])
  })

  it('reads a list in brackets on one line, an empty one and an empty mapping', () => {
    expect(read('a: [p, "q, r", \'s\']\nb: [a, ]\nc: []\nd: [ ]\ne: {}\n')).toEqual([['a', ['p', 'q, r', 's']], ['b', ['a']], ['c', []], ['d', []], ['e', []]])
  })

  it('passes over a comment: on a line of its own at any indentation, and after a value', () => {
    expect(read('# top\na: 1 # one\n      # deeper\nb: x#y\nc: "q" # quoted\nd: [a] # a list\n')).toEqual([['a', '1'], ['b', 'x#y'], ['c', 'q'], ['d', ['a']]])
  })

  it('reads a key with no value as an empty plain text, and says of a text whether it stood plain', () => {
    expect(readYaml('a:\nb: ""\n')).toEqual({
      value: { kind: 'map', line: 1, entries: [{ key: 'a', line: 1, value: { kind: 'text', text: '', plain: true, line: 1 } }, { key: 'b', line: 2, value: { kind: 'text', text: '', plain: false, line: 2 } }] },
    })
  })

  it('passes over a first line of three dashes and a byte order mark, and takes CR LF and CR as line ends', () => {
    expect(read('\ufeff---\r\na: 1\r\nb:\r\n  - x\r\n')).toEqual([['a', '1'], ['b', ['x']]])
    expect(read('a: 1\rb: 2\r')).toEqual([['a', '1'], ['b', '2']])
  })

  it('holds nothing where a text is empty or all comments, and a text alone where there is no key', () => {
    expect(read('')).toBeNull()
    expect(read('# nothing\n\n')).toBeNull()
    expect(read('just text\n')).toBe('just text')
  })

  it('takes "__proto__", "constructor" and "toString" as keys like any other', () => {
    expect(read('__proto__: 1\nconstructor: 2\ntoString: 3\n')).toEqual([['__proto__', '1'], ['constructor', '2'], ['toString', '3']])
  })
})

describe('what the reader of YAML refuses', () => {
  it.each([
    ['a: &x 1\n', 'anchor', 1, 'an anchor (&name)'],
    ['a: 1\nb: *x\n', 'alias', 2, 'an alias (*name)'],
    ['a: !!str 1\n', 'tag', 1, 'a tag (!name)'],
    ['a: 1\n<<: x\n', 'mergeKey', 2, 'a merge key (<<)'],
    ['a: 1\n---\nb: 2\n', 'document', 2, 'a second document (a line of three dashes or three dots after the first line)'],
    ['a: 1\n...\n', 'document', 2, 'a second document (a line of three dashes or three dots after the first line)'],
    ['%YAML 1.2\n---\na: 1\n', 'directive', 1, 'a directive (a line that begins with %)'],
    ['a: { b: 1 }\n', 'braces', 1, 'braces with content ({ ... })'],
    ['a: [[1]]\n', 'flowInFlow', 1, 'brackets or braces inside brackets'],
    ['a: [1,\n  2]\n', 'flowOpen', 1, 'brackets that are not closed on their line'],
    ['a: one\n  two\n', 'multiLine', 2, 'a text that goes on over several lines without | or >'],
    ['- one\n  two\n', 'multiLine', 2, 'a text that goes on over several lines without | or >'],
    ['a: 1\n\tb: 2\n', 'tab', 2, 'a tab at the start of a line'],
    ['"a": 1\n', 'quotedKey', 1, 'a key in quotation marks'],
    ['? a\n: b\n', 'questionKey', 1, 'a key that begins with a question mark'],
    ['a: |+\n  x\n', 'blockHeader', 1, 'a block header other than |, |-, > and >- (such as |+ or |2)'],
    ['a: |2\n  x\n', 'blockHeader', 1, 'a block header other than |, |-, > and >- (such as |+ or |2)'],
  ] as const)('refuses %j by the name of its form, with its line', (text, form, line, named) => {
    const why = refused(text)
    expect(why).toEqual({ refused: 'form', form, line })
    expect(yamlRefusedSaid(why)).toBe(`this file uses ${named}. Superglass does not read that form of YAML yet.`)
  })

  it('refuses a key that is written twice in one mapping, and takes the same key in two mappings', () => {
    const why = refused('a: 1\nb: 2\na: 3\n')
    expect(why).toEqual({ refused: 'twice', key: 'a', line: 3 })
    expect(yamlRefusedSaid(why)).toBe('the key "a" is written twice at one level.')
    expect(read('x:\n  a: 1\ny:\n  a: 2\n')).toEqual([['x', [['a', '1']]], ['y', [['a', '2']]]])
  })

  it.each([
    ['a: "x\n', 'quote', 1, 'a quotation mark is not closed on its line'],
    ["a: 'x\n", 'quote', 1, 'a quotation mark is not closed on its line'],
    ['a: "\\q"\n', 'escape', 1, 'it has an escape that YAML does not have'],
    ['a:\n    b: 1\n  c: 2\n', 'indent', 3, 'its indentation fits no block above it'],
    ['a: 1\nnot a key\n', 'noKey', 2, 'a key and its colon were expected'],
    ['a: b: c\n', 'colon', 1, 'a colon followed by a space or a tab is in a text that is not in quotation marks'],
    ['a: "x" y\n', 'after', 1, 'something follows a value that has ended'],
  ] as const)('refuses %j as no YAML, with its line', (text, fault, line, named) => {
    const why = refused(text)
    expect(why).toEqual({ refused: 'fault', fault, line })
    expect(yamlRefusedSaid(why)).toBe(`this line cannot be read as YAML: ${named}.`)
  })

  it('names the mark that a text may not begin with, as the app says every text back', () => {
    const why = refused('a: @x\n')
    expect(why).toEqual({ refused: 'fault', fault: 'begins', line: 1, mark: '@' })
    expect(yamlRefusedSaid(why)).toBe('this line cannot be read as YAML: a text may not begin with "@".')
    expect(yamlRefusedSaid({ refused: 'twice', key: 'x\u202e\n"y', line: 1 })).toBe('the key "x\\u202e\\n\\"y" is written twice at one level.')
  })

  /** A line that is no plain key, and why a block that has a key before it is refused. */
  const NO_PLAIN_KEY = [
    ['"b": 2', { refused: 'form', form: 'quotedKey' }],
    ["'b': 2", { refused: 'form', form: 'quotedKey' }],
    ['&x b: 2', { refused: 'form', form: 'anchor' }],
    ['!!str b: 2', { refused: 'form', form: 'tag' }],
    ['*x : 2', { refused: 'form', form: 'alias' }],
    ['? b : 2', { refused: 'form', form: 'questionKey' }],
    [': 2', { refused: 'fault', fault: 'begins', mark: ':' }],
    ['[b]: 2', { refused: 'fault', fault: 'noKey' }],
    ['{b}: 2', { refused: 'fault', fault: 'noKey' }],
    ['"b: 2"', { refused: 'fault', fault: 'noKey' }],
    ['"b: 2', { refused: 'fault', fault: 'quote' }],
  ] as const

  it.each(NO_PLAIN_KEY)('refuses %j as the second key of a block', (keyLine, why) => {
    expect(refused(`a: 1\n${keyLine}\n`)).toEqual({ ...why, line: 2 })
  })

  it.each(NO_PLAIN_KEY)('refuses %j as a later key deep in a block: under a key, in an item of a list', (keyLine, why) => {
    expect(refused(`top:\n  - in:\n      a: 1\n      ${keyLine}\n`)).toEqual({ ...why, line: 4 })
  })

  it('refuses a key that is written a second time in quotation marks, with an anchor or with a tag', () => {
    expect(refused('name: shown\n"name": other\n')).toEqual({ refused: 'form', form: 'quotedKey', line: 2 })
    expect(refused('name: shown\n&x name: other\n')).toEqual({ refused: 'form', form: 'anchor', line: 2 })
    expect(refused('name: shown\n!!str name: other\n')).toEqual({ refused: 'form', form: 'tag', line: 2 })
  })

  it('takes a blank to be a space or a tab and nothing else: a no-break space is a letter of a key, of a text and of a line', () => {
    expect(read('name: one\nname\u00a0: two\n')).toEqual([['name', 'one'], ['name\u00a0', 'two']])
    expect(read('name \t: one\n')).toEqual([['name', 'one']])
    expect(read('role: foreman\u00a0\n')).toEqual([['role', 'foreman\u00a0']])
    expect(read('to: [b\u3000]\n')).toEqual([['to', ['b\u3000']]])
    expect(refused('a: 1\n\u00a0# no comment\n')).toEqual({ refused: 'fault', fault: 'noKey', line: 2 })
    expect(refused('a: 1\n\u00a0\n')).toEqual({ refused: 'fault', fault: 'noKey', line: 2 })
    expect(refused('a: |\u00a0\n  x\n')).toEqual({ refused: 'fault', fault: 'after', line: 1 })
  })
})

describe('the bounds of the reader of YAML', () => {
  const small: YamlLimits = { letters: 40, lines: 4, depth: 3, values: 6 }

  it.each([
    ['a: 1\n'.repeat(9), 'letters', 1, 'this file has more than 40 letters.'],
    ['a: 1\n\n\n\n\n', 'lines', 5, 'this file has more than 4 lines.'],
    ['a:\n  b:\n    c:\n      d: 1', 'depth', 4, 'this file has more than 3 levels.'],
    ['a: [1, 2, 3, 4, 5]\n', 'values', 1, 'this file has more than 6 values.'],
  ] as const)('refuses a text that is past a bound: %j', (text, bound, line, said) => {
    const why = refused(text, small)
    expect(why).toEqual({ refused: 'bound', bound, line })
    expect(yamlRefusedSaid(why, small)).toBe(said)
  })

  it('reads a text that is at each bound', () => {
    expect(readYaml('a:\n  b:\n    c: 1\nd: [1]', { letters: 23, lines: 4, depth: 3, values: 6 })).toHaveProperty('value')
  })

  it('holds the figures that SECURITY.md says', () => {
    expect(YAML_LIMITS).toEqual({ letters: 262_144, lines: 20_000, depth: 32, values: 100_000 })
  })

  /** A megabyte of each shape that could make a careless reader slow, or deep. Only the depth keeps its bound: the reader's own steps go as deep as the text. */
  const wide: YamlLimits = { letters: 2 ** 21, lines: 2 ** 21, depth: YAML_LIMITS.depth, values: 2 ** 22 }
  const megabyte = (piece: string): string => piece.repeat(Math.ceil(2 ** 20 / piece.length))
  const megabytes: Array<[string, string]> = [
    ['dashes on one line', megabyte('- ')],
    ['keys that go ever deeper', Array.from({ length: 1400 }, (_, deep) => `${' '.repeat(deep)}a:`).join('\n')],
    ['one list in brackets', `a: [${megabyte('"x", ')}]`],
    ['one key, again and again', megabyte('a: 1\n')],
    ['keys that all differ', Array.from({ length: 90_000 }, (_, at) => `key-${at}: 1`).join('\n')],
    ['a block of empty lines', `a: |\n${megabyte('\n')}`],
    ['a block of short lines', `a: >\n${megabyte(' x\n')}`],
    ['one plain line', `a: ${megabyte('x: y ')}`],
    ['one line of escapes', `a: "${megabyte('\\\\')}"`],
    ['one line of colons', `a: ${megabyte(':')}`],
    ['dashes line after line', megabyte('- - - x\n')],
    ['brackets that never close', megabyte('a: [')],
    ['comments', megabyte('# a comment\n')],
    ['quotation marks', megabyte('"')],
  ]

  it.each(megabytes)('reads a megabyte of %s to its end', (_, text) => {
    expect(() => readYaml(text, wide)).not.toThrow()
  })

  itByTheClock.each(megabytes)('ends in bounded time on a megabyte of %s', (_, text) => {
    expect(quickestOf(2, () => readYaml(text, wide))).toBeLessThan(2_000)
  })
})
