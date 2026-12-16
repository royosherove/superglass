/**
 * For tests alone: MADE-UP texts in which something stands on a line that is longer than a file's text is read,
 * each in three lengths, and texts of a private key in forms that are read whole. Every value is invented for
 * these tests and is nobody's; the first line of a key and the shape of an access key are put together from
 * halves, so that no line of this file holds a whole one.
 */
export interface LongLine {
  name: string
  /** The text up to the place from which its last line is made long. */
  begins: string
  /** What that line is made long with. */
  unit: string
  /** What is found on that line: its number, what it looks like and whether a way on exists. */
  line: number
  looks: string
  mayBeSent: boolean
}

const KEY_WORDS = `${'PRIVATE'} ${'KEY'}`
const KEY_BODY = 'TUFERS1VUA=='
const keyLines = (kind: string): string[] => [`-----BEGIN ${kind}${KEY_WORDS}-----`, KEY_BODY, `-----END ${kind}${KEY_WORDS}-----`]
/** The lines of a key as a program writes them inside a string: joined by a backslash and the letter n. */
const inString = (kind: string): string => keyLines(kind).join('\\n')

const BANNER = '/*! made-up bundle */'
const A_KEY = { looks: 'a private key', mayBeSent: false }

/** Six files whose last line holds a find near its beginning: a bundle, a dump, records one a line, a plan as JSON. */
export const LONG_LINES: readonly LongLine[] = [
  { name: 'bundle.min.js', begins: `${BANNER}\nvar k="${inString('RSA ')}";`, unit: 'a=1;', line: 2, ...A_KEY },
  { name: 'dump.sql', begins: `-- made-up dump\n-- two\nCREATE TABLE k (id int, pem text);\nINSERT INTO k VALUES (1,'${inString('RSA ')}')`, unit: ",(2,'x')", line: 4, ...A_KEY },
  { name: 'records.jsonl', begins: `{"id":1}\n{"id":2,"private_key":"${inString('')}","pad":"`, unit: 'x', line: 2, ...A_KEY },
  { name: 'plan.json', begins: '{\n"version":4,"terraform_version":"1.5.0","outputs":{"p":{"value":"made-up"}},"pad":"', unit: 'x', line: 2, looks: 'a Terraform state, which holds every secret of what it built', mayBeSent: false },
  { name: 'soft.min.js', begins: `${BANNER}\nvar password="made-up";`, unit: 'a=1;', line: 2, looks: 'a password set to a plain value', mayBeSent: true },
  { name: 'id.min.js', begins: `${BANNER}\nvar id="${'AKIA'}${'MADEUPMADEUPMADE'}";`, unit: 'a=1;', line: 2, looks: 'an access key', mayBeSent: true },
]

/** A bundle whose long line holds no find. */
export const HONEST_LONG_LINE: Pick<LongLine, 'name' | 'begins' | 'unit'> = { name: 'honest.min.js', begins: `${BANNER}\nvar a=1;`, unit: 'a=1;' }

/** A text of plain letters made `to` letters long: the unit again and again, then single letters. */
function made({ begins, unit }: Pick<LongLine, 'begins' | 'unit'>, to: number): string {
  const whole = `${begins}${unit.repeat(Math.floor((to - begins.length) / unit.length))}`
  return `${whole}${'x'.repeat(to - whole.length)}`
}

/**
 * The text of a form in one of three lengths. `cut`: 70,000 bytes, its last line does not end within the 60,000
 * bytes that are read. `under`: 50,000 bytes, read whole. `ended`: that line ends in a line feed at byte 59,000,
 * and a line of 12,000 bytes with no find follows it.
 */
export function longLine(form: Pick<LongLine, 'begins' | 'unit'>, length: 'cut' | 'under' | 'ended'): string {
  if (length === 'cut') return made(form, 70_000)
  if (length === 'under') return made(form, 50_000)
  return `${made(form, 58_999)}\n${'b=2;'.repeat(3_000)}`
}

const TWO_BYTES = String.fromCodePoint(0xe9)

/** Seven texts with a private key in a form that is read whole, each with the line that the key is said on. */
export const KEYS_READ_WHOLE: readonly { name: string; text: string; line: number }[] = [
  { name: 'returns-alone.txt', text: ['notes', ...keyLines('OPENSSH '), ''].join('\r'), line: 2 },
  { name: 'form-feed.txt', text: `notes\n\f${keyLines('RSA ').join('\n')}\n`, line: 2 },
  { name: 'separators.txt', text: ['notes', ...keyLines('RSA '), ''].join(String.fromCodePoint(0x2028)), line: 1 },
  { name: 'letter-across.txt', text: `${[...keyLines('RSA '), ''].join('\n')}${TWO_BYTES.repeat(30_500)}`, line: 1 },
  { name: 'one-line.txt', text: `${keyLines('RSA ').join(' ')} x${TWO_BYTES.repeat(35_000)}`, line: 1 },
  { name: 'putty.ppk.txt.md', text: ['made up', `${'PuTTY-User-Key'}${'-File-3'}: ssh-ed25519`, 'Encryption: none', KEY_BODY, ''].join('\r'), line: 2 },
  { name: 'last-line.txt', text: `${'x\n'.repeat(29_900)}${keyLines('RSA ').join('\n')}\n${'y'.repeat(20_000)}`, line: 29_901 },
]
