import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')

interface Package {
  author: string
  homepage: string
  repository: { url: string }
  bugs: { url: string }
  scripts: Record<string, string>
  files: string[]
}
const PACKAGE = JSON.parse(read('package.json')) as Package

interface AnimationForm {
  FILM: { file: string; width: number; height: number; most: { seconds: number; bytes: number } }
}
// The form of the README's animation is its script's (scripts/record-readme-film.mjs): a script and no module of
// the app, so it is read here as the script reads it: by its path.
const { FILM } = (await import(/* @vite-ignore */ new URL('../scripts/lib/readme-film-form.mjs', import.meta.url).href)) as AnimationForm

/** The kinds of picture that the README shows, each by the bytes that its file begins with, and the most bytes that it may have. */
const KINDS = [
  { begins: '\x89PNG\r\n\x1a\n', most: 200_000 },
  { begins: 'GIF89a', most: FILM.most.bytes },
]

/** What a GIF file says of itself, block by block: its size, how long its frames stand in all, and whether it begins anew for ever. */
function animationIn(bytes: Buffer): { width: number; height: number; seconds: number; forEver: boolean } {
  /** The bytes of a colour table, by the flags that say whether one follows and how long it is. */
  const table = (flags: number) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0)
  /** The place after a chain of sub-blocks, each led by its length, the last one empty. */
  const after = (chain: number): number => (bytes.readUInt8(chain) === 0 ? chain + 1 : after(chain + bytes.readUInt8(chain) + 1))
  let hundredths = 0
  let forEver = false
  let at = 13 + table(bytes.readUInt8(10))
  while (bytes.readUInt8(at) !== 0x3b) {
    if (bytes.readUInt8(at) === 0x21) {
      if (bytes.readUInt8(at + 1) === 0xf9) hundredths += bytes.readUInt16LE(at + 4)
      if (bytes.toString('latin1', at + 3, at + 14) === 'NETSCAPE2.0') forEver = bytes.readUInt16LE(at + 16) === 0
      at = after(at + 2)
    } else at = after(at + 11 + table(bytes.readUInt8(at + 9)))
  }
  return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8), seconds: hundredths / 100, forEver }
}

describe('where the repository lives', () => {
  // One address, written in two files: whoever turns it in one of them is told here to turn the other.
  const address = PACKAGE.repository.url.replace(/^git\+/, '').replace(/\.git$/, '')

  it('is one address in package.json: the repository, its home page and where a fault is reported', () => {
    expect(address).toMatch(/^https:\/\/[a-z0-9.-]+\/[\w.-]+\/[\w.-]+$/)
    expect(PACKAGE.homepage).toBe(`${address}#readme`)
    expect(PACKAGE.bugs.url).toBe(`${address}/issues`)
  })

  it('is the address that the first lines of the README clone, into the folder they then go into', () => {
    expect(read('README.md')).toContain(`\ngit clone ${address}.git\ncd ${address.split('/').at(-1)}\nnpm install\n`)
  })

  it('names as its author the holder of the licence, and no mailbox', () => {
    const holders = read('LICENSE').split('\n').filter((line) => line.startsWith('Copyright'))
    expect(holders).toEqual([expect.stringMatching(/^Copyright \(c\) [0-9]{4} /)])
    expect(holders[0].endsWith(` ${PACKAGE.author}`)).toBe(true)
    expect(PACKAGE.author).not.toContain('@')
  })
})

describe('the README in a release', () => {
  const pictures = [...read('README.md').matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map(([, path]) => path)

  it('finds the picture it shows and the page of what each version brought: a release carries both', () => {
    expect(pictures.length).toBeGreaterThan(0)
    expect(PACKAGE.files).toEqual(expect.arrayContaining([...pictures, 'docs/changelog.md']))
  })

  it('shows only pictures that are in the repository: a still one is a PNG file of at most 200 kB, an animation is a GIF file of at most 4 MB', () => {
    // What is wrong with a picture, in words a failure shows; nothing where it is as it should be.
    const wrongWith = (path: string): string | null => {
      const file = join(ROOT, path)
      if (!existsSync(file)) return `${path} is not there`
      const bytes = readFileSync(file)
      const kind = KINDS.find(({ begins }) => bytes.subarray(0, begins.length).toString('latin1') === begins)
      if (!kind) return `${path} is neither a PNG nor a GIF file`
      return bytes.length > kind.most ? `${path} has ${bytes.length} bytes` : null
    }
    expect(pictures.map(wrongWith).filter(Boolean)).toEqual([])
  })

  it('shows an animation at its head: 880 px wide, at most 30 seconds long, and it begins anew by itself', () => {
    expect(pictures[0]).toBe(FILM.file)
    const { seconds, ...form } = animationIn(readFileSync(join(ROOT, FILM.file)))
    expect(form).toEqual({ width: FILM.width, height: FILM.height, forEver: true })
    expect(seconds).toBeGreaterThan(0)
    expect(seconds).toBeLessThanOrEqual(FILM.most.seconds)
  })
})

describe('the workflow that checks a pull request', () => {
  const workflow = read('.github/workflows/check.yml')
  // Each line without its indent and without the dash of a list's row: `uses: …`, `run: …`.
  const lines = workflow.split('\n').map((line) => line.trim().replace(/^- /, ''))
  const valuesOf = (key: string) => lines.filter((line) => line.startsWith(`${key}: `)).map((line) => line.slice(key.length + 2))
  const jobs = valuesOf('runs-on').length

  it('runs for a pull request, for every commit that reaches main, and when it is started by hand', () => {
    expect(workflow).toContain('\non:\n  pull_request:\n  push:\n    branches: [main]\n  workflow_dispatch:\n')
  })

  it('runs each of its jobs in a public repository alone, and with a bound of time', () => {
    expect(jobs).toBeGreaterThan(0)
    expect(valuesOf('if').filter((when) => when === '${{ !github.event.repository.private }}')).toHaveLength(jobs)
    expect(valuesOf('timeout-minutes')).toHaveLength(jobs)
  })

  it('may read the repository and no more: no other permission, no secret, no cache', () => {
    expect(workflow).toContain('\npermissions:\n  contents: read\n\n')
    expect(lines.filter((line) => line.startsWith('permissions:'))).toHaveLength(1)
    expect(workflow).not.toContain('secrets.')
    expect(lines.filter((line) => line.startsWith('cache:') || line.includes('actions/cache'))).toEqual([])
  })

  it('runs only what the repository holds: `npm ci`, a script of package.json or a file of scripts/', () => {
    const commands = valuesOf('run')
    const own = (command: string) => {
      const [program, first, second] = command.split(' ')
      if (program === 'npm') return first === 'ci' || (first === 'run' ? second : first) in PACKAGE.scripts
      return program === 'node' && first.startsWith('scripts/') && existsSync(join(ROOT, first))
    }
    expect(commands.length).toBeGreaterThan(0)
    expect(commands.filter((command) => !own(command))).toEqual([])
  })

  it('names each action it uses by a whole commit id, with the release beside it', () => {
    const actions = valuesOf('uses')
    expect(actions.length).toBeGreaterThan(0)
    expect(actions.filter((action) => !/^[\w.-]+\/[\w.-]+@[0-9a-f]{40} # v[0-9]+\.[0-9]+\.[0-9]+$/.test(action))).toEqual([])
  })
})
