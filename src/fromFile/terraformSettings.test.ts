import { describe, expect, it } from 'vitest'
import { BLOCK_LINES_MOST, HEREDOCS_MOST, OPEN_MOST, settingsAndHeredocs, settingsRead, TEXT_MOST, TEXTS_MOST } from './terraformSettings'
import type { Field, Heredoc, Setting } from './terraformSettings'

/** The units of the reading by what stands open inside a quoted text, those of the reading by the count, and those of both, as the check for secrets is handed them. */
const read = (text: string) => [...settingsRead(text, false)]
const byCount = (text: string) => [...settingsRead(text, true)]
const both = (text: string) => [...settingsAndHeredocs(text)]
/** What the walk answers of blocks and heredocs: without the names set outside them. */
const ofBlocks = (text: string, units = read) => units(text).filter((one) => !('field' in one))
const all = (text: string, units = read) => ofBlocks(text, units).filter((one): one is Setting => !('heredoc' in one))
const fields = (text: string) => read(text).filter((one): one is Field => 'field' in one)
const heredocs = (text: string, units = read) => units(text).filter((one): one is Heredoc => 'heredoc' in one)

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

  /** Quoted texts, without their own marks, that hold a quoted closing brace inside an interpolation or a directive. */
  const BRACE_INSIDE: [string, string][] = [
    ['an interpolation whose argument is a quoted closing brace', '${replace(var.n, "}", "")} see'],
    ['a directive that compares with a quoted closing brace', '%{ if var.n == "}" }yes%{ endif } see'],
    ['an object with a quoted text inside an interpolation and an index by a quoted key behind it', '${ { a = "b" }["a"] } see'],
    ['a choice between two quoted texts with a brace in each', '${var.n ? "}" : "{"} see'],
    ['an interpolation in a quoted text in an interpolation, a quoted closing brace deepest', '${f("a ${g("}")} b")} see'],
    ['an interpolation three deep, a quoted closing brace deepest', '${f("a ${g("b ${h("}")} c")} d")} see'],
    ['an escaped quote in a quoted text in an interpolation, a quoted closing brace deepest', '${f("a \\" ${g("}")} b")} see'],
  ]
  const NO_BRACE_INSIDE: [string, string][] = [
    ['an interpolation in a quoted text in an interpolation', '${f("a ${g("x")} b")} see'],
    ['an interpolation three deep', '${f("a ${g("b ${h("x")} c")} d")} see'],
    ['an escaped quote in a quoted text in an interpolation', '${f("a \\" ${g("x")} b")} see'],
  ]
  /** Quoted texts whose interpolation holds a comment between a slash-star and a star-slash. */
  const COMMENT_INSIDE: [string, string][] = [
    ['a comment with one quote inside an interpolation', '${ var.a /* a " mark */ } see'],
    ['a comment with a closing brace inside an interpolation', '${ var.a /* a } mark */ } see'],
    ['a comment with stars, a quote and an opening brace inside an interpolation', '${ var.a /** " { **/ } see'],
  ]
  const withSigns = (texts: [string, string][]): [string, string][] => texts.flatMap(([title, inner]) => [[title, inner], [`${title}, two signs of less-than and a word behind it`, `${inner} <<EOT`]])

  it.each(withSigns([...BRACE_INSIDE, ...NO_BRACE_INSIDE, ...COMMENT_INSIDE]))('hands %s as one text, and answers its block where the block closes', (_, inner) => {
    const text = `resource "x" "y" {\n  note = "${inner}"\n}\nvariable "a" {\n  description = "${inner}"\n  default = "one"\n}\n`
    expect(read(text)).toEqual([
      { field: 'note', environment: false, texts: [{ line: 2, text: inner }] },
      { name: 'a', sensitive: false, texts: [{ line: 6, text: 'one' }] },
    ])
  })

  it.each(withSigns([...BRACE_INSIDE, ...COMMENT_INSIDE, ['a quoted opening brace inside an interpolation', '${lookup(x, "{")} see']]))('ends %s, in the JSON form, at the first quote that no backslash escapes', (_, inner) => {
    const form = { locals: { note: inner, db_pass: 'two' } }
    const written = JSON.stringify(inner).slice(1, -1)
    for (const text of [JSON.stringify(form), JSON.stringify(form, null, 2)]) expect(all(text).map((one) => [one.name, one.texts[0].text])).toEqual([['note', written], ['db_pass', 'two']])
  })

  it('closes the braces around a quoted text whose interpolation holds a comment with one quote, and reads the blocks behind it as they stand', () => {
    const text = 'locals {\n  tags = { note = "${ var.a /* a " mark */ }", next = "two" }\n  b = "three"\n}\nvariable "c" {\n  sensitive = true\n  default = "four"\n}\n'
    expect(all(text).map((one) => [one.name, one.sensitive, one.texts[0].line])).toEqual([
      ['note', false, 2],
      ['next', false, 2],
      ['b', false, 3],
      ['c', true, 7],
    ])
  })

  it('closes a comment inside an interpolation that ends on a backslash, and reads the blocks behind it as they stand', () => {
    const text = 'locals { note = "${ var.a /* d:\\*/ }", next = "two" }\nvariable "c" {\n  sensitive = true\n  default = "four"\n}\n'
    expect(all(text).map((one) => [one.name, one.sensitive, one.texts[0].line])).toEqual([
      ['note', false, 1],
      ['next', false, 1],
      ['c', true, 4],
    ])
  })

  it.each([
    ['a doubled dollar before a brace that nothing closes', '$${ kept'],
    ['three dollars before a brace that nothing closes', '$$${ kept'],
    ['a doubled percent before a brace that nothing closes', '%%{ kept'],
    ['a doubled dollar before a brace that closes', '$${ kept } see'],
    ['a doubled dollar before two braces of which one closes', '$${ { kept } see'],
    ['a doubled dollar before a brace with an escaped quoted text inside', '$${ \\"kept\\" } see'],
    ['a doubled percent before a brace that closes', '%%{ kept } see'],
  ])('passes %s as letters: the text ends at its mark', (_, inner) => {
    expect(fields(`x = { note = "${inner}", next = "two" }\n`).map((one) => [one.field, one.texts[0].text])).toEqual([['note', inner], ['next', 'two']])
  })

  it('ends a quoted text that holds more open braces than are remembered where its openers and closing braces say', () => {
    const inner = `\${ ${'{ a = '.repeat(OPEN_MOST)}1${' }'.repeat(OPEN_MOST)} }`
    const text = JSON.stringify({ locals: { note: inner, db_pass: 'two' } })
    expect(all(text).map((one) => [one.name, one.texts[0].text])).toEqual([['note', inner], ['db_pass', 'two']])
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

describe('the units of a Terraform file by both readings of its quoted texts', () => {
  it('hands the units of one reading, then all those of the other: a unit that both find is handed twice', () => {
    const text = 'locals {\n  a = "one"\n}\nresource "x" "y" {\n  note = "${var.a} two"\n  script = <<EOT\nstep\nEOT\n}\nvariable "c" {\n  default = "three"\n}\n'
    expect(read(text)).toHaveLength(5)
    expect(byCount(text)).toEqual(read(text))
    expect(both(text)).toEqual([...read(text), ...byCount(text)])
  })

  it('hands a unit that the reading by the count ends elsewhere behind the units of the other reading', () => {
    const text = 'x = { note = "${f("}")} see", next = "two" }\n'
    expect(read(text).map((one) => 'field' in one && [one.field, one.texts[0].text])).toEqual([['note', '${f("}")} see'], ['next', 'two']])
    expect(byCount(text)).toContainEqual({ field: 'note', environment: false, texts: [{ line: 1, text: '${f("}' }] })
    expect(both(text)).toEqual([...read(text), ...byCount(text)])
  })

  it('answers a block by either reading where the two close it on different lines', () => {
    const text = 'variable "c" {\n  description = "${ { b = "x" }["b"] == "{" ? 1 :\n    2 }"\n  sensitive = true\n  default = "four"\n}\n'
    expect(all(text)).toEqual([{ name: 'c', sensitive: false, texts: [] }])
    expect(all(text, both)).toEqual([...all(text), { name: 'c', sensitive: true, texts: [{ line: 5, text: 'four' }] }])
  })

  it('keeps nothing while it hands 200,000 fields: the heap grows by less than 128 MB', () => {
    const UNITS = 200_000
    const names = Array.from({ length: UNITS }, (_, at) => `name = "n${at}"\n`).join('')
    const text = `environment {\nvalue = <<EOT\n${`${'s'.repeat(TEXT_MOST)}\n`.repeat(8)}EOT\n${names}}\n`
    const before = process.memoryUsage().heapUsed
    let fields = 0
    let most = before
    for (const one of settingsAndHeredocs(text)) {
      if (!('field' in one)) continue
      fields += 1
      if (fields % 10_000 === 0) most = Math.max(most, process.memoryUsage().heapUsed)
    }
    expect(fields).toBeGreaterThanOrEqual(UNITS)
    expect(most - before).toBeLessThan(128 * 1_048_576)
  })
})

describe('the two walks of a Terraform file together read each letter a few times at the most', () => {
  const MEGABYTE = 1_048_576
  /** Twice what the walk by the count reads of a letter, and once more for the other walk. */
  const READINGS_OF_A_LETTER_MOST = 8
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
    expect(ofBlocks(text, both)).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  it.each<[string, string]>([
    ['openers of an interpolation', '${'],
    ['openers of a directive', '%{'],
    ['signs of a dollar', '$'],
    ['doubled dollars before a brace', '$${'],
    ['doubled percents before a brace', '%%{'],
    ['an opener and a quotation mark by turns', '${"'],
    ['an opener, an opening brace and a quotation mark by turns', '${{"'],
    ['backslashes inside an interpolation', '${\\'],
    ['comments inside an interpolation', '${/**/'],
    ['slashes and stars inside an interpolation', '${/*/'],
  ])('a megabyte of %s inside one quoted text on one line', (_, unit) => {
    const { text, readings } = counted(`"${unit.repeat(Math.ceil(MEGABYTE / unit.length))}`)
    expect(ofBlocks(text, both)).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  it.each<[string, string]>([
    ['quoted texts on one line that each hold a quoted text inside an interpolation', '"${f("a")}" '],
    ['quoted texts on one line that each go past the bound of what stands open', `"\${${'{'.repeat(OPEN_MOST)}${'}'.repeat(OPEN_MOST)}}" `],
    ['lines that each leave an interpolation open in a quoted text', '"${a\n'],
  ])('a megabyte of %s', (_, unit) => {
    const { text, readings } = counted(unit.repeat(Math.ceil(MEGABYTE / unit.length)))
    expect(ofBlocks(text, both)).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  /** Quoted texts that each close a directive and open the next, so that little stands open along the line, which ends on more open braces than are remembered. */
  const closeAndOpen = (units: number): string => {
    const end = `"%{${'{'.repeat(OPEN_MOST + 8)}`
    return `${'"}%{"'.repeat(Math.ceil((units - end.length) / 5))}${end}`
  }

  it.each([2, 4, 8, 16, 32, 64])('a line of %i KB of quoted texts that each close a directive and open the next', (kilobytes) => {
    const { text, readings } = counted(closeAndOpen(kilobytes * 1024))
    expect(ofBlocks(text, both)).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  /** What stands behind a quoted text that opens a directive, on a line that ends on more open braces than are remembered. */
  const behindADirective = (head: string, unit: string, units: number): string => {
    const end = `%{\${${'{'.repeat(OPEN_MOST + 8)}`
    return `${head}${unit.repeat(Math.ceil((units - head.length - end.length) / unit.length))}${end}`
  }

  it.each<[string, () => string]>([
    ['quoted texts on one line that each close a directive and open the next', () => closeAndOpen(MEGABYTE)],
    ['such texts in lines of 4,000 letters', () => `${closeAndOpen(4000)}\n`.repeat(Math.ceil(MEGABYTE / 4001))],
    ['quoted texts on one line that each open a directive', () => '"%{"'.repeat(MEGABYTE / 4)],
    ['quoted texts of dollars on one line behind a quoted text that opens a directive', () => behindADirective('"%{"', `"${'$'.repeat(30)}"`, MEGABYTE)],
    ['short names in lines of 2,000 letters behind a quoted text that opens a directive', () => `${behindADirective('"}%{"', '=a', 2000)}\n`.repeat(Math.ceil(MEGABYTE / 2001))],
    ['short names on one line behind a quoted text that opens a directive', () => behindADirective('"}%{"', '=a', MEGABYTE)],
  ])('a megabyte of %s', (_, made) => {
    const { text, readings } = counted(made())
    expect(ofBlocks(text, both)).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  it.each<[string, string, number]>([
    ['names set in an environment, a comment after each', 'environment { A_PW = "b" /* c */ } ', 1],
    ['pairs of a name and a value in a list of an environment', 'env = [{ name = "A_PW", value = "b" }] ', 1],
    ['environments that open and never close', 'environment { A_PW = "b" ', 1],
    ['fields outside every environment', 'private_key = "b" /**/ ', 1],
  ])('two megabytes of %s on one line: each is handed once at the most by each reading', (_, unit, each) => {
    const times = Math.ceil((2 * MEGABYTE) / unit.length)
    const { text, readings } = counted(unit.repeat(times))
    let handed = 0
    for (const one of settingsAndHeredocs(text)) if ('field' in one) handed += 1
    expect(handed).toBeLessThanOrEqual(2 * times * each)
    expect(handed).toBeGreaterThan(0)
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  it.each([
    ['closed by its mark', 'EOT\n'],
    ['whose mark never comes', ''],
  ])('a megabyte that is one heredoc %s', (_, end) => {
    const script = 'echo step by step\n'
    const { text, readings } = counted(`a = <<EOT\n${script.repeat(Math.ceil(MEGABYTE / script.length))}${end}`)
    expect(heredocs(text, both)).toHaveLength(2 * (HEREDOCS_MOST + 1))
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
