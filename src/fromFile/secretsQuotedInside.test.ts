import { describe, expect, it } from 'vitest'
import { seemsSecret } from './secrets'

/** Made up for these rows and joined from parts: nobody's value, and of no provider's form. */
const VALUE = `${'Kd4'}${'thought'}${'Up7n'}-${'2815'}`
const FILE = 'yard.tf'

/** Quoted texts, without their own marks, that hold a quoted text or a brace inside an interpolation or a directive. */
const QUOTED: string[] = [
  '${replace(var.n, "}", "")}',
  '%{ if var.n == "}" }yes%{ endif }',
  '${ { a = "b" }["a"] }',
  '${ { a = "}" }["}"] }',
  '${var.n ? "}" : "{"}',
  '${f("a ${g("}")} b")}',
  '${f("a ${g("b ${h("}")} c")} d")}',
  '${f("a \\" ${g("}")} b")}',
  '${join("}", [for k, v in var.m : "${k}={${v}}"])}',
]
/** What stands behind the interpolation, inside the quoted text. */
const BEHIND: string[] = ['', ' # yard', ' // yard', ' /* yard', ' {', ' }', ' [', ' ]', ' =', ' :', ' ,', ' \\"yard\\"', ' yard', ' <<EOT yard']

/** Blocks that set a value: the lines of each, and which of them, from 0, holds the value. */
const SETS: [string, string[], number][] = [
  ['a sensitive default', ['variable "yard_gate" {', '  sensitive = true', `  default = "${VALUE}"`, '}'], 2],
  ['a variable of a short name', ['variable "db_pass" {', `  default = "${VALUE}"`, '}'], 1],
  ['a local of a short name', ['locals {', `  db_pass = "${VALUE}"`, '}'], 1],
  ['a short name of an environment', ['resource "aws_lambda_function" "yard" {', '  environment {', '    variables = {', `      DB_PASS = "${VALUE}"`, '    }', '  }', '}'], 3],
  ['a password of a database', ['resource "aws_db_instance" "yard" {', '  engine = "postgres"', `  password = "${VALUE}"`, '}'], 2],
  ['the text of a kept secret', ['resource "aws_secretsmanager_secret_version" "yard" {', `  secret_string = "${VALUE}"`, '}'], 1],
  ['a field of a private key', ['resource "tls_made" "yard" {', `  private_key = "${VALUE}"`, '}'], 1],
  ['a script', ['resource "aws_instance" "yard" {', '  user_data = <<-EOT', `export DB_PASS=${VALUE}`, 'EOT', '}'], 2],
]
const LINES_BETWEEN = [0, 3, 480]

const text = (lines: string[]): string => `${lines.join('\n')}\n`
const asked = (lines: string[]) => seemsSecret(FILE, text(lines))
/** Lines that set nothing: whole small blocks, and empty lines where no block fits. */
const PLAIN = ['resource "null_resource" "yard" {', '  triggers = { a = "b" }', '}']
const plain = (count: number): string[] => Array.from({ length: count }, (_, at) => (at >= count - (count % PLAIN.length) ? '' : PLAIN[at % PLAIN.length]))

/** One cell: a file with the line of a quoted text, and the same file without that line, with the line of the value in it. */
interface Cell {
  title: string
  withLine: string[]
  without: string[]
  value: number
}

function cells(quoted: string): Cell[] {
  const made: Cell[] = []
  for (const behind of BEHIND) {
    const line = `  note = "${quoted}${behind}"`
    for (const [what, lines, value] of SETS) {
      const [head, ...rest] = lines
      made.push({ title: `${behind}| above ${what} in its block`, withLine: [head, line, ...rest], without: lines, value: value + 1 })
      for (const between of LINES_BETWEEN) {
        const before = [...plain(between), ...lines]
        made.push({
          title: `${behind}| in a block ${between} lines before ${what}`,
          withLine: ['resource "null_resource" "note" {', line, '}', ...before],
          without: ['resource "null_resource" "note" {', '}', ...before],
          value: 2 + between + value + 1,
        })
      }
    }
  }
  return made
}

describe.each(QUOTED)('a Terraform file with a line that sets the quoted text %s', (quoted) => {
  const all = cells(quoted)

  it('makes a cell for each thing behind the text and each place of a value', () => {
    expect(all).toHaveLength(BEHIND.length * SETS.length * (1 + LINES_BETWEEN.length))
  })

  it('holds every value on its line, as the same file without that line holds it', () => {
    const differ: string[] = []
    for (const { title, withLine, without, value } of all) {
      const twin = asked(without)
      const held = asked(withLine)
      const same = twin !== null && twin.line === value && held !== null && held.line === value + 1 && held.looks === twin.looks && held.mayBeSent === twin.mayBeSent
      if (!same) differ.push(`${title}: ${JSON.stringify(held)} for ${JSON.stringify(twin)}`)
    }
    expect(differ).toEqual([])
  })
})

/** Lines that close a brace of their own behind a quoted text: the blocks under such a line are read as they stand where the text ends at its mark. */
const CLOSES_BEHIND: [string, (quoted: string) => string[]][] = [
  ['a map of a resource on one line', (quoted) => ['resource "null_resource" "note" {', `  tags = { note = "${quoted}" }`, '}']],
  ['locals on one line', (quoted) => [`locals { note = "${quoted}" }`]],
]

describe.each(CLOSES_BEHIND)('a Terraform file with a quoted text in %s', (_, above) => {
  const under = (quoted: string, lines: string[]) => asked([...above(quoted), ...lines])

  it('holds every value under a comment inside an interpolation that ends on a backslash, as under a plain text', () => {
    for (const [, lines, value] of SETS) {
      expect(under('${ var.a /* d:\\*/ }', lines)).toEqual(under('yard', lines))
      expect(under('yard', lines)).toMatchObject({ line: above('yard').length + value + 1 })
    }
  })

  it.each([
    ['an opener of a directive that nothing closes', 'under 90%{'],
    ['a hash and a quotation mark inside an interpolation', '${ var.a # " }'],
    ['a comment inside an interpolation that nothing closes', '${ var.a /* yard }'],
  ])('holds every value under %s on its line', (_, quoted) => {
    for (const [, lines, value] of SETS) expect(under(quoted, lines)).toMatchObject({ line: above(quoted).length + value + 1 })
  })
})

describe('a Terraform file whose two readings close a block on different lines', () => {
  const gate = { sensitive: true, default: VALUE }

  it('holds a sensitive default under a description whose interpolation goes on over a line end', () => {
    const lines = ['variable "yard_gate" {', '  description = "${ { b = "c" }["b"] == "{" ? 3 :', '    4 }"', '  sensitive = true', `  default = "${VALUE}"`, '}']
    expect(asked(lines)).toMatchObject({ line: 5 })
  })

  it('holds a sensitive default of the JSON form on one line behind a comment property with a percent and a brace', () => {
    expect(seemsSecret('yard.tf.json', JSON.stringify({ '//': 'at most 90%{ of the yard', variable: { yard_gate: gate } }))).toEqual(seemsSecret('yard.tf.json', JSON.stringify({ variable: { yard_gate: gate } })))
    expect(seemsSecret('yard.tf.json', JSON.stringify({ '//': 'at most 90%{ of the yard', variable: { yard_gate: gate } }))).toMatchObject({ line: 1 })
  })
})

describe('a Terraform file in the JSON form with a quoted text inside an interpolation', () => {
  it.each(QUOTED)('holds a password that is set behind %s, on one line and on a line of its own', (quoted) => {
    const form = { resource: { aws_db_instance: { yard: { note: `${quoted} yard`, engine: 'postgres', password: VALUE } } } }
    const twin = { resource: { aws_db_instance: { yard: { engine: 'postgres', password: VALUE } } } }
    expect(seemsSecret('yard.tf.json', JSON.stringify(form))).toEqual(seemsSecret('yard.tf.json', JSON.stringify(twin)))
    expect(seemsSecret('yard.tf.json', JSON.stringify(form))).toMatchObject({ line: 1 })
    const lines = JSON.stringify(form, null, 2).split('\n')
    expect(seemsSecret('yard.tf.json', `${lines.join('\n')}\n`)).toMatchObject({ line: lines.findIndex((line) => line.includes(VALUE)) + 1 })
  })
})
