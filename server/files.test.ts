import { chmod, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FileCard } from '../src/files/card'
import { FILE_LIMITS } from '../src/files/limits'
import { sha256 } from '../src/files/sha256'
import { fileWords } from '../src/files/words'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { DOWNLOAD_ONLY, storedPath } from './files'

let root: string
let dir: string
let running: RunningServer
let base: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-files-'))
  dir = path.join(root, 'diagrams')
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

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82])
const HTML = '<!doctype html><script>fetch("/api/diagrams").then(() => alert(document.domain))</script>'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(document.domain)</script><image href="https://example.com/track.png"/></svg>'

const text = (value: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(value)

/** Bytes that no other case of this file sends, so that each case meets the store on its own. */
function unlike(seed: number, length = 64): Uint8Array<ArrayBuffer> {
  return Uint8Array.from({ length }, (_, i) => (seed * 31 + i * 7) % 251)
}

async function upload(body: Uint8Array<ArrayBuffer> | string, name = 'file.bin', headers: Record<string, string> = {}): Promise<{ status: number; card: FileCard; error?: string }> {
  const response = await fetch(`${base}/api/files?name=${encodeURIComponent(name)}`, { method: 'POST', body, headers })
  const answer = (await response.json()) as FileCard & { error?: string }
  return { status: response.status, card: answer, error: answer.error }
}

const stored = async (): Promise<string[]> => (await readdir(path.join(dir, 'files'))).sort()

describe('an upload', () => {
  it('answers 201 with the card: the hash this server reckoned, the size, the type by the first bytes, the name', async () => {
    const { status, card } = await upload(PNG, 'photo.png')
    expect(status).toBe(201)
    expect(card).toEqual({ hash: sha256(PNG), bytes: PNG.length, type: 'image/png', name: 'photo.png', known: false })
    expect(new Uint8Array(await readFile(storedPath(dir, card.hash)))).toEqual(PNG)
  })

  it('finds the same bytes again: one file in the store, and the card says it was known', async () => {
    const bytes = unlike(1)
    const first = await upload(bytes, 'one.bin')
    const before = await stored()
    const again = await upload(bytes, 'another name.bin')
    expect(again.status).toBe(200)
    expect(again.card).toEqual({ ...first.card, name: 'another name.bin', known: true })
    expect(await stored()).toEqual(before)
  })

  it('tells the type from the bytes, whatever the upload says it is', async () => {
    const lie = await upload(unlike(2).map((byte, i) => PNG[i] ?? byte), 'report.pdf', { 'Content-Type': 'application/pdf' })
    expect(lie.card.type).toBe('image/png')
    const page = await upload(`${HTML}<!-- type -->`, 'photo.png', { 'Content-Type': 'image/png' })
    expect(page.card.type).toBe('application/octet-stream')
  })

  it.each([
    ['a path', '../../etc/passwd', 'passwd'],
    ['300 characters', 'n'.repeat(300), 'n'.repeat(FILE_LIMITS.name)],
    ['a line break', 'two\r\nlines.txt', 'twolines.txt'],
  ])('makes a name with %s plain text on the card, and the disk holds the hash alone', async (_what, name, clean) => {
    const { card } = await upload(text(`named ${name.length} ${clean.length}`), name)
    expect(card.name).toBe(clean)
    expect((await stored()).every((file) => /^[0-9a-f]{64}$/.test(file))).toBe(true)
  })

  it('refuses a body of 33 MB at the bound and keeps nothing of it', async () => {
    const before = await stored()
    const { status, error } = await upload(new Uint8Array(33 * 1024 * 1024), 'big.glb')
    expect(status).toBe(413)
    expect(error).toBe('"big.glb" is 33 MB. Superglass takes files up to 32 MB.')
    expect(await stored()).toEqual(before)
  })

  it('cuts off a body that grows past the bound without saying its size, and keeps nothing of it', async () => {
    const before = await stored()
    const megabyte = new Uint8Array(1024 * 1024).fill(7)
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 34) controller.enqueue(megabyte)
        else controller.close()
      },
    })
    const response = await fetch(`${base}/api/files?name=stream.bin`, { method: 'POST', body, duplex: 'half' } as RequestInit)
    expect(response.status).toBe(413)
    expect(((await response.json()) as { error: string }).error).toBe('"stream.bin" is larger than 32 MB. Superglass takes files up to 32 MB.')
    expect(await stored()).toEqual(before)
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('answers an upload in parts that the disk refuses, keeps nothing of it, and takes the next one', async () => {
    const closed = await startServer({ dir: path.join(root, 'closed'), port: 0, appDir: path.join(root, 'app') })
    const folder = path.join(root, 'closed', 'files')
    // The second part comes once the disk has answered to the first.
    const inTwoParts = (): ReadableStream<Uint8Array> => new ReadableStream({
      async start(controller) {
        controller.enqueue(text('one '))
        await new Promise((resolve) => setTimeout(resolve, 100))
        controller.enqueue(text('line'))
        controller.close()
      },
    })
    const send = (): Promise<Response> => fetch(`${closed.url}/api/files?name=one.txt`, { method: 'POST', body: inTwoParts(), duplex: 'half' } as RequestInit)
    try {
      await mkdir(folder)
      await chmod(folder, 0o500)
      const refused = await send()
      expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([500, expect.stringContaining('EACCES')])
      await chmod(folder, 0o700)
      expect(await readdir(folder)).toEqual([])
      expect((await send()).status).toBe(201)
    } finally {
      await closed.close()
    }
  })

  it('refuses another site’s page as every write is refused', async () => {
    const foreign = { Origin: 'https://example.com' }
    const before = await stored()
    const response = await fetch(`${base}/api/files?name=x`, { method: 'POST', body: unlike(3), headers: foreign })
    const diagram = await fetch(`${base}/api/diagrams`, { method: 'POST', body: '{"name":"From afar"}', headers: foreign })
    expect(response.status).toBe(403)
    expect(response.status).toBe(diagram.status)
    expect(await response.json()).toEqual(await diagram.json())
    expect(await stored()).toEqual(before)
  })

  it('refuses the 61st upload of a minute from one client', async () => {
    const client = { 'X-Superglass-Client': 'in a hurry' }
    const statuses: number[] = []
    for (let i = 0; i < FILE_LIMITS.uploadsAMinute; i++) statuses.push((await upload(text('the same small file'), 'again.txt', client)).status)
    expect(statuses.every((status) => status === 200 || status === 201)).toBe(true)
    const last = await upload(text('the same small file'), 'again.txt', client)
    expect([last.status, last.error]).toEqual([429, fileWords.tooMany])
  })

  it('refuses a new file when the store is full, with the sentence that names the way out', async () => {
    const before = await stored()
    process.env.SUPERGLASS_MAX_FILES = '0.00001'
    try {
      const { status, error } = await upload(unlike(4), 'one too many.bin')
      expect(status).toBe(507)
      expect(error).toBe("This workspace's files are full (10 bytes). Whoever runs the server can start it with more room: --max-files <MB>.")
    } finally {
      delete process.env.SUPERGLASS_MAX_FILES
    }
    expect(await stored()).toEqual(before)
  })

  it('holds the store to the bound the server was started with (serve --max-files)', async () => {
    const bounded = await startServer({ dir: path.join(root, 'bounded'), port: 0, appDir: path.join(root, 'app'), maxFiles: 10 })
    try {
      const list = (await (await fetch(`${bounded.url}/api/files`)).json()) as { limit: number }
      expect(list.limit).toBe(10)
      const response = await fetch(`${bounded.url}/api/files?name=eleven.txt`, { method: 'POST', body: 'eleven bytes' })
      expect([response.status, ((await response.json()) as { error: string }).error]).toEqual([507, fileWords.storeFull(10, 'page')])
    } finally {
      await bounded.close()
    }
  })
})

describe('a stored file is never served so that a browser runs it', () => {
  it.each([
    ['an HTML page with a script, sent as text/html', HTML, 'page.html', 'text/html'],
    ['an SVG with a script and an outside reference', SVG, 'bicycle.svg', 'image/svg+xml'],
  ])('gives %s back as a download of plain bytes with the four headers', async (_what, source, name, type) => {
    const { card } = await upload(source, name, { 'Content-Type': type })
    const response = await fetch(`${base}/api/files/${card.hash}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/octet-stream')
    for (const [header, value] of Object.entries(DOWNLOAD_ONLY)) expect(response.headers.get(header)).toBe(value)
    expect(await response.text()).toBe(source)
  })

  it('gives a stored picture to a request with no Origin only for this origin', async () => {
    const { card } = await upload(PNG, 'photo.png')
    const response = await fetch(`${base}/api/files/${card.hash}`)
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('content-length')).toBe(String(PNG.length))
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
  })

  it('names the download as the page asks, as plain text', async () => {
    const { card } = await upload(PNG, 'photo.png')
    const response = await fetch(`${base}/api/files/${card.hash}?name=${encodeURIComponent('../Team "photo".png')}`)
    expect(response.headers.get('content-disposition')).toBe("attachment; filename*=UTF-8''Team%20%22photo%22.png")
  })

  it('answers that the bytes have not changed to a browser that has them', async () => {
    const { card } = await upload(PNG, 'photo.png')
    const response = await fetch(`${base}/api/files/${card.hash}`, { headers: { 'If-None-Match': `"${card.hash}"` } })
    expect(response.status).toBe(304)
  })
})

describe('asking for a file', () => {
  it.each([
    ['a path', '..%2F..%2Fdemo.superglass.json'],
    ['63 characters', 'a'.repeat(63)],
    ['capital letters', 'A'.repeat(64)],
  ])('refuses a hash that is %s', async (_what, hash) => {
    const response = await fetch(`${base}/api/files/${hash}`)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: fileWords.notAHash })
  })

  it('says which file the workspace has not, by the first eight characters of its hash', async () => {
    const hash = sha256(text('never stored'))
    const response = await fetch(`${base}/api/files/${hash}`)
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: `This workspace has no file ${hash.slice(0, 8)}….` })
  })

  it('finds a file no longer when it was taken out of the store, and again when it is put back', async () => {
    const { card } = await upload(unlike(5), 'taken.bin')
    const aside = path.join(root, 'taken')
    await rename(storedPath(dir, card.hash), aside)
    expect((await fetch(`${base}/api/files/${card.hash}`)).status).toBe(404)
    await rename(aside, storedPath(dir, card.hash))
    expect((await fetch(`${base}/api/files/${card.hash}`)).status).toBe(200)
  })

  it('lists the store: each file by its hash with its size and type, and how full the store is', async () => {
    const { card } = await upload(PNG, 'photo.png')
    const list = (await (await fetch(`${base}/api/files`)).json()) as { files: { hash: string; bytes: number; type: string }[]; bytes: number; limit: number }
    expect(list.files).toContainEqual({ hash: card.hash, bytes: PNG.length, type: 'image/png' })
    expect(list.bytes).toBe(list.files.reduce((sum, file) => sum + file.bytes, 0))
    expect(list.limit).toBe(FILE_LIMITS.store)
  })

  it('removes nothing: DELETE is not answered yet', async () => {
    const { card } = await upload(PNG, 'photo.png')
    const response = await fetch(`${base}/api/files/${card.hash}`, { method: 'DELETE' })
    expect(response.status).toBe(405)
    expect((await fetch(`${base}/api/files/${card.hash}`)).status).toBe(200)
  })
})

describe('an export made by the server', () => {
  const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const SMALL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

  /** A diagram with one picture shape that names the file of this entry; answers the SVG the server makes of it. */
  async function svgOf(id: string, entry: Record<string, unknown>): Promise<string> {
    await running.workspace.create({ id, name: id, ops: [{ op: 'addShape', id: 'photo', kind: 'image', label: 'Team photo' }] })
    const { document } = await running.workspace.get(id)
    const put = await fetch(`${base}/api/diagrams/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...document, files: { f1: entry }, nodes: { photo: { ...document.nodes.photo, file: 'f1' } } }) })
    expect(put.status).toBe(200)
    const response = await fetch(`${base}/api/diagrams/${id}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'svg' }) })
    expect(response.status).toBe(200)
    return response.text()
  }

  it('shows a stored picture: the SVG holds its bytes whole, as a data URL', async () => {
    const { card } = await upload(new Uint8Array(PICTURE), 'photo.png')
    const svg = await svgOf('pictured', { name: card.name, type: card.type, bytes: card.bytes, hash: card.hash })
    expect(svg).toContain(`data:image/png;base64,${PICTURE.toString('base64')}`)
  })

  it('shows the small picture of a file that is not in the store', async () => {
    const svg = await svgOf('not-here', { name: 'gone.png', type: 'image/png', bytes: 70, hash: sha256(text('never stored, with a small picture')), preview: SMALL })
    expect(svg).toContain(SMALL)
  })

  /** What the export's answer says beside its file, of a diagram a case above made: as this header carries it. */
  async function saidOf(id: string, header = 'X-Superglass-Said'): Promise<string | null> {
    const response = await fetch(`${base}/api/diagrams/${id}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'svg' }) })
    const said = response.headers.get(header)
    return said === null ? null : decodeURIComponent(said)
  }

  it('names the file that is not in the store in its answer, and says its small picture was used', async () => {
    expect(await saidOf('not-here')).toBe('1 file is not here: "gone.png". Its small picture was used.')
  })

  it('says what it says beside an export’s file in the header of every word', async () => {
    const said = await Promise.all(TECH.header.read.map((head) => saidOf('not-here', `${head}said`)))
    expect(said).toEqual(TECH.header.read.map(() => '1 file is not here: "gone.png". Its small picture was used.'))
  })

  it('says nothing beside the file where every picture is here', async () => {
    expect(await saidOf('pictured')).toBeNull()
  })

  it('leaves the diagram as it was: no bytes are written into it', async () => {
    const { document } = await running.workspace.get('pictured')
    expect(document.nodes.photo.imageSrc).toBeUndefined()
    expect(document.files?.f1.data).toBeUndefined()
  })
})
