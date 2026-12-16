import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileSecret } from './fileSecret'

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

describe('what the file takes in', () => {
  const source = readFileSync(fileURLToPath(new URL('./fileSecret.ts', import.meta.url)), 'utf8')

  it('takes in the name of a file, the table of names and the sentence, and no module that opens a file', () => {
    const taken = [...source.matchAll(/^import (?:type )?.+ from '([^']+)'$/gm)].map(([, from]) => from)
    expect(taken).toEqual(['../../src/api/chatFiles', '../../src/fromFile/secrets', '../../src/fromFile/secrets', '../../src/fromFile/words'])
    expect(source).not.toMatch(/node:|require\(|import\(|process\.binding|child_process/)
  })
})
