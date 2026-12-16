import { describe, expect, it } from 'vitest'
import { cutAtBound, HANDED_MOST, plainLines } from './bounds'
import { fixture } from './fixtures/read'
import { held } from './held'
import type { Held } from './held'
import { seemsSecret } from './secrets'
import type { Seems } from './secrets'
import { HARMLESS, WITH_A_SECRET } from './testing/madeFiles'
import type { MadeFile } from './testing/madeFiles'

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
  it.each(['ci.yml', 'orders.yml', 'notes.txt', '../draft/fixtures/deploy.yml'])('answers yes for %s, a plain text with its text and no cut', (name) => {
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

describe('a name alone', () => {
  it('is answered by the table of names, and nothing is said of the text', () => {
    expect(held('id_rsa')).toEqual({ seems: byName('a private key'), can: null, handed: null })
    expect(held('prod.tfstate')).toEqual({ seems: byName(STATE, false), can: null, handed: null })
    expect(held('notes.yml')).toEqual({ seems: null, can: null, handed: null })
  })
})
