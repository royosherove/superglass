import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../src/api'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { aiSoftwareFactory } from '../src/samples/softwareFactory'
import { startServer } from './app'
import type { RunningServer } from './app'
import { RECORDINGS_FOLDER, keepTake } from './recordings'
import { KEPT_BY_A_SERVER, recordingsListed } from './recordingsOfDrawing'
import { NEEDS } from './recordingsRoute'
import { EXPORT_FORMATS, EXPORT_WHATS, Exporter, ExportError, notExportedAs } from './render'
import type { ExportFormat, ExportRequestOptions, ExporterOptions, ExportWhat } from './render'
import { EXPORT_READY_MS, exportReady } from './testing/exportReady'

/**
 * The list of the kept recordings of a drawing by the server's export (`what: "recording"`, as md): the list,
 * each refusal with its status and its sentence, who is answered by a running server, and that every export
 * of before is answered as before. No browser is started: the exporter and the server are given no built app.
 */

/** How often the folder of recordings was looked at. */
const folder = vi.hoisted(() => ({ lookedAt: 0 }))

vi.mock('./recordings', async (importOriginal) => {
  const real = await importOriginal<typeof import('./recordings')>()
  const listTakes: typeof real.listTakes = (...asked) => {
    folder.lookedAt += 1
    return real.listTakes(...asked)
  }
  return { ...real, listTakes }
})

const root = mkdtempSync(path.join(tmpdir(), 'export-recording-list-'))
const dir = path.join(root, 'ws')
const DRAWING = 'Canal basin'

beforeAll(async () => {
  mkdirSync(dir)
  for (const [name, second] of [[DRAWING, 1], [DRAWING, 2], [DRAWING, 3], ['Tow path', 4], ['Tow path', 5]] as const) {
    keepTake(dir, new Uint8Array(2048), { name, made: `2026-05-17T09:30:0${second}.000Z`, ms: 2500 })
  }
  await exportReady()
}, EXPORT_READY_MS)

afterAll(() => rmSync(root, { recursive: true, force: true }))

beforeEach(() => {
  folder.lookedAt = 0
})

/** An exporter of a server on the workspace of these cases that answers this computer alone. */
const HERE: ExporterOptions = { appUrl: () => null, files: dir, thisComputerOnly: true }

/** What an exporter answers: the file as text, or the refusal's status and sentence. */
async function asked(made: ExporterOptions, format: string, options: ExportRequestOptions, doc: ArchDocument = createDocument(DRAWING)): Promise<{ status: number; says: string } | { text: string; filename: string; mime: string; renderer: string }> {
  try {
    const { bytes, filename, mime, renderer } = await new Exporter(made).export(doc, format, options)
    return { text: Buffer.from(bytes).toString('utf8'), filename, mime, renderer }
  } catch (error) {
    if (error instanceof ExportError) return { status: error.status, says: error.message }
    throw error
  }
}

describe('the list of kept recordings by the server’s export', () => {
  it('is the entry of the table of a kept recording, as md', () => {
    expect(EXPORT_WHATS.recording).toEqual({ name: 'A kept recording', formats: ['md', 'mp4', 'gif', 'webm'] })
  })

  it('is the list of the drawing’s recordings as text, made in Node', async () => {
    const text = recordingsListed(dir, DRAWING)
    expect(text.split('\n')[0]).toBe('3 recordings are kept of this drawing, the one made last first:')
    expect(text).toContain('2 more recordings are kept under other names of a drawing.')
    folder.lookedAt = 0
    expect(await asked(HERE, 'md', { what: 'recording' })).toEqual({ text, filename: 'Canal basin - recordings.md', mime: 'text/markdown', renderer: 'node' })
    expect(folder.lookedAt).toBe(1)
  })

  it('says that none is kept of a drawing of another name, and refuses nothing', async () => {
    expect(await asked(HERE, 'md', { what: 'recording' }, createDocument('Dry dock'))).toMatchObject({ text: expect.stringMatching(/^No recording of this drawing is kept\. .*\n\n5 more recordings are kept under other names of a drawing\.\n$/) })
  })

  it('works no run, so it takes no place in the line of runs', () => {
    expect(Exporter.worksRun('md', { what: 'recording' })).toBe(false)
    expect(Exporter.worksRun('md', { what: 'trace' })).toBe(true)
  })

  it.each((Object.keys(EXPORT_FORMATS) as ExportFormat[]).filter((format) => !EXPORT_WHATS.recording.formats.includes(format)))('is not exported as %s: the sentence of the table', async (format) => {
    expect(await asked(HERE, format, { what: 'recording' })).toEqual({ status: 400, says: `A kept recording is exported as md, mp4, gif or webm, not as ${format}.` })
    expect(folder.lookedAt).toBe(0)
  })

  it('leaves the sentence of Markdown of the diagram as it was', () => {
    expect(notExportedAs('diagram', 'md')).toContain('one of story, results, trace, factory, bottleneck or document.')
  })
})

describe('the list of kept recordings is refused in one sentence, and the folder is not looked at', () => {
  const lying = (): string[] => readdirSync(path.join(dir, RECORDINGS_FOLDER)).sort()
  let before: string[]

  beforeAll(() => {
    before = lying()
  })

  afterAll(() => expect(lying()).toEqual(before))

  it('by an exporter with no workspace: it keeps none, and says how a server is started', async () => {
    expect(await asked({ appUrl: () => null, alone: true }, 'md', { what: 'recording' })).toEqual({ status: 400, says: KEPT_BY_A_SERVER })
    expect(KEPT_BY_A_SERVER).toBe('Recordings are kept by a Superglass server in the folder of its workspace, and this export was made with no server. Start one with "superglass serve --dir <folder> --background" and ask it.')
    expect(folder.lookedAt).toBe(0)
  })

  it.each([{ thisComputerOnly: false }, {}])('by a server that answers other computers, with the status of the door of the folder: %o', async (answers) => {
    expect(await asked({ appUrl: () => null, files: dir, ...answers }, 'md', { what: 'recording' })).toEqual({ status: 403, says: NEEDS['needs-this-computer'] })
    expect(folder.lookedAt).toBe(0)
  })

  it.each(['scenario', 'beat', 'time', 'part', 'whatIf', 'lens', 'work'])('with an option of a run beside it: %s', async (option) => {
    expect(await asked(HERE, 'md', { what: 'recording', [option]: 1 })).toEqual({ status: 400, says: `The list of kept recordings is of the drawing, not of a run: leave "options.${option}" out.` })
    expect(folder.lookedAt).toBe(0)
  })

  it.each(['movie', 'second', 'phase', 'mode', 'width', 'take', 'pointer'])('with any other option beside it: %s', async (option) => {
    expect(await asked(HERE, 'md', { what: 'recording', [option]: 'x' })).toEqual({ status: 400, says: `The list of kept recordings takes no option: leave "options.${option}" out.` })
    expect(folder.lookedAt).toBe(0)
  })

  it('after what the drawing does not have: a diagram inside, a layer and shapes keep their sentences', async () => {
    expect(await asked(HERE, 'md', { what: 'recording', diagram: 'nowhere' })).toEqual({ status: 400, says: '"options.diagram" "nowhere" is not a sub-diagram of this document (it has none).' })
    expect(await asked(HERE, 'md', { what: 'recording', layer: 'nowhere' })).toMatchObject({ status: 400, says: expect.stringMatching(/^"options\.layer" "nowhere" is not a layer of this diagram\./) })
    expect(await asked(HERE, 'md', { what: 'recording', shapes: 'nobody' })).toEqual({ status: 400, says: '"options.shapes" "nobody" is not the id or the label of a shape in this diagram.' })
    // Shapes shown alone are of a picture of the diagram: the standing sentence of that option answers first.
    expect(await asked(HERE, 'md', { what: 'recording', only: 'nobody' })).toEqual({ status: 400, says: '"options.only" is for a picture of the diagram as it is drawn: leave "options.what" out.' })
    expect(folder.lookedAt).toBe(0)
  })

  it('first of all by who is asked: a server that answers other computers says so whatever stands beside', async () => {
    expect(await asked({ appUrl: () => null, files: dir }, 'md', { what: 'recording', scenario: 'x' })).toEqual({ status: 403, says: NEEDS['needs-this-computer'] })
  })
})

describe('every export of before is answered as before', () => {
  /** The example with a movie of a story: every entry of the table has something to say of it. */
  const filmed = (): ArchDocument => applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Launch film', story: 'A chat message becomes a release', make: 'auto' }]).doc

  /** What an exporter with no built app answered each entry in each of its formats before the list of recordings stood in the table. */
  const BEFORE: Record<string, string> = {
    'diagram json': 'AI software factory.superglass.json (application/json, node)',
    'diagram svg': 'AI software factory.svg (image/svg+xml, node)',
    'diagram pptx': 'AI software factory.pptx (application/vnd.openxmlformats-officedocument.presentationml.presentation, node)',
    'diagram pdf': '503: A pdf export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'diagram png': '503: A png export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'diagram jpeg': '503: A jpeg export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'diagram webp': '503: A webp export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'diagram mp4': '503: A mp4 export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'diagram webm': '503: A webm export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'diagram gif': '503: A gif export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'diagram glb': '503: A glb export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'story mp4': '503: A mp4 export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'story webm': '503: A webm export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'story gif': '503: A gif export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'story pptx': '503: A pptx export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'story pdf': '503: A pdf export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'story md': 'AI software factory - A chat message becomes a release.md (text/markdown, node)',
    'results png': '503: A png export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'results mp4': '503: A mp4 export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'results md': 'AI software factory - A chat message becomes a release - results.md (text/markdown, node)',
    'trace md': 'AI software factory - A chat message becomes a release - trace.md (text/markdown, node)',
    'factory md': 'AI software factory.md (text/markdown, node)',
    'bottleneck md': 'AI software factory - A chat message becomes a release - bottleneck.md (text/markdown, node)',
    'movie mp4': '503: A mp4 export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'movie webm': '503: A webm export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'movie gif': '400: This movie is longer than a GIF can be (1 minute). Steps 1 to 7 fit. Export it as MP4 or WebM, or make a shorter movie.',
    'movie png': '503: A png export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.',
    'document md': 'AI software factory - design document.md (text/markdown, node)',
    'definition yaml': '400: This drawing holds no slot. The shapes of "Abstract bindings" are slots.',
  }

  const outcome = async (made: ExporterOptions, what: ExportWhat, format: ExportFormat): Promise<string> => {
    const answer = await asked(made, format, what === 'movie' && format === 'png' ? { what, second: 1 } : { what }, filmed())
    return 'says' in answer ? `${answer.status}: ${answer.says}` : `${answer.filename} (${answer.mime}, ${answer.renderer})`
  }

  it('the table of before holds every entry of today but the list, with each of its formats', () => {
    expect(Object.keys(BEFORE)).toEqual(Object.entries(EXPORT_WHATS).flatMap(([what, { formats }]) => (what === 'recording' ? [] : formats.map((format) => `${what} ${format}`))))
  })

  it.each(Object.keys(BEFORE).map((row) => row.split(' ') as [ExportWhat, ExportFormat]))('%s as %s, whichever exporter is asked', async (what, format) => {
    const answers = await Promise.all([{ appUrl: () => null }, HERE, { appUrl: () => null, files: dir, thisComputerOnly: false }].map((made) => outcome(made, what, format)))
    expect(answers).toEqual(Array(3).fill(BEFORE[`${what} ${format}`]))
    expect(folder.lookedAt).toBe(0)
  }, 120_000)
})

describe('the list of kept recordings by a running server is for a program and for the page of the app', () => {
  const ID = 'canal-basin'
  let server: RunningServer

  beforeAll(async () => {
    const appDir = path.join(root, 'no-app')
    mkdirSync(appDir)
    server = await startServer({ dir, port: 0, appDir, agents: false })
    await server.workspace.create({ id: ID, name: DRAWING })
  })

  afterAll(() => server.close())

  /** The address of a page of this computer that this server does not serve: another port, by a name of this computer. */
  const elsewhereHere = (name = '127.0.0.1'): string => `${name}:${server.port ^ 1}`

  /** An export asked with exactly these headers beside the server's own address: the status, and the text or the sentence of the refusal. */
  function exported(headers: Record<string, string>, options: ExportRequestOptions = { what: 'recording' }, id = ID): Promise<{ status: number; says: string }> {
    const { hostname, port } = new URL(server.url)
    return new Promise((resolve, reject) => {
      const sent = request({ hostname, port, path: `/api/diagrams/${id}/export`, method: 'POST', headers, agent: false }, (response) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => {
          const status = response.statusCode ?? 0
          const text = Buffer.concat(chunks).toString('utf8')
          resolve({ status, says: status === 200 ? text : (JSON.parse(text) as { error: string }).error })
        })
      })
      sent.on('error', reject)
      sent.end(JSON.stringify({ format: 'md', options }))
    })
  }

  const ANSWERED: Record<string, () => Record<string, string>> = {
    'a program, which names no page: the command line and the MCP tool ask so': () => ({}),
    'the page of the app': () => ({ Origin: server.url, 'Sec-Fetch-Site': 'same-origin' }),
    'a development page that passes the request on under its own Host': () => ({ Host: elsewhereHere(), Origin: `http://${elsewhereHere()}`, 'Sec-Fetch-Site': 'same-origin' }),
  }

  it.each(Object.keys(ANSWERED))('%s is answered the list', async (asker) => {
    const answer = await exported(ANSWERED[asker]())
    expect(folder.lookedAt).toBe(1)
    expect(answer).toEqual({ status: 200, says: recordingsListed(dir, DRAWING) })
  })

  const REFUSED: Record<string, () => Record<string, string>> = {
    'a page of another port of this computer': () => ({ Origin: `http://${elsewhereHere()}`, 'Sec-Fetch-Site': 'same-site' }),
    'that page with a body of plain text': () => ({ Origin: `http://${elsewhereHere()}`, 'Content-Type': 'text/plain' }),
    'a page of another port by the name localhost': () => ({ Origin: `http://${elsewhereHere('localhost')}` }),
    'a page that names this port under another Host': () => ({ Origin: `http://localhost:${server.port}` }),
    'the address of the app named by a page that the browser says is of another site': () => ({ Origin: server.url, 'Sec-Fetch-Site': 'cross-site' }),
    'a page of this site that names no address': () => ({ 'Sec-Fetch-Site': 'same-site' }),
    'what a page of another port loads by itself': () => ({ 'Sec-Fetch-Site': 'cross-site', Referer: `http://${elsewhereHere()}/` }),
  }

  it.each(Object.keys(REFUSED))('%s is refused in the sentence of the recordings, and the folder is not looked at', async (asker) => {
    expect(await exported(REFUSED[asker]())).toEqual({ status: 403, says: NEEDS['needs-the-app'] })
    expect(folder.lookedAt).toBe(0)
  })

  it('refuses such a page before the drawing is read: a drawing that is none is told the same', async () => {
    expect(await exported(REFUSED['a page of another port of this computer'](), { what: 'recording' }, 'no-such-drawing')).toEqual({ status: 403, says: NEEDS['needs-the-app'] })
  })

  it.each(['https://elsewhere.example', 'null'])('a page of another site is refused as at every address of the API, and the folder is not looked at: %s', async (origin) => {
    expect(await exported({ Origin: origin })).toMatchObject({ status: 403 })
    expect(folder.lookedAt).toBe(0)
  })

  it('answers a page of another port every other export as before', async () => {
    expect(await exported(REFUSED['a page of another port of this computer'](), { what: 'document' })).toMatchObject({ status: 200 })
    expect(folder.lookedAt).toBe(0)
  })
})
