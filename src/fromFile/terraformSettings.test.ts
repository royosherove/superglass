import { describe, expect, it } from 'vitest'
import { BLOCK_LINES_MOST, HEREDOCS_MOST, settingsAndHeredocs, TEXT_MOST, TEXTS_MOST } from './terraformSettings'
import type { Field, Heredoc, Setting } from './terraformSettings'

const read = (text: string) => [...settingsAndHeredocs(text)]
/** What the walk answers of blocks and heredocs: without the names set outside them. */
const ofBlocks = (text: string) => read(text).filter((one) => !('field' in one))
const all = (text: string) => ofBlocks(text).filter((one): one is Setting => !('heredoc' in one))
const fields = (text: string) => read(text).filter((one): one is Field => 'field' in one)
const heredocs = (text: string) => read(text).filter((one): one is Heredoc => 'heredoc' in one)

describe('the settings of a Terraform file, read in one walk', () => {
  it('answers a variable and an output when their block closes, and a local where it is set', () => {
    const text = 'variable "a" {\n  type = string\n  default = "one"\n}\nlocals {\n  b = "two"\n  c = var.a\n}\noutput "d" {\n  value = "three"\n  sensitive = true\n}\n'
    expect(all(text)).toEqual([
      { name: 'a', sensitive: false, texts: [{ line: 3, text: 'one' }] },
      { name: 'b', sensitive: false, texts: [{ line: 6, text: 'two' }] },
      { name: 'd', sensitive: true, texts: [{ line: 10, text: 'three' }] },
    ])
  })

  it('reads the JSON form to the same answer', () => {
    const form = { variable: { a: { type: 'string', default: 'one' } }, locals: { b: 'two' }, output: { d: { value: 'three', sensitive: true } } }
    const told = [
      { name: 'a', sensitive: false, texts: ['one'] },
      { name: 'b', sensitive: false, texts: ['two'] },
      { name: 'd', sensitive: true, texts: ['three'] },
    ]
    for (const text of [JSON.stringify(form), JSON.stringify(form, null, 2)]) expect(all(text).map((one) => ({ ...one, texts: one.texts.map((said) => said.text) }))).toEqual(told)
  })

  it('takes a brace, a quote and a mark of a comment inside a quoted text, a comment and a heredoc as letters', () => {
    const text = 'variable "a" {\n  description = "a } and a # and a // and \\" a quote"\n  # }\n  /* }\n  } */\n  default = <<EOT\n}\n  two\nEOT\n}\nvariable "b" {\n  default = "${lookup(x, "k")}"\n}\n'
    expect(all(text)).toEqual([
      { name: 'a', sensitive: false, texts: [{ line: 7, text: '}' }, { line: 8, text: 'two' }] },
      { name: 'b', sensitive: false, texts: [{ line: 12, text: '${lookup(x, "k")}' }] },
    ])
  })

  it('answers a block that the text ends inside by what was read of it', () => {
    expect(all('variable "a" {\n  sensitive = true\n  default = "one"\n')).toEqual([{ name: 'a', sensitive: true, texts: [{ line: 3, text: 'one' }] }])
  })

  it('reads no block inside another block, and none under a word that only begins as one', () => {
    expect(all('resource "x" "y" {\n  variable "a" {\n    default = "one"\n  }\n  locals = { b = "two" }\n}\nvariables "c" {\n  default = "three"\n}\n')).toEqual([])
  })

  it('keeps a few texts of a block and the beginning of each', () => {
    const many = Array.from({ length: 3 * TEXTS_MOST }, (_, at) => `"${at}"`).join(', ')
    const [list] = all(`variable "a" {\n  default = [${many}]\n}\n`)
    expect(list.texts).toHaveLength(TEXTS_MOST)
    const [long] = all(`variable "a" {\n  default = "${'x'.repeat(10 * TEXT_MOST)}"\n}\n`)
    expect(long.texts[0].text).toHaveLength(TEXT_MOST)
    const [heredoc] = all(`variable "a" {\n  default = <<EOT\n${'line\n'.repeat(3 * TEXTS_MOST)}EOT\n}\n`)
    expect(heredoc.texts).toHaveLength(TEXTS_MOST)
  })

  it('ends a megabyte of nested blocks at the bound: one answer, with nothing of what stands past it', () => {
    const nested = `variable "a" {\n${'b {\n'.repeat(250_000)}default = "one"\n`
    expect(nested.length).toBeGreaterThan(1_000_000)
    expect(all(nested)).toEqual([{ name: 'a', sensitive: false, texts: [] }])
    const onOneLine = `variable "a" { ${'b { '.repeat(250_000)}default = "one"`
    expect(all(onOneLine)).toEqual([{ name: 'a', sensitive: false, texts: [] }])
    const heredoc = `locals {\n  a = <<EOT\n${'x\n'.repeat(BLOCK_LINES_MOST + 5)}EOT\n  b = "two"\n}\n`
    expect(all(heredoc).map((one) => one.name)).toEqual(['a'])
  })

  it('hands the lines of every heredoc, in whatever block it stands, each with its line', () => {
    const text = 'resource "x" "y" {\n  a = <<-EOT\n    one\n\n    two\n  EOT\n  b {\n    c = <<EOT\nthree\nEOT\n  }\n}\nd = <<EOT\nfour\nEOT\nlocals {\n  e = <<EOT\nfive\nEOT\n}\n'
    expect(ofBlocks(text)).toEqual([
      { heredoc: [{ line: 3, text: 'one' }, { line: 5, text: 'two' }] },
      { heredoc: [{ line: 9, text: 'three' }] },
      { heredoc: [{ line: 14, text: 'four' }] },
      { heredoc: [{ line: 18, text: 'five' }] },
      { name: 'e', sensitive: false, texts: [{ line: 18, text: 'five' }] },
    ])
  })

  it('hands the lines of a heredoc a piece of the bound of a block at a time, the beginning of each, and the heredocs of a file up to a bound', () => {
    const [long] = heredocs(`a = <<EOT\n${'line\n'.repeat(BLOCK_LINES_MOST + 5)}EOT\n`)
    expect(long.heredoc).toHaveLength(BLOCK_LINES_MOST)
    const [wide] = heredocs(`a = <<EOT\n${'x'.repeat(10 * TEXT_MOST)}\nEOT\n`)
    expect(wide.heredoc[0].text).toHaveLength(TEXT_MOST)
    const many = 'resource "x" "y" {\n  a = <<EOT\nline\nEOT\n}\n'.repeat(30_000)
    expect(many.length).toBeGreaterThan(1_000_000)
    expect(heredocs(many)).toHaveLength(HEREDOCS_MOST)
    expect(all(many)).toEqual([])
    expect(all(`${many}variable "a" {\n  default = "one"\n}\n`)).toEqual([{ name: 'a', sensitive: false, texts: [{ line: 150_002, text: 'one' }] }])
  })

  it('answers what follows two signs of less-than that no mark follows', () => {
    expect(all('locals {\n  a = 1 << 2\n  b = "two"\n}\nvariable "c" {\n  default = "three"\n}\n')).toEqual([
      { name: 'b', sensitive: false, texts: [{ line: 3, text: 'two' }] },
      { name: 'c', sensitive: false, texts: [{ line: 6, text: 'three' }] },
    ])
  })

  it.each([1, BLOCK_LINES_MOST - 1, BLOCK_LINES_MOST])('answers the block after a heredoc of %i lines with its true line', (lines) => {
    const text = `resource "x" "y" {\n  a = <<EOT\n${'line\n'.repeat(lines)}EOT\n}\nvariable "b" {\n  default = "one"\n}\n`
    expect(heredocs(text).map((one) => one.heredoc.length)).toEqual([lines])
    expect(all(text)).toEqual([{ name: 'b', sensitive: false, texts: [{ line: lines + 6, text: 'one' }] }])
  })

  it('takes the lines to the end of the text into a heredoc of twenty lines whose mark never comes: no block after it is answered', () => {
    const text = `a = <<EOT\n${'line\n'.repeat(20)}variable "b" {\n  default = "one"\n}\n`
    expect(heredocs(text).map((one) => one.heredoc.at(-1))).toEqual([{ line: 24, text: '}' }])
    expect(all(text)).toEqual([])
  })

  const LONG = BLOCK_LINES_MOST + 50

  it.each([
    ['a slash and a star', 'chmod +x /opt/depot/bin/*'],
    ['an open brace that nothing closes', "awk '{ print $1 ' /var/log/depot.log"],
    ['an open bracket', 'grep -c [0-9 /var/log/depot.log'],
    ['two signs of less-than before a digit', 'mask=$((1<<8))'],
  ])('walks a heredoc to its mark however many lines it has, the block after it is answered: %s past its line 400', (_, late) => {
    const script = Array.from({ length: LONG }, (_, at) => `    ${at === BLOCK_LINES_MOST + 20 ? late : `echo step ${at + 1}`}\n`).join('')
    const text = `resource "x" "y" {\n  user_data = <<-EOT\n${script}  EOT\n  after = "field"\n}\nvariable "b" {\n  default = "one"\n}\n`
    expect(fields(text).at(-1)).toEqual({ field: 'after', environment: false, texts: [{ line: LONG + 4, text: 'field' }] })
    expect(all(text)).toEqual([{ name: 'b', sensitive: false, texts: [{ line: LONG + 7, text: 'one' }] }])
  })

  it('takes the lines to the end of the text into a heredoc whose mark never comes, however many lines it has', () => {
    const text = `a = <<EOT\n${'line\n'.repeat(LONG)}variable "b" {\n  default = "one"\n}\n`
    expect(fields(text).map((one) => one.field)).toEqual(['a'])
    expect(all(text)).toEqual([])
  })

  it.each<[string, string, string]>([
    ['a hyphen inside it', 'USER-DATA', 'USER-DATA'],
    ['a letter beyond ASCII inside it', `D${String.fromCodePoint(0xe9)}POT`, `D${String.fromCodePoint(0xe9)}POT`],
    ['a no-break space behind it where it opens', `EOT${String.fromCodePoint(0xa0)}`, 'EOT'],
  ])('reads the mark of a heredoc whole, %s: the heredoc ends at its mark and the block after it is answered', (_, opener, closer) => {
    const text = `resource "x" "y" {\n  a = <<-${opener}\n  one\n  two\n  ${closer}\n}\nvariable "b" {\n  default = "three"\n}\n`
    expect(heredocs(text)).toEqual([{ heredoc: [{ line: 3, text: 'one' }, { line: 4, text: 'two' }] }])
    expect(all(text)).toEqual([{ name: 'b', sensitive: false, texts: [{ line: 8, text: 'three' }] }])
  })

  it.each<[string, string]>([
    ['a word', 'a = b <<EOT c'],
    ['a quoted text', 'a = b <<EOT "c"'],
    ['a comma and a closing bracket', 'a = [1 <<EOT, 2]'],
    ['a closing brace', 'a = { b = 1 <<-EOT }'],
  ])('opens no heredoc where %s follows the mark on its line: the lines under it are read as Terraform', (_, line) => {
    const text = `locals {\n  ${line}\n  c = "one"\n}\nvariable "b" {\n  default = "two"\n}\n`
    expect(heredocs(text)).toEqual([])
    expect(all(text)).toEqual([
      { name: 'c', sensitive: false, texts: [{ line: 3, text: 'one' }] },
      { name: 'b', sensitive: false, texts: [{ line: 6, text: 'two' }] },
    ])
  })

  it.each<[string, string]>([
    ['nothing', ''],
    ['a space and a tab', ' \t'],
    ['a carriage return', '\r'],
  ])('opens a heredoc where %s stands between its mark and the end of the line', (_, blanks) => {
    const text = `a = <<EOT${blanks}\none\nEOT\nvariable "b" {\n  default = "two"\n}\n`
    expect(heredocs(text)).toEqual([{ heredoc: [{ line: 2, text: 'one' }] }])
    expect(all(text)).toEqual([{ name: 'b', sensitive: false, texts: [{ line: 5, text: 'two' }] }])
  })

  /** How many lines each piece handed of a text holds. */
  const pieces = (text: string) => heredocs(text).map((one) => one.heredoc.length)

  it('hands a heredoc of 1,000 lines as three pieces: every line once, in order, with its true line', () => {
    const text = `a = <<EOT\n${Array.from({ length: 1000 }, (_, at) => `step ${at + 1}\n`).join('')}EOT\n`
    expect(pieces(text)).toEqual([BLOCK_LINES_MOST, BLOCK_LINES_MOST, 200])
    expect(heredocs(text).flatMap((one) => one.heredoc)).toEqual(Array.from({ length: 1000 }, (_, at) => ({ line: at + 2, text: `step ${at + 1}` })))
    expect(fields(text)).toEqual([{ field: 'a', environment: false, texts: Array.from({ length: TEXTS_MOST }, (_, at) => ({ line: at + 2, text: `step ${at + 1}` })) }])
  })

  it(`hands ${BLOCK_LINES_MOST} lines of a heredoc as one piece and one line more as two, an empty line counted as a line`, () => {
    expect(pieces(`a = <<EOT\n${'line\n'.repeat(BLOCK_LINES_MOST)}EOT\n`)).toEqual([BLOCK_LINES_MOST])
    expect(pieces(`a = <<EOT\n${'line\n'.repeat(BLOCK_LINES_MOST + 1)}EOT\n`)).toEqual([BLOCK_LINES_MOST, 1])
    expect(pieces(`a = <<EOT\n${'line\n\n'.repeat(BLOCK_LINES_MOST)}EOT\n`)).toEqual([BLOCK_LINES_MOST / 2, BLOCK_LINES_MOST / 2])
  })

  it('hands the first piece of a heredoc and as many later pieces as a file has, and still answers the block after it', () => {
    const lines = (HEREDOCS_MOST + 1) * BLOCK_LINES_MOST + 1
    const text = `resource "x" "y" {\n  a = <<EOT\n${'line\n'.repeat(lines)}EOT\n}\nvariable "b" {\n  default = "one"\n}\n`
    expect(pieces(text)).toEqual(Array.from({ length: HEREDOCS_MOST + 1 }, () => BLOCK_LINES_MOST))
    expect(all(text)).toEqual([{ name: 'b', sensitive: false, texts: [{ line: lines + 6, text: 'one' }] }])
  })

  it('counts the later pieces of a long script apart: the heredocs behind it are handed as behind a short one', () => {
    const long = `a = <<EOT\n${'line\n'.repeat(5 * BLOCK_LINES_MOST)}EOT\n`
    const behind = (count: number) => Array.from({ length: count }, (_, at) => `b = <<EOT\nshort ${at + 1}\nEOT\n`).join('')
    expect(heredocs(`${long}${behind(HEREDOCS_MOST - 1)}`).at(-1)?.heredoc[0].text).toBe(`short ${HEREDOCS_MOST - 1}`)
    const handed = heredocs(`${long}${behind(HEREDOCS_MOST)}`)
    expect(handed).toHaveLength(HEREDOCS_MOST + 4)
    expect(handed.at(-1)?.heredoc[0].text).toBe(`short ${HEREDOCS_MOST - 1}`)
  })

  it('hands the later pieces of the long scripts of a file until their own count is met, and the first piece of each script after that', () => {
    const scripts = HEREDOCS_MOST / 2 + 1
    const long = `a = <<EOT\n${'line\n'.repeat(3 * BLOCK_LINES_MOST)}EOT\n`
    const handed = heredocs(long.repeat(scripts))
    expect(handed).toHaveLength(scripts + HEREDOCS_MOST)
    expect(handed.at(-1)?.heredoc).toHaveLength(BLOCK_LINES_MOST)
    expect(handed.at(-1)?.heredoc[0].line).toBe((scripts - 1) * (3 * BLOCK_LINES_MOST + 2) + 2)
  })

  it('answers each text of a list that a name of locals is set to under that name', () => {
    expect(all('locals {\n  a = ["one", var.b,\n    "two"]\n  c = [["three"]]\n}\n')).toEqual([
      { name: 'a', sensitive: false, texts: [{ line: 2, text: 'one' }] },
      { name: 'a', sensitive: false, texts: [{ line: 3, text: 'two' }] },
    ])
    expect(all(JSON.stringify({ locals: { a: ['one'] } }))).toEqual([{ name: 'a', sensitive: false, texts: [{ line: 1, text: 'one' }] }])
  })

  it('counts the line ends of a comment to its end, however many comments share a line', () => {
    const text = 'locals {\n  /* one\n  two */ a = "x" /* three */ /* four\n  */\n  b = "y" /* five */\n  c = "z"\n}\n'
    expect(all(text).map((one) => [one.name, one.texts[0].line])).toEqual([['a', 3], ['b', 5], ['c', 6]])
  })
})

describe('the names that a Terraform file sets outside a variable, an output and locals, read in the same walk', () => {
  const told = (text: string) => fields(text).map((one) => [one.field, one.environment, ...one.texts.map((said) => `${said.line}: ${said.text}`)])

  it('hands a name set to a quoted text or to a heredoc, and none that is set to a word, a call or a list', () => {
    const text = 'resource "a" "b" {\n  one = "x"\n  two = var.x\n  three = file("y")\n  four = ["z"]\n  five = <<EOT\n  v\n  w\nEOT\n  inner {\n    six = "u"\n  }\n}\nseven = "t"\n'
    expect(told(text)).toEqual([['one', false, '2: x'], ['five', false, '7: v', '8: w'], ['six', false, '11: u'], ['seven', false, '14: t']])
  })

  it('hands none of a variable, an output or locals: their answer is the block\'s', () => {
    expect(fields('variable "a" {\n  default = "x"\n}\nlocals {\n  b = "y"\n}\noutput "c" {\n  value = "z"\n}\n')).toEqual([])
  })

  it.each([
    ['a block', 'environment {\n  A = "x"\n}'],
    ['a map', 'environment = {\n  A = "x"\n}'],
    ['a map under a block', 'environment {\n  variables = {\n  A = "x"\n  }\n}'],
    ['the JSON form', '"environment": {\n  "A": "x"\n}'],
    ...['env', 'envs', 'environment_variables', 'secure_environment_variables', 'build_environment_variables', 'runtime_environment_variables', 'app_settings', 'config_vars', 'sensitive_config_vars'].map(
      (name) => [`a map named ${name}`, `${name} = {\n  A = "x"\n}`],
    ),
  ])('says of a name inside %s that it stands in an environment', (_, inside) => {
    expect(told(`resource "a" "b" {\n${inside}\n  after = "y"\n}\n`).filter(([name]) => name !== 'variables')).toEqual([['A', true, expect.stringContaining(': x')], ['after', false, expect.stringContaining(': y')]])
  })

  it('answers a pair of name and value inside an environment as one name, in either order and once both are said', () => {
    const text = 'resource "a" "b" {\n  env {\n    name = "A"\n    value = "x"\n  }\n  environment = [{ value = "y", name = "B" }, { name = "C" }]\n  environment_variable {\n    name = "D"\n    value = <<EOT\n    z\nEOT\n  }\n  name = "e"\n  value = "f"\n}\n'
    expect(told(text)).toEqual([['A', true, '4: x'], ['B', true, '6: y'], ['D', true, '10: z'], ['name', false, '13: e'], ['value', false, '14: f']])
  })

  it('says a resource that is only called as an environment is none', () => {
    expect(told('resource "environment" "env" {\n  A = "x"\n}\n')).toEqual([['A', false, '2: x']])
  })

  it('hands the last units of a name and the beginning of a text', () => {
    const [one] = fields(`${'n'.repeat(TEXT_MOST)}_end = "${'t'.repeat(TEXT_MOST + 50)}"\n`)
    expect([one.field.length, one.field.endsWith('_end'), one.texts[0].text.length]).toEqual([TEXT_MOST, true, TEXT_MOST])
  })
})

/** A text that the walk can read, and how many of its places the walk has read: by a place, a search or a cut. */
function counted(real: string): { text: string; readings: () => number } {
  let readings = 0
  const asked = {
    length: real.length,
    indexOf(what: string, from: number): number {
      const found = real.indexOf(what, from)
      readings += (found < 0 ? real.length : found + what.length) - Math.min(from, real.length)
      return found
    },
    slice(from: number, to: number): string {
      readings += Math.max(0, Math.min(to, real.length) - from)
      return real.slice(from, to)
    },
  }
  const text = new Proxy(asked, {
    get(known, key) {
      if (typeof key === 'symbol' || key in known) return Reflect.get(known, key)
      const place = Number(key)
      if (!Number.isInteger(place)) throw new Error(`The walk asks its text for ${key}, which this count does not know.`)
      readings += 1
      return real[place]
    },
  })
  return { text: text as unknown as string, readings: () => readings }
}

describe('the walk of a Terraform file reads each letter a few times at the most', () => {
  const MEGABYTE = 1_048_576
  const READINGS_OF_A_LETTER_MOST = 4
  const ON_ONE_LINE: [string, string][] = [
    ['empty comments', '/**/'],
    ['comments with a space after each', '/* */ '],
    ['opening marks of a comment', '/*'],
    ['comments that close on their own slash', '/*/'],
    ['comments between a name, its sign and its value', 'a /**/ = /**/ "b" '],
    ['comments that hold the mark of a heredoc', '/*<<A*/'],
    ['marks of a heredoc one behind another', '<<A'],
    ['marks of a heredoc with a word behind each', '<<-A b '],
    ['closing marks before opening marks', '*/ /*'],
    ['settings with a comment after each', 'x = "a" /* b */ '],
  ]

  it.each(ON_ONE_LINE)('a megabyte of %s on one line', (_, unit) => {
    const { text, readings } = counted(unit.repeat(Math.ceil(MEGABYTE / unit.length)))
    expect(ofBlocks(text)).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  it.each<[string, string, number]>([
    ['names set in an environment, a comment after each', 'environment { A_PW = "b" /* c */ } ', 1],
    ['pairs of a name and a value in a list of an environment', 'env = [{ name = "A_PW", value = "b" }] ', 1],
    ['environments that open and never close', 'environment { A_PW = "b" ', 1],
    ['fields outside every environment', 'private_key = "b" /**/ ', 1],
  ])('two megabytes of %s on one line: each is handed once', (_, unit, each) => {
    const times = Math.ceil((2 * MEGABYTE) / unit.length)
    const { text, readings } = counted(unit.repeat(times))
    let handed = 0
    for (const one of settingsAndHeredocs(text)) if ('field' in one) handed += 1
    expect(handed).toBeLessThanOrEqual(times * each)
    expect(handed).toBeGreaterThan(0)
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  it.each([
    ['closed by its mark', 'EOT\n'],
    ['whose mark never comes', ''],
  ])('a megabyte that is one heredoc %s', (_, end) => {
    const script = 'echo step by step\n'
    const { text, readings } = counted(`a = <<EOT\n${script.repeat(Math.ceil(MEGABYTE / script.length))}${end}`)
    expect(heredocs(text)).toHaveLength(HEREDOCS_MOST + 1)
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  it('the first piece of a heredoc is handed before the rest of it is read', () => {
    const script = 'echo step by step\n'
    const { text, readings } = counted(`a = <<EOT\n${script.repeat(Math.ceil(MEGABYTE / script.length))}EOT\n`)
    const first = settingsAndHeredocs(text).next().value
    expect(first).toMatchObject({ heredoc: { length: BLOCK_LINES_MOST } })
    expect(readings()).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST * BLOCK_LINES_MOST * script.length)
  })

  it('a megabyte of comments of several lines', () => {
    const { text, readings } = counted('/* one\ntwo\n*/\n'.repeat(Math.ceil(MEGABYTE / 14)))
    expect([...settingsAndHeredocs(text)]).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })
})
