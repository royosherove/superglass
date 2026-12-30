import JSZip from 'jszip'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MOST_FILES } from '../../api/namesOfMany'
import { PNG_ADDRESS } from '../../art/testing/madePictures'
import { bytesOfPayload, payloadOf } from '../../files/base64'
import { createFromOps } from '../../api/ops'
import { SCRIPT_LINE } from '../../embed/block/makeBlock'
import type { ArchDocument } from '../../model/types'
import { TECH } from '../../name.mjs'
import { SEVERAL_SAYS } from './exportSeveralWords'
import type { DiagramListed } from './severalListed'
import { countAsked, makeSeveral } from './severalMade'
import type { SeveralAsked, SeveralMade, SeveralStep } from './severalMade'

/** What the window makes, against a server of these rows: what is asked for, what comes of it, a failure, a stop. */

const PNG = bytesOfPayload(payloadOf(PNG_ADDRESS)!) as Uint8Array<ArrayBuffer>

interface Asked {
  address: string
  body: Record<string, unknown> | undefined
  redirect?: RequestRedirect
}
let asked: Asked[]
let answers: (one: Asked) => Response | Promise<Response>

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })

/** A drawing called `name`, with a diagram inside a shape for each of `inside`: g1, g2 and so on. */
const drawing = (name: string, inside: readonly string[] = []): ArchDocument =>
  createFromOps(name, inside.flatMap((title, at) => [
    { op: 'addShape' as const, id: `s${at}`, label: title, position: { x: at * 240, z: 0 } },
    { op: 'createSubDiagram' as const, shape: `s${at}`, name: title, id: `g${at + 1}` },
  ])).doc

beforeEach(() => {
  asked = []
  answers = ({ address, body }) => {
    if (address.endsWith('/export')) return new Response(PNG)
    if (address === '/api/sheet') return json({ png: btoa(String.fromCharCode(...PNG)), cells: (body!.of as unknown[]).map(() => ({ ok: true })) })
    return json({ document: drawing(address.split('/').at(-1)!, ['Inside the oven', 'The cold room']) })
  }
  vi.stubGlobal('fetch', async (address: string, init?: RequestInit) => {
    init?.signal?.throwIfAborted()
    const one = { address, body: init?.body === undefined ? undefined : (JSON.parse(init.body as string) as Record<string, unknown>) }
    asked.push(Object.defineProperty(one, 'redirect', { value: init?.redirect, enumerable: false }))
    return await answers(one)
  })
})
afterEach(() => vi.unstubAllGlobals())

const row = (id: string, more: Partial<DiagramListed> = {}): DiagramListed => ({ id, name: `The ${id}`, inside: 0, ...more })
const ask = (more: Partial<SeveralAsked>): SeveralAsked => ({ make: 'pictures', rows: [row('bakery'), row('mill')], everyLevel: false, mode: '3d', large: false, ...more })
const make = (more: Partial<SeveralAsked>, signal = new AbortController().signal, say: (step: SeveralStep) => void = () => {}): Promise<SeveralMade> => makeSeveral(ask(more), signal, say)

const inZip = async (made: SeveralMade): Promise<string[]> => Object.keys((await JSZip.loadAsync(await made.file!.blob.arrayBuffer())).files)

describe('a picture of each', () => {
  it('asks the server for each as a screenshot is asked for, and lays them in one .zip under the names of the command', async () => {
    const made = await make({ rows: [row('bakery', { inside: 2 }), row('mill')], everyLevel: true })
    expect(await inZip(made)).toEqual(['bakery.png', 'bakery--g1-inside-the-oven.png', 'bakery--g2-the-cold-room.png', 'mill.png'])
    expect(made).toMatchObject({ made: 4, of: 4, missing: [], stopped: false, file: { name: 'pictures.zip' } })
    expect(asked.find(({ body }) => (body?.options as { diagram?: string })?.diagram === 'g1')).toEqual({ address: '/api/diagrams/bakery/export', body: { format: 'png', options: { mode: '3d', width: 1600, height: 1000, labelMode: 'billboard', diagram: 'g1' } } })
  })

  it('is a .png by itself where one is asked for, flat and large as chosen', async () => {
    const made = await make({ rows: [row('mill')], mode: '2d', large: true })
    expect([made.file?.name, asked[0].body]).toEqual(['mill.png', { format: 'png', options: { mode: '2d', scale: 2 } }])
  })

  it('goes on past one that fails, and says which and why', async () => {
    const well = answers
    answers = (one) => (one.address.includes('bakery') ? json({ error: 'The drawing is too large.' }, 422) : well(one))
    const made = await make({})
    expect(made).toMatchObject({ made: 1, of: 2, missing: [{ name: 'The bakery', why: 'The drawing is too large.' }], file: { name: 'mill.png' } })
  })

  it('takes no answer for a picture that is none', async () => {
    const page = '<!doctype html>'
    answers = ({ address }) => (address.includes('bakery') ? new Response(page) : new Response(new Blob([PNG.slice(0, 8), page])))
    expect(await make({})).toMatchObject({ file: null, made: 0, missing: [{ why: SEVERAL_SAYS.noPicture }, { why: SEVERAL_SAYS.noPicture }] })
  })

  it('reads an answer no further than to its bound, and goes on to the next', async () => {
    const well = answers
    let handed = 0
    let closed = false
    const piece = new Uint8Array(8 * 1024 * 1024)
    const endless = (): ReadableStream => new ReadableStream({ pull: (to) => void (handed += 1, to.enqueue(piece)), cancel: () => void (closed = true) })
    answers = (one) => (one.address.includes('bakery') ? new Response(endless()) : well(one))
    const made = await make({})
    expect(made).toMatchObject({ made: 1, missing: [{ name: 'The bakery', why: SEVERAL_SAYS.tooLong(64 * 1024 * 1024) }], file: { name: 'mill.png' } })
    expect([closed, handed < 12]).toEqual([true, true])
  })

  it('ends at once where nothing can be drawn at all, in the words of the server', async () => {
    answers = () => json({ error: 'No browser is installed.' }, 503)
    const made = await make({ rows: Array.from({ length: 9 }, (_, at) => row(`stall-${at}`)) })
    expect(made).toMatchObject({ file: null, ended: 'No browser is installed.', missing: [] })
    expect(asked.length).toBeLessThan(9)
  })

  it('keeps what is made by a stop', async () => {
    const stop = new AbortController()
    const well = answers
    answers = (one) => {
      if (one.address.includes('stall-3')) stop.abort()
      return well(one)
    }
    const made = await make({ rows: Array.from({ length: 9 }, (_, at) => row(`stall-${at}`)) }, stop.signal)
    expect([made.stopped, made.missing, made.file !== null]).toEqual([true, [], true])
    expect(made.made).toBeGreaterThanOrEqual(3)
    expect(made.made).toBeLessThan(9)
  })

  it('gives two of one file name a name each', async () => {
    const made = await make({ rows: [row('Mill'), row('mill')] })
    expect(await inZip(made)).toEqual(['Mill.png', 'mill-2.png'])
  })

  it('says as each begins and ends how many are done, and which is still in work', async () => {
    const steps: SeveralStep[] = []
    let endMill: () => void = () => {}
    const well = answers
    answers = async (one) => {
      if (one.address.includes('mill')) await new Promise<void>((resolve) => (endMill = resolve))
      return well(one)
    }
    const made = make({}, undefined, (step) => steps.push(step))
    await vi.waitFor(() => expect(steps.at(-1)).toEqual({ done: 1, of: 2, now: 'The mill' }))
    endMill()
    await made
    expect(steps[0]).toEqual({ done: 0, of: 2, now: 'The bakery' })
  })
})

describe('one page', () => {
  it('holds each drawing under its name, with the viewer’s line once', async () => {
    const made = await make({ make: 'page' })
    const page = await made.file!.blob.text()
    expect(made).toMatchObject({ made: 2, of: 2, notes: [], file: { name: 'diagrams.html' } })
    expect([page.split(SCRIPT_LINE).length - 1, page.match(/<h2>[^<]*/g)]).toEqual([1, ['<h2>bakery', '<h2>mill']])
  })

  it('is made of what is open, and asks no server for it', async () => {
    const made = await make({ make: 'page', rows: [row('a', { open: drawing('My bakery') })] })
    expect([made.made, asked]).toEqual([1, []])
    expect(await made.file!.blob.text()).toContain('<h2>My bakery</h2>')
  })

  it('goes on past a drawing that cannot be read', async () => {
    const well = answers
    answers = (one) => (one.address.includes('mill') ? json({ document: 7 }) : well(one))
    const made = await make({ make: 'page' })
    expect([made.made, made.missing.map(({ name }) => name)]).toEqual([1, ['The mill']])
  })

  it('is not saved without the rest where the server goes away', async () => {
    const well = answers
    answers = (one) => {
      if (one.address.includes('mill')) throw new TypeError('gone')
      return well(one)
    }
    expect(await make({ make: 'page' })).toMatchObject({ file: null, made: 0, ended: SEVERAL_SAYS.serverGone })
  })
})

describe('one picture of all', () => {
  it('asks for twenty at a time, each sheet a file', async () => {
    const made = await make({ make: 'sheet', rows: Array.from({ length: 23 }, (_, at) => row(`stall-${at}`)) })
    expect(asked.map(({ address, body }) => [address, (body!.of as unknown[]).length, body?.options])).toEqual([['/api/sheet', 20, { mode: '3d' }], ['/api/sheet', 3, { mode: '3d' }]])
    expect([await inZip(made), made.file?.name, made.made]).toEqual([['sheet.png', 'sheet-2.png'], 'sheets.zip', 23])
  })

  it.each([['no letters of a picture', '###'], ['the head of one alone', btoa(String.fromCharCode(...PNG.slice(0, 33)))]])('is not made of %s', async (_, png) => {
    answers = ({ body }) => json({ png, cells: (body!.of as unknown[]).map(() => ({ ok: true })) })
    expect(await make({ make: 'sheet' })).toMatchObject({ file: null, made: 0, missing: [{ why: SEVERAL_SAYS.noPicture }, { why: SEVERAL_SAYS.noPicture }] })
  })

  it('names the diagrams inside, and says which cell was not drawn', async () => {
    const well = answers
    answers = (one) => (one.address === '/api/sheet' ? json({ png: btoa(String.fromCharCode(...PNG)), cells: [{ ok: true }, { ok: false, error: 'It took too long.' }, { ok: true }] }) : well(one))
    const made = await make({ make: 'sheet', rows: [row('bakery', { inside: 2 })], everyLevel: true })
    expect(asked.at(-1)?.body?.of).toEqual([{ id: 'bakery' }, { id: 'bakery', diagram: 'g1' }, { id: 'bakery', diagram: 'g2' }])
    expect(made).toMatchObject({ made: 2, of: 3, missing: [{ name: 'Inside the oven (inside The bakery)', why: 'It took too long.' }], file: { name: 'sheet.png' } })
  })
})

describe('the workspace that the rows were ticked in', () => {
  const TOWN = '/srv/town'
  /** A server that names each of these folders once, and the last of them from then on. */
  const naming = (...folders: string[]): void => {
    const well = answers
    answers = (one) => (one.address === '/api/health' ? json({ name: TECH.healthName.written, workspace: folders.length > 1 ? folders.shift() : folders[0] }) : well(one))
  }

  it('is asked for again at Export, and the export goes on where it is the same', async () => {
    naming(TOWN)
    expect(await make({ folder: TOWN })).toMatchObject({ made: 2, of: 2, file: { name: 'pictures.zip' } })
  })

  it('is another one behind the same address: nothing of it is asked for or saved', async () => {
    naming('/srv/village')
    expect(await make({ folder: TOWN })).toMatchObject({ file: null, made: 0, ended: SEVERAL_SAYS.otherWorkspace })
    expect(asked.map(({ address }) => address)).toEqual(['/api/health'])
  })

  it.each(['page', 'pictures', 'sheet'] as const)('is another one by the end of the run: nothing is saved as %s', async (kind) => {
    naming(TOWN, '/srv/village')
    expect(await make({ make: kind, folder: TOWN })).toMatchObject({ file: null, made: 0, ended: SEVERAL_SAYS.otherWorkspace })
  })
})

describe('how many an export comes to', () => {
  it('counts the diagrams inside for pictures alone: a page holds them with their drawing', () => {
    const rows = [row('bakery', { inside: 2 }), row('mill')]
    expect((['page', 'pictures', 'sheet'] as const).map((one) => countAsked({ make: one, rows, everyLevel: true }))).toEqual([2, 4, 4])
  })

  it('makes no more than one command makes', async () => {
    const made = await make({ rows: Array.from({ length: MOST_FILES + 1 }, (_, at) => row(`stall-${at}`)) })
    expect([made.file, made.ended, asked]).toEqual([null, SEVERAL_SAYS.tooMany(MOST_FILES + 1), []])
  })
})

describe('an answer that is no plain one', () => {
  const sheet = (more: object): Response => json({ png: btoa(String.fromCharCode(...PNG)), cells: [{ ok: true }, { ok: true }], ...more })

  it('is not read where its brackets stand in one another past a bound, and brackets in a text are none', async () => {
    let deep: unknown = []
    for (let n = 0; n < 2_000; n++) deep = [deep]
    answers = () => sheet({ more: deep })
    expect(await make({ make: 'sheet' })).toMatchObject({ file: null, made: 0, missing: [{ why: SEVERAL_SAYS.noPicture }, { why: SEVERAL_SAYS.noPicture }] })
    answers = () => sheet({ more: `\\"${'[{'.repeat(5_000)}` })
    expect(await make({ make: 'sheet' })).toMatchObject({ made: 2, missing: [] })
  })

  it('is said as what it is where the server sends the page to another address, which is not asked', async () => {
    answers = () => Object.defineProperties(new Response(null), { type: { value: 'opaqueredirect' }, ok: { value: false }, status: { value: 0 } })
    expect(await make({})).toMatchObject({ file: null, made: 0, ended: SEVERAL_SAYS.sentElsewhere })
    expect(asked.map(({ redirect }) => redirect)).toEqual(asked.map(() => 'manual'))
  })
})
