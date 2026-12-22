import { describe, expect, it } from 'vitest'
import { fixtureText } from './fixtures/read'
import { TERRAFORM_ENDINGS } from './draft/forms/terraform'
import { seemsSecret } from './secrets'
import { BLOCK_DEPTH_MOST, BLOCK_LINES_MOST, HEREDOCS_MOST } from './terraformSettings'
import { seemsSecretSays } from './words'

// Made up for these rows: nobody's value, and of no provider's form.
const VALUE = 'Made7Up-depot-0042'
const UNDER_NAME = 'set to a plain value under its name'

const text = (...lines: string[]): string => `${lines.join('\n')}\n`
/** A block of the file's own form, its arguments one a line from line 2 on. */
const block = (head: string, ...inside: string[]): string => text(`${head} {`, ...inside.map((line) => `  ${line}`), '}')
const variable = (name: string, ...inside: string[]): string => block(`variable "${name}"`, ...inside)
const USUAL = ['description = "Set by the platform team"', 'type        = string', 'nullable    = false']

describe('a Terraform file is read block by block for a value under a name that seems a secret', () => {
  it.each<[string, string, number, string]>([
    ['a default five lines under the name of a variable', variable('depot_password', ...USUAL, 'sensitive   = true', `default     = "${VALUE}"`), 6, `a password ${UNDER_NAME}`],
    ['a variable whose name is a short form', variable('depot_pass', 'type = string', `default = "${VALUE}"`), 3, `a password ${UNDER_NAME}`],
    ['a short form in capitals, after a hyphen', variable('DEPOT-PW', `default = "${VALUE}"`), 2, `a password ${UNDER_NAME}`],
    ['an output named by a short form alone', block('output "pw"', 'description = "For the operator"', `value = "${VALUE}"`), 3, `a password ${UNDER_NAME}`],
    ['a variable that says sensitive after its default', variable('depot_gate', `default = "${VALUE}"`, ...USUAL, 'sensitive = true'), 2, `a sensitive value ${UNDER_NAME}`],
    ['an output that says sensitive', block('output "gate"', 'sensitive = true', ...USUAL, `value = "${VALUE}"`), 6, `a sensitive value ${UNDER_NAME}`],
    ['a local named by a short form', block('locals', 'region = "eu-west-1"', `depot_pass = "${VALUE}"`), 3, `a password ${UNDER_NAME}`],
    ['a local inside a map of locals', block('locals', 'depot = {', '  host = "db.example.com"', `  pw = "${VALUE}"`, '}'), 4, `a password ${UNDER_NAME}`],
    ['a default that is a heredoc', variable('depot_token', ...USUAL, 'default = <<EOT', VALUE, 'EOT'), 6, `a token ${UNDER_NAME}`],
    ['a heredoc that is indented, behind a line of a reference', variable('depot_secret', 'default = <<-END', '    ${var.other}', `    ${VALUE}`, '    END'), 4, `a secret ${UNDER_NAME}`],
    ['a default that is a map', variable('depot_password', ...USUAL, 'default = {', `  north = "${VALUE}"`, '}'), 6, `a password ${UNDER_NAME}`],
    ['a default that is a list', variable('depot_password', ...USUAL, `default = ["", "${VALUE}"]`), 5, `a password ${UNDER_NAME}`],
    ['a block on one line', `variable "depot_pass" { default = "${VALUE}" }\n`, 1, `a password ${UNDER_NAME}`],
    ['the second block of a file', `${variable('region', 'default = "eu-west-1"')}\n${variable('depot_pass', `default = "${VALUE}"`)}`, 6, `a password ${UNDER_NAME}`],
  ])('%s is a find on the line of the value', (_, body, line, looks) => {
    for (const name of ['depot.tf', 'DEPOT.TF', 'depot.tofu']) expect(seemsSecret(name, body)).toEqual({ line, looks, mayBeSent: true })
  })

  it.each<[string, unknown, number, string]>([
    ['a variable on one line', { variable: { depot_password: { type: 'string', sensitive: true, default: VALUE } } }, 1, `a password ${UNDER_NAME}`],
    ['a short form', { variable: { depot_pass: { default: VALUE } } }, 1, `a password ${UNDER_NAME}`],
    ['a list of variables', { variable: [{ region: { default: 'eu-west-1' } }, { gate: { sensitive: true, default: VALUE } }] }, 1, `a sensitive value ${UNDER_NAME}`],
    ['an output', { output: { pw: { value: VALUE } } }, 1, `a password ${UNDER_NAME}`],
    ['a local', { locals: { depot_pw: VALUE } }, 1, `a password ${UNDER_NAME}`],
  ])('the JSON form, %s, is a find on one line and on the line of the value where it is written out', (_, form, line, looks) => {
    for (const name of ['depot.tf.json', 'depot.tofu.json']) expect(seemsSecret(name, `${JSON.stringify(form)}\n`)).toEqual({ line, looks, mayBeSent: true })
    const pretty = JSON.stringify(form, null, 2)
    expect(seemsSecret('depot.tf.json', pretty)).toMatchObject({ line: pretty.split('\n').findIndex((one) => one.includes(VALUE)) + 1, looks })
  })

  it.each<[string, string]>([
    ['a default that is a reference', variable('depot_password', ...USUAL, 'sensitive = true', 'default = var.other_password')],
    ['a default that points into a text', variable('depot_password', ...USUAL, 'default = "${var.other_password}"')],
    ['an output of a resource, marked sensitive', block('output "depot_password"', ...USUAL, 'sensitive = true', 'value = aws_db_instance.depot.password')],
    ['a text that only holds a reference', block('output "gate"', 'sensitive = true', ...USUAL, 'value = "postgres://${var.user}/${var.base}"')],
    ['an empty default', variable('depot_password', ...USUAL, 'default = ""')],
    ['a placeholder', variable('depot_pass', ...USUAL, 'default = "<your password>"')],
    ['a default of nothing', variable('depot_password', ...USUAL, 'sensitive = true', 'default = null')],
    ['a number', variable('depot_pass', ...USUAL, 'default = 12')],
    ['no default', variable('depot_password', ...USUAL, 'sensitive = true')],
    ['a variable that is no secret by its name', variable('bypass', ...USUAL, `default = "${VALUE}"`)],
    ['a default in a comment', variable('depot_password', ...USUAL, `# default = "${VALUE}"`, `/* default = "${VALUE}"`, '*/')],
    ['another argument of the block', variable('depot_pass', `description = "${VALUE}"`, ...USUAL)],
    ['sensitive said of another block', `${variable('gate', 'sensitive = true')}${variable('depot_name', ...USUAL, `default = "${VALUE}"`)}`],
    ['a resource with an argument named default', block('resource "aws_ssm_parameter" "depot_pass"', ...USUAL, `default = "${VALUE}"`)],
  ])('%s is none', (_, body) => {
    expect(seemsSecret('depot.tf', body)).toBeNull()
  })

  it('finds nothing new in the Terraform file that the guide is tried on', () => {
    expect(seemsSecret('parcel-depot.tf', fixtureText('../draft/fixtures/parcel-depot.tf'))).toBeNull()
  })

  it('reads blocks under the four endings of a Terraform file alone: another file is judged as before', () => {
    const body = variable('depot_pass', ...USUAL, `default = "${VALUE}"`)
    expect(TERRAFORM_ENDINGS).toHaveLength(4)
    for (const ending of TERRAFORM_ENDINGS) expect(seemsSecret(`depot${ending}`, body)).not.toBeNull()
    for (const name of ['depot.txt', 'depot.tf.md', 'depot.yml', '']) expect(seemsSecret(name, body)).toBeNull()
    expect(seemsSecret('depot.tf', body, false)).toBeNull()
  })

  it('says the line and what it looks like, never the value', () => {
    const seems = seemsSecret('depot.tf', variable('depot_pass', ...USUAL, `default = "${VALUE}"`))
    expect(seems).not.toBeNull()
    const said = seemsSecretSays('depot.tf', seems!, 'any agent')
    expect(said).toContain('line 5')
    expect(said).not.toContain(VALUE)
  })

  it('answers the earlier line where the standing rule and a block both find one', () => {
    const body = `${variable('depot_pass', ...USUAL, `default = "${VALUE}"`)}${block('resource "aws_db_instance" "depot"', `password = "${VALUE}"`)}`
    expect(seemsSecret('depot.tf', body)).toMatchObject({ line: 5 })
    expect(seemsSecret('depot.tf', `${block('provider "depot"', `token = "${VALUE}"`)}${body}`)).toMatchObject({ line: 2, looks: 'a token set to a plain value' })
  })

  it(`reads ${BLOCK_LINES_MOST} lines of a block and ${BLOCK_DEPTH_MOST} levels inside it: past a bound the block is judged by what was read`, () => {
    const filler = (lines: number): string[] => Array.from({ length: lines }, (_, at) => `note_${at} = "x"`)
    const at = (lines: number): string => variable('depot_pass', ...filler(lines), `default = "${VALUE}"`)
    expect(seemsSecret('depot.tf', at(BLOCK_LINES_MOST - 2), true, 1_000_000)).toMatchObject({ line: BLOCK_LINES_MOST })
    expect(seemsSecret('depot.tf', at(BLOCK_LINES_MOST - 1), true, 1_000_000)).toBeNull()
    const deep = (levels: number): string => variable('depot_pass', `default = ${'{ a = '.repeat(levels)}"${VALUE}"${' }'.repeat(levels)}`)
    expect(seemsSecret('depot.tf', deep(BLOCK_DEPTH_MOST))).toMatchObject({ line: 2 })
    expect(seemsSecret('depot.tf', deep(BLOCK_DEPTH_MOST + 1))).toBeNull()
  })
})

describe('every heredoc of a Terraform file is read line by line for a name that seems a secret', () => {
  /** A machine whose start script is a heredoc: the script's first line is line 4 of the file. */
  const machine = (...script: string[]): string => block('resource "aws_instance" "depot"', 'ami = "ami-made-up"', 'user_data = <<-EOT', ...script.map((line) => `  ${line}`), '  EOT')
  const FIRST = '#!/bin/bash'

  it.each<[string, string]>([
    ['a name set as a script exports it', `export DEPOT_PASS=${VALUE}`],
    ['a name set as a script sets it', `DEPOT_PASS=${VALUE}`],
    ['a value in double quotes', `export DEPOT_PASS="${VALUE}"`],
    ['a value in single quotes, blanks around the mark', `depot-pw = '${VALUE}'`],
    ['a name set as a settings text sets it', `depot_pw: ${VALUE}`],
    ['a name in capitals and small letters', `Depot_Pass: "${VALUE}"`],
    ['a name in quotes, as a line of JSON', `"pw": "${VALUE}",`],
    ['a number', 'DEPOT_PW=12345678'],
  ])('%s is a find on its line', (_, line) => {
    expect(seemsSecret('depot.tf', machine(FIRST, line))).toEqual({ line: 5, looks: `a password ${UNDER_NAME}`, mayBeSent: true })
  })

  it.each<[string, string, number]>([
    ['a resource', machine(FIRST, `export DEPOT_PASS=${VALUE}`), 5],
    ['a block inside a resource', block('resource "terraform_data" "depot"', 'provisioner "local-exec" {', '  command = <<EOT', `DEPOT_PW=${VALUE} ./start`, 'EOT', '}'), 4],
    ['a provider', block('provider "depot"', 'settings = <<EOT', `pass: ${VALUE}`, 'EOT'), 3],
    ['a module', block('module "depot"', 'source = "./depot"', 'script = <<-EOT', `  export DEPOT_PASS=${VALUE}`, '  EOT'), 4],
    ['a variable that is no secret by its name', variable('start_script', 'default = <<EOT', `DEPOT_PASS=${VALUE}`, 'EOT'), 3],
    ['a local that is no secret by its name', block('locals', 'start = <<EOT', `DEPOT_PASS=${VALUE}`, 'EOT'), 3],
    ['no block at all', text('start = <<EOT', `DEPOT_PASS=${VALUE}`, 'EOT'), 2],
    ['the second heredoc of a file', `${machine(FIRST, 'PORT=8080')}${machine(FIRST, `DEPOT_PASS=${VALUE}`)}`, 12],
  ])('a heredoc in %s is read', (_, body, line) => {
    expect(seemsSecret('depot.tf', body)).toEqual({ line, looks: `a password ${UNDER_NAME}`, mayBeSent: true })
  })

  it.each<[string, string[]]>([
    ['a name that is set to nothing', ['export DEPOT_PASS=', 'DEPOT_PW=""']],
    ['a reference of the shell', ['export DEPOT_PASS=$OTHER_PASS', 'DEPOT_PW="$(cat /run/depot/pw)"']],
    ['a reference of Terraform', ['export DEPOT_PASS=${var.depot_pass}', 'DEPOT_PW="${local.depot_pw}"']],
    ['a placeholder', ['DEPOT_PASS=<your password>', 'depot_pw: {{ depot_pw }}']],
    ['a path, a region and a port', ['export PATH=/usr/local/bin:$PATH', 'AWS_REGION=eu-west-1', 'PORT=8080']],
    ['a name that only holds a short form', ['COMPASS=north', 'BYPASS=yes', 'PASSAGE: west', 'pwd=/srv/depot']],
    ['a short form that is not set', ['proxy_pass http://127.0.0.1:8080;', 'echo "ask the operator for the depot_pass"']],
    ['a policy written as JSON', ['{', '  "Version": "2012-10-17",', '  "Statement": [{ "Effect": "Allow", "Action": "s3:GetObject", "Resource": "*" }]', '}']],
  ])('%s in a heredoc is none', (_, script) => {
    expect(seemsSecret('depot.tf', machine(FIRST, ...script))).toBeNull()
  })

  it('says a name of the standing rule as that rule says it, on the same line', () => {
    expect(seemsSecret('depot.tf', machine(FIRST, `export DEPOT_TOKEN=${VALUE}`))).toEqual({ line: 5, looks: 'a token set to a plain value', mayBeSent: true })
  })

  it('reads a heredoc under the endings of a Terraform file alone, and says the line and never the value', () => {
    const body = machine(FIRST, `export DEPOT_PASS=${VALUE}`)
    for (const name of ['depot.txt', 'depot.yml', '']) expect(seemsSecret(name, body)).toBeNull()
    expect(seemsSecret('depot.tf', body, false)).toBeNull()
    const said = seemsSecretSays('depot.tf', seemsSecret('depot.tf', body)!, 'any agent')
    expect(said).toContain('line 5')
    expect(said).not.toContain(VALUE)
  })

  it('answers the earlier line where a block and a heredoc inside it both find one', () => {
    const body = variable('depot_pass', `default = "${VALUE}"`, 'description = <<EOT', `DEPOT_PW=${VALUE}`, 'EOT')
    expect(seemsSecret('depot.tf', body)).toMatchObject({ line: 2 })
  })

  it(`reads ${BLOCK_LINES_MOST} lines of a heredoc and ${HEREDOCS_MOST} heredocs of a file: a megabyte of heredocs is one answer, and none where the line stands past a bound`, () => {
    const lines = (count: number): string[] => Array.from({ length: count }, () => 'PORT=8080')
    expect(seemsSecret('depot.tf', machine(...lines(BLOCK_LINES_MOST - 2), `DEPOT_PASS=${VALUE}`), true, 1_000_000)).toMatchObject({ line: BLOCK_LINES_MOST + 2 })
    expect(seemsSecret('depot.tf', machine(...lines(BLOCK_LINES_MOST), `DEPOT_PASS=${VALUE}`), true, 1_000_000)).toBeNull()
    const one = machine(FIRST, `DEPOT_PASS=${VALUE}`)
    const many = one.repeat(12_000)
    expect(many.length).toBeGreaterThan(1_000_000)
    expect(seemsSecret('depot.tf', many, true, many.length)).toEqual({ line: 5, looks: `a password ${UNDER_NAME}`, mayBeSent: true })
    const harmless = machine(FIRST, 'PORT=8080')
    expect(seemsSecret('depot.tf', `${harmless.repeat(HEREDOCS_MOST - 1)}${one}`, true, 1_000_000)).toMatchObject({ line: 7 * (HEREDOCS_MOST - 1) + 5 })
    expect(seemsSecret('depot.tf', `${harmless.repeat(HEREDOCS_MOST)}${one.repeat(12_000)}`, true, 2_000_000)).toBeNull()
  })
})

describe('a list of plain texts under a name that seems a secret in locals is read as a map is', () => {
  it.each<[string, string, number]>([
    ['a list on one line', block('locals', 'region = "eu-west-1"', `depot_pass = ["", "${VALUE}"]`), 3],
    ['a list over lines', block('locals', 'depot_secret = [', '  "<the first>",', `  "${VALUE}",`, ']'), 4],
    ['a list inside a map', block('locals', 'depot = {', `  api_key = ["${VALUE}"]`, '}'), 3],
    ['the JSON form', `${JSON.stringify({ locals: { depot_pw: [VALUE] } })}\n`, 1],
  ])('%s is a find on the line of the text', (_, body, line) => {
    expect(seemsSecret(body.startsWith('{') ? 'depot.tf.json' : 'depot.tf', body)).toMatchObject({ line, mayBeSent: true, looks: expect.stringContaining(UNDER_NAME) })
  })

  it.each<[string, string]>([
    ['a list of references', block('locals', 'depot_pass = [var.first_pass, "${var.second_pass}"]')],
    ['a list of nothing and of a placeholder', block('locals', 'depot_pass = ["", "<your password>"]')],
    ['a list under a name that is no secret', block('locals', `depot_hosts = ["${VALUE}"]`)],
    ['a list inside a list', block('locals', `depot_pass = [["${VALUE}"]]`)],
    ['a list in a resource', block('resource "depot_gate" "north"', `depot_pass = ["${VALUE}"]`)],
  ])('%s is none', (_, body) => {
    expect(seemsSecret('depot.tf', body)).toBeNull()
  })
})
