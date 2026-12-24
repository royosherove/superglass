import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CHECKED_MOST, HANDED_MOST } from '../../src/fromFile/bounds'
import { TELL_BYTES } from '../../src/drop/tell'
import { seemsSecret } from '../../src/fromFile/secrets'
import { timesAsked, unitsAsked } from '../../src/fromFile/testing/asked'
import { HONEST_LONG_LINE, KEYS_READ_WHOLE, LONG_LINES, longLine } from '../../src/fromFile/testing/longLines'
import { lineOf, madeTrace, says as attribute } from '../../src/fromFile/testing/madeTraces'
import type { LongLine } from '../../src/fromFile/testing/longLines'
import { fileJudged, fileSecret, saidBack, stopSays } from './fileSecret'

const KEY = '(its name: a private key), so nothing was sent.'
/** A file that is asked by one path: what is written is where it lies. */
const plain = (whole: string, platform: NodeJS.Platform = 'linux'): string | null => fileSecret(whole, whole, platform)

describe('whether the names of a file of a message read as those of a file of secrets', () => {
  it('asks the name as written first, then the name of the file that the path leads to', () => {
    expect(plain('/shop/id_rsa')).toBe(`"id_rsa" seems to hold a secret ${KEY}`)
    expect(fileSecret('/shop/notes.md', '/shop/prod.tfstate', 'linux')).toBe(
      '"notes.md" seems to hold a secret (the name of the file it leads to: a Terraform state, which holds every secret of what it built), so nothing was sent.',
    )
    expect(fileSecret('/shop/id_rsa', '/shop/prod.tfstate', 'linux')).toBe(`"id_rsa" seems to hold a secret ${KEY}`)
    expect(plain('/shop/notes.md')).toBeNull()
  })

  it('asks the name of the file and of no folder above it', () => {
    expect(plain('/credentials/.env/id_rsa.d/notes.md')).toBeNull()
  })

  it('where a backslash is a letter of a name, asks the name after the last slash and the name after either mark', () => {
    for (const platform of ['linux', 'darwin'] as const) {
      expect(plain('/shop/id_rsa\\notes.md', platform)).toBe(`"notes.md" seems to hold a secret ${KEY}`)
      expect(plain('/shop/notes\\id_rsa', platform)).toBe(`"id_rsa" seems to hold a secret ${KEY}`)
      expect(plain('/shop/notes\\of ops.md', platform)).toBeNull()
    }
  })

  it('on Windows, where a backslash parts a path, asks the name after either mark', () => {
    expect(plain('C:\\shop\\notes\\id_rsa', 'win32')).toBe(`"id_rsa" seems to hold a secret ${KEY}`)
    expect(plain('C:\\credentials\\id_rsa.d\\notes.md', 'win32')).toBeNull()
  })

  it('answers a name of 255 letters by its ending, and says sixty of its letters', () => {
    expect(plain(`/shop/${'n'.repeat(251)}.pem`)).toBe(`"${'n'.repeat(60)}…" seems to hold a secret (its name: a key file), so nothing was sent.`)
    expect(plain(`/shop/${'n'.repeat(255)}`)).toBeNull()
  })
})

// Every value below is made up for these rows and is nobody's. The first line of a key is put together from
// halves, so that no line of this file holds a whole one.
const KEY_LINE = `${'-----BEGIN RSA PRIVATE'} ${'KEY-----'}`
const PASSWORD_LINE = 'POSTGRES_PASSWORD: made-up-not-real'
const STATE = 'a Terraform state, which holds every secret of what it built'
const AGAIN = 'so nothing was sent. Send the message again to send it all the same.'

/** A file as it is handed to the judgement after its one read: its first bytes, its size and the bound that it was read up to. */
const read = (file: string | Uint8Array): { head: Uint8Array; size: number; most?: number } => {
  const bytes = typeof file === 'string' ? new TextEncoder().encode(file) : file
  return { head: bytes.subarray(0, CHECKED_MOST + 1), size: bytes.length, most: CHECKED_MOST }
}
const judged = (written: string, file: string | Uint8Array, real: string = written) => fileJudged(written, real, read(file), 'linux')
const says = (written: string, file: string | Uint8Array, real: string = written): string | null => {
  const { stop } = judged(written, file, real)
  return stop === null ? null : stopSays(written, stop)
}

describe('one file judged by its names and its text', () => {
  it('a private key on a line is never sent, and is said with its own line whatever stands above it', () => {
    const text = [PASSWORD_LINE, 'made up', KEY_LINE].join('\n')
    expect(judged('/shop/notes.md', text)).toEqual({ stop: { seems: { line: 3, looks: 'a private key', mayBeSent: false }, ofLink: false, again: false }, plainText: true })
    expect(says('/shop/notes.md', text)).toBe('"notes.md" seems to hold a secret (line 3: a private key), so nothing was sent.')
  })

  it('a Terraform state by its form is never sent, and is said with the line of its version word', () => {
    const state = ['{', '  "password": "made-up",', '  "terraform_version": "1.9.0"', '}'].join('\n')
    expect(judged('/shop/layout.json', state).stop?.again).toBe(false)
    expect(says('/shop/layout.json', state)).toBe(`"layout.json" seems to hold a secret (line 3: ${STATE}), so nothing was sent.`)
  })

  it('a name of a key file is never sent, whatever the text, by the name as written and by the name of the file that a link leads to', () => {
    expect(says('/shop/server.pem', PASSWORD_LINE)).toBe('"server.pem" seems to hold a secret (its name: a key file), so nothing was sent.')
    expect(says('/shop/notes.md', 'plain', '/shop/id_rsa')).toBe('"notes.md" seems to hold a secret (the name of the file it leads to: a private key), so nothing was sent.')
  })

  it('a password in the text stops the message once, and is said by its line before a name', () => {
    expect(judged('/shop/.env', `made up\n${PASSWORD_LINE}`).stop).toEqual({ seems: { line: 2, looks: 'a password set to a plain value', mayBeSent: true }, ofLink: false, again: true })
    expect(says('/shop/.env', `made up\n${PASSWORD_LINE}`)).toBe(`".env" seems to hold a secret (line 2: a password set to a plain value), ${AGAIN}`)
  })

  it('a trace of OpenTelemetry whose attribute is named as a password is and holds a plain text stops the message once, and is said by the line of the text, on one line and over lines', () => {
    const value = ['Made7Up', 'sorter', '0042'].join('-')
    for (const writing of ['one line', 'over lines'] as const) {
      const text = madeTrace([attribute(`${'db.pass'}${'word'}`, value)], writing)
      const line = lineOf(text, value)
      expect(judged('/srv/depot/trace.json', text)).toEqual({ stop: { seems: { line, looks: 'a password set to a plain value under its name', mayBeSent: true }, ofLink: false, again: true }, plainText: true })
      expect(says('/srv/depot/trace.json', text)).toBe(`"trace.json" seems to hold a secret (line ${line}: a password set to a plain value under its name), ${AGAIN}`)
    }
  })

  it('a pair of a trace behind a name of its line that is set to no plain value stops the message once, and is said by the line of the text', () => {
    const value = ['Made7Up', 'sorter', '0042'].join('-')
    const text = madeTrace([attribute('db.statement', `UPDATE parcels SET reset_${'to'}${'ken'} = null WHERE id = 7`), attribute(`${'db.pass'}${'word'}`, value)], 'one line')
    expect(judged('/srv/depot/trace.json', text)).toEqual({ stop: { seems: { line: 1, looks: 'a password set to a plain value under its name', mayBeSent: true }, ofLink: false, again: true }, plainText: true })
    expect(says('/srv/depot/trace.json', text)).toBe(`"trace.json" seems to hold a secret (line 1: a password set to a plain value under its name), ${AGAIN}`)
    expect(says('/srv/depot/trace.json', text)).not.toContain(value)
  })

  it('a trace whose text under the name of a password was hidden as the word REDACTED or as stars before it was written is taken, on one line and over lines', () => {
    for (const writing of ['one line', 'over lines'] as const) {
      for (const hidden of ['REDACTED', '*'.repeat(4)]) {
        const text = madeTrace([attribute(`${'db.pass'}${'word'}`, hidden), attribute('parcel.belt', 'belt-4')], writing)
        expect(judged('/srv/depot/trace.json', text)).toEqual({ stop: null, plainText: true })
      }
    }
  })

  it('a Terraform file is judged by its blocks too: a short name set to a plain text in an environment, a field of a private key and the text of a kept secret stop the message once and are said by their line', () => {
    const value = ['Made7Up', 'sorter', '0042'].join('-')
    const worker = `resource "aws_lambda_function" "sorter" {\n  environment {\n    variables = {\n      SORTER_PASS = "${value}"\n    }\n  }\n}\n`
    const host = `resource "depot_host" "sorter" {\n  private_key = "${value}"\n}\n`
    expect(judged('/srv/shop/worker.tf', worker).stop).toEqual({ seems: { line: 4, looks: 'a password set to a plain value', mayBeSent: true }, ofLink: false, again: true })
    expect(says('/srv/shop/worker.tf', worker)).toBe(`"worker.tf" seems to hold a secret (line 4: a password set to a plain value), ${AGAIN}`)
    expect(says('/srv/shop/host.tf', host)).toBe(`"host.tf" seems to hold a secret (line 2: a private key set to a plain value), ${AGAIN}`)
    const kept = `resource "depot_secret_version" "sorter" {\n  secret_string = "${value}"\n}\n`
    expect(says('/srv/shop/kept.tf', kept)).toBe(`"kept.tf" seems to hold a secret (line 2: a secret set to a plain value), ${AGAIN}`)
  })

  it('a Terraform file whose password points at a made password is taken, and a made value under that line stops the message once at its own line', () => {
    const made = 'resource "depot_database" "sorter" {\n  password = random_password.sorter.result\n'
    expect(judged('/srv/shop/made.tf', `${made}}\n`)).toEqual({ stop: null, plainText: true })
    expect(says('/srv/shop/under.tf', `${made}  api_token = "${['Made7Up', 'sorter', '0042'].join('-')}"\n}\n`)).toBe(`"under.tf" seems to hold a secret (line 3: a token set to a plain value), ${AGAIN}`)
  })

  it('a Terraform file whose password is three made words joined by dots, bare or inside a call, stops the message once at its line', () => {
    const words = ['zqmade', 'up', 'value'].join('.')
    for (const value of [words, `sensitive(${words})`]) {
      expect(says('/srv/shop/words.tf', `resource "depot_database" "sorter" {\n  password = ${value}\n}\n`)).toBe(`"words.tf" seems to hold a secret (line 2: a password set to a plain value), ${AGAIN}`)
    }
  })

  it('a name of the table that is no key file and no state stops the message once: the name as written, then the name of the file that a link leads to', () => {
    expect(says('/shop/.env', 'plain')).toBe(`".env" seems to hold a secret (its name: a file of settings for a program), ${AGAIN}`)
    expect(says('/shop/notes.md', 'plain', '/shop/credentials.json')).toBe(`"notes.md" seems to hold a secret (the name of the file it leads to: a file of credentials), ${AGAIN}`)
    expect(says('/shop/notes\\.env', 'plain')).toBe(`".env" seems to hold a secret (its name: a file of settings for a program), ${AGAIN}`)
  })

  it('the sentence of a file that is stopped once says how many more files of the message are stopped with it', () => {
    const { stop } = judged('/shop/.env', 'plain')
    expect(stopSays('/shop/.env', stop!, 2)).toBe('".env" seems to hold a secret (its name: a file of settings for a program), and 2 more files seem to hold one, so nothing was sent. Send the message again to send it all the same.')
  })

  it('a text with no find is taken and can be handed as plain text', () => {
    expect(judged('/shop/notes.md', 'four')).toEqual({ stop: null, plainText: true })
  })

  it('a PDF and a text in UTF-16 are judged by their names alone, and are no plain text', () => {
    // A PDF as a tool writes it: its second line holds four bytes that are no text.
    const pdf = Uint8Array.from([...new TextEncoder().encode('%PDF-1.7\n%'), 0xe2, 0xe3, 0xcf, 0xd3, ...new TextEncoder().encode(`\n${KEY_LINE}\n`)])
    const wide = Uint8Array.from([0xff, 0xfe, ...[...`${KEY_LINE}\n`].flatMap((letter) => [letter.charCodeAt(0), 0])])
    expect(judged('/shop/report.pdf', pdf)).toEqual({ stop: null, plainText: false })
    expect(judged('/shop/wide.txt', wide)).toEqual({ stop: null, plainText: false })
    expect(says('/shop/credentials.pdf', pdf)).toBe(`"credentials.pdf" seems to hold a secret (its name: a file of credentials), ${AGAIN}`)
  })
})

describe('a file whose last line is longer than an agent is handed', () => {
  const stopOf = ({ line, looks, mayBeSent }: LongLine) => ({ seems: { line, looks, mayBeSent }, ofLink: false, again: mayBeSent })
  const sentence = ({ name, line, looks, mayBeSent }: LongLine): string => `"${name}" seems to hold a secret (line ${line}: ${looks}), ${mayBeSent ? AGAIN : 'so nothing was sent.'}`

  it.each(LONG_LINES)('$name: what stands on that line is judged as on any other line, and is said with its line', (form) => {
    const text = longLine(form, 'cut')
    expect([text.length, text.lastIndexOf('\n') < 100]).toEqual([70_000, true])
    expect(judged(`/shop/${form.name}`, text).stop).toEqual(stopOf(form))
    expect(says(`/shop/${form.name}`, text)).toBe(sentence(form))
  })

  it.each(LONG_LINES)('$name: the same text of 50,000 bytes, and with a line feed at byte 59,000, is judged the same', (form) => {
    const [under, ended] = [longLine(form, 'under'), longLine(form, 'ended')]
    expect([under.length, ended.indexOf('\n', 100) + 1, ended.length]).toEqual([50_000, 59_000, 71_000])
    for (const text of [under, ended]) expect(says(`/shop/${form.name}`, text)).toBe(sentence(form))
  })

  it('a long line with no find is taken, in each length', () => {
    for (const length of ['cut', 'under', 'ended'] as const) expect(judged(`/shop/${HONEST_LONG_LINE.name}`, longLine(HONEST_LONG_LINE, length))).toEqual({ stop: null, plainText: true })
  })

  it.each(KEYS_READ_WHOLE)('$name: a private key in a form that is read whole is never sent', ({ name, text, line }) => {
    expect(judged(`/shop/${name}`, text).stop?.again).toBe(false)
    expect(says(`/shop/${name}`, text)).toBe(`"${name}" seems to hold a secret (line ${line.toLocaleString('en-US')}: a private key), so nothing was sent.`)
  })
})

describe('a file judged up to the bound of a file of a chat message', () => {
  const M = CHECKED_MOST
  const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
  /** 190,000 lines of a workflow with no find: 1,900,000 bytes. */
  const ABOVE = 'step: one\n'.repeat(190_000)
  const BELOW = 'step: two\n'.repeat(9_000)

  it('a password on a line near the end of a file of 2 MB stops the message once, and is said with its line', () => {
    const text = `${ABOVE}${PASSWORD_LINE}\n${BELOW}`
    expect(judged('/shop/notes.yml', text)).toEqual({ stop: { seems: { line: 190_001, looks: 'a password set to a plain value', mayBeSent: true }, ofLink: false, again: true }, plainText: true })
    expect(says('/shop/notes.yml', text)).toBe(`"notes.yml" seems to hold a secret (line 190,001: a password set to a plain value), ${AGAIN}`)
  })

  it('a private key on a line near the end of a file of 2 MB is never sent', () => {
    const text = `${ABOVE}${PASSWORD_LINE}\n${KEY_LINE}\n${BELOW}`
    expect(judged('/shop/notes.md', text).stop?.again).toBe(false)
    expect(says('/shop/notes.md', text)).toBe('"notes.md" seems to hold a secret (line 190,002: a private key), so nothing was sent.')
  })

  it('a Terraform state with sorted keys is never sent', () => {
    const keys = Array.from({ length: 5_600 }, (_, at) => `  "k${String(at).padStart(5, '0')}": "made up",\n`).join('')
    const state = `{\n${keys}  "terraform_version": "1.9.0",\n  "version": 4\n}\n`
    expect(state.indexOf('terraform_version')).toBeGreaterThan(128_000)
    expect(judged('/shop/layout.json', state).stop?.again).toBe(false)
    expect(says('/shop/layout.json', state)).toBe(`"layout.json" seems to hold a secret (line 5,602: ${STATE}), so nothing was sent.`)
  })

  it('a text of 2 MB with no find is taken and can be handed as plain text', () => {
    const text = 'step: one\n'.repeat(M / 10 + 1).slice(0, M)
    expect(new TextEncoder().encode(text).length).toBe(M)
    expect(judged('/shop/notes.yml', text)).toEqual({ stop: null, plainText: true })
  })

  it('a file of 3 MB is judged by its first 2,097,152 bytes: a find on the line that the bound cuts, before the bound, stops it', () => {
    const text = `${'var a=1;\n'.repeat(229_000)}var password="made-up";${'a=1;'.repeat(280_000)}`
    expect([text.lastIndexOf('\n') < M - 5_000, text.length > 3 * 1024 * 1024]).toEqual([true, true])
    expect(says('/shop/soft.js', text)).toBe(`"soft.js" seems to hold a secret (line 229,001: a password set to a plain value), ${AGAIN}`)
  })

  it('a file of 3 MB is judged by its first 2,097,152 bytes: what stands behind them is not judged', () => {
    const text = `${'a=1;\n'.repeat(Math.ceil(M / 5))}var password="made-up";\n${KEY_LINE}\n${'a=1;\n'.repeat(210_000)}`
    expect([text.indexOf('password') >= M, text.length > 3 * 1024 * 1024]).toEqual([true, true])
    expect(judged('/shop/soft.js', text)).toEqual({ stop: null, plainText: true })
  })

  it('a page with a password on line 3 and a zero byte at byte 70,000 is stopped with line 3', () => {
    const page = bytesOf(`<!doctype html>\n<html>\n<script>var password="made-up";</script>\n${'<p>made up</p>\n'.repeat(5_000)}`)
    page[70_000] = 0
    expect(says('/shop/page.html', page)).toBe(`"page.html" seems to hold a secret (line 3: a password set to a plain value), ${AGAIN}`)
  })

  it('the first line of a key above one line of 70,000 letters with a zero byte near its start is never sent, under the ending of a picture', () => {
    const text = `${KEY_LINE}\n${'a'.repeat(10)}${String.fromCodePoint(0)}${'a'.repeat(70_000)}`
    expect(judged('/shop/sketch.png', text)).toEqual({ stop: { seems: { line: 1, looks: 'a private key', mayBeSent: false }, ofLink: false, again: false }, plainText: false })
    expect(says('/shop/sketch.png', text)).toBe('"sketch.png" seems to hold a secret (line 1: a private key), so nothing was sent.')
  })
})

describe('the mark that a request says back', () => {
  const mark = { file: 1, bytes: 4, hash: 'a'.repeat(64) }

  it('is said by an entry of exactly its three keys, among the first eight of a list', () => {
    expect(saidBack([mark], mark)).toBe(true)
    expect(saidBack([{ hash: mark.hash, bytes: 4, file: 1 }], mark)).toBe(true)
    expect(saidBack([...Array.from({ length: 7 }, () => ({ ...mark, file: 0 })), mark], mark)).toBe(true)
  })

  it('is not said by another place, another size or another mark, by an entry of another form, by what is no list, or by the ninth entry', () => {
    const others: unknown[] = [
      [{ ...mark, file: 0 }],
      [{ ...mark, bytes: 5 }],
      [{ ...mark, hash: 'b'.repeat(64) }],
      [{ ...mark, more: true }],
      [{ file: 1, bytes: 4 }],
      [{ ...mark, file: '1' }],
      [[1, 4, mark.hash]],
      [null],
      [],
      'told',
      mark,
      null,
      undefined,
      [...Array.from({ length: 8 }, () => ({ ...mark, file: 0 })), mark],
    ]
    expect(others.map((told) => saidBack(told, mark))).toEqual(others.map(() => false))
  })
})

describe('the work of the judgement, counted in the units of text its patterns are asked of', () => {
  const N = HANDED_MOST
  type Read = ReturnType<typeof read>
  const one = (file: Read) => () => fileJudged('/shop/notes.md', '/shop/notes.md', file, 'linux')
  const eight = (file: Read) => () => {
    for (let at = 0; at < 8; at++) one(file)()
  }
  const rule = (text: string): number => unitsAsked(() => seemsSecret('notes.md', text))
  /** What is asked around the rule and the screen of the text, of the first bytes that tell the kind of a file and of its names. */
  const AROUND = 8 * TELL_BYTES

  it('asks its patterns of each unit of a file eleven times at the most: the rule, and the screen of the text once', () => {
    const slowest = `password: ${'a'.repeat(N - 10)}`
    const work = unitsAsked(one(read(slowest)))
    expect(work - rule(slowest)).toBeGreaterThanOrEqual(N)
    expect(work - rule(slowest)).toBeLessThanOrEqual(N + AROUND)
    expect(work).toBeLessThanOrEqual(11 * N + AROUND)
    expect(unitsAsked(eight(read(slowest)))).toBe(8 * work)
  })

  it('asks the screen once of each unit of a text whose last line the bound cuts', () => {
    const text = `made up\npassword: ${'a'.repeat(N)}`
    const read = text.slice(0, N)
    const work = unitsAsked(one({ head: new TextEncoder().encode(text).subarray(0, N + 1), size: text.length }))
    expect(work - rule(read)).toBeGreaterThanOrEqual(N)
    expect(work - rule(read)).toBeLessThanOrEqual(N + AROUND)
  })

  it('asks one pattern once more of a text that is never sent, for the line that says why', () => {
    const state = `{"terraform_version": "1.9.0", "password": "${'a'.repeat(N - 60)}"}`
    const work = unitsAsked(one(read(state)))
    expect(one(read(state))().stop?.again).toBe(false)
    expect(work - rule(state)).toBeGreaterThanOrEqual(2 * state.length)
    expect(work - rule(state)).toBeLessThanOrEqual(2 * state.length + AROUND)
    expect(unitsAsked(eight(read(state)))).toBe(8 * work)
  })

  it('asks 60,001 empty lines as often as the rule does and 256 times more at the most: what is asked around the rule does not grow with the lines', () => {
    const text = '\n'.repeat(N + 1)
    const asks = timesAsked(one(read(text)))
    expect(asks - timesAsked(() => seemsSecret('notes.md', text))).toBeLessThanOrEqual(256)
    expect(asks).toBeLessThanOrEqual(8 * (N + 1) + 8 + 256)
    expect(timesAsked(eight(read(text)))).toBe(8 * asks)
  })
})

describe('the work of the judgement at the bound of a file of a chat message, each text judged once', () => {
  const M = CHECKED_MOST
  const AROUND = 8 * TELL_BYTES
  const work = (text: string): number => unitsAsked(() => fileJudged('/shop/notes.md', '/shop/notes.md', read(text), 'linux'))

  it('asks its patterns of each unit of a file of 2 MB eleven times at the most: the rule, and the screen of the text once', () => {
    const slowest = `password: ${'a'.repeat(M - 10)}`
    const rule = unitsAsked(() => seemsSecret('notes.md', slowest, true, M))
    const asked = work(slowest)
    expect(rule).toBeLessThanOrEqual(10 * M)
    expect(asked - rule).toBeGreaterThanOrEqual(M)
    expect(asked - rule).toBeLessThanOrEqual(M + AROUND)
  })

  it('asks its patterns of each unit twelve times at the most of a Terraform state by its form of 2 MB, which is never sent', () => {
    const state = `{"terraform_version": "1.9.0", "password": "${'a'.repeat(M - 60)}"}`
    expect(state.length).toBeLessThanOrEqual(M)
    expect(work(state)).toBeLessThanOrEqual(12 * M + AROUND)
  })
})

describe('what the file takes in', () => {
  const source = readFileSync(fileURLToPath(new URL('./fileSecret.ts', import.meta.url)), 'utf8')

  it('takes in the name of a file, the table of names and the sentence, and no module that opens a file', () => {
    const taken = [...source.matchAll(/^import (?:type )?.+ from '([^']+)'$/gm)].map(([, from]) => from)
    expect(taken).toEqual(['../../src/api/chatFiles', '../../src/fromFile/held', '../../src/fromFile/secrets', '../../src/fromFile/secrets', '../../src/fromFile/words'])
    expect(source).not.toMatch(/node:|require\(|import\(|process\.binding|child_process/)
  })
})
