import { describe, expect, it } from 'vitest'
import { CHECKED_MOST, cutAtBound, HANDED_MOST, plainLines } from './bounds'
import { fixture } from './fixtures/read'
import { held } from './held'
import type { Held } from './held'
import { keyFurtherOn, seemsSecret, stateFurtherOn } from './secrets'
import type { Seems } from './secrets'
import { HONEST_LONG_LINE, KEYS_READ_WHOLE, LONG_LINES, longLine } from './testing/longLines'
import { HARMLESS, WITH_A_SECRET } from './testing/madeFiles'
import type { MadeFile } from './testing/madeFiles'
import { lineOf, madeTrace, says, WRITINGS } from './testing/madeTraces'

// Every value below is made up for these rows and is nobody's. The first line of a key is put together from
// halves, so that no line of this file holds a whole one.
const KEY_LINE = `${'-----BEGIN RSA PRIVATE'} ${'KEY-----'}`
const PGP_LINE = `${'-----BEGIN PGP PRIVATE'} ${'KEY BLOCK-----'}`
const PUTTY_LINE = `${'PuTTY-User-Key'}${'-File-2'}: ssh-rsa`
const PASSWORD_LINE = '  POSTGRES_PASSWORD: made-up-not-real'
const A_PASSWORD = 'a password set to a plain value'
const STATE = 'a Terraform state, which holds every secret of what it built'
const NOTHING = '{}'
const NO_WIDTH = String.fromCodePoint(0x200b)

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
const lines = (...all: string[]): string => `${all.join('\n')}\n`

/** The function asked as a caller asks it that has read a file: the name, the first bytes and the size. */
const ask = (name: string, file: Uint8Array | string): Held => {
  const bytes = typeof file === 'string' ? bytesOf(file) : file
  return held(name, { head: bytes.subarray(0, HANDED_MOST + 1), size: bytes.length })
}

const onLine = (line: number, looks: string, mayBeSent = true): Seems => ({ line, looks, mayBeSent })
const byName = (looks: string, mayBeSent = true): Seems => ({ line: null, looks, mayBeSent })

/** A plain text that may go, whole and uncut. */
const goes = (text: string): Held => ({ seems: null, can: 'offer', handed: { text, cut: null } })

/** The three lengths that `longLine` makes a text in. */
const LENGTHS = ['cut', 'under', 'ended'] as const

/** Thirteen harmless lines, then the one that sets a password: it stands on line 14. */
const PASSWORD_ON_14 = [...Array.from({ length: 13 }, (_, i) => `step_${i + 1}: made up`), PASSWORD_LINE]

describe('whether a file may be handed to an agent, by its name and its first bytes', () => {
  it('answers no for the first line of a private key on line 1, with no way on', () => {
    expect(ask('deploy', lines(KEY_LINE, 'TUFERS1VUA==')).seems).toEqual(onLine(1, 'a private key', false))
  })

  it('answers no for a password set to a plain value, with its line and a way on', () => {
    const text = lines(...PASSWORD_ON_14)
    expect(ask('notes.yml', text)).toEqual({ seems: onLine(14, A_PASSWORD), can: 'offer', handed: { text, cut: null } })
  })

  it('answers the same line and kind for Windows line ends', () => {
    expect(ask('notes.yml', `${PASSWORD_ON_14.join('\r\n')}\r\n`).seems).toEqual(onLine(14, A_PASSWORD))
  })

  it.each([
    ['server.key', 'a key file'],
    ['id_rsa', 'a private key'],
  ])('answers no for %s by its name, with a way on', (name, looks) => {
    expect(ask(name, 'x: 1\n').seems).toEqual(byName(looks))
  })

  it.each(['prod.tfstate', 'PROD.TFSTATE', 'prod.tfstate ', 'prod.tfstate.', 'prod (1).tfstate', 'Copy of prod.tfstate', `prod.tfstate${NO_WIDTH}`])(
    'answers no for a Terraform state by its name, with no way on: %j',
    (name) => {
      expect(ask(name, NOTHING).seems).toEqual(byName(STATE, false))
    },
  )

  it('answers no for a Terraform state by its form, at the line of its version word, with no way on', () => {
    expect(ask('layout.json', lines('{', '  "version": 4,', '  "terraform_version": "1.9.0"', '}')).seems).toEqual(onLine(3, STATE, false))
    expect(ask('plan.yml', fixture('prod.tfstate')).seems).toEqual(onLine(14, 'a secret set to a plain value', false))
  })

  it.each([
    ['a command', `      - run: jq '."terraform_version"' made-up.json`],
    ['a mapping on one line', '        with: { "terraform_version": "1.9.0" }'],
  ])('answers yes for a workflow that names the version word of Terraform inside a line of a step: %s', (_where, step) => {
    const text = lines('# Made up.', 'jobs:', '  plan:', '    steps:', step)
    expect(ask('plan.yml', text)).toEqual(goes(text))
  })
})

describe('a text under the name or the first letters of another kind of file', () => {
  it.each([
    ['the ending of a picture', 'sketch.png', lines('# Made up.', PASSWORD_LINE), 2, 'none'],
    ['the ending of a model', 'part.obj', lines('# Made up.', PASSWORD_LINE), 2, 'none'],
    ['a tag in front', 'page.txt', lines('<!-- Made up. -->', PASSWORD_LINE), 2, 'notText'],
    ['the two words of a model in JSON', 'scene.json', lines('{', '  "asset": { "version": "2.0" },', '  "made_up_password": "made-up-not-real"', '}'), 3, 'none'],
  ] as const)('is judged by its text and is not handed: %s', (_form, name, text, line, can) => {
    expect(ask(name, text)).toEqual({ seems: onLine(line, A_PASSWORD), can, handed: null })
  })
})

/** What the rule itself answers for the text that the answer gives back. */
const agrees = ({ name, text }: MadeFile): void => {
  const answer = ask(name, text)
  expect(answer.can).toBe('offer')
  expect(answer.seems).toEqual(seemsSecret(name, answer.handed!.text))
}

const FORMS: readonly MadeFile[] = [
  { name: 'key.txt', text: lines('', KEY_LINE) },
  { name: 'key.txt', text: lines('# Made up.', KEY_LINE) },
  { name: 'key.txt', text: lines('password: made-up-not-real', KEY_LINE) },
  { name: 'account.json', text: lines('{', `  "private_key": "${KEY_LINE}\\nTUFERS1VUA=="`, '}') },
  { name: 'account.yml', text: lines('private_key: |', `  ${KEY_LINE}`) },
  { name: 'check.yml', text: lines('steps:', `  - run: grep -c '${KEY_LINE}' made-up.txt`) },
  { name: 'key.asc', text: lines(PGP_LINE, '', 'TUFERS1VUA==') },
  { name: 'key.ppk', text: lines(PUTTY_LINE, 'Comment: made up') },
  { name: 'layout.json', text: '{"version":4,"terraform_version":"1.9.0","outputs":{"db_password":{"value":"made-up-not-real"}}}' },
  { name: 'layout.json', text: '{"version":4,"terraform_version":"1.9.0","outputs":{}}' },
  ...['terraform.tfstate.1700000000.backup', 'prod.tfstate (1)', 'prod.tfstate copy', 'prod.tfstate-backup', 'prod.tfstate_old', 'prod.tfstate.json'].map((name) => ({ name, text: NOTHING })),
]

describe('the answer and the rule for a secret', () => {
  it('answers what the rule answers for each form of the table', () => {
    FORMS.forEach(agrees)
  })

  it('answers what the rule answers for each made-up file, as people write them', () => {
    HARMLESS.concat(WITH_A_SECRET).forEach(agrees)
  })
})

describe('the fixtures and the workflows of this repository', () => {
  it.each(['ci.yml', 'orders.yml', 'notes.txt', '../draft/fixtures/deploy.yml', '../draft/fixtures/shop-stack.yml', '../draft/fixtures/shop-stack.json', '../draft/fixtures/parcel-depot.tf'])('answers yes for %s, a plain text with its text and no cut', (name) => {
    expect(ask(name, fixture(name))).toEqual(goes(plainLines(new TextDecoder().decode(fixture(name)))))
  })

  it('answers no for the workflow with a test database, and for the Terraform state with no way on', () => {
    expect(ask('ci-db.yml', fixture('ci-db.yml')).seems).toEqual(onLine(13, A_PASSWORD))
    expect(ask('prod.tfstate', fixture('prod.tfstate')).seems).toEqual(onLine(14, 'a secret set to a plain value', false))
  })

  it('answers yes for a model by its name, and hands no text of it', () => {
    expect(ask('model.obj', fixture('model.obj'))).toEqual({ seems: null, can: 'none', handed: null })
  })

  const workflow = (name: string): Held => ask(name, fixture(`../../../.github/workflows/${name}`))

  it('answers for each of the three workflows of this repository', () => {
    expect(workflow('release.yml').seems).toEqual(onLine(7, 'a token set to a plain value'))
    expect(workflow('check.yml').seems).toBeNull()
    expect(workflow('browser-smoke.yml').seems).toBeNull()
    expect(['release.yml', 'check.yml', 'browser-smoke.yml'].map((name) => workflow(name).can)).toEqual(['offer', 'offer', 'offer'])
  })
})

describe('a file that is no text', () => {
  // "%PDF-1.7", a line feed, and the four high bytes that a PDF carries on its second line.
  const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]
  // The eight bytes that begin a PNG, and the length of its first chunk.
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]

  it('is judged by its name alone: a PDF is no plain text, of a picture nothing is said', () => {
    expect(ask('report.pdf', new Uint8Array(PDF))).toEqual({ seems: null, can: 'notText', handed: null })
    expect(ask('credentials.pdf', new Uint8Array(PDF))).toEqual({ seems: byName('a file of credentials'), can: 'notText', handed: null })
    expect(ask('photo.png', new Uint8Array(PNG))).toEqual({ seems: null, can: 'none', handed: null })
    expect(ask('server.key', new Uint8Array(PNG))).toEqual({ seems: byName('a key file'), can: 'none', handed: null })
  })

  it('judges a PDF by its name alone, whatever its later bytes spell', () => {
    expect(ask('report.pdf', new Uint8Array([...PDF, ...bytesOf(lines(PASSWORD_LINE))]))).toEqual({ seems: null, can: 'notText', handed: null })
  })

  it('answers for an empty file by its name', () => {
    expect(ask('notes.txt', new Uint8Array(0))).toEqual({ seems: null, can: 'empty', handed: null })
    expect(ask('prod.tfstate', new Uint8Array(0))).toEqual({ seems: byName(STATE, false), can: 'empty', handed: null })
  })
})

describe('a text longer than what an agent is handed', () => {
  it('is cut at the last end of a line within the bound, and says the line', () => {
    const bytes = bytesOf('step: one\n'.repeat(10_000))
    expect(ask('long.yml', bytes)).toEqual({ seems: null, can: 'offer', handed: { text: 'step: one\n'.repeat(6_000), cut: { read: 60_000, of: 100_000, line: 6_000 } } })
  })

  it('is cut at the bound on the edge of a character where it is one long line', () => {
    const twoBytes = String.fromCodePoint(0xe9)
    const bytes = bytesOf(`${'a'.repeat(HANDED_MOST - 1)}${twoBytes}${'a'.repeat(39_999)}`)
    const answer = ask('long.txt', bytes)
    expect(answer.handed).toEqual({ text: 'a'.repeat(HANDED_MOST - 1), cut: { read: HANDED_MOST - 1, of: 100_000, line: null } })
    expect(answer.handed).toEqual(cutAtBound(bytes.subarray(0, HANDED_MOST + 1), bytes.length))
  })
})

describe('a text whose last line within the bound does not end there', () => {
  const found = ({ line, looks, mayBeSent }: (typeof LONG_LINES)[number]): Seems => onLine(line, looks, mayBeSent)

  /** The rule asked of the text of every byte that is read: up to the bound, on the edge of a character. */
  const ruleOfAllRead = (name: string, bytes: Uint8Array): Seems | null => {
    let end = Math.min(bytes.length, HANDED_MOST)
    while (end > 0 && end < bytes.length && (bytes[end] & 0xc0) === 0x80) end -= 1
    return seemsSecret(name, plainLines(new TextDecoder().decode(bytes.subarray(0, end))))
  }

  it.each(LONG_LINES)('is judged up to the bound, that line included, and is handed up to the last whole line: $name', (form) => {
    const bytes = bytesOf(longLine(form, 'cut'))
    const answer = ask(form.name, bytes)
    expect(answer.seems).toEqual(found(form))
    expect(answer.never).toEqual(form.mayBeSent ? undefined : found(form))
    const { text, cut } = cutAtBound(bytes.subarray(0, HANDED_MOST + 1), bytes.length)
    expect(cut).toEqual({ read: text.length, of: 70_000, line: form.line - 1 })
    expect(answer.can).toBe('offer')
    expect(answer.handed).toEqual({ text, cut })
  })

  it.each(LONG_LINES)('is judged as it was where it is under the bound, and where that line ends within the bound: $name', (form) => {
    for (const length of ['under', 'ended'] as const) expect(ask(form.name, longLine(form, length)).seems).toEqual(found(form))
  })

  it('answers what the rule answers for the text of every byte that is read, for each of these texts in each length', () => {
    const texts = [...[...LONG_LINES, HONEST_LONG_LINE].flatMap((form) => LENGTHS.map((length) => ({ name: form.name, text: longLine(form, length) }))), ...KEYS_READ_WHOLE]
    expect(texts.length).toBe(28)
    for (const { name, text } of texts) expect(ask(name, text).seems, name).toEqual(ruleOfAllRead(name, bytesOf(text)))
  })

  it('a long line with no find is taken, and the text is handed up to the line above it', () => {
    expect(ask(HONEST_LONG_LINE.name, longLine(HONEST_LONG_LINE, 'cut'))).toEqual({ seems: null, can: 'offer', handed: { text: '/*! made-up bundle */\n', cut: { read: 22, of: 70_000, line: 1 } } })
  })

  it('is judged the same under the ending of a picture, where no text is handed', () => {
    const [bundle] = LONG_LINES
    expect(ask('sketch.png', longLine(bundle, 'cut'))).toEqual({ seems: found(bundle), never: found(bundle), can: 'none', handed: null })
  })

  it('a zero byte on that line leaves the lines above it judged, under the ending of a picture', () => {
    const text = `${KEY_LINE}\n${'a'.repeat(10)}${String.fromCodePoint(0)}${'a'.repeat(70_000)}`
    expect(ask('sketch.png', text).seems).toEqual(onLine(1, 'a private key', false))
  })

  it('a mark of byte order at the start of that line and a letter of two bytes across the bound change nothing of the answer', () => {
    const bytes = bytesOf(`note\n${String.fromCodePoint(0xfeff)}var password="made-up";${String.fromCodePoint(0xe9).repeat(40_000)}`)
    expect(bytes[HANDED_MOST] & 0xc0).toBe(0x80)
    expect(ask('notes.txt', bytes).seems).toEqual(onLine(2, A_PASSWORD))
    expect(ask('notes.txt', bytes).seems).toEqual(ruleOfAllRead('notes.txt', bytes))
  })
})

describe('a name alone', () => {
  it('is answered by the table of names, and nothing is said of the text', () => {
    expect(held('id_rsa')).toEqual({ seems: byName('a private key'), can: null, handed: null })
    expect(held('prod.tfstate')).toEqual({ seems: byName(STATE, false), can: null, handed: null })
    expect(held('notes.yml')).toEqual({ seems: null, can: null, handed: null })
  })
})

describe('a line of the text with no way on', () => {
  it('says beside it what takes the way on away: the private key or the Terraform state, with its line', () => {
    const state = lines('{', '  "password": "made-up",', '  "terraform_version": "1.9.0"', '}')
    expect(ask('layout.json', state)).toMatchObject({ seems: onLine(2, A_PASSWORD, false), never: onLine(3, STATE, false) })
    expect(ask('deploy', lines(PASSWORD_LINE, KEY_LINE)).never).toEqual(onLine(2, 'a private key', false))
  })

  it('is left out where a way on exists, where the name alone says it and where nothing is found', () => {
    for (const answer of [ask('notes.yml', lines(PASSWORD_LINE)), ask('prod.tfstate', NOTHING), held('prod.tfstate'), ask('notes.md', 'four')]) expect('never' in answer).toBe(false)
  })
})

describe('a caller that has the whole file in hand', () => {
  /** The function asked as a caller asks it that holds every byte of a file. */
  const askWhole = (name: string, whole: Buffer): Held => held(name, { head: whole.subarray(0, HANDED_MOST + 1), size: whole.length, whole })

  /** Both searches of the whole file behind the lines that are handed and then the rule for all of its text, each asked by itself in that order. */
  const eachAsked = (name: string, whole: Buffer): Seems | null => {
    const { text, cut } = cutAtBound(whole.subarray(0, HANDED_MOST + 1), whole.length)
    return keyFurtherOn(whole, cut) ?? stateFurtherOn(whole, plainLines(text), cut) ?? seemsSecret(name, plainLines(whole.toString()), true, whole.length)
  }

  const STEPS = '      - run: make\n'.repeat(4_000)
  const BUILT = Array.from({ length: 2_000 }, (_, n) => `    {"mode": "managed", "name": "made-up-${n}", "type": "aws_instance"}`).join(',\n')
  /** The first line of a key on line 4,002, far behind the bound. */
  const KEY_FAR_BEHIND: MadeFile = { name: 'late.yml', text: `${STEPS}key: |\n  ${KEY_LINE}\n  TUFERS1VUA==\n` }
  /** One long line: the bound splits the first line of a key. */
  const KEY_ACROSS_THE_BOUND: MadeFile = { name: 'one-line.yml', text: `key: "${'x'.repeat(59_980)}${KEY_LINE}\\nTUFERS1VUA=="` }
  /** A Terraform state with sorted keys: the word of its version stands on line 2,006, behind the bound. */
  const STATE_WORD_BEHIND: MadeFile = { name: 'layout.json', text: lines('{', '  "lineage": "made-up",', '  "resources": [', BUILT, '  ],', '  "serial": 1,', '  "terraform_version": "1.9.0",', '  "version": 4', '}') }
  const BEHIND = [KEY_FAR_BEHIND, KEY_ACROSS_THE_BOUND, STATE_WORD_BEHIND]

  it('with the whole file in hand what stands behind the lines that are handed is searched for a private key and a Terraform state, and then all of its text is asked of the rule', () => {
    const inLengths = [...LONG_LINES, HONEST_LONG_LINE].flatMap((form) => LENGTHS.map((length) => ({ name: form.name, text: longLine(form, length) })))
    for (const { name, text } of [...HARMLESS, ...WITH_A_SECRET, ...inLengths, ...KEYS_READ_WHOLE, ...BEHIND]) {
      const whole = Buffer.from(text)
      const { can, handed } = ask(name, whole)
      const answer = askWhole(name, whole)
      expect([name, answer.seems, answer.can, answer.handed]).toEqual([name, eachAsked(name, whole), can, handed])
    }
    expect(BEHIND.map(({ name, text }) => askWhole(name, Buffer.from(text)).seems)).toEqual([onLine(4_002, 'a private key', false), onLine(1, 'a private key', false), onLine(2_006, STATE, false)])
  })

  it('a text longer than the bound is searched in the whole file, and a file that cannot be handed as text is not searched', () => {
    /** Every byte of a text, and how often it was asked where a text stands in it. */
    const counting = (text: string): { whole: Buffer; asked: () => number } => {
      const bytes = Buffer.from(text)
      let asked = 0
      const where = (words: string, from?: number): number => {
        asked += 1
        return bytes.indexOf(words, from)
      }
      return { whole: Object.assign(bytes.subarray(0), { indexOf: where }), asked: () => asked }
    }
    const text = longLine(HONEST_LONG_LINE, 'cut')
    const handedAsText = counting(text)
    expect(askWhole(HONEST_LONG_LINE.name, handedAsText.whole).can).toBe('offer')
    expect(handedAsText.asked()).toBeGreaterThan(0)
    const underTheNameOfAPicture = counting(text)
    expect(askWhole('sketch.png', underTheNameOfAPicture.whole).can).toBe('none')
    expect(underTheNameOfAPicture.asked()).toBe(0)
  })

  it('all of the file is judged, as a caller that read it up to a bound of its own is answered: a secret behind the lines that are handed is a find with its line, and the same lines are handed', () => {
    // Made up for this row: nobody's value, and of no provider's form.
    const MADE = 'Made7Up-depot-0042'
    const late: MadeFile[] = [
      { name: 'late-pass.yml', text: `${STEPS}env:\n  DEPOT_PASSWORD: ${MADE}\n` },
      { name: 'late.tf', text: `${'# a line of a made-up file\n'.repeat(4_000)}variable "depot_pass" {\n  type = string\n  default = "${MADE}"\n}\n` },
    ]
    const found = [onLine(4_002, 'a password set to a plain value'), onLine(4_003, 'a password set to a plain value under its name')]
    late.forEach(({ name, text }, at) => {
      const whole = Buffer.from(text)
      const answer = askWhole(name, whole)
      expect([name, answer.seems, answer.never]).toEqual([name, found[at], undefined])
      expect(answer.seems).toEqual(held(name, { head: whole, size: whole.length, most: whole.length }).seems)
      expect(answer.handed).toEqual(ask(name, whole).handed)
      expect(answer.handed?.text).not.toContain(MADE)
    })
  })

  it('a private key or a Terraform state that is found behind the lines is what takes the way on away', () => {
    expect(askWhole(KEY_FAR_BEHIND.name, Buffer.from(KEY_FAR_BEHIND.text)).never).toEqual(onLine(4_002, 'a private key', false))
    expect(askWhole(STATE_WORD_BEHIND.name, Buffer.from(STATE_WORD_BEHIND.text)).never).toEqual(onLine(2_006, STATE, false))
  })
})

describe('a caller that read a file up to a bound of its own says that bound', () => {
  /** The function asked as a caller asks it that read a file up to `most` bytes and one more. */
  const askUpTo = (name: string, file: Uint8Array | string, most = CHECKED_MOST): Held => {
    const bytes = typeof file === 'string' ? bytesOf(file) : file
    return held(name, { head: bytes.subarray(0, most + 1), size: bytes.length, most })
  }
  /** 4,000 lines of a workflow with no find: 72,000 bytes, so the line after them stands behind what is handed. */
  const ABOVE = 'run: echo made up\n'.repeat(4_000)
  const PASSWORD_BEHIND = `${ABOVE}${PASSWORD_LINE}\n`

  it('a password and a private key on line 4,001 are answered with their line, and the text is handed as with no bound of a caller', () => {
    expect(ask('notes.yml', PASSWORD_BEHIND).seems).toBeNull()
    const answer = askUpTo('notes.yml', PASSWORD_BEHIND)
    expect(answer.seems).toEqual(onLine(4_001, A_PASSWORD))
    expect([answer.can, answer.handed]).toEqual(['offer', ask('notes.yml', PASSWORD_BEHIND).handed])
    const key = onLine(4_001, 'a private key', false)
    expect(askUpTo('notes.md', `${ABOVE}${KEY_LINE}\n`)).toMatchObject({ seems: key, never: key })
  })

  it('a Terraform state whose word of its version stands on line 4,002 is answered with that line', () => {
    const state = `{\n${'"a": "made up",\n'.repeat(4_000)}"terraform_version": "1.9.0"\n}`
    const found = onLine(4_002, STATE, false)
    expect(askUpTo('layout.json', state)).toMatchObject({ seems: found, never: found })
  })

  it('one long line is judged up to the bound of the caller', () => {
    const text = `${'a=1;'.repeat(20_000)}var password="made-up";`
    expect(ask('soft.min.js', text).seems).toBeNull()
    expect(askUpTo('soft.min.js', text).seems).toEqual(onLine(1, A_PASSWORD))
  })

  it('nothing behind the bound of the caller is judged', () => {
    expect(askUpTo('notes.yml', PASSWORD_BEHIND, ABOVE.length).seems).toBeNull()
    expect(askUpTo('notes.yml', PASSWORD_BEHIND, ABOVE.length + 30).seems).toEqual(onLine(4_001, A_PASSWORD))
  })

  it.each([
    ['a zero byte', [0]],
    ['two bytes that are no UTF-8', [0xff, 0xfe]],
  ])('a file that is no plain text is judged as far as it is text: %s further on leaves what stands before it judged', (_, bad) => {
    const bytes = Uint8Array.from([...bytesOf(PASSWORD_BEHIND), ...bytesOf('made up '), ...bad, ...bytesOf(` more\n${KEY_LINE}\n`)])
    expect(askUpTo('sketch.png', bytes)).toEqual({ seems: onLine(4_001, A_PASSWORD), can: 'none', handed: null })
    expect(askUpTo('sketch.png', Uint8Array.from([...bytesOf(ABOVE), ...bad, ...bytesOf(`\n${PASSWORD_LINE}\n`)])).seems).toBeNull()
  })

  it('a letter of two bytes that the bound of the caller splits leaves what stands before it judged, under the ending of a picture', () => {
    const bytes = bytesOf(`${PASSWORD_BEHIND}${String.fromCodePoint(0xe9).repeat(10)}`)
    expect(askUpTo('sketch.png', bytes, PASSWORD_BEHIND.length + 3).seems).toEqual(onLine(4_001, A_PASSWORD))
  })

  it.each([
    ['under the ending of a picture', 'sketch.png', '', 'none'],
    ['in a page that begins with the sign of a tag', 'page.html', '<!doctype html>\n', 'notText'],
  ])('the mark of no UTF-8 written as a letter on the line that the bound of what is handed cuts leaves that line judged, %s', (_, name, begins, can) => {
    const above = `${begins}${'run: echo made up\n'.repeat(3_320)}`
    const line = above.split('\n').length
    /** A file whose line `line` begins before the bound of what is handed, holds the written mark and `secret` behind it, and ends past the bound. */
    const withMark = (secret: string): string => `${above}made${String.fromCodePoint(0xfffd)}up ${secret} ${'x'.repeat(400)}\n${'run: echo made up\n'.repeat(2_300)}`
    const zeroFurtherOn = (secret: string): Uint8Array => Uint8Array.from([...bytesOf(withMark(secret)), 0, ...bytesOf(' more\n')])
    const key = onLine(line, 'a private key', false)
    expect(askUpTo(name, zeroFurtherOn(KEY_LINE))).toEqual({ seems: key, never: key, can, handed: null })
    expect(askUpTo(name, zeroFurtherOn(PASSWORD_LINE)).seems).toEqual(onLine(line, A_PASSWORD))
    const split = bytesOf(`${withMark(KEY_LINE)}${String.fromCodePoint(0xe9).repeat(10)}`)
    expect(askUpTo(name, split, bytesOf(withMark(KEY_LINE)).length + 1).seems).toEqual(key)
  })
})

describe('a trace of OpenTelemetry whose attribute is named as a password is and holds a plain text', () => {
  const VALUE = ['Made7Up', 'sorter', '0042'].join('-')
  const ATTRIBUTE = says(`${'db.pass'}${'word'}`, VALUE)
  /** 200 honest batches, one a line: 80,000 bytes and more, so what follows them stands behind what an agent is handed. */
  const ABOVE = `${madeTrace([says('parcel.lane', 'north')], 'one line')}\n`.repeat(200)
  const stopped = (text: string): Seems => onLine(lineOf(text, VALUE), `${A_PASSWORD} under its name`)
  /** The function asked as the command asks it, which holds every byte of the file, and as the chat asks it, which read up to its bound and one byte more. */
  const asCommand = (text: string): Held => {
    const whole = Buffer.from(text)
    return held('depot-trace.json', { head: whole.subarray(0, HANDED_MOST + 1), size: whole.length, whole })
  }
  const asChat = (text: string): Held => {
    const bytes = bytesOf(text)
    return held('depot-trace.json', { head: bytes.subarray(0, CHECKED_MOST + 1), size: bytes.length, most: CHECKED_MOST })
  }

  it.each(WRITINGS)('answers no at the line of the text, with the way on, to the command and to the chat: %s', (writing) => {
    const text = madeTrace([ATTRIBUTE], writing)
    expect(asCommand(text).seems).toEqual(stopped(text))
    expect(asChat(text).seems).toEqual(stopped(text))
    expect(JSON.stringify([asCommand(text).seems, asChat(text).seems])).not.toContain(VALUE)
  })

  it.each(['one line', 'blanks after the marks', 'a batch a line'] as const)('answers no at the line of the text where a name before it on the line is set to a hidden part, to the command and to the chat: %s', (writing) => {
    const text = madeTrace([says('url.full', `http://127.0.0.1:15901/cb?access_${'to'}${'ken'}=<hidden>`), ATTRIBUTE], writing)
    const behind = `${ABOVE}${text}`
    for (const asked of [text, behind]) {
      expect(asCommand(asked).seems).toEqual(stopped(asked))
      expect(asChat(asked).seems).toEqual(stopped(asked))
    }
    expect(JSON.stringify([asCommand(text).seems, asChat(text).seems])).not.toContain(VALUE)
  })

  it.each(WRITINGS)('answers no where the trace stands behind what an agent is handed, to the command and to the chat: %s', (writing) => {
    const text = `${ABOVE}${madeTrace([ATTRIBUTE], writing)}`
    expect(ABOVE.length).toBeGreaterThan(HANDED_MOST)
    expect(asCommand(text).seems).toEqual(stopped(text))
    expect(asChat(text).seems).toEqual(stopped(text))
  })

  it.each(WRITINGS)('answers yes for the same trace with an honest attribute, and hands its text: %s', (writing) => {
    const text = madeTrace([says('parcel.belt', VALUE)], writing)
    expect(asCommand(text)).toEqual(goes(plainLines(text)))
    expect(asChat(text)).toEqual(goes(plainLines(text)))
  })

  it.each(WRITINGS)('answers yes where the text under that name was hidden as the word REDACTED or as stars before the trace was written, and hands its text: %s', (writing) => {
    for (const hidden of ['REDACTED', '*'.repeat(4)]) {
      const text = madeTrace([says(ATTRIBUTE.key, hidden), says('parcel.belt', 'belt-4')], writing)
      expect(asCommand(text)).toEqual(goes(plainLines(text)))
      expect(asChat(text)).toEqual(goes(plainLines(text)))
    }
  })
})
