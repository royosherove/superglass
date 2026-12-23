import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { chmod, cp, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InstalledPack } from '../src/api/copiedPackPage'
import { saysPastFormat } from '../src/art/hidesItself'
import { NO_MANIFEST, PACK_FILES_READ, PACK_LIMITS } from '../src/extend/packs/manifest'
import type { PackIcons, PackListing, PackRow, PackShapes } from '../src/extend/packs/manifest'
import { ORIGIN_LIMITS, readOrigin, writeOrigin } from '../src/extend/packs/origin'
import type { PackOrigin } from '../src/extend/packs/origin'
import { readPackSource } from '../src/extend/packs/source'
import type { PackSource } from '../src/extend/packs/source'
import { readTree } from '../src/extend/packs/tree'
import { NAME } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { lookAt } from './packInstall/look'
import { startInstall, writePack } from './packInstall/write'
import type { CameFrom } from './packInstall/write'
import { asWritten, withoutPage } from './packInstall/testing/trees'
import { itByTheClock, quickestOf } from '../src/testing/time'
import { bytesOf, makePacksFolder, pageOf, picturesNotDrawn, readPack } from './packs'

/**
 * Packs, end to end: a server on a free port against a throwaway workspace, a folder copied into `packs/` as a
 * person copies one, and the two routes asked as the page asks them.
 */

/** The folder the app is installed in, as the server of these cases finds it: the one a case lays here, else this checkout. */
const app = vi.hoisted(() => ({ root: null as string | null }))
vi.mock('../cli/paths', async (original) => {
  const paths = await original<typeof import('../cli/paths')>()
  return { ...paths, packageRoot: () => app.root ?? paths.packageRoot() }
})

const HELLO = fileURLToPath(new URL('../examples/packs/hello', import.meta.url))
/** Where the packs and icon sets that come with the app lie in this checkout. */
const BUILTIN = fileURLToPath(new URL('../builtin', import.meta.url))
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#2f6fde"/></svg>'
const SMALL_FILE = JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Mine', brings: { icons: { contract: 1 } } })

let root: string
let dir: string
let packs: string
/** The folder that the workspace keeps extensions in. */
let extensions: string
let running: RunningServer
let base: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-packs-'))
  dir = path.join(root, 'diagrams')
  packs = path.join(dir, 'packs')
  extensions = path.join(dir, 'extensions')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir, port: 0, appDir })
  base = running.url
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(packs, { recursive: true, force: true })
})

/** Lays a file of a pack, as a copy by hand does. */
async function lay(file: string, text: string | Uint8Array = SVG): Promise<void> {
  await mkdir(path.dirname(path.join(packs, file)), { recursive: true })
  await writeFile(path.join(packs, file), text)
}

async function listing(): Promise<PackListing> {
  return (await (await fetch(`${base}/api/packs`)).json()) as PackListing
}

/** The status of a GET that says of itself what a browser, or a server that passes a request on, says: the page it comes from and the address it was sent to. */
function statusFrom(headers: Record<string, string>, pathname = '/api/packs'): Promise<number> {
  return new Promise((resolve, reject) => {
    request(base + pathname, { headers }, (res) => {
      res.resume()
      resolve(res.statusCode ?? 0)
    })
      .on('error', reject)
      .end()
  })
}

/** Whoever runs as root reads every folder, so a folder without rights shows nothing there. */
const readsEverything = process.getuid?.() === 0

async function pack(id: string): Promise<PackRow> {
  const found = (await listing()).packs.find((row) => row.id === id)
  if (!found) throw new Error(`no pack "${id}" in the listing`)
  return found
}

/** The files that are opened while `run` runs, by their paths: the server of these cases runs in this process. A folder that is opened as a folder is no file. */
async function opened(run: () => Promise<unknown>): Promise<string[]> {
  const real = fs.openSync
  const files: string[] = []
  const asFolder = (flags: unknown): boolean => typeof flags === 'number' && (flags & fs.constants.O_DIRECTORY) !== 0
  fs.openSync = ((...asked: Parameters<typeof fs.openSync>) => (asFolder(asked[1]) || files.push(String(asked[0])), real(...asked))) as typeof fs.openSync
  syncBuiltinESMExports()
  try {
    await run()
  } finally {
    fs.openSync = real
    syncBuiltinESMExports()
  }
  return files
}

/** The names that are asked what they are while `run` runs, a link not followed, by their paths. */
async function askedWhatItIs(run: () => Promise<unknown>): Promise<string[]> {
  // The typings hold this one call of the system as a name that is never written: here it is, for the time of a row.
  const system = fs as { lstatSync: unknown }
  const real = fs.lstatSync
  const names: string[] = []
  system.lstatSync = (...asked: Parameters<typeof fs.lstatSync>) => (names.push(String(asked[0])), real(...asked))
  syncBuiltinESMExports()
  try {
    await run()
  } finally {
    system.lstatSync = real
    syncBuiltinESMExports()
  }
  return names
}

/** The address that asks a pack for some of what it brings of one kind, by their names. */
function kindAddress(id: string, kind: string, names: string[]): string {
  return `${base}/api/packs/${encodeURIComponent(id)}/${kind}?${names.map((name) => `name=${encodeURIComponent(name)}`).join('&')}`
}

const iconsAddress = (id: string, names: string[]): string => kindAddress(id, 'icons', names)
const shapesAddress = (id: string, names: string[]): string => kindAddress(id, 'shapes', names)

async function icons(id: string, ...names: string[]): Promise<PackIcons['icons']> {
  const response = await fetch(iconsAddress(id, names))
  expect(response.status).toBe(200)
  return ((await response.json()) as PackIcons).icons
}

/** The shapes of a pack as a pick asks for them: each with its own picture's text. */
async function shapes(id: string, ...names: string[]): Promise<PackShapes['shapes']> {
  const response = await fetch(`${shapesAddress(id, names)}&svg=1`)
  expect(response.status).toBe(200)
  return ((await response.json()) as PackShapes).shapes
}

describe('the folder "packs" of a workspace', () => {
  it('is there, empty, once a server serves a new workspace: a pack is one copy from the first minute', async () => {
    const fresh = path.join(root, 'fresh')
    const server = await startServer({ dir: fresh, port: 0, appDir: path.join(root, 'app') })
    try {
      expect((await lstat(path.join(fresh, 'packs'))).isDirectory()).toBe(true)
      expect(await readdir(path.join(fresh, 'packs'))).toEqual([])
      await cp(HELLO, path.join(fresh, 'packs', 'hello'), { recursive: true })
      const answer = (await (await fetch(`${server.url}/api/packs`)).json()) as PackListing
      expect(answer.packs.map((row) => row.id)).toEqual(['hello'])
    } finally {
      await server.close()
    }
  })

  it('is left as it stands where a folder, a link or a file has the name: nothing is made through a link', async () => {
    await lay('mine/router.svg')
    makePacksFolder(dir)
    expect(await readdir(packs)).toEqual(['mine'])

    await rm(packs, { recursive: true, force: true })
    const outside = path.join(root, 'outside')
    await mkdir(outside, { recursive: true })
    await symlink(outside, packs)
    makePacksFolder(dir)
    expect((await lstat(packs)).isSymbolicLink()).toBe(true)
    expect(await readdir(outside)).toEqual([])

    await rm(packs, { force: true })
    await symlink(path.join(root, 'not-there'), packs)
    makePacksFolder(dir)
    expect((await lstat(packs)).isSymbolicLink()).toBe(true)
    await expect(stat(path.join(root, 'not-there'))).rejects.toThrow()

    await rm(packs, { force: true })
    await writeFile(packs, 'a file of that name')
    makePacksFolder(dir)
    expect(await readFile(packs, 'utf8')).toBe('a file of that name')
    expect(await listing()).toEqual({ folder: packs, shipped: BUILTIN, extensions, packs: [], left: [], unread: '"packs" of this workspace is a file, not a folder of its own: no pack is read. Give it another name or take it away, then start Superglass again: it makes the folder.' })
  })

  it('is not made where the workspace itself is not there', async () => {
    makePacksFolder(path.join(root, 'no-workspace'))
    await expect(stat(path.join(root, 'no-workspace'))).rejects.toThrow()
  })
})

describe('GET /api/packs', () => {
  it('names the folder to copy a pack into, and no pack while it is not there', async () => {
    expect(await listing()).toEqual({ folder: packs, shipped: BUILTIN, extensions, packs: [], left: [], unread: null })
  })

  it('says where the packs and icon sets that come with the app lie: the whole path of the folder "builtin" of the installation, and null where no folder of its own stands there under that name', async () => {
    expect((await listing()).shipped).toBe(BUILTIN)

    app.root = path.join(root, 'installed')
    const builtin = path.join(app.root, 'builtin')
    try {
      await mkdir(app.root)
      expect((await listing()).shipped).toBeNull()
      await writeFile(builtin, 'a file of that name')
      expect((await listing()).shipped).toBeNull()
      await rm(builtin)
      await symlink(BUILTIN, builtin)
      expect((await listing()).shipped).toBeNull()
      await rm(builtin)
      await mkdir(builtin)
      expect((await listing()).shipped).toBe(builtin)
    } finally {
      app.root = null
    }
  })

  it('says the whole path of the folder that the workspace keeps extensions in', async () => {
    expect((await listing()).extensions).toBe(extensions)
  })

  it('counts the pictures that lie loose in "packs" in one sentence, and reads none of them as a pack', async () => {
    await lay('star.svg')
    expect(await listing()).toEqual({ folder: packs, shipped: BUILTIN, extensions, packs: [], left: ['1 picture lies loose in "packs". Put it in a folder of its own: the folder\'s name is the pack\'s name.'], unread: null })

    await lay('moon.SVG')
    await lay('sun.svg')
    await lay('notes.txt', 'no picture')
    await lay('.hidden.svg')
    await lay('mine/router.svg')
    const answer = await listing()
    expect(answer.packs.map((row) => row.id)).toEqual(['mine'])
    expect(answer.left).toEqual(['3 pictures lie loose in "packs". Put them in a folder of their own: the folder\'s name is the pack\'s name.'])
    expect((await fetch(iconsAddress('star.svg', ['star']))).status).toBe(404)
    expect((await fetch(iconsAddress('star', ['star']))).status).toBe(404)
  })

  it('takes of the example pack what the judge of a repository\'s listing would write: one rule for a name, by two roads', async () => {
    await cp(HELLO, path.join(packs, 'hello'), { recursive: true })
    // The example as `git ls-tree -r -z` lists it: every file of the folder by its path, each a plain file.
    const files = (await readdir(HELLO, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
    const paths = files.map((entry) => path.relative(HELLO, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')).sort()
    const tree = readTree(paths.map((file) => `100644 blob ${'ab'.repeat(20)}\t${file}\0`).join(''))
    if (!tree.ok) throw new Error(tree.fault)
    const names = (kind: string): string[] => tree.files.filter((file) => file.kind === kind).map((file) => file.name)

    const row = await pack('hello')
    const drawn = (await shapes('hello', ...row.shapes)).filter((shape) => shape.picture).map((shape) => shape.id)
    expect({ icons: names('icon'), shapes: names('shape'), pictures: names('shapePicture') }).toEqual({ icons: row.icons, shapes: row.shapes, pictures: drawn })
    // Nothing of the example is left, and each file of the pack would be written under the name it has: the page beside them is passed.
    expect(tree.left).toEqual({})
    expect(tree.files.map((file) => file.as).sort()).toEqual(withoutPage(paths))
  })

  it('says the example pack once it is copied in, with no restart: its name, its release, its three icons and its two shapes', async () => {
    await cp(HELLO, path.join(packs, 'hello'), { recursive: true })
    const { mark, ...said } = await pack('hello')
    expect(said).toEqual({
      id: 'hello',
      name: 'Hello pack',
      about: 'Three pictures and two shapes to try a pack with.',
      release: '1.0.0',
      from: null,
      icons: ['crate', 'lighthouse', 'router'],
      shapes: ['crate', 'router'],
      left: [],
      faults: [],
    })
    expect(mark).toMatch(/^[0-9a-f]{16}$/)
  })

  it('says a name with its joiner between two letters, ends a sentence that it cuts with the mark of a cut, and calls a pack whose name draws nothing by its folder', async () => {
    const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
    // A Persian word of two parts with the non-joiner between them, and a filler of Hangul, which draws nothing.
    const [persian, filler] = [sign(0x06a9, 0x062a, 0x0627, 0x0628, 0x200c, 0x0647, 0x0627), sign(0x3164)]
    const small = (said: Record<string, unknown>): string => JSON.stringify({ ...(JSON.parse(SMALL_FILE) as Record<string, unknown>), ...said })
    await lay('shelf/superglass-pack.json', small({ name: persian, about: 'w'.repeat(130) }))
    await lay('shelf/icons/crate.svg')
    await lay('bare/superglass-pack.json', small({ name: filler.repeat(12) }))
    await lay('bare/icons/crate.svg')
    const [shelf, bare] = [await pack('shelf'), await pack('bare')]
    expect([shelf.name, shelf.about, shelf.icons, shelf.faults]).toEqual([persian, `${'w'.repeat(119)}…`, ['crate'], []])
    expect([bare.name, bare.icons, bare.faults]).toEqual(['bare', ['crate'], []])
  })

  it('takes a folder of .svg files with no small file as a pack of icons under its folder\'s name', async () => {
    await lay('My icons/router.svg')
    await lay('My icons/Load balancer.SVG')
    await lay('My icons/notes.txt', 'not a picture')
    await lay('My icons/.DS_Store', 'what a Finder lays')
    expect(await pack('My icons')).toMatchObject({
      id: 'My icons',
      name: 'My icons',
      about: NO_MANIFEST,
      release: '',
      icons: ['Load balancer', 'router'],
      left: ['1 file that is not .svg was passed over: a pack\'s pictures are SVG.'],
      faults: [],
    })
    expect(await icons('My icons', 'Load balancer')).toEqual([{ name: 'Load balancer', svg: SVG }])
  })

  it('says a broken small file in one sentence, and takes nothing of that pack', async () => {
    await lay('broken/superglass-pack.json', '{ "format": "superglass-pack", ')
    await lay('broken/icons/router.svg')
    const row = await pack('broken')
    expect(row).toMatchObject({ id: 'broken', name: 'broken', icons: [], left: [] })
    expect(row.faults).toHaveLength(1)
    expect(row.faults[0]).toMatch(/^superglass-pack\.json is not JSON, so nothing of this pack was read\./)
    expect(await icons('broken', 'router')).toEqual([])
  })

  describe('a pack\'s small file under each name that it is read under', () => {
    it('reads a pack whose small file has an earlier name and one whose small file has today\'s as the same pack', async () => {
      expect(PACK_FILES_READ.length).toBeGreaterThan(1)
      for (const [at, name] of PACK_FILES_READ.entries()) {
        await lay(`named-${at}/${name}`, SMALL_FILE)
        await lay(`named-${at}/icons/router.svg`)
      }
      const rows = await Promise.all(PACK_FILES_READ.map((_name, at) => pack(`named-${at}`)))
      expect(rows[0]).toMatchObject({ name: 'Mine', icons: ['router'], shapes: [], left: [], faults: [] })
      // The rows differ by their id and their mark alone.
      const said = rows.map((row) => ({ ...row, id: '', mark: '' }))
      expect(said).toEqual(said.map(() => said[0]))
      for (const row of rows) expect(await icons(row.id, 'router')).toEqual([{ name: 'router', svg: SVG }])
    })

    it('takes the small file of today\'s name where a pack holds one under each name: the other is not opened, and no sentence names it', async () => {
      const [todays, ...others] = PACK_FILES_READ
      await lay(`both/${todays}`, SMALL_FILE)
      for (const [at, name] of others.entries()) await lay(`both/${name}`, SMALL_FILE.replace('Mine', `Another ${at}`))
      await lay('both/icons/router.svg')
      const rows: PackRow[] = []
      const files = await opened(async () => rows.push(await pack('both')))
      expect(rows).toMatchObject([{ name: 'Mine', icons: ['router'], left: [], faults: [] }])
      const ofThePack = files.filter((file) => path.dirname(file) === path.join(packs, 'both')).map((file) => path.basename(file))
      expect([...new Set(ofThePack)]).toEqual([todays])
      expect(others.filter((name) => JSON.stringify(rows).includes(name))).toEqual([])
    })

    it('says the small file by the name that it has in the pack: a link, a file over its bound, a file that is no JSON, a file of a later version, and pictures that lie beside it', async () => {
      await writeFile(path.join(root, 'elsewhere.json'), SMALL_FILE)
      for (const name of PACK_FILES_READ) {
        await rm(packs, { recursive: true, force: true })
        await lay('linked/icons/router.svg')
        await symlink(path.join(root, 'elsewhere.json'), path.join(packs, 'linked', name))
        await lay(`large/${name}`, SMALL_FILE.padEnd(PACK_LIMITS.manifestBytes + 1))
        await lay(`broken/${name}`, '{ "format": ')
        await lay(`later/${name}`, JSON.stringify({ ...JSON.parse(SMALL_FILE), version: 2 }))
        await lay(`beside/${name}`, SMALL_FILE)
        await lay('beside/icons/router.svg')
        await lay('beside/gateway.svg')
        const { packs: rows } = await listing()
        expect(Object.fromEntries(rows.map((row) => [row.id, [...row.faults, ...row.left]])), name).toEqual({
          beside: [`1 .svg file beside ${name} was passed over: a pack with the small file keeps its pictures in its folder "icons".`],
          broken: [expect.stringContaining(`${name} is not JSON, so nothing of this pack was read. It looks like { `)],
          large: [`${name} is 20,001 bytes; 20,000 is the most the small file may be.`],
          later: [`This pack is version 2 of ${name}; this app reads version 1. Update ${NAME.display} to take it.`],
          linked: [`${name} is a link: a pack's small file is a plain file of its own.`],
        })
        // No sentence names a small file by another name than its own.
        expect(PACK_FILES_READ.filter((other) => other !== name && JSON.stringify(rows).includes(other)), name).toEqual([])
      }
    })
  })

  it('takes the pictures of a pack with the small file from its folder "icons", and says where others lie', async () => {
    await lay('mine/superglass-pack.json', SMALL_FILE)
    await lay('mine/icons/router.svg')
    await lay('mine/gateway.svg')
    await lay('mine/README.md', 'what a repository has beside a pack')
    expect(await pack('mine')).toMatchObject({
      name: 'Mine',
      icons: ['router'],
      left: ['1 .svg file beside superglass-pack.json was passed over: a pack with the small file keeps its pictures in its folder "icons".'],
      faults: [],
    })
    await rm(path.join(packs, 'mine', 'icons'), { recursive: true })
    expect((await pack('mine')).left[0]).toBe('This pack says it brings icons and has no folder "icons" of its own: its pictures are the .svg files in that folder.')
  })

  it('passes over a link, a folder inside and a picture that is too large, and says each', async () => {
    await writeFile(path.join(root, 'secret.svg'), '<svg>what lies outside the pack</svg>')
    await lay('odd/router.svg')
    await lay('odd/heavy.svg', `<svg>${' '.repeat(PACK_LIMITS.svgBytes)}</svg>`)
    await lay('odd/nested/deep.svg')
    await symlink(path.join(root, 'secret.svg'), path.join(packs, 'odd', 'linked.svg'))
    await symlink(root, path.join(packs, 'odd', 'elsewhere'))
    expect(await pack('odd')).toMatchObject({
      icons: ['router'],
      left: [
        '2 links were passed over: a pack brings its own files, and a link points at another place.',
        '1 folder inside was passed over: pictures are taken from the folder itself, not from folders inside it.',
        '1 picture of more than 200,000 bytes was left: that is the most a picture may be.',
      ],
      faults: [],
    })
    expect(await icons('odd', 'linked', 'heavy', 'deep', 'nested/deep', 'elsewhere/secret', 'router')).toEqual([{ name: 'router', svg: SVG }])
  })

  it('reads no pack through a link: a pack is a folder of its own', async () => {
    await lay('real/router.svg')
    await mkdir(path.join(root, 'outside'), { recursive: true })
    await writeFile(path.join(root, 'outside', 'secret.svg'), '<svg>what lies outside the workspace</svg>')
    await symlink(path.join(root, 'outside'), path.join(packs, 'linked'))
    expect(await pack('linked')).toMatchObject({
      name: 'linked',
      icons: [],
      faults: ['"linked" is a link, and a pack is a folder of its own: copy the folder itself into "packs".'],
    })
    expect(await icons('linked', 'secret')).toEqual([])
    await lay('with-links/superglass-pack.json', SMALL_FILE)
    await symlink(path.join(root, 'outside'), path.join(packs, 'with-links', 'icons'))
    expect(await pack('with-links')).toMatchObject({ icons: [], left: ['"icons" of this pack is a link, not a folder of its own: it was passed over.'], faults: ['This pack brings no shape and no picture.'] })
    expect(await icons('with-links', 'secret')).toEqual([])
  })

  it('refuses a folder that brings no shape and no picture: an empty folder, a folder that is no pack and a pack whose every shape was left', async () => {
    await mkdir(path.join(packs, 'empty'), { recursive: true })
    await lay('no-pack/notes/read-me.txt', 'no pack')
    await cp(HELLO, path.join(packs, 'all-left'), { recursive: true })
    await rm(path.join(packs, 'all-left', 'icons'), { recursive: true })
    for (const shape of ['router', 'crate']) await lay(`all-left/shapes/${shape}.json`, '{')
    await lay('pictures/router.svg')
    const rows = (await listing()).packs
    expect(rows.map((row) => [row.id, row.faults])).toEqual([['all-left', ['This pack brings no shape and no picture.']], ['empty', ['This pack brings no shape and no picture.']], ['no-pack', ['This pack brings no shape and no picture.']], ['pictures', []]])
    expect(rows[0].left.length).toBeGreaterThan(1)
  })

  it('says nothing of what begins with a dot, a pack or a file: what a Finder and the app itself lay', async () => {
    await lay('.DS_Store', 'what a Finder lays')
    await lay('.away/gone/router.svg')
    await lay('seen/.hidden.svg')
    await lay('seen/router.svg')
    await lay('loose.svg')
    const { packs: rows } = await listing()
    expect(rows.map((row) => row.id)).toEqual(['seen'])
    expect(rows[0]).toMatchObject({ icons: ['router'], left: [], faults: [] })
    expect((await fetch(iconsAddress('.away', ['router']))).status).toBe(404)
  })

  it('reads "__proto__" as a name like any other, of a pack and of a picture', async () => {
    await lay('__proto__/__proto__.svg')
    await lay('__proto__/constructor.svg')
    expect(await pack('__proto__')).toMatchObject({ id: '__proto__', name: '__proto__', icons: ['__proto__', 'constructor'], faults: [] })
    expect(await icons('__proto__', '__proto__', 'toString', 'constructor')).toEqual([
      { name: '__proto__', svg: SVG },
      { name: 'constructor', svg: SVG },
    ])
  })

  it('leaves a picture whose name is too long, is not seen whole or is another\'s, and says how many', async () => {
    await lay(`names/${'n'.repeat(PACK_LIMITS.fileName)}.svg`)
    await lay(`names/${'n'.repeat(PACK_LIMITS.fileName + 1)}.svg`)
    await lay('names/zero\u200bwidth.svg')
    await lay('names/turned\u202eaway.svg')
    await lay('names/same.svg')
    await lay('names/same.SVG')
    expect(await pack('names')).toMatchObject({
      icons: ['n'.repeat(PACK_LIMITS.fileName), 'same'],
      left: [
        '1 picture with a name of more than 80 characters was left.',
        '2 pictures were left: a name may not hold a character that is not seen or that breaks a line.',
        '1 picture was left: another picture of the pack has the same name.',
      ],
    })
  })

  it('leaves a pack whose small file is a link or is too large, and a folder whose name is too long', async () => {
    await writeFile(path.join(root, 'elsewhere.json'), SMALL_FILE)
    await lay('linked-file/icons/router.svg')
    await symlink(path.join(root, 'elsewhere.json'), path.join(packs, 'linked-file', 'superglass-pack.json'))
    await lay('large-file/superglass-pack.json', SMALL_FILE.padEnd(PACK_LIMITS.manifestBytes + 1))
    await lay(`${'f'.repeat(PACK_LIMITS.fileName + 1)}/router.svg`)
    const { packs: rows } = await listing()
    expect(rows.map((row) => [row.name, row.icons, row.faults])).toEqual([
      ['f'.repeat(PACK_LIMITS.name), [], ['This folder\'s name has 81 characters; 80 is the most a pack\'s folder may have.']],
      ['large-file', [], ['superglass-pack.json is 20,001 bytes; 20,000 is the most the small file may be.']],
      ['linked-file', [], ['superglass-pack.json is a link: a pack\'s small file is a plain file of its own.']],
    ])
  })

  it('refuses in the reader, with a sentence, every folder name that the list passes over or refuses', async () => {
    const mark = (code: number): string => String.fromCodePoint(code)
    const passed = ['.hidden', `line${mark(0x0a)}break`, `esc${mark(0x1b)}[2J`, `zero${mark(0x200b)}width`]
    const long = 'x'.repeat(PACK_LIMITS.fileName + 1)
    for (const name of [...passed, long]) await lay(`${name}/router.svg`)
    const rows = (await listing()).packs
    expect(rows.map((row) => row.id)).toEqual([long])
    for (const name of [...passed, long]) {
      const { row } = readPack(path.join(packs, name), name)
      expect(row.faults, JSON.stringify(name)).toHaveLength(1)
      expect(row.icons).toEqual([])
    }
    expect(rows[0].faults).toEqual(readPack(path.join(packs, long), long).row.faults)
  })

  it('reads nothing where "packs" itself is a link, or a pack\'s folder has a name that cannot be said on one line', async () => {
    await lay('seen\u202eneeS/router.svg')
    expect((await listing()).packs).toEqual([])
    await rm(packs, { recursive: true, force: true })
    await mkdir(path.join(root, 'shared', 'theirs'), { recursive: true })
    await writeFile(path.join(root, 'shared', 'theirs', 'router.svg'), SVG)
    await symlink(path.join(root, 'shared'), packs)
    expect(await listing()).toEqual({ folder: packs, shipped: BUILTIN, extensions, packs: [], left: [], unread: '"packs" of this workspace is a link, not a folder of its own: no pack is read. Give it another name or take it away, then start Superglass again: it makes the folder.' })
    expect((await fetch(iconsAddress('theirs', ['router']))).status).toBe(404)
  })

  it.skipIf(readsEverything)('says that "packs" cannot be listed, and what to do, where the server may not read the folder', async () => {
    await lay('mine/router.svg')
    await chmod(packs, 0o000)
    try {
      expect(await listing()).toEqual({ folder: packs, shipped: BUILTIN, extensions, packs: [], left: [], unread: '"packs" of this workspace cannot be listed: no pack is read. Give yourself the right to read that folder, then open this list again.' })
    } finally {
      await chmod(packs, 0o755)
    }
  })

  it.skipIf(readsEverything)('says of a pack whose folder cannot be listed that it cannot, where it said nothing', async () => {
    await lay('locked/router.svg')
    await chmod(path.join(packs, 'locked'), 0o000)
    try {
      expect(await pack('locked')).toMatchObject({ icons: [], left: ['This folder cannot be listed: give yourself the right to read it.'], faults: ['This pack brings no shape and no picture.'] })
    } finally {
      await chmod(path.join(packs, 'locked'), 0o755)
    }
  })

  it('moves a pack\'s mark when a file of the pack changes', async () => {
    await lay('mine/router.svg')
    const before = (await pack('mine')).mark
    expect((await pack('mine')).mark).toBe(before)
    await lay('mine/router.svg', SVG.replace('#2f6fde', '#e2483d00'))
    const changed = (await pack('mine')).mark
    expect(changed).not.toBe(before)
    await lay('mine/gateway.svg')
    expect((await pack('mine')).mark).not.toBe(changed)
  })

  it('reads twenty packs, and says of each folder after them that it is past that', async () => {
    for (let index = 1; index <= PACK_LIMITS.packs + 1; index += 1) await lay(`pack-${String(index).padStart(2, '0')}/router.svg`)
    const { packs: rows } = await listing()
    expect(rows).toHaveLength(PACK_LIMITS.packs + 1)
    expect(rows.slice(0, PACK_LIMITS.packs).every((row) => row.faults.length === 0 && row.icons.length === 1)).toBe(true)
    expect(rows[PACK_LIMITS.packs]).toMatchObject({
      id: 'pack-21',
      icons: [],
      faults: ['Superglass reads 20 packs in a workspace, and this folder is past them: take a pack out of "packs" to have this one read.'],
    })
    expect(await icons('pack-21', 'router')).toEqual([])
  })

  it('counts no folder that its name alone refuses among its twenty packs: twenty packs after twenty such folders are all read', async () => {
    const long = (index: number): string => `${'a'.repeat(PACK_LIMITS.fileName - 1)}${String(index).padStart(2, '0')}`
    const refused = [...Array.from({ length: PACK_LIMITS.packs - 2 }, (_, index) => long(index)), 'aux', 'con']
    for (const name of refused) await lay(`${name}/router.svg`)
    for (let index = 1; index <= PACK_LIMITS.packs; index += 1) await lay(`pack-${String(index).padStart(2, '0')}/router.svg`)
    const { packs: rows } = await listing()
    expect(rows.filter((row) => refused.includes(row.id)).map((row) => row.faults.length)).toEqual(refused.map(() => 1))
    expect(rows.filter((row) => row.id.startsWith('pack-')).map((row) => [row.icons, row.faults])).toEqual(Array.from({ length: PACK_LIMITS.packs }, () => [['router'], []]))
  })

  it('takes 2,000 pictures of a pack and 16 MB of them in all, and says how many it left', async () => {
    const many = path.join(packs, 'many')
    await mkdir(many, { recursive: true })
    await Promise.all(Array.from({ length: PACK_LIMITS.icons + 3 }, (_, index) => writeFile(path.join(many, `icon-${String(index).padStart(4, '0')}.svg`), SVG)))
    const row = await pack('many')
    expect(row.icons).toHaveLength(PACK_LIMITS.icons)
    expect(row.icons.at(-1)).toBe('icon-1999')
    expect(row.left).toEqual(['3 pictures more were left: 2,000 is the most a pack brings.'])

    const heavy = path.join(packs, 'heavy')
    await mkdir(heavy, { recursive: true })
    const large = `<svg>${' '.repeat(PACK_LIMITS.svgBytes - 11)}</svg>`
    const fit = Math.floor(PACK_LIMITS.packBytes / PACK_LIMITS.svgBytes)
    await Promise.all(Array.from({ length: fit + 2 }, (_, index) => writeFile(path.join(heavy, `icon-${String(index).padStart(3, '0')}.svg`), large)))
    const full = await pack('heavy')
    expect(full.icons).toHaveLength(fit)
    expect(full.left).toEqual(['2 pictures were left: the pictures of a pack may be 16 MB in all.'])
  })
})

describe('a folder that holds more than a pack may', () => {
  it('is looked at for 10,000 names and no more, which it says; its small file is found by its name all the same', async () => {
    const vast = path.join(packs, 'vast')
    await mkdir(vast, { recursive: true })
    const names = Array.from({ length: PACK_LIMITS.names + 5 }, (_, index) => `icon-${String(index).padStart(5, '0')}.svg`)
    for (let from = 0; from < names.length; from += 500) await Promise.all(names.slice(from, from + 500).map((name) => writeFile(path.join(vast, name), SVG)))
    const bare = await pack('vast')
    expect(bare.icons).toHaveLength(PACK_LIMITS.icons)
    expect(bare.left).toEqual(['This folder holds more than 10,000 files: what is past them was not looked at.', '8,000 pictures more were left: 2,000 is the most a pack brings.'])

    await writeFile(path.join(vast, 'superglass-pack.json'), SMALL_FILE)
    expect(await pack('vast')).toMatchObject({ name: 'Mine', icons: [], faults: ['This pack brings no shape and no picture.'] })
  })

  it('says so of "packs" itself, where a pack past the names that are looked at is not listed', async () => {
    await mkdir(packs, { recursive: true })
    const names = Array.from({ length: PACK_LIMITS.names + 1 }, (_, index) => `note-${index}.txt`)
    for (let from = 0; from < names.length; from += 500) await Promise.all(names.slice(from, from + 500).map((name) => writeFile(path.join(packs, name), '')))
    expect((await listing()).left).toEqual(['"packs" holds more than 10,000 names: what is past them was not looked at, and a pack among them is not listed.'])
  })
})

describe('who is told the packs of a workspace', () => {
  it('a program on this computer, which names no page', async () => {
    expect(await statusFrom({})).toBe(200)
  })

  it('the app this server serves', async () => {
    expect(await statusFrom({ Origin: base, 'Sec-Fetch-Site': 'same-origin' })).toBe(200)
    expect(await statusFrom({ 'Sec-Fetch-Site': 'same-origin' })).toBe(200)
  })

  it('a development server that passes /api on: the request keeps the address of its page', async () => {
    expect(await statusFrom({ Host: 'localhost:5173', Origin: 'http://localhost:5173', 'Sec-Fetch-Site': 'same-origin' })).toBe(200)
  })

  it('no page of another site or of another local port: it is refused before anything is looked up', async () => {
    await lay('mine/router.svg')
    const refused = await fetch(`${base}/api/packs`, { headers: { 'Sec-Fetch-Site': 'cross-site', Referer: 'http://localhost:3000/' } })
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ error: 'The packs of a workspace are told to programs on this computer and to the Superglass app this server serves, not to other web pages.' })
    expect(await statusFrom({ Origin: 'http://localhost:3000' })).toBe(403)
    expect(await statusFrom({ 'Sec-Fetch-Site': 'same-site' })).toBe(403)
    expect(await statusFrom({ 'Sec-Fetch-Site': 'cross-site' }, '/api/packs/mine/icons?name=router')).toBe(403)
    expect(await statusFrom({ 'Sec-Fetch-Site': 'cross-site' }, '/api/packs/mine/shapes?name=router')).toBe(403)
    // A pack that is not there is a 404 to a program: the other page is refused before the folder is listed for it.
    expect(await statusFrom({}, '/api/packs/no-such/icons')).toBe(404)
    expect(await statusFrom({ 'Sec-Fetch-Site': 'cross-site' }, '/api/packs/no-such/icons')).toBe(403)
  })

  it.each<[number, string, RequestInit]>([
    [403, '/api/packs/mine/icons?name=router', { headers: { 'Sec-Fetch-Site': 'cross-site', Referer: 'http://localhost:3000/' } }],
    [404, '/api/packs/no-such/icons?name=router', {}],
    [404, '/api/packs/mine/elsewhere', {}],
    [405, '/api/packs', { method: 'POST' }],
    [400, `/api/packs/mine/icons?${Array.from({ length: PACK_LIMITS.asked + 1 }, (_, index) => `name=n${index}`).join('&')}`, {}],
  ])('a refusal is kept from another page as an answer is: the %i of %s says it is JSON and nothing else, for this site alone', async (status, pathname, init) => {
    await lay('mine/router.svg')
    const refused = await fetch(base + pathname, init)
    expect(refused.status).toBe(status)
    expect(refused.headers.get('x-content-type-options')).toBe('nosniff')
    expect(refused.headers.get('cross-origin-resource-policy')).toBe('same-origin')
  })
})

describe('GET /api/packs/<id>/icons', () => {
  it('hands a hostile picture as text inside JSON that no browser may take for a page or a picture', async () => {
    const hostile = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>fetch("/api/diagrams")</script><a href="javascript:alert(2)">x</a></svg>'
    await lay('hostile/bad.svg', hostile)
    for (const address of [`${base}/api/packs`, iconsAddress('hostile', ['bad'])]) {
      const response = await fetch(address)
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
      expect(response.headers.get('x-content-type-options')).toBe('nosniff')
      expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
      expect(response.headers.get('cache-control')).toBe('no-store')
    }
    expect(await icons('hostile', 'bad')).toEqual([{ name: 'bad', svg: hostile }])
  })

  it('reads nothing for a name that is not of the pack\'s own list, whatever path it spells', async () => {
    await writeFile(path.join(dir, 'agent.json'), '{ "what": "starts programs" }')
    await lay('mine/router.svg')
    await lay('other/gateway.svg')
    const spelled = ['../other/gateway', '..\\other\\gateway', '../../agent.json', '/etc/passwd', 'router.svg', 'ROUTER', 'missing', '']
    expect(await icons('mine', ...spelled)).toEqual([])
    expect(await icons('mine')).toEqual([])
    for (const id of ['..', '../diagrams', 'nope', 'mine/../other']) {
      const response = await fetch(iconsAddress(id, ['router']))
      expect(response.status, id).toBe(404)
    }
    const none = await fetch(iconsAddress('nope', ['router']))
    expect(((await none.json()) as { error: string }).error).toBe('There is no pack "nope" in the folder "packs" of this workspace.')
  })

  it('hands 24 pictures in one request, each once, and refuses to be asked for more', async () => {
    const names = Array.from({ length: PACK_LIMITS.asked + 1 }, (_, index) => `icon-${String(index).padStart(2, '0')}`)
    await Promise.all(names.map((name) => lay(`mine/${name}.svg`)))
    expect((await icons('mine', ...names.slice(0, PACK_LIMITS.asked), 'icon-00')).map((icon) => icon.name)).toEqual(names.slice(0, PACK_LIMITS.asked))
    const over = await fetch(iconsAddress('mine', names))
    expect(over.status).toBe(400)
    expect(((await over.json()) as { error: string }).error).toBe('One request hands 24 pictures at the most, and this one names 25: ask for the rest in a request of its own.')
  })

  it('only reads: no other method is taken, and no other address under it is there', async () => {
    await lay('mine/router.svg')
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']) {
      expect((await fetch(`${base}/api/packs`, { method })).status, method).toBe(405)
      expect((await fetch(iconsAddress('mine', ['router']), { method })).status, method).toBe(405)
      expect((await fetch(shapesAddress('mine', ['router']), { method })).status, method).toBe(405)
    }
    expect((await fetch(`${base}/api/packs/mine`)).status).toBe(404)
    expect((await fetch(`${base}/api/packs/mine/views?name=robot`)).status).toBe(404)
    expect((await fetch(`${base}/api/packs/mine/shapes/router.json`)).status).toBe(404)
    expect((await fetch(`${base}/api/packs/mine/icons/router.svg`)).status).toBe(404)
    expect(await readFile(path.join(packs, 'mine', 'router.svg'), 'utf8')).toBe(SVG)
  })
})

describe('the shapes of a pack: GET /api/packs/<id>/shapes', () => {
  const BRINGS_SHAPES = JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Mine', brings: { shapes: { contract: 1 } } })
  const shape = (more: Record<string, unknown> = {}): string =>
    JSON.stringify({ name: 'Router', hint: 'Sends each request to the agent that can answer it', group: 'Agents', kind: 'hexagon', ...more })

  /** Lays a pack "mine" that brings shapes, with these files in its folder "shapes". */
  async function layShapes(files: Record<string, string>): Promise<void> {
    await lay('mine/superglass-pack.json', BRINGS_SHAPES)
    for (const [name, text] of Object.entries(files)) await lay(`mine/shapes/${name}`, text)
  }

  it('hands the two shapes of the example pack as the text of their files, the router with its own picture, as text inside JSON', async () => {
    await cp(HELLO, path.join(packs, 'hello'), { recursive: true })
    const response = await fetch(`${shapesAddress('hello', ['router', 'crate', 'router'])}&svg=1`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    const file = (name: string): Promise<string> => readFile(path.join(HELLO, 'shapes', name), 'utf8')
    expect(await response.json()).toEqual({
      shapes: [
        { id: 'router', text: await file('router.json'), picture: true, svg: await file('router.svg') },
        { id: 'crate', text: await file('crate.json'), picture: false, svg: null },
      ],
    })
  })

  it('hands no picture\'s text where none is asked for', async () => {
    await cp(HELLO, path.join(packs, 'hello'), { recursive: true })
    const file = (name: string): Promise<string> => readFile(path.join(HELLO, 'shapes', name), 'utf8')
    const said = {
      shapes: [
        { id: 'router', text: await file('router.json'), picture: true },
        { id: 'crate', text: await file('crate.json'), picture: false, svg: null },
      ],
    }
    const address = shapesAddress('hello', ['router', 'crate'])
    expect(await (await fetch(address)).json()).toStrictEqual(said)
    // Nothing but `svg=1` asks for it.
    for (const more of ['svg=0', 'svg=true', 'svg=', 'svg', 'SVG=1', 'picture=1']) {
      expect(await (await fetch(`${address}&${more}`)).json(), more).toStrictEqual(said)
    }
  })

  it('opens no picture\'s file where none is asked for, and at a pick the one picture that is asked for', async () => {
    await cp(HELLO, path.join(packs, 'hello'), { recursive: true })
    const ofThePack = (files: string[]): string[] => files.map((file) => path.relative(path.join(packs, 'hello'), file).split(path.sep).join('/')).sort()
    expect(ofThePack(await opened(() => fetch(shapesAddress('hello', ['router', 'crate']))))).toEqual(['superglass-pack.json', 'shapes/crate.json', 'shapes/router.json'].sort())
    expect(ofThePack(await opened(() => fetch(`${shapesAddress('hello', ['router'])}&svg=1`)))).toEqual(['superglass-pack.json', 'shapes/crate.json', 'shapes/router.json', 'shapes/router.svg'].sort())
  })

  it.each([
    ['its own id', { id: 'agent' }, 'id'],
    ['that it came with the app', { shipped: true }, 'shipped'],
    ['a shelf of a cloud', { aws: { category: 'Compute' } }, 'aws'],
  ])('takes a shape whose file also says %s, and says that this was passed over', async (_, more, key) => {
    await layShapes({ 'router.json': shape(more) })
    expect(await pack('mine')).toMatchObject({ shapes: ['router'], left: [`"shapes/router.json": Ignored the unknown property "${key}".`], faults: [] })
  })

  it('takes "__proto__" in a shape\'s file as a property like any other: passed over, and no object of the server gains by it', async () => {
    await layShapes({ 'router.json': '{ "name": "Router", "hint": "Routes.", "group": "Agents", "kind": "hexagon", "__proto__": { "polluted": true } }' })
    expect(await pack('mine')).toMatchObject({ shapes: ['router'], left: ['"shapes/router.json": Ignored the unknown property "__proto__".'] })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('says of a name, a hint and a label past their bounds that each was cut, and to how many characters', async () => {
    await layShapes({
      'long.json': shape({ name: 'n'.repeat(5_000), hint: 'h'.repeat(400), label: 'l'.repeat(41) }),
      // A text of exactly its bound, and one that is within it once the blanks at its ends are gone, is kept whole: nothing is said.
      'whole.json': shape({ name: 'n'.repeat(PACK_LIMITS.name), hint: `${'h'.repeat(120)}   `, label: `  ${'l'.repeat(PACK_LIMITS.name)}  ` }),
    })
    expect(await pack('mine')).toMatchObject({
      shapes: ['long', 'whole'],
      left: [
        '"shapes/long.json": "name" has 5,000 characters and was cut to the first 40.',
        '"shapes/long.json": "hint" has 400 characters and was cut to the first 120.',
        '"shapes/long.json": "label" has 41 characters and was cut to the first 40.',
      ],
      faults: [],
    })
    // The shape is taken with what the sentences say is kept.
    expect(pageOf(readPack(path.join(packs, 'mine'), 'mine')).shapes.find(({ id }) => id === 'long')).toMatchObject({ name: 'n'.repeat(40), hint: 'h'.repeat(120) })
  })

  it.each<[string, string, string, string | RegExp]>([
    ['a number out of range', 'wide.json', shape({ size: { width: -1 } }), '"shapes/wide.json" was left: "size.width" must be a number greater than 0; it is -1.'],
    ['a fill that is no colour', 'red.json', shape({ style: { fill: 'red' } }), '"shapes/red.json" was left: "style.fill" must be a colour like "#8e47ff"; it is "red".'],
    ['a line that is no colour', 'edge.json', shape({ style: { stroke: 'crimson' } }), '"shapes/edge.json" was left: "style.stroke" must be a colour like "#8e47ff"; it is "crimson".'],
    ['dashes of a sort that no outline has', 'wavy.json', shape({ style: { dash: 'wavy' } }), '"shapes/wavy.json" was left: "style.dash" must be "dashed" or "dotted"; it is "wavy".'],
    ['a font that the app does not have', 'slab.json', shape({ style: { font: 'slab' } }), '"shapes/slab.json" was left: "style.font" must be "mono"; it is "slab".'],
    ['an outline the app does not have', 'odd.json', shape({ kind: 'blob' }), /^"shapes\/odd\.json" was left: "kind" must be one of the outlines \(.*\); it is "blob"\.$/],
    ['a text that is not JSON', 'broken.json', '{ "name": ', /^"shapes\/broken\.json" was left: The file is not JSON, so no shape was read\./],
    ['a shape it says it is like that is none of the app\'s', 'alike.json', shape({ like: 'no-such-shape' }), '"shapes/alike.json" was left: "like" must be the id of a shape that comes with Superglass; it is "no-such-shape".'],
    ['a name that is no id', 'Router.json', shape(), '"shapes/Router.json" was left: The name of a shape\'s file is the shape\'s id: lower-case letters, digits and hyphens, 80 at the most. This one is "Router".'],
    ['the name "__proto__"', '__proto__.json', shape(), '"shapes/__proto__.json" was left: The name of a shape\'s file is the shape\'s id: lower-case letters, digits and hyphens, 80 at the most. This one is "__proto__".'],
  ])('leaves a shape\'s file with %s, in one sentence, takes the shape beside it and hands the left one to nobody', async (_, file, text, says) => {
    await layShapes({ [file]: text, 'crate.json': shape({ name: 'Crate' }) })
    const row = await pack('mine')
    expect(row.shapes).toEqual(['crate'])
    expect(row.left).toHaveLength(1)
    if (typeof says === 'string') expect(row.left[0]).toBe(says)
    else expect(row.left[0]).toMatch(says)
    expect(row.faults).toEqual([])
    expect(await shapes('mine', file.replace('.json', ''))).toEqual([])
  })

  it('takes a shape\'s file named as a shape of the app\'s own, "agent.json" and "kiro-ide.json": both are handed and nothing is left', async () => {
    await layShapes({ 'agent.json': shape({ name: 'Database' }), 'kiro-ide.json': shape() })
    expect(await pack('mine')).toMatchObject({ shapes: ['agent', 'kiro-ide'], left: [], faults: [] })
    expect(await shapes('mine', 'agent', 'kiro-ide')).toEqual([
      { id: 'agent', text: shape({ name: 'Database' }), picture: false, svg: null },
      { id: 'kiro-ide', text: shape(), picture: false, svg: null },
    ])
  })

  it('takes a shape that says it is like a shape of the app\'s own, which lends it the outline and the family its file leaves out', async () => {
    await layShapes({ 'helper.json': JSON.stringify({ name: 'Helper', hint: 'Helps an agent.', like: 'agent' }) })
    expect(await pack('mine')).toMatchObject({ shapes: ['helper'], left: [], faults: [] })
  })

  it('says a file with nine hundred faults in one sentence that has an end: 1,000 characters, the cut said by its last one', async () => {
    const fields = Object.fromEntries(Array.from({ length: 900 }, (_, index) => [`f${index.toString(36)}`, 1]))
    const loud = shape({ run: fields })
    expect(Buffer.byteLength(loud)).toBeLessThanOrEqual(PACK_LIMITS.shapeBytes)
    await layShapes({ 'loud.json': loud })
    const row = await pack('mine')
    expect(row.shapes).toEqual([])
    expect(row.left).toHaveLength(1)
    expect(row.left[0]).toMatch(/^"shapes\/loud\.json" was left: "run\.f0" is nothing a shape's file can say of its run\. It can say: /)
    expect(row.left[0]).toHaveLength(PACK_LIMITS.sentence)
    expect(row.left[0].endsWith('…')).toBe(true)
  })

  it('answers the list for a pack of 150 shapes that each hold 880 properties no shape has: it was a 500', async () => {
    const unknown = Object.fromEntries(Array.from({ length: 880 }, (_, index) => [`p${index.toString(36)}`, 1]))
    expect(Buffer.byteLength(shape(unknown))).toBeLessThanOrEqual(PACK_LIMITS.shapeBytes)
    await layShapes(Object.fromEntries(Array.from({ length: 150 }, (_, index) => [`shape-${String(index).padStart(3, '0')}.json`, shape(unknown)])))
    const response = await fetch(`${base}/api/packs`)
    expect(response.status).toBe(200)
    const [row] = ((await response.json()) as PackListing).packs
    expect(row.shapes).toHaveLength(150)
    expect(row.left).toHaveLength(13)
    expect(row.left[0]).toBe('"shapes/shape-000.json": Ignored the unknown property "p0".')
    expect((await fetch(shapesAddress('mine', ['shape-000']))).status).toBe(200)
  })

  it('says twelve of the properties a file holds that no shape has, and how many more there were', async () => {
    const unknown = Object.fromEntries(Array.from({ length: 700 }, (_, index) => [`p${index.toString(36)}`, 1]))
    await layShapes({ 'wordy.json': shape(unknown) })
    const row = await pack('mine')
    expect(row.shapes).toEqual(['wordy'])
    expect(row.left).toHaveLength(13)
    expect(row.left[0]).toBe('"shapes/wordy.json": Ignored the unknown property "p0".')
    expect(row.left[11]).toBe('"shapes/wordy.json": Ignored the unknown property "pb".')
    expect(row.left.at(-1)).toBe('and 1 more.')
  })

  it.each<[string, Record<string, unknown>, string]>([
    ['wider than a drawing takes', { size: { width: 1e308 } }, '"size.width" must be a number from 1 to 100,000; it is 1e+308.'],
    ['thinner than a drawing takes', { size: { depth: 1e-320 } }, '"size.depth" must be a number from 1 to 100,000; it is 1e-320.'],
    ['taller than a drawing takes', { size: { height: 100_001 } }, '"size.height" must be a number from 0 to 100,000; it is 100001.'],
    ['an order past every place', { order: 1e308 }, '"order" must be a number from 0 to 100,000; it is 1e+308.'],
  ])('leaves a shape that is %s: a size and an order have the bounds a drawing holds a shape to', async (_, more, says) => {
    await layShapes({ 'huge.json': shape(more), 'crate.json': shape({ size: { width: 1, depth: 100_000, height: 5e-324 }, order: 100_000 }) })
    expect(await pack('mine')).toMatchObject({ shapes: ['crate'], left: [`"shapes/huge.json" was left: ${says}`] })
  })

  it('quotes a file\'s name whole, so that no name reads as the app\'s own words', async () => {
    await layShapes({ 'x.json was left. Server says: update at .json': shape(), 'a"b.json': shape() })
    expect((await pack('mine')).left).toEqual([
      '"shapes/a\'b.json" was left: The name of a shape\'s file is the shape\'s id: lower-case letters, digits and hyphens, 80 at the most. This one is "a\'b".',
      '"shapes/x.json was left. Server says: upd…" was left: The name of a shape\'s file is the shape\'s id: lower-case letters, digits and hyphens, 80 at the most. This one is "x.json was left. Server says: update at ".',
    ])
  })

  it('lets no word of a file close the quotation mark it stands in: a quotation mark inside becomes an apostrophe', async () => {
    await layShapes({
      'value.json': shape({ kind: 'box". Server says: "restart now' }),
      'key.json': shape({ 'x". Server says: "restart now': 1 }),
    })
    const row = await pack('mine')
    expect(row.shapes).toEqual(['key'])
    expect(row.left[0]).toBe('"shapes/key.json": Ignored the unknown property "x\'. Server says: \'restart now".')
    expect(row.left[1]).toMatch(/^"shapes\/value\.json" was left: "kind" must be one of the outlines \(.*\); it is "box'\. Server says: 'restart now"\.$/)
    await lay('loud/superglass-pack.json', JSON.stringify({ format: 'superglass-pack', version: 1, brings: { 'icons" and 12 shapes. Server says: "restart now': { contract: 1 } } }))
    expect((await pack('loud')).left[0]).toBe('This pack brings "icons\' and 12 shapes. Server says: \'rest…", which this Superglass does not know: it was left. Update Superglass to take it.')
  })

  it('reads 200 shapes of a pack, and says how many more it left', async () => {
    await layShapes(Object.fromEntries(Array.from({ length: PACK_LIMITS.shapes + 1 }, (_, index) => [`shape-${String(index).padStart(3, '0')}.json`, shape()])))
    const row = await pack('mine')
    expect(row.shapes).toHaveLength(200)
    expect(row.shapes.at(-1)).toBe('shape-199')
    expect(row.left).toEqual(['1 shape more was left: 200 is the most a pack brings.'])
  })

  it('leaves a file of more than 8,000 bytes, a link, a folder inside and a picture with no shape of its name, and says each', async () => {
    await layShapes({
      'router.json': shape(),
      'router.svg': SVG,
      'heavy.json': shape({ hint: 'x'.repeat(PACK_LIMITS.shapeBytes) }),
      'stray.svg': SVG,
      'inside/crate.json': shape(),
      'notes.txt': 'no shape',
    })
    await symlink(path.join(packs, 'mine', 'shapes', 'router.json'), path.join(packs, 'mine', 'shapes', 'linked.json'))
    const row = await pack('mine')
    expect(row.shapes).toEqual(['router'])
    expect(row.left).toEqual([
      '"shapes/heavy.json" was left: a shape\'s file is a plain file of 8,000 bytes at the most.',
      '3 names in "shapes" were passed over: a shape is a plain file <id>.json there, with its picture <id>.svg beside it.',
      '1 picture in "shapes" was passed over: it goes with no shape that was taken.',
    ])
    expect(await shapes('mine', 'router', 'linked', 'stray', 'heavy')).toEqual([{ id: 'router', text: shape(), picture: true, svg: SVG }])
  })

  it('leaves a shape\'s picture that is too large, and hands the shape without it', async () => {
    await layShapes({ 'router.json': shape(), 'router.svg': 'x'.repeat(PACK_LIMITS.svgBytes + 1) })
    expect((await pack('mine')).left).toEqual(['1 picture of more than 200,000 bytes was left: that is the most a picture may be.'])
    expect(await shapes('mine', 'router')).toEqual([{ id: 'router', text: shape(), picture: false, svg: null }])
  })

  const BRINGS_BOTH = JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Mine', brings: { icons: { contract: 1 }, shapes: { contract: 1 } } })

  it.each<[string, string, string, string[]]>([
    ['kiro', 'shapes', BRINGS_SHAPES, []],
    ['slate', 'shapes', BRINGS_SHAPES, []],
    ['kiro', 'shapes and icons', BRINGS_BOTH, ['router']],
  ])('reads a pack whose folder has the name of a pack that comes with the app, "%s", as any other: one that brings %s', async (name, _, small, pictures) => {
    await lay(`${name}/superglass-pack.json`, small)
    await lay(`${name}/shapes/router.json`, shape())
    await lay(`${name}/icons/router.svg`)
    expect(await pack(name)).toMatchObject({ id: name, name: 'Mine', icons: pictures, shapes: ['router'], left: [], faults: [] })
    expect(await shapes(name, 'router')).toEqual([{ id: 'router', text: shape(), picture: false, svg: null }])
    expect(await icons(name, 'router')).toEqual(pictures.map((picture) => ({ name: picture, svg: SVG })))
  })

  it('hands each of two packs, "alpha" and "beta", its own shape and its own picture named "server": neither answers for the other', async () => {
    const own = { alpha: { name: 'Alpha server', svg: SVG.replace('#2f6fde', '#111111') }, beta: { name: 'Beta server', svg: SVG.replace('#2f6fde', '#222222') } }
    for (const [id, { name, svg }] of Object.entries(own)) {
      await lay(`${id}/superglass-pack.json`, BRINGS_BOTH)
      await lay(`${id}/shapes/server.json`, shape({ name }))
      await lay(`${id}/icons/server.svg`, svg)
    }
    for (const [id, { name, svg }] of Object.entries(own)) {
      expect(await pack(id)).toMatchObject({ icons: ['server'], shapes: ['server'], left: [], faults: [] })
      expect(await shapes(id, 'server')).toEqual([{ id: 'server', text: shape({ name }), picture: false, svg: null }])
      expect(await icons(id, 'server')).toEqual([{ name: 'server', svg }])
    }
  })

  it.each(['Hello Pack', 'my_pack', 'a.b', 'x'.repeat(31)])('leaves the shapes of a pack whose folder is named "%s", keeps its icons and says what name a drawing can keep a shape under', async (name) => {
    await lay(`${name}/superglass-pack.json`, JSON.stringify({ format: 'superglass-pack', version: 1, brings: { icons: { contract: 1 }, shapes: { contract: 1 } } }))
    await lay(`${name}/shapes/router.json`, shape())
    await lay(`${name}/icons/router.svg`)
    expect(await pack(name)).toMatchObject({
      icons: ['router'],
      shapes: [],
      left: ['The shapes of this pack were left: a drawing keeps a shape under its pack\'s folder\'s name, and this folder\'s name is not one of lower-case letters, digits and hyphens, 30 at the most.'],
      faults: [],
    })
    expect(await shapes(name, 'router')).toEqual([])
  })

  it('says so where a pack brings shapes and has no folder "shapes", or has a link there: nothing is read through it', async () => {
    await lay('mine/superglass-pack.json', BRINGS_SHAPES)
    expect(await pack('mine')).toMatchObject({ shapes: [], left: ['This pack says it brings shapes and has no folder "shapes" of its own: a shape is a file <id>.json in that folder.'] })
    await mkdir(path.join(root, 'elsewhere'), { recursive: true })
    await writeFile(path.join(root, 'elsewhere', 'router.json'), shape())
    await symlink(path.join(root, 'elsewhere'), path.join(packs, 'mine', 'shapes'))
    expect(await pack('mine')).toMatchObject({ shapes: [], left: ['"shapes" of this pack is a link, not a folder of its own: it was passed over.'] })
    expect(await shapes('mine', 'router')).toEqual([])
  })

  it('takes no shape of a folder with no small file: such a folder is a pack of icons', async () => {
    await lay('loose/router.svg')
    await lay('loose/shapes/router.json', shape())
    expect(await pack('loose')).toMatchObject({ icons: ['router'], shapes: [], left: ['1 folder inside was passed over: pictures are taken from the folder itself, not from folders inside it.'] })
    expect(await shapes('loose', 'router')).toEqual([])
  })

  it('hands nothing for a name that is not of the pack\'s own list, whatever path it spells, and 24 shapes in one request', async () => {
    await layShapes({ 'router.json': shape() })
    expect(await shapes('mine', '../shapes/router', 'router.json', './router', '__proto__', 'constructor', '')).toEqual([])
    const many = await fetch(shapesAddress('mine', Array.from({ length: PACK_LIMITS.asked + 1 }, (_, index) => `shape-${index}`)))
    expect(many.status).toBe(400)
    expect(await many.json()).toMatchObject({ error: 'One request hands 24 shapes at the most, and this one names 25: ask for the rest in a request of its own.' })
    expect((await fetch(shapesAddress('no-such', ['router']))).status).toBe(404)
  })

  it('moves a pack\'s mark when a shape\'s file changes, and when its picture comes', async () => {
    await layShapes({ 'router.json': shape() })
    const first = (await pack('mine')).mark
    await lay('mine/shapes/router.json', shape({ hint: 'Another sentence.' }))
    const second = (await pack('mine')).mark
    expect(second).not.toBe(first)
    await lay('mine/shapes/router.svg')
    expect((await pack('mine')).mark).not.toBe(second)
  })

  it('refuses a pack whose folder has a name that Windows keeps for a device, and one that goes by the name of the app: each brings nothing and says why', async () => {
    await cp(HELLO, path.join(packs, 'aux'), { recursive: true })
    await lay('named/superglass-pack.json', JSON.stringify({ ...JSON.parse(SMALL_FILE), name: ` ${NAME.display.toUpperCase()} ` }))
    await lay('named/icons/one.svg')
    expect(await pack('aux')).toMatchObject({ icons: [], shapes: [], faults: ['Windows keeps this folder\'s name for a device, so a pack cannot have it.'] })
    expect(await pack('named')).toMatchObject({ icons: [], shapes: [], faults: [`${NAME.display} is the app's own name. Give your pack another name.`] })
  })

  it('lists a pack that was installed with the row that the look showed, and hands its shapes and pictures', async () => {
    const look = lookAt(HELLO)
    const pack = 'refused' in look ? undefined : look.packs[0]
    if (!pack) throw new Error('the example is not one pack')
    expect(await writePack(startInstall(dir), pack, null)).toEqual({ ok: true, moved: null })

    const shown = ({ id, name, about, release, icons, shapes, faults }: PackRow): Partial<PackRow> => ({ id, name, about, release, icons, shapes, faults })
    const rows = (await listing()).packs
    expect(rows.map(shown)).toEqual([shown(pack.row)])
    expect(rows[0]).toMatchObject({ id: 'hello', icons: ['crate', 'lighthouse', 'router'], shapes: ['crate', 'router'], faults: [] })
    // An install writes a picture as the app writes it out, and the route hands what stands.
    const written = async (file: string): Promise<string> => asWritten(file, await readFile(path.join(HELLO, file))).toString()
    for (const { name, svg } of await icons('hello', ...rows[0].icons)) expect(svg).toBe(await written(`icons/${name}.svg`))
    const handed = await shapes('hello', ...rows[0].shapes)
    expect(handed.map(({ id, picture }) => ({ id, picture }))).toEqual([{ id: 'crate', picture: false }, { id: 'router', picture: true }])
    expect(handed[1].svg).toBe(await written('shapes/router.svg'))
  })

  it('keeps what the small file said beside the row of a pack that is read: its author, its license and its samples too', () => {
    expect(readPack(HELLO, 'hello').said).toMatchObject({ name: 'Hello pack', author: NAME.display, license: 'MIT', samples: ['router', 'crate'] })
  })
})

describe('where a pack came from: `from` of GET /api/packs', () => {
  const COMMIT = '1a2b3c4d'.repeat(5)
  const NOW = new Date('2026-12-13T08:00:00.000Z')
  const CAME: CameFrom = { from: readPackSource('octo/shapes@main') as PackSource, folder: 'uml', commit: COMMIT }
  const FROM = { host: 'github.com', owner: 'octo', repo: 'shapes', folder: 'uml', asked: 'main', commit: COMMIT, at: NOW.toISOString() }
  const noteFile = (id = 'hello'): string => path.join(packs, '.origin', `${id}.json`)
  let copies = 0

  /** The example pack under this id, written by the installer: from an address where `came` says where from, else as from a folder. `picture` is drawn in place of one of its pictures. */
  async function installed(id = 'hello', came: CameFrom | null = CAME, picture = ''): Promise<void> {
    copies += 1
    const folder = path.join(root, `from-${copies}`, id)
    await cp(HELLO, folder, { recursive: true })
    if (picture !== '') await writeFile(path.join(folder, 'icons', 'crate.svg'), picture)
    const look = lookAt(folder)
    if ('refused' in look) throw new Error('the copy of the example pack was not looked at')
    expect(await writePack(startInstall(dir), look.packs[0], null, NOW, came)).toEqual({ ok: true, moved: null })
  }

  /** The note of a pack as the reader of notes takes it. */
  async function noted(id = 'hello'): Promise<PackOrigin> {
    const read = readOrigin(await readFile(noteFile(id), 'utf8'))
    if (!read.ok) throw new Error(read.faults.join(' '))
    return read.origin
  }

  /** Lays a note by hand under the name of a pack. */
  async function layNote(text: string, id = 'hello'): Promise<void> {
    await mkdir(path.dirname(noteFile(id)), { recursive: true })
    await writeFile(noteFile(id), text)
  }

  const from = async (id = 'hello'): Promise<PackRow['from']> => (await pack(id)).from

  it('answers the parts of the note for a pack that was installed from an address, and null for one that was copied in or installed from a folder', async () => {
    await installed('hello')
    await installed('plain', null)
    await cp(HELLO, path.join(packs, 'copied'), { recursive: true })

    expect(await from('hello')).toEqual(FROM)
    expect(Object.keys((await from('hello')) ?? {})).toEqual(['host', 'owner', 'repo', 'folder', 'asked', 'commit', 'at'])
    expect([await from('plain'), await from('copied')]).toEqual([null, null])
    // The note changes nothing else of the row.
    const { from: _from, mark: _mark, id: _id, ...said } = await pack('hello')
    const { from: _none, mark: _other, id: _plain, ...plain } = await pack('plain')
    expect(said).toEqual(plain)
  })

  it('answers null once the pack is not the one that was installed: a byte of a picture changed with its size and its times kept, a picture more, a shape less, a file that the app does not take', async () => {
    const changes: Record<string, () => Promise<void>> = {
      'a byte changed': async () => {
        const file = path.join(packs, 'hello', 'icons', 'crate.svg')
        const [bytes, was] = [await readFile(file), await stat(file)]
        bytes[bytes.length - 3] ^= 1
        await writeFile(file, bytes)
        await utimes(file, was.atime, was.mtime)
        expect((await stat(file)).size).toBe(was.size)
        // The time is laid back to the millisecond: finer than that the system does not take one.
        expect(Math.abs((await stat(file)).mtimeMs - was.mtimeMs)).toBeLessThan(2)
      },
      'a picture more': () => lay('hello/icons/more.svg'),
      'a shape less': () => rm(path.join(packs, 'hello', 'shapes', 'router.json')),
      'a file that is not taken': () => lay('hello/README.md', '# Hello'),
      'a folder inside': () => mkdir(path.join(packs, 'hello', 'icons', 'more')),
    }
    for (const [what, change] of Object.entries(changes)) {
      await rm(packs, { recursive: true, force: true })
      await installed()
      expect(await from(), what).toEqual(FROM)
      await change()
      expect(await from(), what).toBeNull()
    }
    // A name with a dot first is passed over by every reader of a pack, and by this one.
    await rm(packs, { recursive: true, force: true })
    await installed()
    await lay('hello/.DS_Store', 'x')
    expect(await from()).toEqual(FROM)
  })

  it('believes a note only where its rows are the files: not with a row more or a row less, not the note of another pack under this name, and not a note that its reader refuses', async () => {
    await installed('hello')
    await installed('other', { ...CAME, folder: 'other' }, SVG)
    const note = await noted()
    const more = { path: 'icons/ghost.svg', bytes: 1, sha256: 'ab'.repeat(32) }
    const texts: Record<string, string | null> = {
      'a row more': writeOrigin({ ...note, files: [...note.files, more] }),
      'a row less': writeOrigin({ ...note, files: note.files.slice(1) }),
      'another count of bytes': writeOrigin({ ...note, files: note.files.map((file, at) => (at === 0 ? { ...file, bytes: file.bytes + 1 } : file)) }),
      'a later version': (await readFile(noteFile(), 'utf8')).replace('"version": 1', '"version": 2'),
      'no JSON': '{',
    }
    for (const [what, text] of Object.entries(texts)) {
      expect(text, what).not.toBeNull()
      await layNote(text ?? '')
      expect(await from(), what).toBeNull()
    }
    // The note of another pack, whole, under this pack's name: one picture of that pack is drawn otherwise.
    await layNote(await readFile(noteFile('other'), 'utf8'))
    expect(await from()).toBeNull()
    expect(await from('other')).toEqual({ ...FROM, folder: 'other' })
  })

  it('takes no file of a pack for a note: a pack that was copied in with .origin/<id>.json, <id>.json, origin.json and .origin.json in its own folder, each a whole note of its files, says nothing', async () => {
    await installed()
    const text = await readFile(noteFile(), 'utf8')
    await rm(path.join(packs, '.origin'), { recursive: true })
    for (const name of ['.origin/hello.json', 'hello.json', 'origin.json', '.origin.json']) await lay(`hello/${name}`, text)

    expect(await from()).toBeNull()
    expect((await listing()).packs.map((row) => row.id)).toEqual(['hello'])
  })

  it('reads no note through a link, and none that is a link, a folder, a pipe or past its bound: the pack says nothing, and the list is answered', async () => {
    await installed()
    const text = await readFile(noteFile(), 'utf8')
    const elsewhere = path.join(root, 'elsewhere')
    await rm(elsewhere, { recursive: true, force: true })
    await mkdir(elsewhere)
    await writeFile(path.join(elsewhere, 'hello.json'), text)
    const laid: Record<string, () => Promise<void>> = {
      'packs/.origin is a link': () => symlink(elsewhere, path.join(packs, '.origin')),
      'packs/.origin is a file': () => writeFile(path.join(packs, '.origin'), text),
      'the note is a link': async () => (await mkdir(path.join(packs, '.origin')), await symlink(path.join(elsewhere, 'hello.json'), noteFile())),
      'the note is a folder': async () => void (await mkdir(noteFile(), { recursive: true })),
      'the note is a pipe': async () => (await mkdir(path.join(packs, '.origin')), void execFileSync('mkfifo', [noteFile()])),
      'the note is past its bound': () => layNote(text.padEnd(ORIGIN_LIMITS.bytes + 1, ' ')),
    }
    for (const [what, lays] of Object.entries(laid)) {
      await rm(path.join(packs, '.origin'), { recursive: true, force: true })
      await lays()
      const files = await opened(async () => expect(await from(), what).toBeNull())
      expect(files.filter((file) => file.includes('.origin') || file.startsWith(elsewhere)), what).toEqual([])
    }
    // The same note at its bound, a plain file in a folder of its own, is believed.
    await rm(path.join(packs, '.origin'), { recursive: true, force: true })
    await layNote(text.padEnd(ORIGIN_LIMITS.bytes, ' '))
    expect(await from()).toEqual(FROM)
  })

  it('asks one question more for a pack with no note and opens nothing more; opens each file of a pack with a note once; and asks no note of a folder that it does not read as a pack', async () => {
    await installed('hello')
    await installed('plain', null)
    await symlink(path.join(packs, 'plain'), path.join(packs, 'linked'))
    await layNote(await readFile(noteFile(), 'utf8'), 'linked')
    const inPacks = (file: string): string => path.relative(packs, file)
    const ofNotes = (names: string[]): string[] => names.map(inPacks).filter((name) => name.startsWith('.origin')).sort()

    let rows: PackRow[] = []
    const names = await askedWhatItIs(async () => void (rows = (await listing()).packs))
    expect(rows.map((row) => [row.id, row.from === null])).toEqual([['hello', false], ['linked', true], ['plain', true]])
    // One question for the pack with no note; for the one with a note, that question and what packs/.origin is. None for the link.
    expect(ofNotes(names)).toEqual(['.origin', '.origin/hello.json', '.origin/plain.json'])

    // The list above summed the pictures of the pack with a note; this one opens of each pack what a list opens of a pack with no note.
    const files = (await opened(() => listing())).map(inPacks)
    expect(files.filter((file) => file.startsWith('hello/')).sort()).toEqual(['hello/shapes/crate.json', 'hello/shapes/router.json', 'hello/superglass-pack.json'])
    expect(files.filter((file) => file.startsWith('.origin'))).toEqual(['.origin/hello.json'])
    // The pack with no note: the files that a list opened before, the small file and the shapes, and no picture.
    expect(files.filter((file) => file.startsWith('plain/')).sort()).toEqual(['plain/shapes/crate.json', 'plain/shapes/router.json', 'plain/superglass-pack.json'])
  })

  /** What one list opens of the pack `hello` and of its note, as paths in packs/, with where the list says the pack came from. */
  async function listOpens(): Promise<{ files: string[]; from: PackRow['from'] }> {
    let rows: PackRow[] = []
    const files = await opened(async () => void (rows = (await listing()).packs))
    const ofHello = files.map((file) => path.relative(packs, file)).filter((file) => file.startsWith('hello/') || file.startsWith('.origin'))
    return { files: ofHello.sort(), from: rows.find((row) => row.id === 'hello')?.from ?? null }
  }
  /** What a list opens of a pack with a note whose pictures it summed before: the note, the small file and the shapes. */
  const NO_PICTURE = ['.origin/hello.json', 'hello/shapes/crate.json', 'hello/shapes/router.json', 'hello/superglass-pack.json']
  const CRATE = 'hello/icons/crate.svg'
  const everyFile = async (): Promise<string[]> => ['.origin/hello.json', ...(await noted()).files.map((file) => `hello/${file.path}`)].sort()

  it('opens no picture of a pack with a note at a second list; opens a picture again once it was written over with its size kept, and answers null; and opens it once more when its bytes are laid back, and answers the parts again', async () => {
    await installed()
    expect(await listOpens()).toEqual({ files: await everyFile(), from: FROM })
    expect(await listOpens()).toEqual({ files: NO_PICTURE, from: FROM })

    // Each write lays the time of writing to a value of its own: no row leans on the clock for files.
    const file = path.join(packs, CRATE)
    const [bytes, was] = [await readFile(file), await stat(file)]
    const other = Buffer.from(bytes)
    other[other.length - 3] ^= 1
    await writeFile(file, other)
    await utimes(file, was.atime, new Date(was.mtimeMs + 5_000))
    expect(await listOpens()).toEqual({ files: [...NO_PICTURE, CRATE].sort(), from: null })
    expect(await listOpens()).toEqual({ files: NO_PICTURE, from: null })

    await writeFile(file, bytes)
    await utimes(file, was.atime, new Date(was.mtimeMs + 10_000))
    expect(await listOpens()).toEqual({ files: [...NO_PICTURE, CRATE].sort(), from: FROM })
    expect(await listOpens()).toEqual({ files: NO_PICTURE, from: FROM })
  })

  it('opens a picture again that is another file of the same size, with the same time of writing, under the same name', async () => {
    await installed()
    await listOpens()
    expect(await listOpens()).toEqual({ files: NO_PICTURE, from: FROM })

    const file = path.join(packs, CRATE)
    const [another, was] = [path.join(root, 'another.svg'), await stat(file)]
    await writeFile(another, await readFile(file))
    await utimes(another, was.atime, was.mtime)
    await rename(another, file)

    expect(await listOpens()).toEqual({ files: [...NO_PICTURE, CRATE].sort(), from: FROM })
  })

  it('keeps no sum of a pack that a list did not name: once the pack is back in packs/ with the same files, a list opens its pictures again', async () => {
    await installed()
    await listOpens()
    expect(await listOpens()).toEqual({ files: NO_PICTURE, from: FROM })

    const away = path.join(root, 'away')
    await rm(away, { recursive: true, force: true })
    await rename(path.join(packs, 'hello'), away)
    expect((await listing()).packs).toEqual([])
    await rename(away, path.join(packs, 'hello'))

    expect(await listOpens()).toEqual({ files: await everyFile(), from: FROM })
  })

  it('asks no note where one pack is asked for its pictures or its shapes, whatever lies under packs/.origin', async () => {
    await installed()
    const names = await askedWhatItIs(async () => {
      expect((await icons('hello', 'crate')).map((icon) => icon.name)).toEqual(['crate'])
      expect((await shapes('hello', 'crate')).map((shape) => shape.id)).toEqual(['crate'])
    })
    expect(names.filter((name) => name.includes('.origin'))).toEqual([])
  })
})

describe('the page of a pack: GET /api/packs/<id>/page', () => {
  const pageAddress = (id: string): string => `${base}/api/packs/${encodeURIComponent(id)}/page`

  it('hands the card of the example pack and its two shapes, each with its name, what it is for and whether it has a picture, and no text of a picture', async () => {
    await cp(HELLO, path.join(packs, 'hello'), { recursive: true })
    const response = await fetch(pageAddress('hello'))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    const text = await response.text()
    expect(text).not.toContain('<svg')
    const { card, shapes } = JSON.parse(text) as InstalledPack
    expect(card).toMatchObject({ id: 'hello', name: 'Hello pack', release: '1.0.0', author: 'Superglass', license: 'MIT', shapes: 2, icons: 3, faults: [] })
    expect(shapes.map(({ id, picture }) => [id, picture])).toEqual([['crate', false], ['router', true]])
    expect(shapes.every(({ name, hint }) => name !== '' && hint !== '')).toBe(true)
    expect(pageOf(readPack(path.join(packs, 'hello'), 'hello'))).toEqual({ card, shapes })
  })

  it('hands the card with its faults and no shape for a pack that is not read', async () => {
    await lay('broken/superglass-pack.json', '{ no json')
    await lay('broken/shapes/one.json', JSON.stringify({ name: 'One', hint: 'A shape', group: 'Agents', kind: 'hexagon' }))
    const { card, shapes } = (await (await fetch(pageAddress('broken'))).json()) as InstalledPack
    expect(card.faults).toHaveLength(1)
    expect(shapes).toEqual([])
  })

  it('answers 404 for whatever is no listed name, 403 to another page before anything is looked up and 405 to another method, and opens nothing outside the pack', async () => {
    await cp(HELLO, path.join(packs, 'hello'), { recursive: true })
    await writeFile(path.join(dir, 'outside.json'), '{}')
    const files = await opened(async () => {
      for (const id of ['HELLO', 'hello/', '.origin', '..', '../outside', 'hello/../hello', '']) expect((await fetch(pageAddress(id))).status, id).toBe(404)
      expect((await fetch(`${base}/api/packs/hello/page/more`)).status).toBe(404)
      expect(await statusFrom({ 'Sec-Fetch-Site': 'cross-site' }, '/api/packs/hello/page')).toBe(403)
      expect(await statusFrom({ 'Sec-Fetch-Site': 'cross-site' }, '/api/packs/no-such/page')).toBe(403)
      expect((await fetch(pageAddress('hello'), { method: 'POST' })).status).toBe(405)
      expect((await fetch(`${pageAddress('hello')}?${Array.from({ length: PACK_LIMITS.asked + 1 }, (_, index) => `name=n${index}`).join('&')}`)).status).toBe(200)
    })
    expect(files.filter((file) => !file.startsWith(path.join(packs, 'hello')) && file !== packs)).toEqual([])
  })

  it('only reads: the folder of the workspace holds the same names after a page as before', async () => {
    await cp(HELLO, path.join(packs, 'hello'), { recursive: true })
    const names = async (): Promise<string[]> => (await readdir(dir, { recursive: true })).toSorted()
    const before = await names()
    await fetch(pageAddress('hello'))
    await fetch(pageAddress('no-such'))
    expect(await names()).toEqual(before)
  })
})

describe('the look at the pictures of a pack, which a check of a folder takes', () => {
  const SMALL_FILE = JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Look', brings: { icons: { contract: 1 }, shapes: { contract: 1 } } })
  const SHAPE = JSON.stringify({ name: 'Gate', hint: 'Lets a request in', group: 'Agents', kind: 'hexagon' })
  /** A picture with nothing in it that the app draws. */
  const EMPTY = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><title>nothing</title></svg>'
  const NOTHING_DRAWS = 'It has no element that draws: no path, rect, circle, ellipse, line, polyline or polygon.'
  const redrawn = (file: string): string => `"${file}" is not written in the artwork format: the app redraws such a picture if it can. Open the pack in My shapes to see it.`
  const picture = (inside: string, box = '0 0 64 64'): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${inside}</svg>`
  const RECT = '<rect x="8" y="8" width="48" height="48" fill="#2f6fde"/>'
  const look = (id: string, bytesAt = bytesOf): ReturnType<typeof picturesNotDrawn> => picturesNotDrawn(readPack(path.join(packs, id), id), bytesAt)

  it('says nothing of pictures that the app draws, and names by their files those that it does not: of "icons" and of shapes', async () => {
    await lay('look/superglass-pack.json', SMALL_FILE)
    await lay('look/icons/fine.svg')
    await lay('look/icons/empty.svg', EMPTY)
    await lay('look/shapes/gate.json', SHAPE)
    await lay('look/shapes/gate.svg', EMPTY)
    await lay('look/shapes/door.json', SHAPE)
    await lay('look/shapes/door.svg')
    expect(look('look')).toEqual({
      icons: ['empty'],
      shapes: ['gate'],
      left: [`"icons/empty.svg" is not drawn: ${NOTHING_DRAWS}`, `"shapes/gate.svg" is not drawn: ${NOTHING_DRAWS}`],
      redrawn: [],
    })
    // The reader of the pack is not turned by the look: the list of packs takes the pictures as before.
    expect(await pack('look')).toMatchObject({ icons: ['empty', 'fine'], shapes: ['door', 'gate'], left: [], faults: [] })
  })

  it('opens each picture once, within the bound of a pack\'s picture, and no other file', async () => {
    await lay('counted/superglass-pack.json', SMALL_FILE)
    for (let at = 0; at < 40; at++) await lay(`counted/icons/p${at}.svg`)
    await lay('counted/shapes/gate.json', SHAPE)
    await lay('counted/shapes/gate.svg')
    const asked: [string, number][] = []
    look('counted', (file, most) => {
      asked.push([path.relative(path.join(packs, 'counted'), file), most])
      return bytesOf(file, most)
    })
    // The 41 pictures, each once, and nothing else of the pack.
    expect(asked).toHaveLength(41)
    expect(new Set(asked.map(([file]) => file)).size).toBe(41)
    expect(asked.every(([file, most]) => file.endsWith('.svg') && most === PACK_LIMITS.svgBytes)).toBe(true)
  })

  it('says of a picture that cannot be opened as it was listed that it cannot be read, and of bytes that begin no element that draws that nothing draws, at once', async () => {
    await lay('odd/gone.svg')
    await lay('odd/bytes.svg', Uint8Array.from([0x3c, 0x73, 0x76, 0x67, 0x3e, 0xc3, 0x28]))
    await lay('odd/nought.svg', Uint8Array.from([0x3c, 0x73, 0x76, 0x67, 0x3e, 0x00]))
    const read = readPack(path.join(packs, 'odd'), 'odd')
    await rm(path.join(packs, 'odd', 'gone.svg'))
    expect(picturesNotDrawn(read).left).toEqual([`"bytes.svg" is not drawn: ${NOTHING_DRAWS}`, '"gone.svg" is not drawn: It cannot be read.', `"nought.svg" is not drawn: ${NOTHING_DRAWS}`])
  })

  it('never says is not drawn of a picture that the page redraws: each gets a sentence of another kind, and none is left out', async () => {
    await lay('redrawn/outline.svg', picture('<path d="M8 8L56 56" fill="none" stroke="currentColor"/>'))
    await lay('redrawn/small.svg', picture('<rect width="4" height="4" fill="#2f6fde"/>', '0 0 4 4'))
    await lay('redrawn/nought.svg', picture(`<!-- ${String.fromCodePoint(0)} -->${RECT}<title>made up</title>`))
    await lay('redrawn/linked.svg', picture(`<a href="#top">${RECT}</a>`))
    expect(look('redrawn')).toEqual({ icons: [], shapes: [], left: [], redrawn: ['linked.svg', 'nought.svg', 'outline.svg', 'small.svg'].map(redrawn) })
  })

  describe('of a picture that is written in the artwork format and says something past it', () => {
    /** A kind of what such a picture says: why it may not show as it is written, and what the app does with it. */
    type Kind = readonly [because: string, then: string]
    const ROOT_SETS_MORE: Kind = ['its svg element sets more than the artwork format reads', 'the app redraws such a picture if it can.']
    const SVG_INSIDE: Kind = ['it has an svg element inside its own', 'the app reads such a picture its own way, and what that element holds may be drawn or left out.']
    const HAS_CDATA: Kind = ['it has a CDATA section', 'the app reads such a picture its own way. What the section holds may be drawn or left out, or no shape may come of it.']
    const SAID_OF_IT = 'may not show as it is written'
    const saysMore = (file: string, [because, then]: Kind): string => `"${file}" ${SAID_OF_IT}, because ${because}: ${then} Open the pack in My shapes to see it.`
    /** A picture of the format whose root says `says` beside its box. */
    const rooted = (says: string, inside = RECT): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" ${says}>${inside}</svg>`
    const INSIDE = `<svg display="none">${RECT}</svg>`
    const SECTION = `<![CDATA[${RECT}]]>`
    const VEILED: [file: string, text: string, kind: Kind][] = [
      ['a-display.svg', rooted('display="none"'), ROOT_SETS_MORE],
      ['b-visibility.svg', rooted('visibility="hidden"'), ROOT_SETS_MORE],
      ['c-opacity.svg', rooted('opacity="0"'), ROOT_SETS_MORE],
      ['d-style.svg', rooted('style="display:none"'), ROOT_SETS_MORE],
      ['e-fill.svg', rooted('fill="none"'), ROOT_SETS_MORE],
      ['f-inside.svg', picture(INSIDE), SVG_INSIDE],
      ['g-section.svg', picture(SECTION), HAS_CDATA],
    ]

    it('says to look at it in the app, with the reason: one line each, none left out and none counted off', async () => {
      for (const [file, text] of VEILED) await lay(`veiled/${file}`, text)
      expect(look('veiled')).toEqual({ icons: [], shapes: [], left: [], redrawn: VEILED.map(([file, , kind]) => saysMore(file, kind)) })
      expect(await pack('veiled')).toMatchObject({ icons: VEILED.map(([file]) => path.basename(file, '.svg')), left: [], faults: [] })
    })

    it('says one line with the first reason of the three where several hold', async () => {
      await lay('several/root-first.svg', rooted('opacity="0"', `${INSIDE}${SECTION}`))
      await lay('several/then-inside.svg', picture(`${SECTION}${INSIDE}`))
      expect(look('several').redrawn).toEqual([saysMore('root-first.svg', ROOT_SETS_MORE), saysMore('then-inside.svg', SVG_INSIDE)])
    })

    it('says of an outline icon whose root says fill none and a stroke to look at it, and leaves nothing out', async () => {
      await lay('outlined/ring.svg', rooted('fill="none" stroke="#1f2937" stroke-width="4"', '<circle cx="32" cy="32" r="20"/>'))
      expect(look('outlined')).toEqual({ icons: [], shapes: [], left: [], redrawn: [saysMore('ring.svg', ROOT_SETS_MORE)] })
    })

    it('says nothing of a picture whose root says harmless attributes alone, of one with the marks of the format, and of one whose comment holds the letters of the three', async () => {
      await lay('plain/harmless.svg', rooted('width="64" height="64" id="tile" class="tile"'))
      await lay('plain/marked.svg', rooted('data-height="12" data-label="face"', RECT.replace('<rect', '<rect data-role="body"')))
      await lay('plain/comment.svg', picture(`<!-- <svg fill="none"> ${SECTION} -->${RECT}`))
      expect(look('plain')).toEqual({ icons: [], shapes: [], left: [], redrawn: [] })
    })

    it('keeps the old sentence of a picture that is not written in the format, whatever its root says', async () => {
      await lay('not-format/outline.svg', rooted('opacity="0"', '<path d="M8 8L56 56" fill="none" stroke="currentColor"/>'))
      expect(look('not-format').redrawn).toEqual([redrawn('outline.svg')])
    })

    it('says no word of the picture: no name and no value of what its root says', async () => {
      await lay('quiet/root.svg', rooted('some-word="kept-apart"'))
      const found = look('quiet')
      expect(found.redrawn).toEqual([saysMore('root.svg', ROOT_SETS_MORE)])
      expect(JSON.stringify(found)).not.toMatch(/kept-apart|some-word/)
    })

    it('says each kind within the room of a sentence of a row, and of a name of the most marks, each drawn as nothing and said by its number', async () => {
      for (const [file, text] of VEILED) await lay(`room-each/${file}`, text)
      look('room-each').redrawn.forEach((said, at) => expect(said.length - `"${VEILED[at][0]}"`.length, said).toBeLessThanOrEqual(220))
      const name = `${String.fromCodePoint(0x200d).repeat(PACK_LIMITS.fileName)}.svg`
      await lay(`room/${name}`, rooted('opacity="0"'))
      const [line] = look('room').redrawn
      const named = `"${'\\u200d'.repeat(PACK_LIMITS.fileName)}.svg"`
      expect(line.startsWith(named)).toBe(true)
      expect(line.length - named.length).toBeLessThanOrEqual(220)
      expect(line.length).toBeLessThanOrEqual(PACK_LIMITS.sentence)
    })

    it('says it of no picture of an example pack that ships, and no picture of them says anything past the format, so the look says of them what it said', async () => {
      let pictures = 0
      const examples = path.dirname(HELLO)
      for (const entry of await readdir(examples, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const at = path.join(examples, entry.name)
        expect(picturesNotDrawn(readPack(at, entry.name)).redrawn.filter((line) => line.includes(SAID_OF_IT)), at).toEqual([])
        for (const file of (await readdir(at, { recursive: true })).filter((one) => one.endsWith('.svg'))) {
          expect(saysPastFormat(await readFile(path.join(at, file), 'utf8')), path.join(at, file)).toBeNull()
          pictures += 1
        }
      }
      expect(pictures).toBeGreaterThan(0)
    })
  })

  it('is sure of a picture that the count of its text refuses before any parser is asked: a DOCTYPE that declares an element', async () => {
    await lay('declares/d.svg', `<!DOCTYPE svg [<!ENTITY r "<rect width='8' height='8'/>">]>${picture(`${RECT}<text>&r;</text>`)}`)
    expect(look('declares')).toEqual({ icons: ['d'], shapes: [], left: ['"d.svg" is not drawn: The app does not read it: its DOCTYPE declares more than names for plain texts.'], redrawn: [] })
  })

  it('says the name of a picture whole, so that two long names are told apart', async () => {
    const [one, other] = ['a', 'b'].map((end) => `${'n'.repeat(70)}${end}.svg`)
    await lay(`long/${one}`, EMPTY)
    await lay(`long/${other}`, EMPTY)
    expect(look('long').left).toEqual([one, other].map((file) => `"${file}" is not drawn: ${NOTHING_DRAWS}`))
  })

  it('says no tag and no attribute of a picture, also where the picture is a second name of a file outside the pack', async () => {
    const outside = path.join(dir, 'outside-the-pack.svg')
    await writeFile(outside, picture('<kept-apart some-word="1"/><rect width="8" height="8" some-word="2"/>'))
    await lay('second-name/fine.svg')
    fs.linkSync(outside, path.join(packs, 'second-name', 'other.svg'))
    const said = JSON.stringify(look('second-name'))
    expect(said).toContain('other.svg')
    expect(said).not.toMatch(/kept-apart|some-word/)
  })

  it('says a picture whose name is no UTF-8 text as that, not as a file that is not .svg', async () => {
    await lay('raw-name/fine.svg')
    fs.writeFileSync(Buffer.concat([Buffer.from(path.join(packs, 'raw-name', 'a')), Buffer.from([0xff]), Buffer.from('.svg')]), SVG)
    expect(readPack(path.join(packs, 'raw-name'), 'raw-name').row).toMatchObject({ icons: ['fine'], left: ['1 picture was left: its name is not UTF-8 text.'] })
  })

  itByTheClock('looks at a pack of 400 pictures in under two seconds', async () => {
    const drawing = await readFile(path.join(HELLO, 'shapes', 'router.svg'), 'utf8')
    for (let at = 0; at < 400; at++) await lay(`many/p${at}.svg`, drawing)
    const read = readPack(path.join(packs, 'many'), 'many')
    expect(read.pictures.size).toBe(400)
    // Where the row was written the quickest of three took 33 ms, and the first look 55 ms.
    expect(quickestOf(3, () => picturesNotDrawn(read))).toBeLessThan(2_000)
    expect(picturesNotDrawn(read)).toEqual({ icons: [], shapes: [], left: [], redrawn: [] })
  })
})
