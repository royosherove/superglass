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

  it('shows only pictures that are in the repository, each a PNG file of at most 200 kB: the page comes fast', () => {
    // What is wrong with a picture, in words a failure shows; nothing where it is as it should be.
    const wrongWith = (path: string): string | null => {
      const file = join(ROOT, path)
      if (!existsSync(file)) return `${path} is not there`
      const bytes = readFileSync(file)
      if (bytes.subarray(0, 8).toString('latin1') !== '\x89PNG\r\n\x1a\n') return `${path} is no PNG file`
      return bytes.length > 200_000 ? `${path} has ${bytes.length} bytes` : null
    }
    expect(pictures.map(wrongWith).filter(Boolean)).toEqual([])
  })
})

describe('the workflow that checks a pull request', () => {
  const workflow = read('.github/workflows/check.yml')
  // Each line without its indent and without the dash of a list's row: `uses: …`, `run: …`.
  const lines = workflow.split('\n').map((line) => line.trim().replace(/^- /, ''))
  const valuesOf = (key: string) => lines.filter((line) => line.startsWith(`${key}: `)).map((line) => line.slice(key.length + 2))
  const jobs = valuesOf('runs-on').length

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
