import { describe, expect, it } from 'vitest'
import { YAML_LIMITS } from './limits'
import { printYaml } from './printYaml'
import type { YamlKeys, YamlPrintable } from './printYaml'
import { readYaml } from './read'
import type { YamlText, YamlValue } from './read'

const keys = (...entries: Array<[string, YamlPrintable]>): YamlKeys => ({ entries })
const NO_ITEMS: YamlPrintable = { items: [] }
/** Keys with texts, as an item of a list holds them under one of its keys. */
const texts = (...entries: Array<[string, string]>): { entries: Array<[string, string]> } => ({ entries })

const printed = (top: YamlKeys): string => {
  const answer = printYaml(top)
  if ('refused' in answer) throw new Error(`refused: ${answer.refused} at ${answer.at.join('.')}`)
  return answer.text
}

/** What a printed text holds, in the form in which it was handed to the printer. */
function held(value: YamlValue): YamlPrintable {
  if (value.kind === 'text') return value.text
  return value.kind === 'list' ? { items: value.items.map(held) as [] } : { entries: value.entries.map((entry) => [entry.key, held(entry.value)] as const) }
}

const readBack = (text: string): YamlPrintable | null => {
  const read = readYaml(text)
  if ('refused' in read) throw new Error(`the reader refuses what was printed: ${JSON.stringify(read)}`)
  return read.value === null ? null : held(read.value)
}

/** The one text under the key `k`, as the reader reads it back. */
function readBackText(text: string): YamlText {
  const read = readYaml(printed(keys(['k', text])))
  if ('refused' in read || read.value?.kind !== 'map' || read.value.entries.length !== 1 || read.value.entries[0].key !== 'k') throw new Error(`not one key: ${JSON.stringify(read)}`)
  const value = read.value.entries[0].value
  if (value.kind !== 'text') throw new Error(`no text: ${value.kind}`)
  return value
}

/** Whether a text must stand between quotation marks: without them some reader of YAML may take it for another kind, or not read it as it is. */
function mustBeQuoted(text: string): boolean {
  const word = text.toLowerCase()
  const couldBeNumber = /^[-+.]?[0-9]/.test(text) || ['.inf', '.nan', 'inf', 'nan', 'infinity'].includes(word.replace(/^[-+]/, ''))
  const couldBeTruthOrNothing = ['y', 'yes', 'n', 'no', 'true', 'false', 'on', 'off', 'null', '~'].includes(word)
  const blankAtAnEnd = text === '' || /^[ \t]|[ \t]$/.test(text)
  const holdsASign = /:[ \t]|:$|#|-[ \t]|-$|---|[[\]{}"']/.test(text)
  return couldBeNumber || couldBeTruthOrNothing || blankAtAnEnd || holdsASign
}

/** Numbers from a seed: the same row on any day. */
function seeded(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 0x1_0000_0000) * below)
  }
}

/** The letters of the seeded texts: words, the signs that YAML reads, and marks that no person sees, each by its number. */
const OF_WORDS = [...'abzAZ019_./']
const LETTERS = [
  ...OF_WORDS,
  ...[0x20, 0x20, 0x09, 0x3a, 0x23, 0x2d, 0x2d, 0x5b, 0x5d, 0x7b, 0x7d, 0x22, 0x27, 0x5c, 0x26, 0x2a, 0x21, 0x7c, 0x3e, 0x25, 0x40, 0x60, 0x2c, 0x3f, 0x7e].map((code) => String.fromCodePoint(code)),
  ...[0x00, 0x0a, 0x0d, 0x1b, 0x7f, 0x85, 0xa0, 0xe9, 0x200b, 0x2028, 0x2029, 0x202e, 0xfeff, 0x1f600].map((code) => String.fromCodePoint(code)),
]
const WORDS = ['true', 'No', 'null', '12', '0.1', '-3', 'yes', '---', 'key: value', '- item', '&anchor', '*alias', '!tag']

describe('a text is printed so that the reader reads back that very text', () => {
  const made: Array<[text: string, plain: boolean]> = [
    ['0.1', false],
    ['no', false],
    ['yes', false],
    ['12', false],
    ['true', false],
    ['null', false],
    ['~', false],
    ['', false],
    [' led by a blank', false],
    ['ends with a blank ', false],
    ['a colon: before a blank', false],
    ['a #hash', false],
    ['- a dash before a blank', false],
    ['---', false],
    ['three---dashes', false],
    ["a 'single' quote", false],
    ['a "double" quote', false],
    ['a\ttab', false],
    ['[a bracket', false],
    ['{a brace', false],
    ['x'.repeat(200), true],
    ['fable-large-4.5', true],
    ['Parts factory', true],
  ]

  it.each(made)('%j reads back as itself, plain %j', (text, plain) => {
    expect(readBackText(text)).toMatchObject({ text, plain })
  })

  it('reads back each of 1,000 seeded texts, and none plain that could be another kind', () => {
    const next = seeded(20261224)
    let plain = 0
    for (let nth = 0; nth < 1000; nth += 1) {
      const letters = next(4) === 0 ? OF_WORDS : LETTERS
      const text = next(8) === 0 ? WORDS[next(WORDS.length)] : Array.from({ length: next(12) }, () => letters[next(letters.length)]).join('')
      const read = readBackText(text)
      expect(read.text, JSON.stringify(text)).toBe(text)
      if (mustBeQuoted(text)) expect(read.plain, JSON.stringify(text)).toBe(false)
      plain += read.plain ? 1 : 0
    }
    expect(plain).toBeGreaterThan(20)
  })

  it('keeps a value that would begin a list, a key, an anchor, a tag or a block as one text under its key', () => {
    const lineBreak = String.fromCodePoint(0x0a)
    const values = ['- item', '---', '&anchor', '*alias', '!tag', '| block', '> folded', '[a, b]', '{a: b}', `one${lineBreak}key: value`, `one${lineBreak}---${lineBreak}two`, '? key', '% directive']
    const top = keys(...values.map((value, nth): [string, YamlPrintable] => [`key${nth}`, value]), ['last', 'stays'])
    expect(readBack(printed(top))).toEqual(top)
    expect(printed(top).split(lineBreak).length).toBe(values.length + 2)
  })
})

describe('keys with their values are printed in their order', () => {
  it('reads a mapping three levels deep back equal, key by key', () => {
    const top = keys(
      ['schemaVersion', '0.1'],
      ['name', 'Parts factory'],
      ['repositories', NO_ITEMS],
      ['workerDefaults', keys(['harness', keys(['type', 'bench'], ['model', 'fable-large'], ['reasoningLevel', 'high'])], ['zeta', 'last of its level'])],
      ['__proto__', keys(['constructor', 'a word like any other'])],
      ['alpha', 'after zeta'],
    )
    expect(printed(top)).toBe(
      ['schemaVersion: "0.1"', 'name: Parts factory', 'repositories: []', 'workerDefaults:', '  harness:', '    type: bench', '    model: fable-large', '    reasoningLevel: high', '  zeta: last of its level', '__proto__:', '  constructor: a word like any other', 'alpha: after zeta', ''].join('\n'),
    )
    expect(readBack(printed(top))).toEqual(top)
  })

  it('reads an empty list back as a list of nothing', () => {
    expect(printed(keys(['repositories', NO_ITEMS]))).toBe('repositories: []\n')
    expect(readBack('repositories: []\n')).toEqual(keys(['repositories', NO_ITEMS]))
  })
})

describe('a list whose items are keys with texts is printed as the reader reads it', () => {
  const list = (...items: Array<Array<[string, string]>>): YamlPrintable => ({ items: items.map((entries) => ({ entries })) })

  it('prints a dash before the first key of an item and its other keys under that key', () => {
    const top = keys(['ways', keys(['to', list([['stage', 'glaze'], ['when', 'the crust is pale: 2 of 3']], [['stage', 'end'], ['when', 'no']])], ['after', 'the list'])], ['last', 'stays'])
    expect(printed(top)).toBe(['ways:', '  to:', '    - stage: glaze', '      when: "the crust is pale: 2 of 3"', '    - stage: end', '      when: "no"', '  after: the list', 'last: stays', ''].join('\n'))
    expect(readBack(printed(top))).toEqual(top)
  })

  it('reads back each of 1,000 seeded lists equal, item by item and key by key', () => {
    const next = seeded(20261225)
    const text = (): string => (next(8) === 0 ? WORDS[next(WORDS.length)] : Array.from({ length: next(12) }, () => LETTERS[next(LETTERS.length)]).join(''))
    for (let nth = 0; nth < 1000; nth += 1) {
      const items = Array.from({ length: 1 + next(4) }, () => Array.from({ length: 1 + next(3) }, (_, key): [string, string] => [`key${key}`, text()]))
      const top = keys(['before', text()], ['list', list(...items)], ['after', keys(['inner', list(items[0])])])
      expect(readBack(printed(top)), JSON.stringify(items)).toEqual(top)
    }
  })

  it('prints a list at the deepest level that the reader reads, and refuses one level more', () => {
    const under = (levels: number): YamlKeys => (levels === 0 ? keys(['list', list([['a', 'v']])]) : keys(['k', under(levels - 1)]))
    expect(readBack(printed(under(YAML_LIMITS.depth - 3)))).toEqual(under(YAML_LIMITS.depth - 3))
    expect(printYaml(under(YAML_LIMITS.depth - 2))).toMatchObject({ refused: 'deep' })
  })
})

describe('what is not printed is refused by its name, and nothing is thrown', () => {
  const stranger = (value: unknown): YamlKeys => value as YamlKeys

  it.each([
    ['a list of texts that holds a number', keys(['list', stranger({ items: ['one', 12] })]), { refused: 'notPrinted', at: ['list', '1'] }],
    ['a list inside a list', keys(['list', stranger({ items: [{ entries: [['a', 'v']] }, { items: [] }] })]), { refused: 'listInList', at: ['list', '1'] }],
    ['an item with no entry', keys(['list', { items: [{ entries: [] }] }]), { refused: 'emptyMapping', at: ['list', '0'] }],
    ['an item whose value is keys two levels deep', keys(['list', stranger({ items: [{ entries: [['a', keys(['b', keys(['c', 'v'])])]] }] })]), { refused: 'itemValue', at: ['list', '0', 'a', 'b'] }],
    ['an item whose value is a list', keys(['list', stranger({ items: [{ entries: [['a', NO_ITEMS]] }] })]), { refused: 'itemValue', at: ['list', '0', 'a'] }],
    ['an item that is a number', keys(['list', stranger({ items: [12] })]), { refused: 'notPrinted', at: ['list', '0'] }],
    ['an item with a key twice', keys(['list', { items: [{ entries: [['a', 'one'], ['a', 'two']] }] }]), { refused: 'keyTwice', at: ['list', '0', 'a'] }],
    ['an item with a key in quotation marks', keys(['list', { items: [{ entries: [['"a"', 'v']] }] }]), { refused: 'key', at: ['list', '0', '"a"'] }],
    ['an item with a text longer than the reader reads', keys(['list', { items: [{ entries: [['a', 'x'.repeat(YAML_LIMITS.letters + 1)]] }] }]), { refused: 'text', at: ['list', '0', 'a'] }],
    ['keys with no entry', keys(['a', keys()]), { refused: 'emptyMapping', at: ['a'] }],
    ['no entry at the top', keys(), { refused: 'emptyMapping', at: [] }],
    ['a number', keys(['a', keys(['b', stranger(12)])]), { refused: 'notPrinted', at: ['a', 'b'] }],
    ['nothing', keys(['a', stranger(null)]), { refused: 'notPrinted', at: ['a'] }],
    ['a text at the top', stranger('alone'), { refused: 'notPrinted', at: [] }],
    ['an entry that is no pair', stranger({ entries: ['a'] }), { refused: 'notPrinted', at: [] }],
    ['a key with a colon before a blank', keys(['a: b', 'v']), { refused: 'key', at: ['a: b'] }],
    ['a key in quotation marks', keys(['"a"', 'v']), { refused: 'key', at: ['"a"'] }],
    ['a key of no letter', keys(['', 'v']), { refused: 'key', at: [''] }],
    ['a key led by a dash and a blank', keys(['ok', keys(['- a', 'v'])]), { refused: 'key', at: ['ok', '- a'] }],
    ['a key twice at one level', keys(['a', 'one'], ['b', keys(['a', 'fine'])], ['a', 'two']), { refused: 'keyTwice', at: ['a'] }],
    ['a text longer than the reader reads', keys(['a', 'x'.repeat(YAML_LIMITS.letters + 1)]), { refused: 'text', at: ['a'] }],
  ])('%s', (_, top, refused) => {
    expect(printYaml(top)).toEqual(refused)
  })

  it('refuses keys deeper than the reader reads, and keys that hold themselves', () => {
    const deep = (levels: number): YamlKeys => (levels === 1 ? keys(['k', 'v']) : keys(['k', deep(levels - 1)]))
    expect(readBack(printed(deep(YAML_LIMITS.depth)))).toEqual(deep(YAML_LIMITS.depth))
    expect(printYaml(deep(YAML_LIMITS.depth + 1))).toEqual({ refused: 'deep', at: Array.from({ length: YAML_LIMITS.depth }, () => 'k') })
    const loop: { entries: Array<[string, unknown]> } = { entries: [] }
    loop.entries.push(['k', loop])
    expect(printYaml(stranger(loop))).toMatchObject({ refused: 'deep' })
  })
})

describe('a bare word is a number, whole or with a point, or one of true and false', () => {
  /** The value under the key `k` as the reader reads it back: its text, and whether it stood without quotation marks. */
  function underK(value: YamlPrintable): { text: string; plain: boolean } {
    const read = readYaml(printed(keys(['k', value])))
    if ('refused' in read || read.value?.kind !== 'map' || read.value.entries[0].value.kind !== 'text') throw new Error(`no text: ${JSON.stringify(read)}`)
    const { text, plain } = read.value.entries[0].value
    return { text, plain }
  }

  it('prints a whole number and a truth bare, and the reader reads each back as that plain text', () => {
    expect(printed(keys(['vcpus', { bare: '4' }], ['on', { bare: 'true' }], ['off', { bare: 'false' }]))).toBe('vcpus: 4\non: true\noff: false\n')
    for (const word of ['0', '1', '4', '64', '123456789', '999999999999999', 'true', 'false']) expect(underK({ bare: word })).toEqual({ text: word, plain: true })
  })

  it('still prints the text 15 and the text true between quotation marks', () => {
    expect(printed(keys(['version', '15'], ['word', 'true']))).toBe('version: "15"\nword: "true"\n')
    expect(underK('15')).toEqual({ text: '15', plain: false })
  })

  it('refuses every other word by the name of the form, with the keys that lead to it', () => {
    const lineBreak = String.fromCharCode(10)
    const others = ['', ' ', '04', '00', '1e3', '-1', '+1', '1.', '.5', '01.5', '1.5.5', '1,5', '0.1234567', '1_000', '0x10', 'True', 'TRUE', 'yes', 'no', 'null', '~', ' 4', '4 ', `4${lineBreak}x: 1`, '4 # five', '1'.repeat(16), '9'.repeat(400)]
    for (const word of others) expect(printYaml(keys(['a', keys(['k', { bare: word }])])), JSON.stringify(word.slice(0, 20))).toEqual({ refused: 'bare', at: ['a', 'k'] })
  })

  it('refuses a bare word that is no text, and a bare word as the value of an item', () => {
    for (const word of [4, true, null, undefined, ['4'], { bare: '4' }]) expect(printYaml(keys(['k', { bare: word } as unknown as YamlPrintable]))).toEqual({ refused: 'bare', at: ['k'] })
    expect(printYaml(keys(['list', { items: [{ entries: [['k', { bare: '04' }]] }] }]))).toEqual({ refused: 'bare', at: ['list', '0', 'k'] })
  })

  it('prints a number with a point bare, and the reader reads it back as that plain text', () => {
    expect(printed(keys(['passingScore', { bare: '0.8' }], ['samplingRate', { bare: '12.5' }]))).toBe('passingScore: 0.8\nsamplingRate: 12.5\n')
    for (const word of ['0.8', '0.0', '1.0', '0.123456', '12.5', '100.000001']) expect(underK({ bare: word })).toEqual({ text: word, plain: true })
    expect(printed(keys(['schemaVersion', '0.1']))).toBe('schemaVersion: "0.1"\n')
  })
})

describe('a list holds texts, and an item holds a bare word and keys with texts one level deep', () => {
  it('prints an item with a bare word and an item with keys under a key, and reads both back as they were handed', () => {
    const top = keys(['found', { items: [{ entries: [['kind', 'timed'], ['often', texts(['label', 'early shift'], ['plan', '0 9 * * 1'])]] }, { entries: [['mark', 'fine'], ['weight', { bare: '0.5' }]] }, { entries: [['often', texts(['plan', 'x'])], ['kind', 'led by keys']] }] }])
    expect(printed(top)).toBe('found:\n  - kind: timed\n    often:\n      label: early shift\n      plan: "0 9 * * 1"\n  - mark: fine\n    weight: 0.5\n  - often:\n      plan: x\n    kind: led by keys\n')
    expect(readBack(printed(top))).toEqual(keys(['found', { items: [{ entries: [['kind', 'timed'], ['often', texts(['label', 'early shift'], ['plan', '0 9 * * 1'])]] }, { entries: [['mark', 'fine'], ['weight', '0.5']] }, { entries: [['often', texts(['plan', 'x'])], ['kind', 'led by keys']] }] }]))
  })

  it('prints a list of texts in a block, each a text that no reader takes for a truth, a number or a key', () => {
    const texts = ['north desk', 'yes', 'true', '12', '0.5', 'a: b', '- x', 'null', '# no', '---']
    const top = keys(['judged', { items: texts }])
    expect(printed(top)).toBe('judged:\n  - north desk\n  - "yes"\n  - "true"\n  - "12"\n  - "0.5"\n  - "a: b"\n  - "- x"\n  - "null"\n  - "# no"\n  - "---"\n')
    expect(readBack(printed(top))).toEqual(top)
  })

  it('refuses what an item holds past that: a text too long, keys with no entry, a key twice, and one level too deep for the reader', () => {
    const under = (value: unknown): YamlKeys => keys(['list', { items: [{ entries: [['a', value]] }] } as YamlPrintable])
    expect(printYaml(keys(['list', { items: ['x'.repeat(YAML_LIMITS.letters + 1)] }]))).toEqual({ refused: 'text', at: ['list', '0'] })
    expect(printYaml(under(keys()))).toEqual({ refused: 'emptyMapping', at: ['list', '0', 'a'] })
    expect(printYaml(under(keys(['b', 'one'], ['b', 'two'])))).toEqual({ refused: 'keyTwice', at: ['list', '0', 'a', 'b'] })
    expect(printYaml(under(keys(['b', { bare: '4' }])))).toEqual({ refused: 'itemValue', at: ['list', '0', 'a', 'b'] })
    const deep = (levels: number): YamlKeys => (levels === 0 ? under(keys(['b', 'v'])) : keys(['k', deep(levels - 1)]))
    expect(readBack(printed(deep(YAML_LIMITS.depth - 4)))).toEqual(deep(YAML_LIMITS.depth - 4))
    expect(printYaml(deep(YAML_LIMITS.depth - 3))).toMatchObject({ refused: 'deep' })
  })
})
