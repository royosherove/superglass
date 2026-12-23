import { FILE_LIMITS } from '../files/limits'
import { HANDED_MOST, linesIn, plainLines } from './bounds'
import type { Cut } from './bounds'
import { TERRAFORM_ENDINGS } from './draft/forms/terraform'
import { settingsAndHeredocs } from './terraformSettings'
import type { Field, Heredoc, Setting } from './terraformSettings'

/**
 * Whether a file seems to hold a secret, by its name and by marks in its text. A help and no promise. It stops
 * harmless files too: a test database's password, an address with a placeholder for one, a prompt that asks for
 * a password. And a secret of a form it does not know passes: a key under a name that ends in none of its
 * words (`SMTP_PASS`, `STRIPE_KEY`), a password joined to a command's option (`-pSECRET`), a key of a provider
 * whose shape it does not know. It answers the line and what the thing looks like, NEVER the value.
 *
 * The name and the text are a stranger's. Both are cut to a bound before a pattern is asked of them (of a name
 * its first and its last units: `spellings`), and no
 * pattern of this file can be made to read a long line again from each of its letters: every count in one is
 * bound, or its one open repeat ends the pattern (it gives no letter back), or the repeat holds no letter that
 * can begin the pattern. What is not a pattern is a walk that reads each letter of a line a fixed few times.
 *
 * A Terraform file, told by the ending of its name, is read block by block as well (`firstInBlocks`).
 */
export interface Seems {
  /** The line of the text, counted from 1; null where the file's name says it. */
  line: number | null
  /** What it looks like, as the end of a sentence: "an access key", "a password set to a plain value". */
  looks: string
  /** Whether the way on ("Send it anyway") may be offered. Never for a Terraform state and for a text with a private key on a line that is read: all that they hold is secret. */
  mayBeSent: boolean
}

type Found = Pick<Seems, 'line' | 'looks'>
/** A find on a line of the text. */
type OnLine = Found & { line: number }

/** A name in the table of files has 120 characters at the most, each of two units at the most: no more is read of a name's start, and no more of its end. */
const NAME_MOST = 2 * FILE_LIMITS.name

/** The marks of no width that a name may carry, the two joiners among them: a name is asked without them. */
const UNSEEN_IN_NAME: ReadonlySet<string> = new Set(['\u200B', '\u200C', '\u200D', '\u2060', '\uFEFF'])

/** A stretch of a name as the table is asked it: without a mark of no width, without blanks in front, without blanks and dots at its end. A walk, no pattern. */
function asAsked(stretch: string): string {
  const seen = Array.from(stretch).filter((unit) => !UNSEEN_IN_NAME.has(unit))
  let end = seen.length
  while (end > 0 && (seen[end - 1] === '.' || seen[end - 1].trim() === '')) end -= 1
  return seen.slice(0, end).join('').trimStart()
}

/**
 * What the table is asked of a name: its first units, and where it is longer its last units too, so that an
 * ending is seen whatever the length. A name that a file system takes is read whole between the two.
 */
function spellings(name: string): string[] {
  return name.length > NAME_MOST ? [asAsked(name.slice(0, NAME_MOST)), asAsked(name.slice(-NAME_MOST))] : [asAsked(name)]
}

const STATE = 'a Terraform state, which holds every secret of what it built'
/** The endings that a copy of a file is given after its own: fixed words, in any capitals. */
const COPY_ENDINGS = ['bak', 'backup', 'bkp', 'bk', 'back', 'old', 'orig', 'prev', 'new', 'save', 'sav', 'copy', 'cpy', 'tmp', 'temp', 'swp', 'txt']
/**
 * One more ending after a name's own, where it is a copy's: a word of a copy, with four digits after it at the
 * most (`key.pem.txt`, `server.key.bak`, `server.key.bak2`), or a number of ten digits at the most
 * (`server.key.1`), and a tilde at the end (`server.key~`). Every count is bound. Under any other ending the
 * file is another: `server.key.pub`, `plan.tfvars.md`.
 */
const ONE_MORE = `(\\.(${COPY_ENDINGS.join('|')})\\d{0,4}|\\.\\d{1,10})?~?$`
const STATE_NAME = new RegExp(`\\.tfstate(\\.backup)?${ONE_MORE}`, 'i')

/** `never`: a file of such a name is never sent with a message of a chat (`neverSent`). */
const NAMES: readonly { name: RegExp; looks: string; never?: true }[] = [
  { name: STATE_NAME, looks: STATE, never: true },
  { name: new RegExp(`\\.tfvars(\\.json)?${ONE_MORE}`, 'i'), looks: 'a file of Terraform variables' },
  { name: /(^|[.\-_])env($|\.)/i, looks: 'a file of settings for a program' },
  { name: new RegExp(`\\.(pem|key|p12|pfx)${ONE_MORE}`, 'i'), looks: 'a key file', never: true },
  { name: /^id_(rsa|dsa|ecdsa|ed25519)/i, looks: 'a private key', never: true },
  { name: /credentials/i, looks: 'a file of credentials' },
  { name: /^\.npmrc$/i, looks: 'a file that holds the token of a package registry' },
  { name: /kubeconfig/i, looks: 'the settings of a cluster with its keys' },
]

const PRIVATE_KEY = 'a private key'
/** The words that end the first line of a private key in every form but a PuTTY key file's, and the words that begin that one. */
const KEY_ENDS = 'PRIVATE KEY'
const PUTTY_BEGINS = 'PuTTY-User-Key-File-'
/**
 * The first line of a private key, whatever capitals and digits name its kind (RSA, ED25519), of the block of a
 * PGP private key, of a key as ssh.com writes it, or of a PuTTY key file, which begins a line. One pattern: its
 * one open repeat holds no dash, the letter that begins it.
 */
const KEY_MARK = new RegExp(`-----BEGIN [A-Z0-9 ]*${KEY_ENDS}( BLOCK)?-----|---- BEGIN SSH2 ENCRYPTED ${KEY_ENDS} ----|^${PUTTY_BEGINS}\\d`)

const MARKS: readonly { mark: RegExp; looks: string }[] = [
  { mark: KEY_MARK, looks: PRIVATE_KEY },
  { mark: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/, looks: 'an access key' },
  { mark: /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/, looks: 'a GitHub token' },
  { mark: /\bxox[abprs]-[A-Za-z0-9-]{10,}/, looks: 'a Slack token' },
  { mark: /\bsk-[A-Za-z0-9_-]{20,}/, looks: "a model provider's key" },
  // "://name:password@": both counts are bound, and neither run can hold "/", so no second "://" falls inside what a first start read.
  { mark: /:\/\/[^\s:@/]{0,64}:[^\s@/$<{][^\s@/]{0,127}@/, looks: 'a password inside an address' },
  // No open repeat: a start reads 27 units at the most.
  { mark: /\b(?:Bearer|Basic) [A-Za-z0-9._~+/=-]{20}/, looks: 'a token sent with a request' },
]

/** A setting's name. Asked of a line from where the name before it ended, so it reads each letter of the line once. */
const NAME = /[A-Za-z0-9_.-]+/g

/**
 * What makes a name a secret's, where the name ENDS in it: `POSTGRES_PASSWORD`, `client_secret`, `_authToken`.
 * A word inside a name names something else (`secretName`, `tokenUrl`, `token_format`, `password_hash`), so it
 * does not count there; `secret_key` and a cluster's `client-key-data` are named whole.
 */
const ENDINGS: readonly { end: string; looks: string }[] = [
  { end: 'password', looks: 'a password' },
  { end: 'passwd', looks: 'a password' },
  { end: 'secret', looks: 'a secret' },
  { end: 'token', looks: 'a token' },
  ...['secret_key', 'secret-key', 'secretkey'].map((end) => ({ end, looks: 'a secret' })),
  ...['access_key', 'access-key', 'accesskey', 'api_key', 'api-key', 'apikey', 'client-key-data'].map((end) => ({ end, looks: 'a key' })),
]

/** What a name is by the ending it has of a list, read in its last units alone, whatever its capitals. */
function byEnding(endings: readonly { end: string; looks: string }[]): (name: string) => string | undefined {
  const most = Math.max(...endings.map(({ end }) => end.length))
  return (name) => {
    const last = name.slice(-most).toLowerCase()
    return endings.find(({ end }) => last.endsWith(end))?.looks
  }
}

/** What a name is a secret's by. */
const secretBy = byEnding(ENDINGS)

/** A value that only points at where the secret is kept, or is a workflow's own word (`id-token: write`, `secrets: inherit`), or says nothing: never a secret itself. */
const REFERENCE = /^(\$\{|\$\(|\$[A-Za-z_]|\{\{|<|var\.|local\.|data\.|module\.|aws_|!Ref\b|!Sub\b|!GetAtt\b|!ImportValue\b|Ref:|Fn::|null\b|true\b|false\b|inherit\b|write\b|read\b|none\b|\[|\{|$)/

/** What follows the ":" or "=" after a name, or null where the name is not set: a quote may close the name, and white space may stand before the mark. */
function setTo(after: string): string | null {
  const mark = (after.startsWith('"') || after.startsWith("'") ? after.slice(1) : after).trimStart()
  return mark.startsWith(':') || mark.startsWith('=') ? mark.slice(1) : null
}

/** A value without the white space and the quotes around it, and without the comma after them. */
const bare = (value: string): string => value.trim().replace(/^["']/, '').replace(/["'],?$/, '').trim()

const isPlain = (value: string): boolean => !REFERENCE.test(bare(value))

/** What a line says of a secret's name: what the name is one by, and whether the line sets it to a plain value. */
interface Named {
  looks: string
  plain: boolean
}

/** The word that begins the address of a resource (an ARN), and how many colons stand before the part of it that names the resource. */
const ADDRESS_BEGINS = 'arn'
const ADDRESS_COLONS = 5

/**
 * The part of an address that names its resource, where the address goes on at `at`: from behind its fifth
 * colon to the first white space or quotation mark. Empty where it has fewer colons. A walk, no pattern.
 */
function resourceOf(line: string, at: number): { from: number; to: number } {
  let colons = 0
  let from = -1
  let to = at
  for (; to < line.length && line[to].trim() !== '' && line[to] !== '"' && line[to] !== "'"; to++) {
    if (line[to] === ':' && ++colons === ADDRESS_COLONS) from = to + 1
  }
  return { from: from < 0 ? to : from, to }
}

/**
 * The first name of a line that ends as a secret's does and is set speaks for the line: `password: hunter2`
 * sets one plainly, `password: ${{ secrets.DB }}` does not. Where none is set, the first that ends so names
 * one: `variable "db_password" {`. A carriage return at the line's end is white space like any other.
 * A word between two colons in the part of an address that names its resource is a part of the address and
 * no name: `arn:aws:secretsmanager:eu-north-1:111122223333:secret:depot/sorter` says where a secret is kept.
 * An address is walked once: no word inside one begins another.
 * `secret`: what a name is a secret's by.
 */
function namedOn(line: string, secret: (name: string) => string | undefined = secretBy): Named | null {
  let first: string | undefined
  let resource = { from: 0, to: 0 }
  for (const name of line.matchAll(NAME)) {
    const end = name.index + name[0].length
    if (name[0] === ADDRESS_BEGINS && name.index >= resource.to) resource = resourceOf(line, end)
    const ofAddress = name.index >= resource.from && end < resource.to && line[name.index - 1] === ':' && line[end] === ':'
    const looks = ofAddress ? undefined : secret(name[0])
    if (looks === undefined) continue
    first ??= looks
    const value = setTo(line.slice(end))
    if (value !== null) return { looks, plain: isPlain(value) }
  }
  return first === undefined ? null : { looks: first, plain: false }
}

/** The names a value stands under on a line of its own, below the name of what it is: `default` in a template, `value` in a cluster's list. */
const VALUE_NAMES: readonly string[] = ['default', 'value']

/** How many lines under a secret's name its value is looked for, and how much of each such line is read. */
const VALUE_WITHIN = 3
const VALUE_LINE_MOST = 400

/** Whether a line's first name is `default` or `value`, set to a plain value. A list's dash is no name. */
function setsPlainValue(line: string): boolean {
  const read = line.slice(0, VALUE_LINE_MOST)
  for (const name of read.matchAll(NAME)) {
    if (name[0] === '-') continue
    const value = VALUE_NAMES.includes(name[0].toLowerCase()) ? setTo(read.slice(name.index + name[0].length)) : null
    return value !== null && isPlain(value)
  }
  return false
}

/** What a secret's name that is set to a plain value looks like. */
const setPlain = (looks: string): string => `${looks} set to a plain value`

/** What a value under a secret's name looks like, on a line of its own under the name or further down its block. */
const underName = (looks: string): string => `${setPlain(looks)} under its name`

/** How much is read of what follows a command's option. */
const OPTION_WORD_MOST = 200

/** What begins a word that points at a file which the command reads the text from. */
const FILE_POINTERS: readonly string[] = ['file://', 'fileb://']

/** Whether a word points at such a file, in quotation marks or without. */
function pointsAtFile(word: string): boolean {
  const read = bare(word)
  return FILE_POINTERS.some((pointer) => read.startsWith(pointer))
}

/**
 * The commands that are handed a password on their own line, the options it follows, and where in the option's word it stands.
 * `--secret-string` is its own command: it is handed the text of a kept secret, and a command that is folded over
 * lines has it on a line of its own. A word that points at a file is no text.
 */
const COMMANDS: readonly { command: string; options: readonly string[]; password: (word: string) => string | null }[] = [
  { command: 'login', options: [' -p ', ' --password ', ' --password='], password: (word) => word },
  { command: 'curl', options: [' -u ', ' --user '], password: (word) => (word.includes(':') ? word.slice(word.indexOf(':') + 1) : null) },
  { command: '--secret-string', options: ['--secret-string ', '--secret-string='], password: (word) => (pointsAtFile(word) ? null : word) },
]

/** Whether a line hands a plain password to a command: `docker login -p hunter2`, `curl -u admin:hunter2`. No pattern but the one of a reference is asked. */
function handsPassword(line: string): boolean {
  return COMMANDS.some(({ command, options, password }) => {
    const from = line.indexOf(command)
    return (
      from >= 0 &&
      options.some((option) => {
        const at = line.indexOf(option, from)
        const handed = at < 0 ? null : password(line.slice(at + option.length, at + option.length + OPTION_WORD_MOST).trimStart().split(' ')[0])
        return handed !== null && isPlain(handed)
      })
    )
  })
}

/** What in the lines seems a secret, by the first line that holds one. */
function firstInText(lines: readonly string[], valueUnderName: boolean): OnLine | null {
  let named: { at: number; looks: string } | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const mark = MARKS.find((known) => known.mark.test(line))?.looks
    const on = mark === undefined ? namedOn(line) : null
    const looks =
      mark ??
      (on?.plain ? setPlain(on.looks) : undefined) ??
      (valueUnderName && named !== null && i - named.at <= VALUE_WITHIN && setsPlainValue(line) ? underName(named.looks) : undefined) ??
      (handsPassword(line) ? 'a password handed to a command' : undefined)
    if (looks !== undefined) return { line: i + 1, looks }
    if (on) named = { at: i, looks: on.looks }
  }
  return null
}

/** Whether one of the spellings of a name ends as a Terraform file's does, in any capitals. */
const isTerraform = (called: readonly string[]): boolean => called.some((spelling) => TERRAFORM_ENDINGS.some((ending) => spelling.toLowerCase().endsWith(ending)))

/** The short forms of "password" that name a variable, an output or a local of a Terraform file, a variable of an environment in it, and a setting on a line of its heredocs: the whole name, or its end after an underscore or a hyphen. */
const SHORT_FORMS: readonly string[] = ['pass', 'pw']
const SHORT_MOST = Math.max(...SHORT_FORMS.map((form) => form.length)) + 1

function shortFormBy(name: string): string | undefined {
  const lower = name.toLowerCase()
  const last = lower.slice(-SHORT_MOST)
  return SHORT_FORMS.some((form) => lower === form || last.endsWith(`_${form}`) || last.endsWith(`-${form}`)) ? 'a password' : undefined
}

/** What a name of a Terraform file is a secret's by: its ending as on any line, or a short form. */
const secretInTerraform = (name: string): string | undefined => secretBy(name) ?? shortFormBy(name)

/**
 * The names of a field of a Terraform file that holds a private key, a deploy key or the text of a kept secret,
 * as a name ends. Read where the walk hands a text under one, never on a line as it stands:
 * `private_key = file(…)` points at a key.
 */
const KEPT_FIELDS: readonly { end: string; looks: string }[] = [
  ...['private_key', 'private-key', 'privatekey', 'private_key_pem'].map((end) => ({ end, looks: PRIVATE_KEY })),
  ...['deploy_key', 'deploy-key', 'deploykey'].map((end) => ({ end, looks: 'a deploy key' })),
  ...['secret_string', 'secret_data', 'secret_string_wo', 'secret_data_wo', 'secret_binary'].map((end) => ({ end, looks: 'a secret' })),
]
const keptFieldBy = byEnding(KEPT_FIELDS)

/** The first of the texts that is plain and points at no other value anywhere in it (`${`). */
const firstPlain = (texts: Setting['texts']): Setting['texts'][number] | undefined => texts.find(({ text }) => isPlain(text) && !text.includes('${'))

/** A variable, an output or a local whose name is a secret's, a key's or a kept secret's, or whose block says sensitive, set to a plain text. */
function inSetting({ name, sensitive, texts }: Setting): OnLine | null {
  const looks = secretInTerraform(name) ?? keptFieldBy(name) ?? (sensitive ? 'a sensitive value' : undefined)
  const plain = looks === undefined ? undefined : firstPlain(texts)
  return looks === undefined || plain === undefined ? null : { line: plain.line, looks: underName(looks) }
}

/** A name set to a plain text outside those blocks: in an environment a name that is a secret's, and anywhere a field that holds a key or a kept secret by its name. */
function inField({ field, environment, texts }: Field): OnLine | null {
  const looks = (environment ? secretInTerraform(field) : undefined) ?? keptFieldBy(field)
  const plain = looks === undefined ? undefined : firstPlain(texts)
  return looks === undefined || plain === undefined ? null : { line: plain.line, looks: setPlain(looks) }
}

/** The first line of a heredoc that sets a name that is a secret's to a plain value, as a script and a settings text set one: `export DEPOT_PASS=…`, `depot_pw: …`. */
function inHeredoc({ heredoc }: Heredoc): OnLine | null {
  for (const { line, text } of heredoc) {
    const on = namedOn(text, secretInTerraform)
    if (on?.plain) return { line, looks: underName(on.looks) }
  }
  return null
}

/**
 * What in a Terraform text seems a secret by its blocks, by the earliest line: a setting of its own wherever
 * in its block the text stands (`inSetting`), a line of a heredoc in whatever block (`inHeredoc`), and a name
 * set in an environment or a field of a key or of a kept secret (`inField`). The walk is bound by counts (`settingsAndHeredocs`);
 * the patterns of a name and of a plain value are asked of the beginning of a few texts of each block and of
 * each field, and of the lines that the walk hands of a heredoc.
 */
function firstInBlocks(read: string): OnLine | null {
  let first: OnLine | null = null
  for (const one of settingsAndHeredocs(read)) {
    const found = 'heredoc' in one ? inHeredoc(one) : 'field' in one ? inField(one) : inSetting(one)
    if (found !== null && (first === null || found.line < first.line)) first = found
  }
  return first
}

/**
 * A private key on a line under line `under`, where something else was found. The lines down to that one were
 * asked for the key's mark already, as the first of the marks: no line is asked for it twice.
 */
function keyUnder(lines: readonly string[], under: number): Found | null {
  const at = lines.findIndex((line, i) => i >= under && KEY_MARK.test(line))
  return at < 0 ? null : { line: at + 1, looks: PRIVATE_KEY }
}

/** The word by which a Terraform state, and a plan written as JSON, says which Terraform wrote it. */
const STATE_WORD = '"terraform_version"'

/** Whether a text begins as a JSON object, behind blanks and a byte order mark. */
const beginsAsObject = (text: string): boolean => text.trimStart().startsWith('{')

/**
 * The line of a Terraform state by its form, whatever it is named: the line that begins with the word, and in a
 * text that begins as a JSON object the line that holds it anywhere (a state on one line). A workflow that
 * names the word inside a line is none.
 */
function stateLine(read: string, lines: readonly string[]): number {
  const anywhere = beginsAsObject(read)
  return lines.findIndex((line) => (anywhere ? line.includes(STATE_WORD) : line.trimStart().startsWith(STATE_WORD)))
}

/** The bytes of a whole file as a caller holds them (a Buffer), which says where a text stands in them from a place on. */
export type Whole = Uint8Array & { indexOf: (text: string, from?: number) => number }

/**
 * A Terraform state by its form whose word stands further on than a text is read (a state with sorted keys):
 * `read` begins as a JSON object and was cut as `cut` says, and the whole file holds the word where it is not
 * whole in what was read. For a caller that has the whole file in hand; the line is counted in its bytes.
 */
export function stateFurtherOn(whole: Whole, read: string, cut: Cut | null): Seems | null {
  // A place under nought would be counted from the end of the bytes.
  const at = cut !== null && beginsAsObject(read) ? whole.indexOf(STATE_WORD, Math.max(0, cut.read - STATE_WORD.length + 1)) : -1
  return at < 0 ? null : { line: linesIn(whole.subarray(0, at)) + 1, looks: STATE, mayBeSent: false }
}

/** The words that the first line of a key holds, in each form that `KEY_MARK` knows: the mark is made of them. */
const KEY_WORDS: readonly string[] = [KEY_ENDS, PUTTY_BEGINS]

/** How many bytes before such words, and how many from them on, are read as their line. The first line of a key that a tool writes has 42. */
const KEY_LINE_SIDE = 64

const BYTES_AS_TEXT = new TextDecoder()

/** The line that holds byte `at` of a file, as a text is screened for a secret: `KEY_LINE_SIDE` bytes of it to each side at the most. */
function lineAround(whole: Uint8Array, at: number): string {
  const screened = (from: number, to: number): string => plainLines(BYTES_AS_TEXT.decode(whole.subarray(Math.max(0, from), to)))
  const before = screened(at - KEY_LINE_SIDE, at)
  return `${before.slice(before.lastIndexOf('\n') + 1)}${screened(at, at + KEY_LINE_SIDE).split('\n', 1)[0]}`
}

/**
 * A private key whose first line is not whole in what was read of a file (`cut` says where that ends). For a
 * caller that has the whole file in hand: its bytes are searched for the words as they stand, only the line
 * around each place is made a text and asked for the mark of a key, and the line is counted in the bytes.
 */
export function keyFurtherOn(whole: Whole, cut: Cut | null): Seems | null {
  if (cut === null) return null
  for (const words of KEY_WORDS) {
    // From one side before the end of what was read, so that a first line which that end splits is met.
    for (let at = whole.indexOf(words, Math.max(0, cut.read - KEY_LINE_SIDE)); at >= 0; at = whole.indexOf(words, at + words.length)) {
      if (KEY_MARK.test(lineAround(whole, at))) return { line: linesIn(whole.subarray(0, at)) + 1, looks: PRIVATE_KEY, mayBeSent: false }
    }
  }
  return null
}

/**
 * What in `text` seems a secret: a private key on any line; else the first line that holds one; else that it is
 * a Terraform state by its form; else what the name says; else null. The first line of a Terraform file is the earlier of that line and of the first find in its blocks. The text is read as far as its caller says (`most`, in units of the text; left out:
 * as much as an agent is handed), and no more of the name than its first and its last units. `valueUnderName`: whether a plain value under a secret's name on a
 * line above counts, and with it a value in the block of a Terraform file; a caller whose files list the names of secrets above other values asks without it.
 */
export function seemsSecret(name: string, text: string, valueUnderName = true, most = HANDED_MOST): Seems | null {
  const read = text.slice(0, most)
  const lines = read.split('\n')
  const called = spellings(name)
  const state = stateLine(read, lines)
  const byForm = state < 0 ? null : { line: state + 1, looks: STATE }
  const byName = (): Found | null => {
    const known = NAMES.find((one) => called.some((spelling) => one.name.test(spelling)))
    return known ? { line: null, looks: known.looks } : null
  }
  const inText = firstInText(lines, valueUnderName)
  const inBlocks = valueUnderName && isTerraform(called) ? firstInBlocks(read) : null
  const first = inBlocks !== null && (inText === null || inBlocks.line < inText.line) ? inBlocks : inText
  const key = first === null || first.looks === PRIVATE_KEY ? first : keyUnder(lines, first.line)
  const found = key ?? first ?? byForm ?? byName()
  if (found === null) return null
  return { ...found, mayBeSent: !(key !== null || byForm !== null || called.some((spelling) => STATE_NAME.test(spelling))) }
}

/**
 * What of a file is never sent with a message of a chat, whatever else the file holds: a private key on a line
 * that is read, else a Terraform state by its form, else a name of the table that is a private key's, a key
 * file's or a state's. Null where the file is none of these. The line and the kind, as `seemsSecret` says them,
 * of a text read as far as `most` says, as there;
 * the command line, which has a flag for a key file under its own name, asks `seemsSecret` alone.
 */
export function neverSent(name: string, text = '', most = HANDED_MOST): Seems | null {
  const read = text.slice(0, most)
  const lines = read.split('\n')
  const state = stateLine(read, lines)
  const byName = (): Found | null => {
    const called = spellings(name)
    const known = NAMES.find((one) => one.never === true && called.some((spelling) => one.name.test(spelling)))
    return known ? { line: null, looks: known.looks } : null
  }
  const found = keyUnder(lines, 0) ?? (state < 0 ? null : { line: state + 1, looks: STATE }) ?? byName()
  return found === null ? null : { ...found, mayBeSent: false }
}
