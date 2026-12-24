import { describe, expect, it } from 'vitest'
import { seemsSecret } from './secrets'
import { BLOCK_LINES_MOST } from './terraformSettings'

/** Made up for these rows and joined from parts: nobody's value, and of no provider's form. */
const VALUE = `${'Jw6'}${'made'}${'Up2r'}-${'0913'}`
const UNDER_NAME = 'set to a plain value under its name'

const SHORT = 100
const LONG = BLOCK_LINES_MOST + 50

const text = (...lines: string[]): string => `${lines.join('\n')}\n`
/** A script of `count` lines whose lines from line `at` on, counted from 1, are `late`. */
function script(count: number, at: number, ...late: string[]): string[] {
  const lines = Array.from({ length: count }, (_, step) => `echo step ${step + 1}`)
  lines.splice(at - 1, late.length, ...late)
  return lines
}
/** A resource that starts a machine by the script, with what stands after the script inside it. Line `n` of the script is line `n + 3` of the file. */
const machine = (lines: string[], ...after: string[]): string =>
  text('resource "aws_instance" "depot" {', '  ami = "ami-made-up"', '  user_data = <<-EOT', ...lines.map((line) => `    ${line}`), '  EOT', ...after.map((line) => `  ${line}`), '}')
const variable = (name: string, ...inside: string[]): string => text(`variable "${name}" {`, ...inside.map((line) => `  ${line}`), '}')

/** One line of a script that the file's own form reads otherwise than a script means it. */
const LATE: [string, string][] = [
  ['a slash and a star', 'chmod +x /opt/depot/bin/*'],
  ['an open brace that nothing closes', "awk '{ print $1 ' /var/log/depot.log"],
  ['an open bracket', 'grep -c [0-9 /var/log/depot.log'],
  ['two signs of less-than before a digit', 'mask=$((1<<8))'],
]

describe.each(LATE)('a Terraform file whose script has more lines than a heredoc is read at a time, %s among the later ones', (_, late) => {
  const long = script(LONG, BLOCK_LINES_MOST + 21, late)
  const short = script(SHORT, SHORT / 2, late)

  it.each<[string, (lines: string[]) => string, number, string]>([
    ['a sensitive variable', (lines) => `${machine(lines)}${variable('depot_gate', 'sensitive = true', `default = "${VALUE}"`)}`, 8, `a sensitive value ${UNDER_NAME}`],
    ['a field of a key', (lines) => machine(lines, `private_key = "${VALUE}"`), 5, 'a private key set to a plain value'],
    ['the text of a kept secret', (lines) => machine(lines, `secret_string = "${VALUE}"`), 5, 'a secret set to a plain value'],
  ])('holds %s that stands after the script, as after a short one', (_, file, under, looks) => {
    expect(seemsSecret('depot.tf', file(short))).toEqual({ line: SHORT + under, looks, mayBeSent: true })
    expect(seemsSecret('depot.tf', file(long))).toEqual({ line: LONG + under, looks, mayBeSent: true })
  })

  it('finds nothing in a variable that is not sensitive and a field that is no key after the script, as after a short one', () => {
    for (const lines of [short, long]) expect(seemsSecret('depot.tf', `${machine(lines, 'instance_type = "t3.micro"')}${variable('depot_region', 'default = "eu-west-1"')}`)).toBeNull()
  })
})

/** Where in a script a line stands: inside the lines that are handed first, in the second piece and in the third. */
const PLACES: [number, number][] = [
  [SHORT + 50, SHORT + 1],
  [LONG, BLOCK_LINES_MOST + 21],
  [2 * BLOCK_LINES_MOST + 100, 2 * BLOCK_LINES_MOST + 21],
]

describe.each(PLACES)('one rule judges a line of a script of %i lines of a Terraform file at its line %i', (count, at) => {
  it.each<[string, string[], number]>([
    ['a name exported bare', [`export DEPOT_PASS=${VALUE}`], 0],
    ['a name set', [`DEPOT_PW=${VALUE}`], 0],
    ['a value in quotation marks', [`DEPOT_PASS="${VALUE}"`], 0],
    ['a name as a settings text sets it', [`depot_pw: ${VALUE}`], 0],
    ['a heredoc of the shell that sets the name', ['cat > /etc/depot.env <<EOF', `DEPOT_PASS=${VALUE}`, 'EOF'], 1],
  ])('holds %s under a short form of a name, on its own line', (_, lines, holds) => {
    expect(seemsSecret('depot.tf', machine(script(count, at, ...lines)))).toEqual({ line: at + 3 + holds, looks: `a password ${UNDER_NAME}`, mayBeSent: true })
  })

  it.each<[string, string[]]>([
    ['a reference of the shell', ['DEPOT_PASS=$GATE_WORD', 'export DEPOT_PW="$(cat /run/keys/depot)"']],
    ['a reference of Terraform', ['DEPOT_PASS=${var.gate}', 'depot_pw: ${local.gate}']],
    ['a placeholder', ['DEPOT_PASS=<the password>', 'depot_pw: {{ gate }}']],
    ['a path, a region and a port', ['export PATH=/opt/depot/bin:$PATH', 'AWS_REGION=eu-north-1', 'PORT=9090']],
    ['a name that only holds a short form', ['COMPASS=south', 'BYPASS=no', 'pwd=/srv/depot']],
    ['a policy written as JSON', ['{', '  "Version": "2012-10-17",', '  "Statement": [{ "Effect": "Allow", "Action": "sqs:SendMessage", "Resource": "*" }]', '}']],
  ])('finds nothing in %s', (_, lines) => {
    expect(seemsSecret('depot.tf', machine(script(count, at, ...lines)))).toBeNull()
  })
})

/** A script of `SHORT` lines under a mark of its own, the opener and the closing line as they are written, and `behind` honest lines of Terraform after it. */
const marked = (opener: string, closer: string, behind: number): string =>
  `${text('resource "aws_instance" "depot" {', `  user_data = <<-${opener}`, ...script(SHORT, 1).map((line) => `    ${line}`), `  ${closer}`, '}')}${variable('depot_region', 'default = "eu-west-1"').repeat(behind / 3)}`
const UNDER_MARK = SHORT + 4

/** What stands behind the script and the honest lines, the line of its value there, and what the answer says of it. */
const BEHIND: [string, string, number, string][] = [
  ['a sensitive variable', variable('depot_gate', 'sensitive = true', `default = "${VALUE}"`), 3, `a sensitive value ${UNDER_NAME}`],
  ['the text of a kept secret', text('resource "aws_secretsmanager_secret_version" "depot" {', `  secret_string = "${VALUE}"`, '}'), 2, 'a secret set to a plain value'],
  ['a field of a key', text('resource "tls_made_up" "depot" {', `  private_key = "${VALUE}"`, '}'), 2, 'a private key set to a plain value'],
  ['a variable of a short name', variable('depot_pw', `default = "${VALUE}"`), 2, `a password ${UNDER_NAME}`],
]
const E_ACUTE = String.fromCodePoint(0xe9)
const ACCENT = String.fromCodePoint(0x301)

describe.each<[string, string]>([
  ['a hyphen inside it', 'USER-DATA'],
  ['two hyphens inside it', 'E-O-T'],
  ['a letter beyond ASCII inside it', `D${E_ACUTE}POT`],
  ['an accent of its own unit behind its first letter', `E${ACCENT}OT`],
])('a script of a Terraform file under a mark with %s', (_, mark) => {
  describe.each([480, 3000])('and %i lines of Terraform behind the script', (behind) => {
    it.each(BEHIND)('holds %s on its line', (_, after, under, looks) => {
      const file = `${marked(mark, mark, behind)}${after}`
      expect(seemsSecret('depot.tf', file, true, file.length)).toEqual({ line: UNDER_MARK + behind + under, looks, mayBeSent: true })
    })
  })
})

describe.each<[string, number]>([
  ['a no-break space', 0xa0],
  ['a line separator', 0x2028],
  ['a byte order mark', 0xfeff],
  ['a wide blank', 0x3000],
])('a script of a Terraform file with %s behind the mark that opens it', (_, blank) => {
  it.each(BEHIND)('holds %s 480 lines behind the script, on its line', (_, after, under, looks) => {
    const file = `${marked(`EOT${String.fromCodePoint(blank)}`, 'EOT', 480)}${after}`
    expect(seemsSecret('depot.tf', file, true, file.length)).toEqual({ line: UNDER_MARK + 480 + under, looks, mayBeSent: true })
  })
})

/** A machine whose script of `count` lines sets nothing: `count + 5` lines of the file. */
const quiet = (count: number): string => machine(script(count, 1))
const TWO_PIECES = BLOCK_LINES_MOST + 1

describe('a short name that a script of a Terraform file sets behind long scripts', () => {
  it.each<[string, string, number]>([
    ['behind 32 scripts of two pieces each', quiet(TWO_PIECES).repeat(32), SHORT],
    ['behind a script of two pieces and 62 short ones', `${quiet(TWO_PIECES)}${quiet(1).repeat(62)}`, SHORT],
    ['in the first piece of a long script, the 63rd of 62 like it', quiet(TWO_PIECES).repeat(62), TWO_PIECES],
    ['in the first piece of a long script, the 64th of 63 like it', quiet(TWO_PIECES).repeat(63), TWO_PIECES],
  ])('is held on its line %s', (_, before, count) => {
    const file = `${before}${machine(script(count, 5, `DEPOT_PASS=${VALUE}`))}`
    expect(seemsSecret('depot.tf', file, true, file.length)).toEqual({ line: before.split('\n').length - 1 + 8, looks: `a password ${UNDER_NAME}`, mayBeSent: true })
  })
})

/** A line of locals whose quoted text holds a closing brace in a quoted text of its own, and behind it two signs of less-than and a word. */
const SIGNS_IN_A_TEXT = ['  note = "$', '{replace(var.depot_note, "}", "")} see <<EOT"'].join('')
const honest = (lines: number): string => variable('depot_region', 'default = "eu-west-1"').repeat(lines / 3)

describe.each<[string, string]>([
  ['inside a quoted text', text('locals {', SIGNS_IN_A_TEXT, '}')],
  ['before more words of their line', text('locals {', '  note = [1 <<EOT, 2]', '}')],
])('two signs of less-than and a word that stand %s of a Terraform file open no script', (_, before) => {
  it.each(BEHIND)('holds %s 480 lines behind them, on its line', (_, after, under, looks) => {
    const file = `${before}${honest(480)}${after}`
    expect(seemsSecret('depot.tf', file, true, file.length)).toEqual({ line: 3 + 480 + under, looks, mayBeSent: true })
  })
})

describe.each<[string, string]>([
  ['a space and a tab', ' \t'],
  ['a carriage return', '\r'],
])('a script of a Terraform file with %s behind the mark that opens it, at the end of its line', (_, blanks) => {
  it.each(BEHIND)('holds %s 480 lines behind the script, on its line', (_, after, under, looks) => {
    const file = `${marked(`EOT${blanks}`, 'EOT', 480)}${after}`
    expect(seemsSecret('depot.tf', file, true, file.length)).toEqual({ line: UNDER_MARK + 480 + under, looks, mayBeSent: true })
  })

  it('still holds a short name that the script sets, on its line', () => {
    const file = text('resource "aws_instance" "depot" {', `  user_data = <<-EOT${blanks}`, `    DEPOT_PASS=${VALUE}`, '  EOT', '}')
    expect(seemsSecret('depot.tf', file, true, file.length)).toEqual({ line: 3, looks: `a password ${UNDER_NAME}`, mayBeSent: true })
  })
})
