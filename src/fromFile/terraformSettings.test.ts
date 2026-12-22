import { describe, expect, it } from 'vitest'
import { BLOCK_LINES_MOST, HEREDOCS_MOST, settingsAndHeredocs, TEXT_MOST, TEXTS_MOST } from './terraformSettings'
import type { Heredoc, Setting } from './terraformSettings'

const read = (text: string) => [...settingsAndHeredocs(text)]
const all = (text: string) => read(text).filter((one): one is Setting => !('heredoc' in one))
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
    expect(read(text)).toEqual([
      { heredoc: [{ line: 3, text: 'one' }, { line: 5, text: 'two' }] },
      { heredoc: [{ line: 9, text: 'three' }] },
      { heredoc: [{ line: 14, text: 'four' }] },
      { heredoc: [{ line: 18, text: 'five' }] },
      { name: 'e', sensitive: false, texts: [{ line: 18, text: 'five' }] },
    ])
  })

  it('hands the lines of a heredoc up to the bound of a block, the beginning of each, and the heredocs of a file up to a bound', () => {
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
    ['closing marks before opening marks', '*/ /*'],
    ['settings with a comment after each', 'x = "a" /* b */ '],
  ]

  it.each(ON_ONE_LINE)('a megabyte of %s on one line', (_, unit) => {
    const { text, readings } = counted(unit.repeat(Math.ceil(MEGABYTE / unit.length)))
    expect([...settingsAndHeredocs(text)]).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })

  it('a megabyte of comments of several lines', () => {
    const { text, readings } = counted('/* one\ntwo\n*/\n'.repeat(Math.ceil(MEGABYTE / 14)))
    expect([...settingsAndHeredocs(text)]).toEqual([])
    expect(readings() / text.length).toBeLessThanOrEqual(READINGS_OF_A_LETTER_MOST)
  })
})
