import { beforeEach, describe, expect, it, vi } from 'vitest'
import { YAML_LIMITS } from './limits'
import { patchYaml } from './patch'
import type { YamlChange, YamlStep } from './patch'
import { readYaml } from './read'
import type { YamlValue } from './read'

vi.mock('./read', async (original) => {
  const actual = await original<typeof import('./read')>()
  return { ...actual, readYaml: vi.fn(actual.readYaml) }
})

/** What a text holds, as plain data: a mapping as pairs, so that a key may be any word. */
function held(value: YamlValue | null): unknown {
  if (value === null) return null
  if (value.kind === 'text') return value.text
  return value.kind === 'list' ? value.items.map(held) : value.entries.map((entry) => [entry.key, held(entry.value)])
}

const holds = (text: string): unknown => {
  const read = readYaml(text)
  return 'refused' in read ? read : held(read.value)
}

const patched = (text: string, ...changes: YamlChange[]): string => {
  const answer = patchYaml(text, changes)
  expect(answer.refused).toEqual([])
  return answer.text
}

const set = (at: YamlStep[], text: string): YamlChange => ({ at, text })

describe('a value that stands on one line is changed, and every other byte stays', () => {
  it('keeps the blanks, the comment after the value and the lines around it', () => {
    expect(patched('# the settings\nmodel:   auto   # the default\nrunner: small\n', set(['model'], 'opus'))).toBe('# the settings\nmodel:   opus   # the default\nrunner: small\n')
  })

  it('finds a value under keys, in a mapping that is an item of a list, and on the line under its key', () => {
    const text = 'harness:\n  type: claude\nsteps:\n  - name: plan\n    model: auto\n  - - deep\nlong:\n  text below\n'
    expect(patched(text, set(['harness', 'type'], 'codex'))).toBe(text.replace('claude', 'codex'))
    expect(patched(text, set(['steps', 0, 'name'], 'draft'))).toBe(text.replace('name: plan', 'name: draft'))
    expect(patched(text, set(['steps', 0, 'model'], 'opus'))).toBe(text.replace('auto', 'opus'))
    expect(patched(text, set(['steps', 1, 0], 'deeper'))).toBe(text.replace('- - deep', '- - deeper'))
    expect(patched(text, set(['long'], 'other text'))).toBe(text.replace('text below', 'other text'))
  })

  it('changes one item of a list in a block and of a list between brackets, and leaves the marks of the other items', () => {
    const text = "workers:\n  - coder\n  - 'reviewer'   # reads\nstages: [plan, \"build, twice\", 'ship' ]  # three\n"
    expect(patched(text, set(['workers', 0], 'writer'))).toBe(text.replace('coder', 'writer'))
    expect(patched(text, set(['workers', 1], 'checker'))).toBe(text.replace('reviewer', 'checker'))
    expect(patched(text, set(['stages', 0], 'design'))).toBe(text.replace('plan', 'design'))
    expect(patched(text, set(['stages', 1], 'build'))).toBe(text.replace('"build, twice"', '"build"'))
    expect(patched(text, set(['stages', 2], "it's"))).toBe(text.replace("'ship'", "'it''s'"))
    expect(patched(text, set(['stages', 0], 'a, b'))).toBe(text.replace('plan', '"a, b"'))
  })

  it('keeps CR LF, a byte order mark and a first line of three dashes', () => {
    const text = '\ufeff---\r\nauthMode: "token"\r\nenabled: true\r\n'
    expect(patched(text, set(['authMode'], 'signature'), set(['enabled'], 'false'))).toBe('\ufeff---\r\nauthMode: "signature"\r\nenabled: false\r\n')
  })

  it('lays several changes of one text together, in whatever order they are handed', () => {
    const text = 'a: 1\nb: [x, y]\nc:\n  d: z\n'
    expect(patched(text, set(['c', 'd'], 'w'), set(['b', 1], 'v'), set(['a'], '2'))).toBe('a: 2\nb: [x, v]\nc:\n  d: w\n')
  })
})

describe('a value keeps its form where the new text reads back so', () => {
  it('leaves a plain value plain and a quoted value in its marks', () => {
    expect(patched('a: one\nb: \'two\'\nc: "three"\n', set(['a'], 'uno'), set(['b'], 'dos'), set(['c'], 'tres'))).toBe('a: uno\nb: \'dos\'\nc: "tres"\n')
  })

  it.each([
    ['', '""'],
    [' led by a blank', '" led by a blank"'],
    ['a: b', '"a: b"'],
    ['ends with a colon:', '"ends with a colon:"'],
    ['a #b', '"a #b"'],
    ['[x]', '"[x]"'],
    ['{}', '"{}"'],
    ['- x', '"- x"'],
    ['&x', '"&x"'],
    ['*x', '"*x"'],
    ['!x', '"!x"'],
    ['|', '"|"'],
    ['"quoted"', '"\\"quoted\\""'],
    ["'quoted'", '"\'quoted\'"'],
    ['a\ttab at its end\t', '"a\\ttab at its end\\t"'],
  ])('writes %j, which no plain text says, as %s', (asked, written) => {
    expect(patched('key: plain # kept\n', set(['key'], asked))).toBe(`key: ${written} # kept\n`)
    expect(holds(`key: ${written}\n`)).toEqual([['key', asked]])
  })

  it('writes between brackets in quotation marks what would end an item there', () => {
    expect(patched('k: [a, b]\n', set(['k', 0], 'x]'))).toBe('k: ["x]", b]\n')
    expect(patched('k: [a, b]\n', set(['k', 1], ''))).toBe('k: [a, ""]\n')
  })

  it('writes a backslash and a quotation mark between double quotation marks as their escapes', () => {
    expect(patched('k: "a"\n', set(['k'], 'back\\slash "and" mark'))).toBe('k: "back\\\\slash \\"and\\" mark"\n')
  })

  it('keeps single marks for whatever stands on one line', () => {
    expect(patched("k: 'a'\n", set(['k'], 'bell \u0007 \u2028'))).toBe("k: 'bell \u0007 \u2028'\n")
  })

  it('writes every mark that it puts between double quotation marks so that the reader reads it back', () => {
    const unread: number[] = []
    for (let unit = 0; unit <= 0x2100; unit += 1) {
      if (unit === 0x0a || unit === 0x0d) continue
      const asked = `a${String.fromCharCode(unit)}b`
      const answer = patchYaml('k: "old"\n', [set(['k'], asked)])
      if (answer.refused.length > 0 || JSON.stringify(holds(answer.text)) !== JSON.stringify([['k', asked]]) || answer.text.split('\n').length !== 2) unread.push(unit)
    }
    expect(unread).toEqual([])
  })
})

describe('the name of a key is changed, and every other byte stays', () => {
  it('renames a key at the top, under a key and after the dash of a list', () => {
    const text = 'stages:\n  review:   # the second\n    worker: reviewer\nlist:\n  - name: a\n    kind: b\n'
    expect(patched(text, { at: ['stages', 'review'], key: 'check' })).toBe(text.replace('review:', 'check:'))
    expect(patched(text, { at: ['list', 0, 'name'], key: 'label' })).toBe(text.replace('name:', 'label:'))
    expect(patched(text, { at: ['list'], key: 'rows' }, set(['list', 0, 'kind'], 'c'))).toBe(text.replace('list:', 'rows:').replace('kind: b', 'kind: c'))
  })

  it.each(['"b"', "'b'", '&x b', '!!str b', '*x ', '? b ', '', '[b]', '{b}', 'b: c', '- b', '#b', ' b', 'b ', 'b\nc', '<<'])('refuses %j, which the reader would not read back as that key', (key) => {
    const text = 'a: 1\nold: 2\n'
    expect(patchYaml(text, [{ at: ['old'], key }])).toEqual({ text, refused: [{ change: 0, why: 'noPlainKey' }] })
  })

  it('refuses a name that another key of the same mapping has', () => {
    const text = 'a: 1\nold: 2\n'
    expect(patchYaml(text, [{ at: ['old'], key: 'a' }])).toEqual({ text, refused: [{ change: 0, why: 'keyTwice' }] })
  })
})

describe('what is not changed is refused by its name, and the text comes back as it was', () => {
  const text = 'name: mill\nmap:\n  k: v\nlist:\n  - a\nprompt: |\n  two\n  lines\nempty:\nnone: []\n'

  it.each([
    [set(['absent'], 'x'), 'noPlace'],
    [set(['name', 'deeper'], 'x'), 'noPlace'],
    [set(['list', 4], 'x'), 'noPlace'],
    [set(['list', 'a'], 'x'), 'noPlace'],
    [{ at: ['list', 0], key: 'x' }, 'noPlace'],
    [{ at: [], key: 'x' }, 'noPlace'],
    [set(['map'], 'x'), 'notOneLine'],
    [set(['list'], 'x'), 'notOneLine'],
    [set(['prompt'], 'x'), 'notOneLine'],
    [set(['empty'], 'x'), 'notOneLine'],
    [set(['none'], 'x'), 'notOneLine'],
    [set(['name'], 'two\nlines'), 'lineBreak'],
    [set(['name'], 'two\rlines'), 'lineBreak'],
  ] as const)('%j: %s', (change, why) => {
    expect(patchYaml(text, [change])).toEqual({ text, refused: [{ change: 0, why }] })
  })

  it('refuses every change of a text that the reader refuses, and of a text past the bounds', () => {
    expect(patchYaml('a: &anchor 1\n', [set(['a'], '2'), set(['b'], '3')])).toEqual({ text: 'a: &anchor 1\n', refused: [{ change: 0, why: 'unread' }, { change: 1, why: 'unread' }] })
    expect(patchYaml('a: 1\n', [set(['a'], '2')], { ...YAML_LIMITS, letters: 4 })).toEqual({ text: 'a: 1\n', refused: [{ change: 0, why: 'unread' }] })
  })

  it('refuses the second of two changes of one place and lays the first', () => {
    expect(patchYaml('a: 1\nb: 2\n', [set(['a'], 'x'), set(['a'], 'y'), set(['b'], 'z')])).toEqual({ text: 'a: x\nb: z\n', refused: [{ change: 1, why: 'twice' }] })
  })

  it('lays the changes that can be laid beside one that is refused', () => {
    expect(patchYaml(text, [set(['prompt'], 'x'), set(['name'], 'press')])).toEqual({ text: text.replace('mill', 'press'), refused: [{ change: 0, why: 'notOneLine' }] })
  })

  it('hands the text back as it was where the patched text would be past the bounds of the reader', () => {
    expect(patchYaml('a: 1\n', [set(['a'], 'a longer text')], { ...YAML_LIMITS, letters: 6 })).toEqual({ text: 'a: 1\n', refused: [{ change: 0, why: 'unkept' }] })
  })
})

describe('after every patch the text holds what it held, but for what was asked', () => {
  const text = [
    '\ufeff---',
    '# a file of many forms',
    'name: mill   # the name',
    "quoted: 'it''s'",
    'double: "a \\"word\\" \\u00e9"',
    'list:',
    '  - one',
    '  - "two"',
    '  - key: value',
    '    other: [a, \'b\', "c"]',
    'deep:',
    '  deeper:',
    '    deepest: 1',
    'below:',
    '  on the line below',
    'prompt: |',
    '  kept: as it is',
    '',
  ].join('\r\n')
  const places: YamlStep[][] = [['name'], ['quoted'], ['double'], ['list', 0], ['list', 1], ['list', 2, 'key'], ['list', 2, 'other', 0], ['list', 2, 'other', 1], ['list', 2, 'other', 2], ['deep', 'deeper', 'deepest'], ['below']]
  const ASKED = ['x', '', 'a: b', '#', ' # ', "it's", '"', '\\', '[', ']', ',', '- ', '---', 'true', '0', '\u00e9\u2028', 'a\tb', `${'long '.repeat(40)}end`]

  /** What `value` holds with the text at the end of `at` replaced. */
  function withText(value: unknown, at: YamlStep[], asked: string): unknown {
    if (at.length === 0) return asked
    const [step, ...rest] = at
    return (value as unknown[]).map((one, index) => {
      if (typeof step === 'number') return index === step ? withText(one, rest, asked) : one
      const [key, under] = one as [string, unknown]
      return key === step ? [key, withText(under, rest, asked)] : one
    })
  }

  it.each(places)('at %j', (...at) => {
    const before = holds(text)
    const lines = text.split('\r\n')
    for (const asked of ASKED) {
      const after = patched(text, set(at, asked))
      expect(holds(after), asked).toEqual(withText(before, at, asked))
      const changedLines = after.split('\r\n').filter((line, index) => line !== lines[index])
      expect(after.split('\r\n').length, asked).toBe(lines.length)
      expect(changedLines.length, asked).toBeLessThanOrEqual(1)
    }
  })
})

describe('the work of a patch grows with the text and with what is asked, and with nothing else', () => {
  const rows = 500
  const text = `${Array.from({ length: rows }, (_, row) => `key${row}: value${row}   # a comment that is kept`).join('\n')}\nwide: [${Array.from({ length: rows }, (_, row) => `item${row}`).join(', ')}]\n`
  const lettersRead = (): number => vi.mocked(readYaml).mock.calls.reduce((sum, [read]) => sum + read.length, 0)
  const wholeReadings = (): number => vi.mocked(readYaml).mock.calls.filter(([read]) => read.length >= text.length / 2).length

  beforeEach(() => {
    vi.mocked(readYaml).mockClear()
  })

  it('reads the whole text twice, once as it was handed and once as it is patched, for one change and for a thousand', () => {
    expect(patchYaml(text, [set(['key7'], 'x')]).refused).toEqual([])
    expect(wholeReadings()).toBe(2)
    vi.mocked(readYaml).mockClear()
    const every = [...Array.from({ length: rows }, (_, row) => set([`key${row}`], `new${row}`)), ...Array.from({ length: rows }, (_, row) => set(['wide', row], `thing${row}`))]
    const answer = patchYaml(text, every)
    expect(answer.refused).toEqual([])
    expect(answer.text).toBe(text.replaceAll('value', 'new').replaceAll('item', 'thing'))
    expect(wholeReadings()).toBe(2)
    // Beside the two readings each asked text is read in a probe of its own length and a few letters, three times at the most.
    const asked = every.reduce((sum, change) => sum + ('text' in change ? change.text.length + 8 : 0), 0)
    expect(lettersRead()).toBeLessThanOrEqual(text.length + answer.text.length + 3 * asked)
  })
})
