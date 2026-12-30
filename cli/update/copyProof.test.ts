import { execFileSync } from 'node:child_process'
import { mkdirSync, realpathSync, renameSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lookOf, wrongWith } from './copyProof'
import { appIn } from './npmStandIn'
import { runProgram } from './programRun'

/** The proof of a copy and the look at its place, on made-up copies: the command line of each is a line for the Node that runs the tests. */

let folder: string
beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'copy-proof-')))
})
afterAll(() => rm(folder, { recursive: true, force: true }))

const prove = (root: string, version = '1.2.3') => wrongWith({ root, version, node: process.execPath, cwd: folder, env: {}, run: runProgram })

describe('the proof of a copy', () => {
  it('has nothing to say of a whole copy, and a sentence for one of another version, with a file missing, or that does not load', async () => {
    const root = path.join(folder, 'whole')
    appIn(root, '1.2.3')
    expect(await prove(root)).toBeNull()
    expect(await prove(root, '1.2.4')).toBe('What stands there is not version 1.2.4.')
    writeFileSync(path.join(root, 'dist-server', 'mcp.js'), '')
    expect(await prove(root)).toBe('A file of it is missing: dist-server/mcp.js.')
    appIn(root, '1.2.3', { loads: false })
    expect(await prove(root)).toMatch(/^Superglass 1\.2\.3 does not start with the Node of this computer/)
  })

  it('is not content with a command line that ends well and names another package or another version', async () => {
    const root = path.join(folder, 'says')
    appIn(root, '1.2.3')
    for (const said of ['{"package":"superglass","version":"1.2.3"}', '{"package":"@inceptionstack/superglass","version":"1.2.2"}', 'null', '1.2.3', '']) {
      writeFileSync(path.join(root, 'cli', 'bin.js'), `process.stdout.write(${JSON.stringify(said)})`)
      expect(await prove(root), said).toMatch(/does not start/)
    }
  })

  it('finds a package beside the copy, as npm lays it in a project', async () => {
    const root = path.join(folder, 'project', 'node_modules', '@made', 'up')
    appIn(root, '1.2.3')
    mkdirSync(path.join(folder, 'project', 'node_modules', 'beside'))
    writeFileSync(path.join(folder, 'project', 'node_modules', 'beside', 'package.json'), '{}')
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: '@inceptionstack/superglass', version: '1.2.3', dependencies: { beside: '1' } }))
    expect(await prove(root)).toBeNull()
  })
})

describe('the look at the place of a copy', () => {
  it('is the same for as long as nothing changed, also after a folder was moved aside and back, and another after each change', async () => {
    const root = path.join(folder, 'looked')
    appIn(root, '1.2.3')
    const [list, link] = [path.join(folder, 'list.json'), path.join(folder, 'link')]
    writeFileSync(list, '{}')
    symlinkSync(root, link)
    const place = { folders: [root], files: [list, path.join(folder, 'none')], links: [link] }
    const seen = [await lookOf(place)]
    renameSync(root, `${root}-aside`)
    renameSync(`${root}-aside`, root)
    expect(await lookOf(place)).toBe(seen[0])
    const changes = [
      () => writeFileSync(path.join(root, 'cli', 'more.js'), ''),
      () => utimesSync(path.join(root, 'cli', 'bin.js'), 1, 1),
      () => mkdirSync(path.join(root, 'empty')),
      () => writeFileSync(list, '{ }'),
      () => {
        unlinkSync(link)
        symlinkSync(folder, link)
      },
    ]
    for (const change of changes) {
      change()
      seen.push(await lookOf(place))
    }
    expect(seen).not.toContain(null)
    expect(new Set(seen).size).toBe(changes.length + 1)
    mkdirSync(path.join(root, '.cache-of-another-tool'))
    expect(await lookOf(place)).toBe(seen.at(-1))
    expect(await lookOf({ ...place, folders: [path.join(folder, 'none')] })).toBeNull()
  })

  it('reads a file through a link, and does not know where a pipe, a folder or a link to one stands in the place of a file: it waits for none', async () => {
    const at = (name: string): string => path.join(folder, `file ${name}`)
    writeFileSync(at('plain'), '{}')
    symlinkSync(at('plain'), at('link'))
    const [plain, through] = [await lookOf({ folders: [], files: [at('plain')], links: [] }), await lookOf({ folders: [], files: [at('link')], links: [] })]
    expect(plain).not.toBeNull()
    expect(through).toBe(plain)
    execFileSync('mkfifo', [at('pipe')])
    symlinkSync(at('pipe'), at('link to a pipe'))
    mkdirSync(at('folder'))
    for (const name of ['pipe', 'link to a pipe', 'folder']) expect(await lookOf({ folders: [], files: [at(name)], links: [] }), name).toBeNull()
  })

  it('ends where it is called off', async () => {
    const root = path.join(folder, 'called off')
    appIn(root, '1.2.3')
    const off = new AbortController()
    const looking = lookOf({ folders: [root], files: [], links: [] }, off.signal)
    off.abort()
    expect(await looking).toBeNull()
  })
})
