import { FILE_LIMITS } from '../files/limits'
import { HANDED_MOST, linesIn, plainLines, turnsLines } from './bounds'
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
 * A trace of OpenTelemetry names an attribute in a text: such a name is set by the text in the value of its own
 * pair, `"key":"db.password","value":{"stringValue":"…"}`, on its line or over the lines under it (`textOfPair`).
 *
 * A Terraform file, told by the ending of its name, is read block by block as well (`firstInBlocks`), and a
 * line of it that only points at where a secret is kept sets no plain value (`linesThatPoint`).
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
  /** The line, counted from 0, of the plain text that the value of the name's own pair sets it to (`textOfPair`), where one does. */
  pairAt?: number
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

/** How many lines under a secret's name its value is looked for, and how much of each such line is read. */
const VALUE_WITHIN = 3
const VALUE_LINE_MOST = 400

/** The marks that open a value which closes by a mark of its own, each with that mark: a reference, a call of the shell, a template, a placeholder. */
const OPENED: readonly { opens: string; closes: string }[] = [
  { opens: '${', closes: '}' },
  { opens: '$(', closes: ')' },
  { opens: '{{', closes: '}' },
  { opens: '<', closes: '>' },
]

/** The brackets that open an object and a list: what one holds are names of the line. */
const HOLDS_NAMES = '{['

/** What ends a value that opens with none of these marks, beside white space: a comma, a quotation mark, and what joins the parts of an address or of settings on one line. */
const ENDS_WORD = ',"\'&;'

const isSpace = (unit: string): boolean => unit.trim() === ''

/**
 * Where the value ends that a name is set to behind `from`, the place behind its ":" or "=": behind white
 * space and one quotation mark, as `bare` reads it, a value that opens with a mark of `OPENED` ends behind
 * the first mark that closes it, an object or a list right behind its bracket, and any other at the first
 * white space or unit of `ENDS_WORD`. A mark that is not closed opened nothing: such a value ends as a word
 * does. As much is read as of a line under a secret's name (`VALUE_LINE_MOST`), and the value ends there at
 * the latest.
 *
 * A walk, no pattern. `none`: for each closing mark, how far the line is known to hold none, so that the
 * values of one line look at no unit twice for the same mark. `walked`: counts the units looked at, for a test.
 */
function valueEnd(line: string, from: number, none: Map<string, number>, walked: { steps: number }): number {
  const most = Math.min(line.length, from + VALUE_LINE_MOST)
  const spaceEnd = (begins: number): number => {
    let end = begins
    while (end < most && isSpace(line[end])) end += 1
    return end
  }
  let at = spaceEnd(from)
  if (at < most && (line[at] === '"' || line[at] === "'")) at = spaceEnd(at + 1)
  walked.steps += at - from
  if (at === most) return at
  const opened = OPENED.find(({ opens }) => line.startsWith(opens, at))
  if (opened !== undefined) {
    const begins = Math.max(at + opened.opens.length, none.get(opened.closes) ?? 0)
    let closes = begins
    while (closes < most && line[closes] !== opened.closes) closes += 1
    walked.steps += closes - begins
    if (closes < most) return closes + 1
    none.set(opened.closes, closes)
  } else if (HOLDS_NAMES.includes(line[at])) return at + 1
  let end = at
  while (end < most && !isSpace(line[end]) && !ENDS_WORD.includes(line[end])) end += 1
  walked.steps += end - at
  return end
}

/**
 * The names of a line that end as a secret's does are read one after another. One that is set to a plain
 * value answers for the line: `password: hunter2`. One that is set to no plain value
 * (`password: ${{ secrets.DB }}`) is read to where that value ends (`valueEnd`), and the next name behind it is
 * asked the same; where none behind it is set to a plain value, the first that is set speaks for the line.
 * The first name that is set is asked of all that follows it on the line, each later one of its own value
 * alone. Where none is set, the first that ends so names one: `variable "db_password" {`. A carriage return
 * at the line's end is white space like any other.
 * A word between two colons in the part of an address that names its resource is a part of the address and
 * no name: `arn:aws:secretsmanager:eu-north-1:111122223333:secret:depot/sorter` says where a secret is kept.
 * An address is walked once: no word inside one begins another.
 * `secret`: what a name is a secret's by. `ofPair`: the line of the plain text that a name which ends at a
 * place of the line and is not set there is set to by its own pair, from a caller that counts such a text.
 * `walked`: counts the units that the walk of the values looks at, for a test.
 */
export function namedOn(
  line: string,
  secret: (name: string) => string | undefined = secretBy,
  ofPair?: (end: number) => number | null,
  walked: { steps: number } = { steps: 0 },
): Named | null {
  let first: string | undefined
  let set: Named | undefined
  let behind = 0
  const none = new Map<string, number>()
  let resource = { from: 0, to: 0 }
  for (const name of line.matchAll(NAME)) {
    const end = name.index + name[0].length
    if (name[0] === ADDRESS_BEGINS && name.index >= resource.to) resource = resourceOf(line, end)
    if (name.index < behind) continue
    const ofAddress = name.index >= resource.from && end < resource.to && line[name.index - 1] === ':' && line[end] === ':'
    const looks = ofAddress ? undefined : secret(name[0])
    if (looks === undefined) continue
    first ??= looks
    const value = setTo(line.slice(end))
    if (value === null) {
      const pairAt = ofPair?.(end) ?? null
      if (pairAt !== null) return { looks, plain: false, pairAt }
      continue
    }
    if (set === undefined && isPlain(value)) return { looks, plain: true }
    const from = line.length - value.length
    behind = valueEnd(line, from, none, walked)
    if (set !== undefined && isPlain(line.slice(from, behind))) return { looks, plain: true }
    set ??= { looks, plain: false }
  }
  return set ?? (first === undefined ? null : { looks: first, plain: false })
}

/** The names a value stands under on a line of its own, below the name of what it is: `default` in a template, `value` in a cluster's list. */
const VALUE_NAMES: readonly string[] = ['default', 'value']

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

const isBlank = (unit: string): boolean => unit === ' ' || unit === '\t'
const isLetter = (unit: string): boolean => (unit >= 'a' && unit <= 'z') || (unit >= 'A' && unit <= 'Z')
const isDigit = (unit: string): boolean => unit >= '0' && unit <= '9'
const isLowercase = (unit: string): boolean => unit >= 'a' && unit <= 'z'
const beginsName = (unit: string): boolean => isLetter(unit) || unit === '_'
const inName = (unit: string): boolean => beginsName(unit) || isDigit(unit) || unit === '-'
const inLaterName = (unit: string): boolean => isLowercase(unit) || isDigit(unit) || unit === '_'

/** Where a run of units of one kind ends that begins at `at`: `at` itself where none begins there. */
function runEnd(line: string, at: number, ofRun: (unit: string) => boolean): number {
  let end = at
  while (end < line.length && ofRun(line[end])) end += 1
  return end
}

/** Where a name of Terraform ends that begins at `at`: a letter or an underscore, then letters, digits, underscores and hyphens. */
const nameEnd = (line: string, at: number): number => (at < line.length && beginsName(line[at]) ? runEnd(line, at + 1, inName) : at)

/** Where a name behind a first name ends that begins at `at`: a lowercase letter or an underscore, then lowercase letters, digits and underscores. `at` where none begins there. */
const laterNameEnd = (line: string, at: number): number => (at < line.length && !isDigit(line[at]) && inLaterName(line[at]) ? runEnd(line, at + 1, inLaterName) : at)

/** The most digits of one number behind a first name: the place of an index, written with a point as a name that is a number alone (`depot_word.db.0.text`) or in square brackets (`depot_word.db[0].text`). */
const NUMBER_MOST = 4

/** The most digits of all such numbers of one value together. */
const NUMBERS_MOST = 6

/** Where a number of `NUMBER_MOST` digits at the most ends that begins at `at`: `at` where none begins there or it holds more digits. */
function numberEnd(line: string, at: number): number {
  const end = runEnd(line, at, isDigit)
  return end - at <= NUMBER_MOST ? end : at
}

/** Where a number or a star in square brackets ends that may stand at `at`: `at` where none stands there, -1 where the brackets hold anything else or a number of more digits than `NUMBER_MOST`. */
function indexEnd(line: string, at: number): number {
  if (line[at] !== '[') return at
  const inside = line[at + 1] === '*' ? at + 2 : numberEnd(line, at + 1)
  return inside > at + 1 && line[inside] === ']' ? inside + 1 : -1
}

/** How many digits stand on a line from `from` to `to`. */
function digitsIn(line: string, from: number, to: number): number {
  let digits = 0
  for (let i = from; i < to; i++) if (isDigit(line[i])) digits += 1
  return digits
}

/**
 * Terraform's own first names of a value that points elsewhere, each with how many names stand behind it at
 * the least: `var.user`, `each.value`, `module.depot.address`, `resource.random_password.db.result`.
 */
const OWN_NAMES: ReadonlyMap<string, number> = new Map([
  ['var', 1],
  ['local', 1],
  ['each', 1],
  ['self', 1],
  ['count', 1],
  ['path', 1],
  ['terraform', 1],
  ['data', 2],
  ['module', 2],
  ['ephemeral', 2],
  ['resource', 2],
])

/** How many names stand behind the type of a resource at the least: the name of the resource and one of its fields. */
const BEHIND_TYPE = 2

/** Whether a name has the form of a resource type: lowercase letters and digits, begun by a letter, with an underscore inside. */
function isTypeName(name: string): boolean {
  let underscores = 0
  for (let i = 0; i < name.length; i++) {
    if (name[i] === '_' && i > 0 && i < name.length - 1) underscores += 1
    else if (!isLowercase(name[i]) && !(i > 0 && isDigit(name[i]))) return false
  }
  return underscores > 0
}

/** How many names must stand behind a first name: undefined for a first name that is neither a word of Terraform nor in the form of a resource type. */
const namesBehind = (first: string): number | undefined => OWN_NAMES.get(first) ?? (isTypeName(first) ? BEHIND_TYPE : undefined)

/**
 * Where names joined by dots end whose first name stands from `at` to `first`, -1 where they point nowhere:
 * the first name is a word of Terraform or has the form of a resource type and has names enough behind it
 * (`random_password.db.result`); a later name holds lowercase letters, digits and underscores alone or is a
 * number of `NUMBER_MOST` digits at the most, and each may bear such a number or a star in square brackets; the
 * names that are numbers alone and the numbers in square brackets hold `NUMBERS_MOST` digits at the most
 * together. Any other first name is no pointer, whatever stands behind it, and neither is a later name of any
 * other spelling.
 */
function dottedEnd(line: string, at: number, first: number): number {
  const behind = namesBehind(line.slice(at, first))
  if (behind === undefined) return -1
  let dots = 0
  let end = indexEnd(line, first)
  let digits = digitsIn(line, first, end)
  for (; end >= 0 && line[end] === '.'; dots++) {
    const name = end + 1
    const number = numberEnd(line, name)
    const part = Math.max(laterNameEnd(line, name), number)
    if (part === name) return -1
    end = indexEnd(line, part)
    digits += number - name + digitsIn(line, part, end)
  }
  return dots >= behind && digits <= NUMBERS_MOST ? end : -1
}

/** The functions of Terraform by their names: a call by any other name is no pointer. */
const FUNCTIONS: ReadonlySet<string> = new Set(
  (
    'abs abspath alltrue anytrue base64decode base64encode base64gzip base64sha256 base64sha512 basename bcrypt can ' +
    'ceil chomp chunklist cidrhost cidrnetmask cidrsubnet cidrsubnets coalesce coalescelist compact concat contains ' +
    'csvdecode dirname distinct element endswith ephemeralasnull file filebase64 filebase64sha256 filebase64sha512 ' +
    'fileexists filemd5 fileset filesha1 filesha256 filesha512 flatten floor format formatdate formatlist indent index ' +
    'issensitive join jsondecode jsonencode keys length log lookup lower matchkeys max md5 merge min nonsensitive one ' +
    'parseint pathexpand plantimestamp pow range regex regexall replace reverse rsadecrypt sensitive setintersection ' +
    'setproduct setsubtract setunion sha1 sha256 sha512 signum slice sort split startswith strcontains strrev substr ' +
    'sum templatefile templatestring textdecodebase64 textencodebase64 timeadd timecmp timestamp title tobool tolist ' +
    'tomap tonumber toset tostring transpose trim trimprefix trimspace trimsuffix try upper urlencode uuid uuidv5 ' +
    'values yamldecode yamlencode zipmap'
  ).split(' ')
)

/** What may stand inside a call beside its words, its numbers and its brackets: no quotation mark, no colon, no equals sign, and no point but inside a word. */
const IN_CALL = '-,* \t'

/** What a word inside a call stands behind. */
const BEFORE_WORD = '([, \t'

/** The words inside a call that point nowhere and set no value. */
const CONSTANTS: readonly string[] = ['null', 'true', 'false']

/** The most digits inside a call, in all its words and numbers. */
const DIGITS_MOST = 6

/** The bracket that closes the one that `unit` opens inside a call: undefined where it opens none. */
const closedBy = (unit: string): string | undefined => (unit === '(' ? ')' : unit === '[' ? ']' : undefined)

/**
 * Where a word inside a call ends that begins at `at`, -1 for a word that may not stand there: `null`, `true`
 * or `false` alone, or names joined by dots as `dottedEnd` takes them. So the name of a call inside the call is
 * none.
 */
function wordEnd(line: string, at: number): number {
  const first = nameEnd(line, at)
  const goesOn = line[first] === '.' || line[first] === '[' || line[first] === '('
  return !goesOn && CONSTANTS.includes(line.slice(at, first)) ? first : dottedEnd(line, at, first)
}

/**
 * Where a call ends whose first bracket stands at `at`: its brackets close in their order on the line, every
 * word in it is one that `wordEnd` takes, one of them points elsewhere, and no more than `DIGITS_MOST` digits
 * stand in it in all, so no number with a point either. -1 for any other: a call around numbers alone points
 * nowhere. The units of a word are read twice: by `wordEnd` where the word begins, and here for their digits.
 */
function callEnd(line: string, at: number): number {
  let owed = ''
  let points = false
  let digits = 0
  let word = at
  for (let end = at; end < line.length; end++) {
    const unit = line[end]
    if (isDigit(unit) && ++digits > DIGITS_MOST) return -1
    if (end < word) continue
    const closer = closedBy(unit)
    if (closer !== undefined) owed += closer
    else if (unit === ')' || unit === ']') {
      if (!owed.endsWith(unit)) return -1
      owed = owed.slice(0, -1)
      if (owed === '') return points ? end + 1 : -1
    } else if (beginsName(unit)) {
      word = BEFORE_WORD.includes(line[end - 1]) ? wordEnd(line, end) : -1
      if (word < 0) return -1
      points ||= !CONSTANTS.includes(line.slice(end, word))
    } else if (!isDigit(unit) && !IN_CALL.includes(unit)) return -1
  }
  return -1
}

/**
 * Where a value ends that begins at `at` and by its form only points elsewhere, -1 where none begins there:
 * names joined by dots as `dottedEnd` takes them, or a call of one of Terraform's functions
 * (`sensitive(var.db_password)`). The first name decides: a value under any other first name is held as a value
 * written out, however many dots it has, and so is a call by any other name.
 */
function pointerEnd(line: string, at: number): number {
  const first = nameEnd(line, at)
  if (first === at) return -1
  if (line[first] !== '(') return dottedEnd(line, at, first)
  return FUNCTIONS.has(line.slice(at, first)) ? callEnd(line, first) : -1
}

/** What may stand behind such a value on its line beside blanks and one comma. */
const CLOSING = ')]}'

/** Where a line ends without the carriage return at its very end. */
const beforeReturn = (line: string): number => (line.endsWith('\r') ? line.length - 1 : line.length)

/** Whether nothing stands on a line from `at` on but blanks, closing brackets, one comma and a carriage return at its very end. */
function endsLine(line: string, at: number): boolean {
  const last = beforeReturn(line)
  let commas = 0
  for (let i = at; i < last; i++) {
    if (line[i] === ',' ? ++commas > 1 : !isBlank(line[i]) && !CLOSING.includes(line[i])) return false
  }
  return true
}

/**
 * Whether a line, whole, sets one name to a value that only points elsewhere, as Terraform writes it: blanks,
 * the name (in quotation marks or not), an equals sign between blanks, the value, and nothing behind it that
 * says more. So the line holds no quotation mark behind its name, no comment and no second setting. As much of
 * a line is read as of one under a secret's name: a longer line is none.
 */
function pointsElsewhere(line: string): boolean {
  if (line.length > VALUE_LINE_MOST) return false
  const quote = runEnd(line, 0, isBlank)
  const name = line[quote] === '"' ? quote + 1 : quote
  const named = runEnd(line, name, (unit) => inName(unit) || unit === '.')
  const closed = name > quote && line[named] === '"' ? named + 1 : named
  const equals = runEnd(line, closed, isBlank)
  if (named === name || closed - named !== name - quote || equals === closed || line[equals] !== '=' || !isBlank(line[equals + 1] ?? '')) return false
  const end = pointerEnd(line, runEnd(line, equals + 1, isBlank))
  return end >= 0 && endsLine(line, end)
}

/** Where a line ends without the blanks and the carriage return at its end. */
function wordsEnd(line: string): number {
  let end = beforeReturn(line)
  while (end > 0 && isBlank(line[end - 1])) end -= 1
  return end
}

/** A line without the blanks around it and the carriage return at its end: less than Terraform takes away, so no line is taken for a mark that Terraform does not take for one. */
const alone = (line: string): string => line.slice(runEnd(line, 0, isBlank), wordsEnd(line))

/**
 * The mark of a heredoc that a line may open, and where its two less-than signs stand: the word that ends the
 * line, where the two signs, and a hyphen or none, stand before it. Null where none does. Read from the line's
 * end, whatever the line holds: `leftOpen` says whether the signs stand in code.
 */
function markOpened(line: string): { mark: string; signs: number } | null {
  const end = wordsEnd(line)
  let from = end
  while (from > 0 && (inName(line[from - 1]) || line[from - 1] > '\u007f')) from -= 1
  const mark = line.slice(line[from] === '-' ? from + 1 : from, end)
  return mark !== '' && line[from - 1] === '<' && line[from - 2] === '<' ? { mark, signs: from - 2 } : null
}

/** What a line leaves open behind it: a comment that began with a slash and a star, and how many braces. */
interface LeftOpen {
  comment: boolean
  braces: number
}

/** What one line says more: where a place of it stands, and whether a text in quotation marks is still open at its end. */
interface LineRead extends LeftOpen {
  signs: Stands
  text: boolean
}

/** Where a place of a line stands: in code, in a text in quotation marks or what it holds in braces, or in a comment. */
type Stands = 'code' | 'text' | 'comment'

/**
 * What a line outside every heredoc leaves open, read once. A text in quotation marks opens nothing, whatever
 * it holds (`"/var/log/*"`, `"#"`), and neither does a text inside its `${` or `%{`; a backslash keeps the unit
 * behind it. Outside a text a `#` or two slashes end the reading, and braces are counted. `signs`: a place of
 * the line, of which the answer says where it stands. A text that the line does not close is said, not kept:
 * Terraform reads on in it over the line's end, and this reading does not.
 */
function leftOpen(line: string, { comment, braces }: LeftOpen, signs = line.length): LineRead {
  let stands: Stands | undefined
  /** For each text that is open, the last one last: -1 while the reading stands in the text itself, else the braces open inside its `${`. */
  const texts: number[] = []
  for (let at = 0; at < line.length; at++) {
    const unit = line[at]
    const next = line[at + 1]
    const inside = texts.at(-1)
    if (at >= signs) stands ??= comment ? 'comment' : inside === undefined ? 'code' : 'text'
    if (comment) {
      if (unit === '*' && next === '/') {
        comment = false
        at += 1
      }
    } else if (inside === -1) {
      const opens = unit === '$' || unit === '%'
      if (unit === '"') texts.pop()
      else if (unit === '\\') at += 1
      else if (opens && next === unit && line[at + 2] === '{') at += 2
      else if (opens && next === '{') {
        texts.push(0)
        at += 1
      }
    } else if (unit === '"') texts.push(-1)
    else if (unit === '#' || (unit === '/' && next === '/')) break
    else if (unit === '/' && next === '*') {
      comment = true
      at += 1
    } else if (unit === '{') {
      if (inside === undefined) braces += 1
      else texts[texts.length - 1] += 1
    } else if (unit === '}') {
      if (inside === undefined) braces = Math.max(0, braces - 1)
      else if (inside === 0) texts.pop()
      else texts[texts.length - 1] -= 1
    }
  }
  return { comment, braces, signs: stands ?? 'comment', text: texts.length > 0 }
}

/**
 * Whether a line of a heredoc leaves nothing open that Terraform reads on behind the line's end: each `${` and
 * `%{` of it closes on the line. In doubt it does not: what such braces hold beside a quotation mark, a hash
 * or a slash may be a brace that is none.
 */
function closesItsBraces(line: string): boolean {
  let open = 0
  for (let at = 0; at < line.length; at++) {
    const unit = line[at]
    if (open > 0) {
      if (unit === '"' || unit === '#' || unit === '/') return false
      open += unit === '{' ? 1 : unit === '}' ? -1 : 0
    } else if ((unit === '$' || unit === '%') && line[at + 1] === '{' && line[at - 1] !== unit) {
      open = 1
      at += 1
    }
  }
  return open === 0
}

/**
 * The lines of a Terraform text that only point at where a secret is kept (`pointsElsewhere`), each under an
 * open brace and outside every heredoc and comment. One walk over the lines, whatever they hold: a line is
 * handed to three readings at the most, of which the one that asks for a value reads the words of a call
 * twice, and `walked` counts the units of a line once for each reading and once more for that, for a test:
 * two for a line of code, three for a line of a heredoc, four for a line that is asked for a value.
 *
 * It errs to one side: where it cannot tell, a line is inside. A heredoc begins where a mark stands in code,
 * with no bound of lines or of heredocs, and ends at the first line that is its mark alone, as Terraform ends
 * it; a mark in a comment opens none. A line inside a heredoc may open a mark of its own, as a script does.
 * Where the walk cannot be sure that it read what Terraform reads, no later line of the text points: where
 * such a mark is still open at the heredoc's end, where a line is the heredoc's mark between blanks of another
 * kind than a blank and a tab, where a line of a heredoc may leave an interpolation open,
 * in which Terraform takes no line for the mark, and where a line of code leaves a text in quotation marks
 * open, with a mark in it or without.
 */
export function linesThatPoint(lines: readonly string[], walked: { steps: number } = { steps: 0 }): ReadonlySet<number> {
  const pointing = new Set<number>()
  const marks = new Set<string>()
  let began = ''
  let open: LeftOpen = { comment: false, braces: 0 }
  for (const [i, line] of lines.entries()) {
    const opened = markOpened(line)
    const asked = marks.size === 0 && !open.comment && open.braces > 0
    walked.steps += (asked ? 4 : marks.size > 0 ? 3 : 2) * line.length
    if (marks.size > 0) {
      const here = alone(line)
      marks.delete(here)
      if (opened !== null) marks.add(opened.mark)
      if ((here === began ? marks.size > 0 : line.trim() === began) || !closesItsBraces(line)) break
      continue
    }
    if (asked && pointsElsewhere(line)) pointing.add(i)
    const left = leftOpen(line, open, opened?.signs)
    open = left
    if (left.text) break
    if (opened === null || left.signs === 'comment') continue
    began = opened.mark
    marks.add(began)
  }
  return pointing
}

/**
 * What stands, in this order, between a name that is a text and the text of its own pair in a trace of
 * OpenTelemetry, behind the quotation mark that closes the name: `"key":"db.password","value":{"stringValue":"…"}`.
 * Of each entry one word stands there. The typed word of a number or of a flag (`intValue`, `boolValue`) holds no text.
 */
const PAIR_WORDS: readonly (readonly string[])[] = [[','], ['"value"'], [':'], ['{'], ['"stringValue"', '"bytesValue"'], [':'], ['"']]

/**
 * The line, counted from 0, of the plain text that the name ending at `end` of line `i` is set to by the value
 * of its own pair; null where the name is no text, no such pair follows it or its text is not plain. The text
 * is read to its own closing quotation mark, so the text of a pair further on is never taken for it.
 *
 * A walk: one step where no quotation mark closes the name. Behind one it reads the words, between them as many
 * blanks and ends of lines in all as a line under a name is read (`VALUE_LINE_MOST`), no further than a value is
 * looked for under a name (`VALUE_WITHIN`), and as much of the text.
 * `walked`: counts the units looked at, for a test.
 */
export function textOfPair(lines: readonly string[], i: number, end: number, walked: { steps: number } = { steps: 0 }): number | null {
  walked.steps += 1
  if (lines[i][end] !== '"') return null
  let on = i
  let at = end + 1
  let blanks = 0
  for (const words of PAIR_WORDS) {
    for (; blanks < VALUE_LINE_MOST; blanks++, walked.steps++) {
      if (at < beforeReturn(lines[on])) {
        if (!isBlank(lines[on][at])) break
        at += 1
      } else if (on - i < VALUE_WITHIN && on + 1 < lines.length) {
        on += 1
        at = 0
      } else return null
    }
    const line = lines[on]
    const word = words.find((one) => {
      walked.steps += one.length
      return line.startsWith(one, at)
    })
    if (word === undefined) return null
    at += word.length
  }
  const text = lines[on].slice(at, at + VALUE_LINE_MOST)
  walked.steps += text.length
  const closes = text.indexOf('"')
  return isPlain(closes < 0 ? text : text.slice(0, closes)) ? on : null
}

const NO_LINE: ReadonlySet<number> = new Set()

/** What in the lines seems a secret, by the first line that holds one. `pointing`: the lines that set no plain value, whatever a name is set to on them. */
function firstInText(lines: readonly string[], valueUnderName: boolean, pointing: ReadonlySet<number>): OnLine | null {
  let named: { at: number; looks: string } | null = null
  // The text of a pair on a line under its name: said when that line is reached, so that a mark on it is said first.
  let pair: { at: number; looks: string } | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const mark = MARKS.find((known) => known.mark.test(line))?.looks
    const on = mark === undefined ? namedOn(line, secretBy, valueUnderName ? (end) => textOfPair(lines, i, end) : undefined) : null
    if (on?.pairAt !== undefined) pair ??= { at: on.pairAt, looks: on.looks }
    const setsPlain = !pointing.has(i)
    const looks =
      mark ??
      (on?.plain && setsPlain ? setPlain(on.looks) : undefined) ??
      (pair?.at === i && setsPlain ? underName(pair.looks) : undefined) ??
      (valueUnderName && named !== null && i - named.at <= VALUE_WITHIN && setsPlain && setsPlainValue(line) ? underName(named.looks) : undefined) ??
      (handsPassword(line) ? 'a password handed to a command' : undefined)
    if (looks !== undefined) return { line: i + 1, looks }
    if (pair !== null && pair.at <= i) pair = null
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
 * `written`: the bytes that the text was made of, from a caller that made them plain lines: where they hold what turns lines (`turnsLines`), no line of a Terraform
 * file points elsewhere, for Terraform reads the bytes.
 */
export function seemsSecret(name: string, text: string, valueUnderName = true, most = HANDED_MOST, written?: Uint8Array): Seems | null {
  const read = text.slice(0, most)
  const lines = read.split('\n')
  const called = spellings(name)
  const state = stateLine(read, lines)
  const byForm = state < 0 ? null : { line: state + 1, looks: STATE }
  const byName = (): Found | null => {
    const known = NAMES.find((one) => called.some((spelling) => one.name.test(spelling)))
    return known ? { line: null, looks: known.looks } : null
  }
  const terraform = isTerraform(called)
  const inText = firstInText(lines, valueUnderName, terraform && !(written !== undefined && turnsLines(written)) ? linesThatPoint(lines) : NO_LINE)
  const inBlocks = valueUnderName && terraform ? firstInBlocks(read) : null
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
