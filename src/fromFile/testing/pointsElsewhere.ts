/**
 * For tests alone: MADE-UP texts that the rule for a secret is held against where a Terraform file sets a
 * secret's name to a value that only points elsewhere. `HELD` are held back, `MOVED` are held back at the line of
 * their value, `HONEST` set no value of their own and are let through. Every value is invented for these tests and is nobody's; each
 * is joined from parts, so that no line of this file holds a whole one, and a mark that is not seen is written
 * by its number. Half of the resources bear names of no provider: the rule goes by the form of a line.
 */
export interface Find {
  line: number
  looks: string
  mayBeSent: boolean
}

export interface MadeText {
  title: string
  name: string
  text: string
  /** The one line that the text holds inside its block, where it is that block and no more. */
  inside?: string
}

export type HeldText = MadeText & { held: Find }

const CARRIAGE_RETURN = String.fromCodePoint(13)
const NAME = 'main.tf'
const HEAD = 'resource "depot_database" "main" {'
const POINTS = 'depot_made_word.db.text'

/** A word of no provider's form, and three such words joined by dots. */
const WORD = ['Made4', 'Up', '-depot-', '9127'].join('')
const DOTTED = ['zqmade', 'up', 'value'].join('.')
const KEY_LINE = ['-----BEGIN', 'RSA', 'PRIVATE', 'KEY-----'].join(' ')
const CALL = ['sensitive(var', 'db_password)'].join('.')

const text = (...lines: string[]): string => `${lines.join('\n')}\n`
const block = (...inside: string[]): string => text(HEAD, ...inside, '}')
const withCarriageReturns = (made: string): string => made.replaceAll('\n', `${CARRIAGE_RETURN}\n`)

const find = (line: number, what: string, under = false): Find => ({ line, looks: `a ${what} set to a plain value${under ? ' under its name' : ''}`, mayBeSent: true })

/** A block that holds one line, which is the find. */
const one = (title: string, inside: string, what = 'password'): HeldText => ({ title, name: NAME, text: block(inside), inside, held: find(2, what) })
const many = (title: string, lines: readonly string[], held: Find, name = NAME): HeldText => ({ title, name, text: text(...lines), held })

/** A heredoc in a block: the lines above its last one, then that one, which is the find. */
const heredoc = (title: string, above: readonly string[], last: string, below: readonly string[] = ['EOT', '}']): HeldText =>
  many(title, ['resource "depot_machine" "main" {', ...above, last, ...below], find(above.length + 2, 'password'))

const SETS_DOTTED = `password = ${DOTTED}`
const SCRIPT = 'echo one more step of the script'
const EARLIER_HEREDOCS = Array.from({ length: 64 }, (_, i) => [`  note_${i} = <<EOT`, 'a line of a note', 'EOT']).flat()

/** Held back before the rule knew a value that points elsewhere, and after: at the same line, with the same words. */
export const HELD: readonly HeldText[] = [
  one('a password set to a text in quotation marks', `  password = "${WORD}"`),
  one('a text in quotation marks of three words joined by dots', `  password = "${DOTTED}"`),
  one('a text in quotation marks that reads like a call', `  password = "${CALL}"`),
  one('a call around a text in quotation marks', `  password = base64decode("${WORD}")`),
  many('a call that does not close on its line', [HEAD, '  password = coalesce(', '    var.first, var.second', '  )', '}'], find(2, 'password')),
  one('a call around a number alone', '  password = tostring(40712)'),
  one('a bare word with no dot', `  password = ${WORD}`),
  one('a bare word with one dot', '  api_token = zqmade.up', 'token'),
  one('a number', '  password = 4071299'),
  one('three numbers joined by dots', '  password = 407.129.981'),
  one('a value that points elsewhere and a text in quotation marks on one line of a map', `  logins = { password = ${POINTS}, token = "${WORD}" }`),
  one('words that go on behind the three names', `  password = ${POINTS} zqmade`),
  one('a comment with a made word behind the three names', `  password = ${POINTS} # ${WORD}`),
  one('a name set by a colon', `  password: ${POINTS}`),
  heredoc('a line of a script in the first lines of a heredoc', ['  user_data = <<EOT', '#!/bin/sh'], `export DB_PASSWORD=${DOTTED}`),
  heredoc('a line of a settings text in the first lines of a heredoc', ['  settings = <<EOT', 'user = app'], SETS_DOTTED),
  heredoc('the same line past line 400 of a heredoc', ['  user_data = <<EOT', ...Array.from({ length: 420 }, () => SCRIPT)], SETS_DOTTED),
  heredoc('past line 400 of a heredoc, a value that reads like a closed call', ['  user_data = <<EOT', ...Array.from({ length: 420 }, () => SCRIPT)], 'password = decode(zqmade)'),
  heredoc('a line in the 65th heredoc of a file', [...EARLIER_HEREDOCS, '  settings = <<EOT'], SETS_DOTTED),
  heredoc('a line in a heredoc with the indented mark', ['  settings = <<-EOT', '    user = app'], `    ${SETS_DOTTED}`, ['    EOT', '}']),
  heredoc('a line in a heredoc that never closes', ['  settings = <<EOT', 'user = app'], SETS_DOTTED, ['}']),
  heredoc('a line in a heredoc behind a line of cron, under a path in quotation marks that ends in a star', ['  logs = "/srv/depot/logs/*"', '  user_data = <<EOT', '0 3 * * */2 root /opt/depot/sweep'], SETS_DOTTED),
  heredoc('a line in a heredoc behind a line that holds its mark beside another word', ['  user_data = <<EOT', 'echo EOT is not the end'], SETS_DOTTED),
  heredoc('a line in a heredoc behind the mark that a comment above names', ['  # the script is written as <<FIRST', '  user_data = <<SECOND', 'FIRST'], SETS_DOTTED, ['SECOND', '}']),
  heredoc('a line in a heredoc behind the mark that a text in quotation marks above names', ['  note = "written as <<FIRST"', '  user_data = <<SECOND', 'FIRST'], SETS_DOTTED, ['SECOND', '}']),
  one('a line that begins with a hash', `  # password = ${POINTS}`),
  one('a line that begins with two slashes', `  // password = ${POINTS}`),
  many('a line between a slash with a star and a star with a slash', [HEAD, '  /*', `  password = ${POINTS}`, '  */', '}'], find(3, 'password')),
  many('a text of settings with no block under the name of a Terraform file', ['user = app', SETS_DOTTED], find(2, 'password'), 'settings.tf'),
  ...['deploy.yml', 'template.yaml', 'main.tf.txt'].map((name) => many(`the words of a Terraform file under the name ${name}`, [HEAD, `  password = ${POINTS}`, '}'], find(2, 'password'), name)),
  many('the JSON form with a text of three words joined by dots', ['{', '  "resource": {', '    "depot_database": {', '      "main": {', `        "password": "${DOTTED}"`, '      }', '    }', '  }', '}'], find(5, 'password'), 'main.tf.json'),
  many('an output named for a password whose value is a text in quotation marks', ['output "db_password" {', `  value = "${WORD}"`, '}'], find(2, 'password', true)),
  many('the text of a kept secret in quotation marks above a password that points elsewhere', ['resource "depot_secret_version" "db" {', `  secret_string = "${WORD}"`, '}', HEAD, `  password = ${POINTS}`, '}'], find(2, 'secret')),
  one('a text in quotation marks with a carriage return before its line end', `  password = "${WORD}"${CARRIAGE_RETURN}`),
  one('held as before: a key in quotation marks inside square brackets', '  password = depot_vault.main.entries["db"]'),
  one('held as before: a call that holds a text in quotation marks', '  api_key = try(depot_vault.main.keys["first"], null)', 'key'),
  one('held as before: a comment behind the value', `  password = ${POINTS} # made for the database`),
  many('held as before: a block on one line', [`resource "depot_database" "main" { password = ${POINTS} }`], find(1, 'password')),
  one('held as before: no blank beside the equals sign', `  password=${POINTS}`),
  one('held as before: a name behind another setting of its line', `  username = var.user, password = ${POINTS}`),
  many('the first line of a private key under a line that points elsewhere', [HEAD, `  password = ${POINTS}`, '}', KEY_LINE], { line: 4, looks: 'a private key', mayBeSent: false }),
]

/** A line that points elsewhere above a made value: held back at the line of the value, with the words of that line. */
export const MOVED: readonly HeldText[] = [
  many('a token in quotation marks under a password that points elsewhere', [HEAD, `  password = ${POINTS}`, `  api_token = "${WORD}"`, '}'], find(3, 'token')),
  many('the default of a variable under an output that points elsewhere', ['output "db_password" {', `  value = ${POINTS}`, '}', 'variable "api_token" {', `  default = "${WORD}"`, '}'], find(5, 'token', true)),
  many('a password inside an address under a call around a variable', [HEAD, '  master_password = sensitive(var.db_password)', `  address = "postgres://app:${WORD}@db.example.com/app"`, '}'], { line: 3, looks: 'a password inside an address', mayBeSent: true }),
  many('a line of a script in a heredoc under a value of each', ['resource "depot_machine" "main" {', '  auth_token = each.value.token', '  user_data = <<EOT', `export DB_PASSWORD=${WORD}`, 'EOT', '}'], find(4, 'password')),
]

/** A block that holds one line, which sets a secret's name to a value that points elsewhere. */
const honest = (title: string, inside: string): MadeText => ({ title, name: NAME, text: block(inside), inside })
const honestLines = (title: string, ...lines: string[]): MadeText => ({ title, name: NAME, text: text(...lines) })

/** Texts that set no value of their own: each line under a secret's name points elsewhere. */
export const HONEST: readonly MadeText[] = [
  honest('a database takes a made password', '  password = random_password.db.result'),
  honest('a cluster takes one as its master password', `  master_password = ${POINTS}`),
  honest('a password that points at an entry of a vault', '  administrator_login_password = azurerm_key_vault_secret.sql.value'),
  honest('a password that points at the data of a kept secret', '  password = google_secret_manager_secret_version.db.secret_data'),
  honest('a call around a variable', '  password = sensitive(var.db_password)'),
  honest('a token that is a value of each', '  auth_token = each.value.token'),
  honest('a secret of a client that points at the made password of an application', '  client_secret = depot_app_login.web.value'),
  honestLines('a field that begins with self', HEAD, '  connection {', '    password = self.root_password', '  }', '}'),
  honestLines('an output named for a password whose value is the made password', 'output "db_password" {', '  value = random_password.db.result', '}'),
  honestLines('a parameter named for a password whose value on the next line points elsewhere', 'resource "depot_parameter" "db" {', '  name  = "/depot/db_password"', `  value = ${POINTS}`, '}'),
  honestLines('in an environment a name in quotation marks set to a call', 'resource "depot_function" "main" {', '  environment {', '    variables = {', '      "DB_PASSWORD" = nonsensitive(random_password.db.result)', '    }', '  }', '}'),
  honest('a number in square brackets', '  password = random_password.db[0].result'),
  honest('a star in square brackets inside a call', '  password = one(depot_made_word.db[*].text)'),
  honest('a name that is a number alone', '  password = depot_made_word.db.0.text'),
  { title: 'a carriage return before each line end', name: NAME, text: withCarriageReturns(block('  password = random_password.db.result')) },
]

const LOWER = 'abcdefghijklmnopqrstuvwxyz'
const UPPER = LOWER.toUpperCase()
const DIGITS = '0123456789'
const HEX = `abcdef${DIGITS}`
const CAPITALS_AND_DIGITS = `${UPPER}234567`

/** A run of `length` units of an alphabet, the same for the same `from`: it is made where it is asked for, so no line of this file holds one. */
const run = (length: number, from: number, alphabet = `${LOWER}${UPPER}${DIGITS}`): string => Array.from({ length }, (_, i) => alphabet[(from + 7 * i) % alphabet.length]).join('')

/** Made values in the forms that services write a token in, each of names joined by dots, and each name begun by a letter. */
const FORMS: readonly [title: string, value: string][] = [
  ['a signed web token', [`ey${run(34, 9)}`, `ey${run(40, 3)}`, run(43, 20)].join('.')],
  ['a key of a mail service', [run(2, 5, UPPER), run(22, 1), run(43, 30)].join('.')],
  ['a token of a chat bot', [run(24, 40), run(6, 2), run(27, 11)].join('.')],
  ['a token that begins with its version and its purpose', ['v4', 'depot', run(48, 6)].join('.')],
  ['a token of two letters, two letters, a stage and a run', ['zq', 'md', 'test', run(40, 17)].join('.')],
  ['a token of lowercase letters and digits with two long runs', ['zq0m01', run(24, 0, CAPITALS_AND_DIGITS), run(64, 3, CAPITALS_AND_DIGITS)].join('.')],
  ['a token whose first name holds hyphens', [`zqmd-${run(20, 4)}`, '01', run(9, 2, `${LOWER}${DIGITS}`)].join('.')],
  ['a token of two letters, a body and a signature', ['zq', run(60, 8), run(22, 13)].join('.')],
  ['three lowercase words joined by dots', DOTTED],
  ['three runs of hexadecimal digits that begin with a letter', [run(8, 0, HEX), run(8, 1, HEX), run(12, 2, HEX)].join('.')],
  ['a long run behind two words', ['zqmade', 'up', run(40, 21)].join('.')],
  ['a long run before two words', [run(40, 33), 'up', 'value'].join('.')],
]

/** Made values behind a first name that the rule knows: runs that are spelled as no name of a resource or of a field is. */
const BEHIND_FIRST: readonly [title: string, value: string][] = [
  ['a run with capitals behind a made password', `random_password.db.${run(43, 21)}`],
  ['runs joined by hyphens behind self', `self.${[run(12, 0, LOWER), run(12, 3, LOWER), run(12, 9, LOWER)].join('-')}`],
  ['a run with capitals behind a value of each', `each.value.${run(40, 21)}`],
  ['a run of capitals behind a resource of a made type', `zq_made.db.${run(40, 5, UPPER)}`],
  ['a run with capitals behind self, inside a call', `sensitive(self.${run(40, 21)})`],
  ['two runs of twelve digits behind self', `self.${run(12, 1, DIGITS)}.${run(12, 4, DIGITS)}`],
  ['a run of five digits behind a made password', `random_password.db.${run(5, 2, DIGITS)}`],
  ['two runs of twelve digits in square brackets behind self', `self.id[${run(12, 1, DIGITS)}].text[${run(12, 4, DIGITS)}]`],
  ['a run of five digits in square brackets behind a made password', `random_password.db[${run(5, 2, DIGITS)}].result`],
  ['four runs of four digits joined by points behind self', `self.${[1, 2, 3, 4].map((from) => run(4, from, DIGITS)).join('.')}`],
]

/** Held back as before the rule knew a value that points elsewhere: a made value in the form of one, bare and inside a call. */
export const BY_FORM: readonly HeldText[] = [
  ...FORMS.map(([title, value]) => one(`${title}, bare`, `  password = ${value}`)),
  ...FORMS.map(([title, value]) => one(`${title}, inside a call`, `  password = sensitive(${value})`)),
  one('a call around one made word', '  password = decode(zqmade)'),
  one('a made word that is called with a word', '  password = zqmade(up)'),
  one('a call around four words with blanks between them', '  password = join(zq made up value)'),
  one('a call around a variable and a number of twelve digits', `  password = format(var.form, ${run(12, 1, DIGITS)})`),
  one('a call around a variable and four numbers of six digits joined by hyphens', `  password = format(var.form, ${[1, 2, 3, 4].map((from) => run(6, from, DIGITS)).join('-')})`),
  one('a call around a variable and a number with a point', `  password = coalesce(var.pin, ${run(3, 1, DIGITS)}.${run(3, 4, DIGITS)})`),
  one('a made run as the name of a call around a variable', `  password = ${run(40, 21)}(var.form)`),
  one('a made run of lowercase letters and digits as the name of a call around a variable', `  password = ${run(20, 0, `${LOWER}${DIGITS}`)}(var.form)`),
  ...BEHIND_FIRST.map(([title, value]) => one(title, `  password = ${value}`)),
]

/** Lines that a Terraform file may well hold and that stay held back, as before: what the rule of the first name costs. */
export const PRICE: readonly HeldText[] = [
  one('held as before: the name that a dynamic block gives its own items', '  password = db.value.password'),
  one('held as before: a first name with no underscore', '  password = vault.main.text'),
  one('held as before: a first name with a hyphen', '  password = depot-vault.main.text'),
  one('held as before: a first name with a capital', '  password = Depot_vault.main.text'),
  one('held as before: a call inside a call', '  password = sensitive(trimspace(var.db_password))'),
  one('held as before: inside a call a resource with one name behind it', '  password = sensitive(depot_made_word.db)'),
  one('held as before: inside a call a name with a run of seven digits', '  password = sensitive(var.db_password_2026123)'),
  many('held as before: a password behind a heredoc with a text in quotation marks inside an interpolation', [HEAD, '  user_data = <<EOT', 'echo ${lookup(var.users, "main")}', 'EOT', `  password = ${POINTS}`, '}'], find(5, 'password')),
  many('held as before: a password under a text in quotation marks whose interpolation goes on over a line end', [HEAD, '  connection {', '    target = "${', '      var.stage}"', `    password = ${POINTS}`, '  }', '}'], find(5, 'password')),
  one('held as before: a resource whose name holds a hyphen', '  password = random_password.master-db.result'),
  one('held as before: a field whose name holds a capital', '  password = each.value.Password'),
  one('held as before: inside a call names that hold more than six digits in all', '  password = coalesce(var.db_password_2026, var.db_password_2025)'),
]

/** The rows of `HELD` whose made value stands bare on a line that is not asked, with a value there that an asked line lets through: held all the same. */
export const NOT_ASKED: readonly HeldText[] = HELD.filter(({ text }) => text.includes(SETS_DOTTED)).map((row) => ({ ...row, title: `${row.title}, where the value has the form of a field of a resource`, text: row.text.replaceAll(DOTTED, POINTS) }))

const MACHINE = 'resource "depot_machine" "main" {'
const NO_BREAK = String.fromCodePoint(0xa0)
const SETS_FIELD = `  password = ${POINTS}`

/** Interpolations of a heredoc that go on over three lines, of which the second is the heredoc's mark: the first line and the third. */
const INTERPOLATIONS: readonly [title: string, opens: string, closes: string][] = [
  ['left open on its line', 'echo ${', '}'],
  ['with a brace in quotation marks', 'echo ${ "}" ==', '? 1 : 2 }'],
  ['with a brace behind a hash', 'echo ${ # }', '}'],
  ['with a brace in a comment of a slash and a star', 'echo ${ /* } */', '}'],
  ['a directive left open on its line', 'echo %{ if', '}'],
]

/** Texts in which a text in quotation marks goes on over a line end inside its `${`, with a line under it that Terraform reads as a heredoc, as a comment or at the top. */
const OVER_A_LINE_END: readonly [title: string, lines: readonly string[]][] = [
  ['a line of a heredoc', [MACHINE, '  connection {', '    target = "${', '      depot_store.logs.address}/*"', '    script = <<EOT', 'echo */', SETS_FIELD, 'EOT', '  }', '}']],
  ['a line of a comment', [MACHINE, '  connection {', '    note = "${', '      var.stage} " /*', SETS_FIELD, '    */', '  }', '}']],
  ['a line at the top', [MACHINE, '  note = "${', '    var.stage} {{"', '}', SETS_FIELD]],
]

/**
 * Lines that Terraform reads as a comment, as a heredoc or at the top, behind a mark of a heredoc that it never
 * opened or closed elsewhere or under a text in quotation marks that a line leaves open: held, though their
 * value has the form of a field of a resource.
 */
export const BEHIND_MARKS: readonly HeldText[] = [
  many('a line at the top behind a heredoc that hashes comment out in a nested block', [MACHINE, '  connection {', '    # user_data = <<EOT', '    # echo a line', '  }', '  user_data = <<EOT', 'echo a line', 'EOT', '}', `password = ${POINTS}`], find(10, 'password')),
  many('a line of a comment under the mark that a comment above names', [MACHINE, '  # written as <<EOT', '  /*', 'EOT', SETS_FIELD, '  */', '}'], find(5, 'password')),
  many('a line of a comment under the mark that two slashes above name', [MACHINE, '  // written as <<EOT', '  /*', 'EOT', SETS_FIELD, '  */', '}'], find(5, 'password')),
  many('a line of a comment under the mark that the comment itself names', [MACHINE, '  /* written as <<EOT', 'EOT', SETS_FIELD, '  */', '}'], find(4, 'password')),
  many('a line of a comment under the mark of a script that its heredoc never closes', [MACHINE, '  user_data = <<EOT', 'cat <<INNER', 'EOT', '  /*', 'INNER', SETS_FIELD, '  */', '}'], find(7, 'password')),
  many('a line of a comment under the mark that a text in quotation marks leaves open', [MACHINE, '  note = "written as <<EOT', '  /*', 'EOT', SETS_FIELD, '  */', '}'], find(5, 'password')),
  many('a line of a heredoc under an interpolation that holds the mark alone on a line', [MACHINE, '  connection {', '    script = <<true', 'echo ${', 'true', '}', SETS_DOTTED, 'true', '  }', '}'], find(7, 'password')),
  many('a line at the top behind a heredoc whose closing mark has a blank that does not break beside it', [MACHINE, '  user_data = <<EOT', 'echo a line', `EOT${NO_BREAK}`, '}', 'note = <<EOT', 'a note', 'EOT', `password = ${POINTS}`], find(9, 'password')),
  ...INTERPOLATIONS.map(([title, opens, closes]) => many(`a line of a heredoc under an interpolation that holds the mark alone on a line, ${title}`, [MACHINE, '  connection {', '    script = <<true', opens, 'true', closes, SETS_FIELD, 'true', '  }', '}'], find(7, 'password'))),
  ...OVER_A_LINE_END.map(([title, lines]) => many(`${title} under a text in quotation marks whose interpolation goes on over a line end`, lines, find(lines.indexOf(SETS_FIELD) + 1, 'password'))),
]

/** Texts with a heredoc or a comment that names a mark, whose lines under a secret's name all point elsewhere: let through. */
export const AROUND_MARKS: readonly MadeText[] = [
  honestLines('a password behind a heredoc that closes', MACHINE, '  user_data = <<EOT', 'echo a line', 'EOT', SETS_FIELD, '}'),
  honestLines('a password behind a heredoc with the indented mark and a heredoc of its script inside', MACHINE, '  user_data = <<-EOT', '    cat <<INNER', '    a line', '    INNER', '    EOT', SETS_FIELD, '}'),
  honestLines('a password behind a heredoc whose interpolations close on their lines', MACHINE, '  user_data = <<EOT', 'echo "${var.user}" > /srv/depot/${local.stage}/user', 'echo $${HOME} %%{ kept } %{ if var.kept }yes%{ endif }', 'EOT', SETS_FIELD, '}'),
  honestLines('a password behind a comment that names a mark', MACHINE, '  # the script is written as <<EOT', SETS_FIELD, '}'),
  honestLines('a password behind a comment of a slash and a star that names a mark and closes', MACHINE, '  /* written as <<EOT', '  */', SETS_FIELD, '}'),
]

const BELL = String.fromCodePoint(7)
const FORM_FEED = String.fromCodePoint(12)
const NEXT_LINE = String.fromCodePoint(0x85)

/**
 * Texts as a file holds them, with a control or a carriage return in the middle of a line: a reader of the
 * cleaned lines reads other lines than Terraform does, so no line of such a text points elsewhere. `held.line`
 * counts the lines of the cleaned text.
 */
export const TURNED: readonly HeldText[] = [
  many('a line of a heredoc under a line that is its mark around a control', [MACHINE, '  user_data = <<EOT', `EO${BELL}T`, SETS_FIELD, 'EOT', '}'], find(4, 'password')),
  many('a line of a heredoc under a line that is its mark around a control of two bytes', [MACHINE, '  user_data = <<EOT', `EO${NEXT_LINE}T`, SETS_FIELD, 'EOT', '}'], find(4, 'password')),
  many('a line of a heredoc under its mark between two carriage returns', [MACHINE, '  user_data = <<EOT', `echo one${CARRIAGE_RETURN}EOT${CARRIAGE_RETURN}echo two`, SETS_FIELD, 'EOT', '}'], find(6, 'password')),
  many('a form feed behind a value that points elsewhere, as before', [HEAD, `  password = ${POINTS}${FORM_FEED}`, '}'], find(2, 'password')),
  many('a password under a note that holds a control, as before', [HEAD, `  # a note${BELL}`, `  password = ${POINTS}`, '}'], find(3, 'password')),
]

/** A line that stands alone inside a block, with a carriage return behind it or without. */
export const mixed = (inside: readonly string[], carriageReturns: boolean): string => (carriageReturns ? withCarriageReturns(block(...inside)) : block(...inside))
