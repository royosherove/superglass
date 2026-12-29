import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../../server/app'
import type { RunningServer } from '../../server/app'
import { sha256 } from '../../src/files/sha256'
import { fileWords, sizeWords } from '../../src/files/words'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { COMMANDS, run } from '../run'

/** `superglass files`: the workspace's store from the command line, through a real server and straight into a folder. */

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 9])
const HASH = sha256(PNG)

let root: string
let photo: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-files-'))
  photo = path.join(root, 'photo.png')
  await writeFile(photo, PNG)
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir: path.join(root, 'served'), port: 0, appDir })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** An Io that says nothing, for the commands that only set a case up. */
function quiet(): Io {
  return { out: () => undefined, err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
}

/** How long the commands of these cases read a pipe for: a twentieth of a second. */
const PIPE_WITHIN = 50

async function files(...args: string[]): Promise<{ code: number; out: string; err: string; json: () => any }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: root,
    pipeWithin: PIPE_WITHIN,
  }
  const code = await run(['files', ...args], io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

describe.each([
  ['through a server', () => ['--server', running.url], () => path.join(root, 'served')],
  ['on a folder, with no server', () => ['--dir', path.join(root, 'folder')], () => path.join(root, 'folder')],
])('superglass files %s', (_how, where, dir) => {
  it('stores a file and prints its card: new, the type by its bytes, the size, the hash', async () => {
    const ran = await files('add', './photo.png', ...where())
    expect(ran).toMatchObject({ code: EXIT.ok, out: `New: "photo.png", image/png, 17 bytes (17 bytes)\n${HASH}` })
    expect(await readdir(path.join(dir(), 'files'))).toEqual([HASH])
  })

  it('says "Already here" for the same bytes, whatever they are called, and the store holds one file', async () => {
    const ran = await files('add', photo, '--name', 'Team photo.png', '--json', ...where())
    expect(ran.json()).toMatchObject({ hash: HASH, bytes: PNG.length, type: 'image/png', name: 'Team photo.png', known: true })
    expect(await readdir(path.join(dir(), 'files'))).toEqual([HASH])
  })

  it('lists the store', async () => {
    const ran = await files(...where())
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toContain(`${HASH}  image/png  17 bytes`)
    expect(ran.out).toContain('1 file, 17 bytes of 2 GB')
  })

  it('says of the store the sum that its bound is held against: what an upload that was broken off left counts too', async () => {
    const left = path.join(dir(), 'files', '.0123456789abcdef.tmp')
    await writeFile(left, new Uint8Array(3000))
    try {
      const ran = await files('--json', ...where())
      expect(ran.json()).toMatchObject({ files: [{ hash: HASH, bytes: PNG.length }], bytes: PNG.length + 3000 })
      expect((await files(...where())).out).toContain(`1 file, ${sizeWords(PNG.length + 3000)} of 2 GB`)
    } finally {
      await rm(left)
    }
  })

  it('refuses a new file when the store is full, and names where the store\'s bound is set', async () => {
    const other = path.join(root, 'other.bin')
    await writeFile(other, new Uint8Array([1, 2, 3, 4]))
    process.env.SUPERGLASS_MAX_FILES = '0.00001'
    try {
      const ran = await files('add', other, ...where())
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toContain("This workspace's files are full (10 bytes). More room: SUPERGLASS_MAX_FILES or the server's --max-files, in MB.")
    } finally {
      delete process.env.SUPERGLASS_MAX_FILES
    }
  })
})

describe.each([
  ['through a server', () => ['--server', running.url], () => path.join(root, 'served')],
  ['on a folder, with no server', () => ['--dir', path.join(root, 'folder')], () => path.join(root, 'folder')],
])('superglass files add --diagram %s', (how, where, dir) => {
  const id = how === 'through a server' ? 'shown-served' : 'shown-folder'

  it('stores the file and adds a picture shape whose file names its entry; the diagram holds no bytes', async () => {
    expect(await run(['new', id, ...where()], quiet())).toBe(EXIT.ok)
    const ran = await files('add', './photo.png', '--diagram', id, '--label', 'Team photo', '--json', ...where())
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.json()).toMatchObject({ hash: HASH, type: 'image/png', id, results: [{ op: 'addShape' }] })
    const saved = JSON.parse(await readFile(path.join(dir(), `${id}.superglass.json`), 'utf8'))
    expect(saved.files).toEqual({ f1: { name: 'photo.png', type: 'image/png', bytes: PNG.length, hash: HASH } })
    expect(Object.values(saved.nodes)).toMatchObject([{ kind: 'image', label: 'Team photo', file: 'f1' }])
  })

  it('uses the same entry for the same file added again, and names the shape after the file', async () => {
    const ran = await files('add', './photo.png', '--diagram', id, ...where())
    expect(ran.out).toContain(`Already here: "photo.png", image/png, 17 bytes (17 bytes)\n${HASH}`)
    const saved = JSON.parse(await readFile(path.join(dir(), `${id}.superglass.json`), 'utf8'))
    expect(Object.keys(saved.files)).toEqual(['f1'])
    expect(Object.values(saved.nodes).map((node) => [(node as { label: string }).label, (node as { file: string }).file])).toEqual([['Team photo', 'f1'], ['photo.png', 'f1']])
  })
})

describe('superglass files add --diagram with a diagram that is a file of its own', () => {
  it('keeps the bytes inside the diagram, with their true type, and stores nothing', async () => {
    const alone = path.join(root, 'alone.superglass.json')
    expect(await run(['new', 'Alone', '--file', alone], quiet())).toBe(EXIT.ok)
    const ran = await files('add', './photo.png', '--diagram', alone)
    expect(ran.code).toBe(EXIT.ok)
    const saved = JSON.parse(await readFile(alone, 'utf8'))
    expect(saved.files.f1).toMatchObject({ name: 'photo.png', type: 'image/png', bytes: PNG.length, hash: HASH })
    expect(saved.files.f1.data).toBe(`data:image/png;base64,${Buffer.from(PNG).toString('base64')}`)
  })

  it('refuses a file over 2 MB with the sentence that names the bound', async () => {
    const alone = path.join(root, 'alone.superglass.json')
    const large = path.join(root, 'spec.pdf')
    await writeFile(large, Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(3 * 1024 * 1024)]))
    const ran = await files('add', large, '--diagram', alone)
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toContain('"spec.pdf" is 3 MB. Without the Superglass server a drawing keeps files up to 2 MB inside itself.')
    expect(ran.err).not.toContain('ops[0]')
  })
})

/** The first 24 bytes of a PNG of this size: its signature and the head of IHDR. */
function pngOf(width: number, height: number): Uint8Array {
  const head = new Uint8Array(24)
  head.set(PNG.subarray(0, 16))
  const view = new DataView(head.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return head
}

describe('superglass files add --diagram: a picture by its path', () => {
  it('gives the shape the picture’s own proportions, read from the file’s header', async () => {
    await writeFile(path.join(root, 'wide.png'), pngOf(800, 400))
    expect(await run(['new', 'proportions', '--server', running.url], quiet())).toBe(EXIT.ok)
    const ran = await files('add', './wide.png', '--diagram', 'proportions', '--server', running.url)
    expect(ran.code).toBe(EXIT.ok)
    const saved = JSON.parse(await readFile(path.join(root, 'served', 'proportions.superglass.json'), 'utf8'))
    expect(Object.values(saved.nodes)).toMatchObject([{ kind: 'image', size: { width: 320, depth: 160 } }])
  })

  it('refuses a picture of more than 4096 px on a side, by its name, and stores nothing', async () => {
    const before = await readdir(path.join(root, 'served', 'files'))
    await writeFile(path.join(root, 'wall.png'), pngOf(9000, 100))
    const ran = await files('add', './wall.png', '--diagram', 'proportions', '--server', running.url)
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toContain('"wall.png" is 9000 px wide. A picture is at most 4096 px on a side.')
    expect(await readdir(path.join(root, 'served', 'files'))).toEqual(before)
  })

  it('refuses a picture of more than 8 MB', async () => {
    const heavy = path.join(root, 'heavy.png')
    await writeFile(heavy, pngOf(100, 100))
    await truncate(heavy, 9 * 1024 * 1024)
    const ran = await files('add', heavy, '--diagram', 'proportions', '--server', running.url)
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toContain('"heavy.png" is 9 MB. A picture is at most 8 MB.')
  })
})

describe('superglass files add: what is refused before anything is sent', () => {
  it('refuses a file over 32 MB with the sentence', async () => {
    const big = path.join(root, 'big.glb')
    await writeFile(big, '')
    await truncate(big, 33 * 1024 * 1024)
    const ran = await files('add', big, '--server', running.url)
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toContain('"big.glb" is 33 MB. Superglass takes files up to 32 MB.')
  })

  it('says a path that names no file', async () => {
    const ran = await files('add', './nothing.png', '--server', running.url)
    expect(ran.code).toBe(EXIT.notFound)
    expect(ran.err).toContain(`There is no file at ${path.join(root, 'nothing.png')}.`)
  })

  it.skipIf(process.platform === 'win32')('ends on a pipe that nobody writes to with one sentence, as on a device', async () => {
    const pipe = path.join(root, 'nobody.png')
    execFileSync('mkfifo', [pipe])
    const ran = await files('add', pipe, '--server', running.url)
    expect([ran.code, ran.out]).toEqual([EXIT.notFound, ''])
    expect(ran.err).toContain(`${pipe} is a pipe that nobody finished writing to within 0.05 seconds, not a file.`)
  })

  it('says how the command is used when the word after it is not "add"', async () => {
    const ran = await files('remove', 'x')
    expect(ran.code).toBe(EXIT.usage)
  })

  it('says that --label goes with --diagram', async () => {
    const ran = await files('add', './photo.png', '--label', 'Team photo', '--server', running.url)
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err).toContain('--label names the shape that --diagram adds')
  })
})

describe('the sentence of a full store', () => {
  it.each(['serve', 'start'])('names an option that "%s", which starts a server, takes: in the page and on the command line', (name) => {
    const options = Object.keys(COMMANDS.find((command) => command.name === name)?.options ?? {})
    for (const where of ['page', 'commandLine'] as const) expect(options).toContain(/--([a-z-]+)/.exec(fileWords.storeFull(10, where))?.[1])
  })
})
