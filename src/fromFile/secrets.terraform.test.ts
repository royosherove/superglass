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

  it(`reads a heredoc ${BLOCK_LINES_MOST} lines at a time and ${HEREDOCS_MOST} such pieces of a file: a line past the first piece is held, a megabyte of heredocs is one answer, and none where the line stands past the pieces of a file`, () => {
    const lines = (count: number): string[] => Array.from({ length: count }, () => 'PORT=8080')
    expect(seemsSecret('depot.tf', machine(...lines(BLOCK_LINES_MOST - 2), `DEPOT_PASS=${VALUE}`), true, 1_000_000)).toMatchObject({ line: BLOCK_LINES_MOST + 2 })
    expect(seemsSecret('depot.tf', machine(...lines(BLOCK_LINES_MOST), `DEPOT_PASS=${VALUE}`), true, 1_000_000)).toMatchObject({ line: BLOCK_LINES_MOST + 4 })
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

describe('a name set to a plain text in what a resource names as its environment is read by the rule of names', () => {
  const SET_PLAIN = 'set to a plain value'
  /** A function whose environment holds the lines: the first of them is line 4 of the file. */
  const worker = (...lines: string[]): string => block('resource "aws_lambda_function" "sorter"', 'environment {', '  variables = {', ...lines.map((line) => `    ${line}`), '  }', '}')

  it.each<[string, string, number]>([
    ['the variables of a function', worker('LOG_LEVEL = "info"', `DEPOT_PASS = "${VALUE}"`), 5],
    ['a short name in small letters', worker(`depot_pw = "${VALUE}"`), 4],
    ['a map named environment', block('resource "depot_service" "sorter"', 'environment = {', `  DEPOT_PW = "${VALUE}"`, '}'), 3],
    ['a map handed to a module', block('module "sorter"', 'source = "./sorter"', 'environment_variables = {', `  "depot-pass" = "${VALUE}"`, '}'), 4],
    ['the settings of an app', block('resource "depot_app" "sorter"', 'app_settings = {', `  DEPOT_PASS = "${VALUE}"`, '}'), 3],
    ['a pair of a name and a value', block('resource "depot_container" "sorter"', 'env {', '  name  = "DEPOT_PASS"', `  value = "${VALUE}"`, '}'), 4],
    ['a pair on one line of a list', block('resource "depot_task" "sorter"', 'definitions = jsonencode([{', '  name = "sorter"', `  environment = [{ name = "DEPOT_PW", value = "${VALUE}" }]`, '}])'), 4],
    ['a value that stands before its name', block('resource "depot_container" "sorter"', 'env {', `  value = "${VALUE}"`, '  name  = "DEPOT_PASS"', '}'), 3],
    ['a heredoc under the name', worker('DEPOT_PASS = <<EOT', VALUE, 'EOT'), 5],
    ['a container deep inside a resource', block('resource "depot_deployment" "sorter"', 'spec {', 'template {', 'spec {', 'container {', 'env {', 'name = "DEPOT_PW"', `value = "${VALUE}"`, '}', '}', '}', '}', '}'), 8],
  ])('%s is a find on the line of its text', (_, body, line) => {
    expect(seemsSecret('depot.tf', body)).toEqual({ line, looks: `a password ${SET_PLAIN}`, mayBeSent: true })
  })

  it('reads the JSON form of an environment to the same answer', () => {
    const form = { resource: { aws_lambda_function: { sorter: { environment: { variables: { LOG_LEVEL: 'info', DEPOT_PASS: VALUE } } } } } }
    expect(seemsSecret('depot.tf.json', `${JSON.stringify(form, null, 2)}\n`)).toEqual({ line: 8, looks: `a password ${SET_PLAIN}`, mayBeSent: true })
  })

  it.each<[string, string[]]>([
    ['a variable, a local and a data source', ['DEPOT_PASS = var.depot_pass', 'DEPOT_PW = local.depot_pw', 'SORTER_PASS = data.depot_note.sorter.text']],
    ['a call of a function', ['DEPOT_PASS = file("depot.txt")', 'DEPOT_PW = base64decode(var.depot_pw)']],
    ['an interpolation, alone and inside a text', ['DEPOT_PASS = "${var.depot_pass}"', 'DEPOT_PW = "depot-${var.stage}"']],
    ['an empty text and a blank one', ['DEPOT_PASS = ""', 'DEPOT_PW = " "']],
    ['a placeholder', ['DEPOT_PASS = "<your password>"']],
    ['a name that only holds the short form', [`DEPOT_PASSAGE = "${VALUE}"`, `BYPASS_MODE = "${VALUE}"`, `PW_POLICY = "${VALUE}"`]],
    ['a pair whose value points elsewhere', ['name = "DEPOT_PASS"', 'value = var.depot_pass']],
    ['a pair whose name is no secret', ['name = "DEPOT_STAGE"', `value = "${VALUE}"`]],
  ])('%s is none', (_, lines) => {
    expect(seemsSecret('depot.tf', worker(...lines))).toBeNull()
  })

  it('reads an environment under the endings of a Terraform file alone, and says the line and never the value', () => {
    const body = worker(`DEPOT_PASS = "${VALUE}"`)
    for (const ending of TERRAFORM_ENDINGS) expect(seemsSecret(`depot${ending}`, body)).toMatchObject({ line: 4 })
    for (const name of ['depot.yml', 'depot.txt', 'depot.hcl']) expect(seemsSecret(name, body)).toBeNull()
    const seems = seemsSecret('depot.tf', body)
    expect(JSON.stringify(seems)).not.toContain(VALUE)
    expect(seemsSecretSays('depot.tf', seems!, 'any agent')).not.toContain(VALUE)
  })

  it('says a name of the standing rule as that rule says it, on the same line', () => {
    expect(seemsSecret('depot.tf', worker(`SORTER_API_KEY = "${VALUE}"`))).toEqual({ line: 4, looks: `a key ${SET_PLAIN}`, mayBeSent: true })
  })
})

describe('a field that holds a private key or a deploy key by its name is read where it is set to a plain text', () => {
  const host = (...lines: string[]): string => block('resource "depot_host" "sorter"', ...lines)

  it.each<[string, string, number, string]>([
    ['a field of a resource', host(`private_key = "${VALUE}"`), 2, 'a private key set to a plain value'],
    ['a field of a block inside a resource', host('connection {', `  private_key = "${VALUE}"`, '}'), 3, 'a private key set to a plain value'],
    ['a longer name that ends so', host(`ssh_private_key = "${VALUE}"`), 2, 'a private key set to a plain value'],
    ['a name in capitals', host(`SORTER_PRIVATE_KEY = "${VALUE}"`), 2, 'a private key set to a plain value'],
    ['a key in the form that a certificate is written in', host(`private_key_pem = "${VALUE}"`), 2, 'a private key set to a plain value'],
    ['a deploy key', block('resource "depot_repository" "sorter"', 'title = "sorter"', `deploy_key = "${VALUE}"`), 3, 'a deploy key set to a plain value'],
    ['a heredoc under the field', host('private_key = <<EOT', VALUE, 'EOT'), 3, 'a private key set to a plain value'],
    ['a field of a module', block('module "sorter"', 'source = "./sorter"', `deploy-key = "${VALUE}"`), 3, 'a deploy key set to a plain value'],
    ['a field in no block', text('region = "north"', `private_key = "${VALUE}"`), 2, 'a private key set to a plain value'],
    ['a variable', variable('private_key', ...USUAL, `default = "${VALUE}"`), 5, `a private key ${UNDER_NAME}`],
    ['a variable of a deploy key', variable('sorter_deploy_key', `default = "${VALUE}"`), 2, `a deploy key ${UNDER_NAME}`],
    ['an output', block('output "private_key"', `value = "${VALUE}"`), 2, `a private key ${UNDER_NAME}`],
    ['a local', block('locals', `sorter_private_key = "${VALUE}"`), 2, `a private key ${UNDER_NAME}`],
  ])('%s is a find with a way on', (_, body, line, looks) => {
    expect(seemsSecret('depot.tf', body)).toEqual({ line, looks, mayBeSent: true })
  })

  it.each<[string, string[]]>([
    ['a file that is read', ['private_key = file("/srv/keys/sorter")']],
    ['a key that another resource makes', ['private_key = tls_private_key.sorter.private_key_pem']],
    ['a variable and a local', ['private_key = var.private_key', 'deploy_key = local.deploy_key']],
    ['an interpolation', ['private_key = "${var.private_key}"']],
    ['an empty text', ['private_key = ""', 'deploy_key = ""']],
    ['a name that goes on after the words', [`private_key_path = "${VALUE}"`, `private_key_file = "${VALUE}"`, `deploy_key_id = "${VALUE}"`]],
    ['a public key and the name of a key', [`public_key = "${VALUE}"`, `key_name = "${VALUE}"`]],
  ])('%s is none', (_, lines) => {
    expect(seemsSecret('depot.tf', host(...lines))).toBeNull()
  })

  it('reads such a field under the endings of a Terraform file alone, and never says the value', () => {
    const body = host(`private_key = "${VALUE}"`)
    for (const ending of TERRAFORM_ENDINGS) expect(seemsSecret(`depot${ending}`, body)).toMatchObject({ line: 2 })
    expect(seemsSecret('depot.yml', body)).toBeNull()
    const seems = seemsSecret('depot.tf', body)
    expect(JSON.stringify(seems)).not.toContain(VALUE)
    expect(seemsSecretSays('depot.tf', seems!, 'any agent')).not.toContain(VALUE)
  })

  it('keeps a key by its first line the find with no way on, wherever it stands', () => {
    const first = ['-----BEGIN', 'OPENSSH', 'PRIVATE', 'KEY-----'].join(' ')
    expect(seemsSecret('depot.tf', host('private_key = <<EOT', first, 'EOT'))).toEqual({ line: 3, looks: 'a private key', mayBeSent: false })
  })
})

describe('the text of a kept secret is read where a field of that name is set to a plain text', () => {
  /** Put together in the row: no file of the repository holds it whole. */
  const KEPT = ['Made9Up', 'vault', 'shelf', '0193'].join('-')
  const SET_PLAIN = 'a secret set to a plain value'
  const version = (...lines: string[]): string => block('resource "depot_secret_version" "sorter"', ...lines)

  it.each<[string, string, number, string]>([
    ['a text in quotation marks', version('secret_id     = depot_secret.sorter.id', `secret_string = "${KEPT}"`), 3, SET_PLAIN],
    ['the field as another provider names it', block('resource "depot_kept_version" "sorter"', `secret_data = "${KEPT}"`, 'parent      = depot_kept.sorter.id'), 2, SET_PLAIN],
    ['a heredoc under the field', version('secret_string = <<EOT', KEPT, 'EOT'), 3, SET_PLAIN],
    ['the field that is written and not kept in the state', version('secret_id        = depot_secret.sorter.id', `secret_string_wo = "${KEPT}"`), 3, SET_PLAIN],
    ['that field as another provider names it', block('resource "depot_kept_version" "sorter"', `secret_data_wo = "${KEPT}"`), 2, SET_PLAIN],
    ['the field of bytes', version('secret_id     = depot_secret.sorter.id', `secret_binary = "${KEPT}"`), 3, SET_PLAIN],
    ['a longer name that ends so, handed to a module', block('module "sorter"', 'source = "./sorter"', `SORTER_SECRET_STRING = "${KEPT}"`), 3, SET_PLAIN],
    ['a variable', variable('sorter_secret_string', ...USUAL, `default = "${KEPT}"`), 5, `a secret ${UNDER_NAME}`],
  ])('%s is a find on its line with a way on, and the value is in no answer', (_, body, line, looks) => {
    const seems = seemsSecret('depot.tf', body)
    expect(seems).toEqual({ line, looks, mayBeSent: true })
    expect(JSON.stringify(seems)).not.toContain(KEPT)
    expect(seemsSecretSays('depot.tf', seems!, 'any agent')).not.toContain(KEPT)
  })

  it.each<[string, string[]]>([
    ['a variable and a local', ['secret_string = var.sorter_kept', 'secret_data = local.sorter_kept', 'secret_string_wo = var.sorter_kept', 'secret_data_wo = local.sorter_kept', 'secret_binary = var.sorter_bytes']],
    ['a password that another resource makes', ['secret_string = random_password.sorter.result']],
    ['a call of a function', ['secret_string = jsonencode({ user = var.sorter_user })', 'secret_data = file("/srv/depot/sorter.txt")']],
    ['a text that points at another value', ['secret_string = "${var.sorter_kept}"', 'secret_data = "sorter-${var.stage}"']],
    ['an empty text', ['secret_string = ""', 'secret_data = ""']],
  ])('%s is none', (_, lines) => {
    expect(seemsSecret('depot.tf', version(...lines))).toBeNull()
  })
})
