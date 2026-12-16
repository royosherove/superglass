import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { NAME, TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import { arch3d } from './host/testing'
import { noDrawingSaid } from './where'

/**
 * A command that reads a drawing from a server takes what the server hands back only where it has the parts of
 * a drawing. Each case points the command at a stand-in that says the health as a server of the app does and
 * hands back, for every drawing, one answer.
 */

let root: string
const open: Server[] = []

/** A stand-in server that says it is well and answers every other question with this, as JSON. */
async function handingBack(answer: unknown): Promise<string> {
  const health = JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: root, diagrams: 1, app: true })
  const server = createServer((req, res) => {
    req.resume()
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(req.url === '/api/health' ? health : JSON.stringify(answer))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  open.push(server)
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** What a server answers for a drawing, around this document. */
const around = (document: unknown) => ({ id: 'plan', name: 'Plan', revision: 1, modified: '2026-01-01T00:00:00.000Z', warnings: [], document })

const whole = createDocument('Plan')
const NO_DRAWING: ReadonlyArray<[what: string, answer: unknown]> = [
  ['a drawing with no settings', around({ ...whole, settings: undefined })],
  ['a drawing whose settings are a text', around({ ...whole, settings: 'dark' })],
  ['a drawing whose settings are a list', around({ ...whole, settings: [] })],
  ['a drawing with no list of layers', around({ ...whole, layers: undefined })],
  ['a drawing with no list of saved views', around({ ...whole, views: undefined })],
  ['a drawing without the part of its shapes', around({ ...whole, nodes: undefined })],
  ['a drawing without the part of its connectors', around({ ...whole, edges: undefined })],
  ['an answer with no drawing', { id: 'plan', revision: 1 }],
]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'where-drawing-'))
})

afterAll(async () => {
  await Promise.all(open.map((server) => new Promise((closed) => (server.close(closed), server.closeAllConnections()))))
})

describe('a command that reads a drawing from a server', () => {
  it.each(NO_DRAWING)('says that what answers is no server it can read a drawing from, and no more, where it hands back %s', async (_what, answer) => {
    const server = await handingBack(answer)
    const plain = await arch3d(root, ['outline', 'plan', '--server', server])
    expect({ code: plain.code, out: plain.out, err: plain.err }).toEqual({ code: EXIT.unavailable, out: '', err: `${NAME.failure}${noDrawingSaid(server)}` })
    const json = await arch3d(root, ['outline', 'plan', '--server', server, '--json'])
    expect({ code: json.code, out: json.out, err: JSON.parse(json.err) }).toEqual({ code: EXIT.unavailable, out: '', err: { error: noDrawingSaid(server), exit: EXIT.unavailable } })
  })

  it('says the same for every command that reads the drawing: show', async () => {
    const server = await handingBack(around({ ...whole, settings: undefined }))
    const shown = await arch3d(root, ['show', 'plan', '--server', server])
    expect({ code: shown.code, out: shown.out, err: shown.err }).toEqual({ code: EXIT.unavailable, out: '', err: `${NAME.failure}${noDrawingSaid(server)}` })
  })

  it('prints the outline of a whole drawing, with a background that holds a line break on its one line of the settings', async () => {
    const forged = ['#ffffff', 'Settings: shadows on'].join(String.fromCharCode(10))
    const server = await handingBack(around({ ...whole, settings: { ...whole.settings, background: forged } }))
    const printed = await arch3d(root, ['outline', 'plan', '--server', server])
    expect(printed.code).toBe(EXIT.ok)
    const lines = printed.out.split('\n')
    expect(lines.flatMap((line, index) => (line.startsWith('Settings:') ? [index] : []))).toEqual([2])
    expect(lines[2]).toContain(JSON.stringify(forged))
  })
})
