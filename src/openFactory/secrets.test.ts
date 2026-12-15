import { describe, expect, it } from 'vitest'
import { HANDED_MOST } from '../fromFile/bounds'
import { fixtureFiles, READABLE } from '../testing/factoryFolders'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { OpenedFile } from './model'
import { looksSecret, PART_OVERLAP } from './secrets'
import { looksSecretSaid } from './words'

/** A made-up access key: no key of anybody. */
const KEY = `${'AKIA'}${'ABCDEFGHIJKLMNOP'}`

const file = (path: string, text: string): OpenedFile => ({ path, bytes: new TextEncoder().encode(text) })

/** A text of so many bytes whose last line holds the key. */
const keyOnTheLastLine = (bytes: number, line = 'A line of a prompt that says nothing.\n'): string => {
  const last = `key: ${KEY}`
  const lines = Math.floor((bytes - last.length) / line.length)
  return `${line.repeat(lines)}${' '.repeat(bytes - last.length - lines * line.length)}${last}`
}

describe('a factory folder in which a file looks like it holds a secret', () => {
  it('finds a key on the last line of a file as large as a file may be, and says its line', () => {
    const text = keyOnTheLastLine(FACTORY_FOLDER_LIMITS.fileBytes)
    expect(new TextEncoder().encode(text)).toHaveLength(FACTORY_FOLDER_LIMITS.fileBytes)
    expect(looksSecret([file('factory.yaml', 'name: mill'), file('workers/coder/worker.md', text)])).toEqual({ file: 'workers/coder/worker.md', line: text.split('\n').length, looks: 'an access key' })
  })

  it('finds a key in a line that is longer than the screen reads at a time, and in bytes that are no text', () => {
    expect(looksSecret([file('stages/plan.md', `first\n${'x'.repeat(2 * HANDED_MOST + 7)} ${KEY}`)])?.line).toBe(2)
    expect(looksSecret([{ path: 'skills/a/mark.bin', bytes: Uint8Array.from([0xff, 0xfe, 0x0a, ...new TextEncoder().encode(KEY)]) }])).toEqual({ file: 'skills/a/mark.bin', line: 2, looks: 'an access key' })
  })

  it('reads a scorer whose names of secrets stand above its labels', () => {
    const scorer = '---\nsecrets:\n  - JUDGE_API_TOKEN\nlabels:\n  - value: pass\n  - value: fail\n---\nSay pass or fail.\n'
    expect(looksSecret([file('scorers/judge/scorer.md', scorer)])).toBeNull()
  })

  it('judges a file by its last name alone: a skill may be called aws-credentials, a file may not be called credentials', () => {
    expect(looksSecret([file('skills/aws-credentials/SKILL.md', 'How to ask for a role.')])).toBeNull()
    expect(looksSecret([file('skills/deploy/credentials', '')])).toEqual({ file: 'skills/deploy/credentials', line: null, looks: 'a file of credentials' })
  })

  it('reads a file whose name only carries the ending of a key file or of Terraform variables, and not a copy of a key file', () => {
    expect(looksSecret([file('skills/deploy/cert.pem.sha256', 'The sum of the certificate.'), file('stages/plan.tfvars.md', 'What each variable is for.')])).toBeNull()
    expect(looksSecret([file('skills/deploy/server.key.bak', 'The sum of the certificate.')])).toEqual({ file: 'skills/deploy/server.key.bak', line: null, looks: 'a key file' })
  })

  it.each(['store.p12.1', 'store.pfx.bak2', 'server.key.new'])('reads no folder with %s, a numbered or renamed copy of a key store: its bytes are no text, so its name alone says it', (name) => {
    /** Made-up bytes that are no text and say nothing. */
    const bytes = Uint8Array.from({ length: 600 }, (_, at) => 0x80 + ((at * 37) % 0x80))
    expect(looksSecret([file('factory.yaml', 'name: mill'), { path: `skills/deploy/${name}`, bytes }])).toEqual({ file: `skills/deploy/${name}`, line: null, looks: 'a key file' })
  })

  it.each(READABLE)('finds nothing in the made-up folder "%s"', (name) => {
    expect(looksSecret(fixtureFiles(name))).toBeNull()
  })

  it('says the file, the line and what it looks like, never the value, and the way on', () => {
    const found = looksSecret([file('workers/Head Miller/worker.md', `Be kind.\nkey: ${KEY}`)])!
    expect(looksSecretSaid(found)).toBe(
      '"workers/Head Miller/worker.md", line 2 looks like it holds an access key. A factory folder holds names of secrets, never a secret. Nothing was read. Take the value out, or leave the file out: --leave-out "workers/Head Miller/worker.md"',
    )
    expect(looksSecretSaid({ file: 'factory.yaml', line: 3, looks: 'a token' })).toBe('factory.yaml, line 3 looks like it holds a token. A factory folder holds names of secrets, never a secret. Nothing was read. Take the value out.')
    expect(looksSecretSaid({ file: 'skills/deploy/server.pem', line: null, looks: 'a key file' })).toBe(
      'skills/deploy/server.pem looks like a key file. A factory folder holds names of secrets, never a secret. Nothing was read. Leave the file out: --leave-out skills/deploy/server.pem',
    )
  })
})

/**
 * A made-up example of each form of a secret that the screen knows (src/fromFile/secrets.ts), of twenty letters
 * at the least. Each is put together here from halves: no file of the repository holds a key of a true shape.
 */
const FORMS: readonly (readonly [form: string, value: string, looks: string])[] = [
  ['the first line of a private key', `${'-----BEGIN RSA PRIVATE'} ${'KEY-----'}`, 'a private key'],
  ['an access key', KEY, 'an access key'],
  ['a GitHub token', `${'ghp_'}${'a1B2c3D4e5F6g7H8i9J0k1L2'}`, 'a GitHub token'],
  ['a GitHub token of the later form', `${'github_pat_'}${'a1B2c3D4e5F6g7H8i9J0k1L2'}`, 'a GitHub token'],
  ['a Slack token', `${'xoxb-'}${'1234567890-abcdefghij'}`, 'a Slack token'],
  ["a model provider's key", `${'sk-'}${'ant-abcdefghijklmnopqrstuv'}`, "a model provider's key"],
  ['a password inside an address', `${'postgres://mill:'}${'hunter2@example.com/mill'}`, 'a password inside an address'],
  ['a token sent with a request', `${'Authorization: Bearer '}${'abcdefghijklmnopqrstuv'}`, 'a token sent with a request'],
  ['a password set with a colon', 'db_password: hunter2', 'a password set to a plain value'],
  ['a key set with an equals sign', 'API_KEY=made-up-value-1', 'a key set to a plain value'],
  ['a password handed to a login', 'docker login -p hunter2', 'a password handed to a command'],
  ['a password handed to curl', 'curl -u admin:hunter2 http://127.0.0.1/', 'a password handed to a command'],
]

/** A text of one line with no line end, in which the value begins at this letter with a space on each side. */
const oneLineWith = (value: string, at: number, letters = 2 * HANDED_MOST + 10_000): string => `${'x'.repeat(at - 1)} ${value} ${'y'.repeat(letters - at - value.length - 1)}`

const ONE_LINE = 'skills/a/one-line.json'

/** What the screen says of a file of one line in which the value begins at this letter. */
const inOneLine = (value: string, at: number) => looksSecret([file(ONE_LINE, oneLineWith(value, at))])

describe('a line of a factory folder that is longer than the screen reads at a time', () => {
  it.each(FORMS)('finds %s that lies across the end of a part', (_form, value, looks) => {
    expect(value.length).toBeGreaterThanOrEqual(20)
    for (const at of [HANDED_MOST - 19, HANDED_MOST - 10, HANDED_MOST - 1, 2 * HANDED_MOST - 10]) {
      expect(inOneLine(value, at), `begins at letter ${at}`).toEqual({ file: ONE_LINE, line: 1, looks })
    }
  })

  it.each(FORMS)('finds %s whichever of its letters is the last of a part', (_form, value, looks) => {
    const missed: number[] = []
    for (const end of [HANDED_MOST, 2 * HANDED_MOST - PART_OVERLAP, 2 * HANDED_MOST]) {
      for (let before = 1; before < value.length; before++) {
        if (inOneLine(value, end - before)?.looks !== looks) missed.push(end - before)
      }
    }
    expect(missed).toEqual([])
  })

  it('finds a value that stands before the end of a part once: one file, one line', () => {
    expect(inOneLine(KEY, HANDED_MOST - PART_OVERLAP + 100)).toEqual({ file: ONE_LINE, line: 1, looks: 'an access key' })
    expect(inOneLine(KEY, HANDED_MOST - 100)).toEqual({ file: ONE_LINE, line: 1, looks: 'an access key' })
  })

  it('says the line of a value that lies across the end of a part, and of one on a line after a long line', () => {
    expect(looksSecret([file(ONE_LINE, `one\ntwo\nthree\n${oneLineWith(KEY, HANDED_MOST - 10)}\nlast\n`)])).toEqual({ file: ONE_LINE, line: 4, looks: 'an access key' })
    expect(looksSecret([file(ONE_LINE, `${'x'.repeat(2 * HANDED_MOST + 10_000)}\nsecond\n${KEY}\n`)])).toEqual({ file: ONE_LINE, line: 3, looks: 'an access key' })
  })

  it('finds nothing in a harmless line as large as a file may be, in under a second', () => {
    const words = 'abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789 '
    const line = words.repeat(Math.ceil(FACTORY_FOLDER_LIMITS.fileBytes / words.length)).slice(0, FACTORY_FOLDER_LIMITS.fileBytes)
    const began = performance.now()
    expect(looksSecret([file(ONE_LINE, line)])).toBeNull()
    // By the clock: the patterns run inside the engine of the language, where a test cannot count.
    expect(performance.now() - began).toBeLessThan(1000)
  })
})
