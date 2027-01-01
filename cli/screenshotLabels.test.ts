import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { headersSaying } from '../src/api/wire.mjs'
import { TECH } from '../src/name.mjs'
import { NAMES_OF_THE_FLAT_VIEW } from '../server/optionsUnused'
import { PARTS_OF_A_PICTURE } from '../server/render'
import { EXIT } from './errors'
import { arch3d as commandLine } from './host/testing'

/**
 * What `screenshot` asks a server for of the labels. A picture of the 3D view turns its names to the camera unless
 * --labels says otherwise; the flat view has no label mode. The command has not read the drawing, so it cannot
 * know a saved view: the server, which holds the drawing, answers for one.
 */

let server: Server
let address: string
let place: string
/** The options of every export that the stand-in server was asked for, in order. */
const asked: Array<Record<string, unknown>> = []
/** What the server says of the file; nothing where it is empty. */
let answers = ''

beforeAll(async () => {
  place = await mkdtemp(path.join(tmpdir(), 'screenshot-labels-'))
  const health = JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: place, diagrams: 1, app: true })
  server = createServer((req, res) => {
    const sent: Buffer[] = []
    req.on('data', (part: Buffer) => sent.push(part))
    req.on('end', () => {
      if (req.method !== 'POST') return void res.writeHead(200, { 'Content-Type': 'application/json' }).end(health)
      asked.push(JSON.parse(Buffer.concat(sent).toString('utf8')).options)
      res.writeHead(200, { ...(answers === '' ? {} : headersSaying({ said: encodeURIComponent(answers) })), 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="plan.png"' }).end('a picture')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise((closed) => (server.close(closed), server.closeAllConnections()))
})

/** The label mode that `screenshot` sent with these flags. */
async function labelModeSent(...flags: string[]): Promise<unknown> {
  asked.length = 0
  const ran = await commandLine(place, ['screenshot', 'plan', '--server', address, '--out', path.join(place, `${flags.join('').replace(/\W/g, '') || 'plain'}.png`), ...flags])
  expect(ran.code).toBe(EXIT.ok)
  expect(asked).toHaveLength(1)
  return asked[0].labelMode
}

describe('the label mode that screenshot asks for', () => {
  it('is left out for the flat view, unless --labels says one: the server answers that it changed nothing', async () => {
    expect(await labelModeSent('--view', '2d')).toBeUndefined()
    expect(await labelModeSent('--view', '2d', '--labels', 'flat')).toBe('flat')
  })

  it('is that of a 3D picture where the flat view is asked with a camera: what --labels says, or names that face the camera', async () => {
    expect(await labelModeSent('--view', '2d', '--camera', 'iso', '--labels', 'flat')).toBe('flat')
    expect(await labelModeSent('--view', '2d', '--camera', 'iso')).toBe('billboard')
    expect(await labelModeSent('--view', '2d', '--camera', 'Plan')).toBe('billboard')
    expect(await labelModeSent('--camera', 'iso')).toBe('billboard')
    expect(await labelModeSent()).toBe('billboard')
  })
})

describe('what screenshot prints of labels that changed nothing', () => {
  const typed = async (...flags: string[]): Promise<{ said: unknown; lines: string[] }> => {
    const asking = ['screenshot', 'plan', '--server', address, '--out', path.join(place, 'said.png'), '--view', '2d', '--camera', 'Plan', ...flags]
    return { lines: (await commandLine(place, asking)).out.trim().split('\n').slice(1), said: JSON.parse((await commandLine(place, [...asking, '--json'])).out).said }
  }
  const NAMES = '--labels changed nothing: the flat view draws every name as the drawing has it. It is for the 3D view.'

  it('is the sentence of the server where --labels was typed, and nothing where the command turned them by itself', async () => {
    answers = NAMES_OF_THE_FLAT_VIEW
    expect(await typed('--labels', 'flat')).toEqual({ lines: [NAMES], said: NAMES })
    const byKey = NAMES.replace('--labels', '--option labelMode=flat')
    expect(await typed('--option', 'labelMode=flat')).toEqual({ lines: [byKey], said: byKey })
    expect(await typed()).toEqual({ lines: [], said: undefined })
    answers = `One picture is not here. ${NAMES_OF_THE_FLAT_VIEW} It is late.`
    expect(await typed()).toEqual({ lines: ['One picture is not here. It is late.'], said: 'One picture is not here. It is late.' })
    answers = ''
  })
})

it('says under the file which names stay small in a flat picture, with the flags that take it in parts', async () => {
  const names = 'In this picture at least 3 names are under 11 px: they are drawn again beside their shapes, wider than them. Among them: "Rye", "Oat", "Spelt".'
  answers = `${names} Take the picture in parts (${PARTS_OF_A_PICTURE}) or shorten the names.`
  const { code, out } = await commandLine(place, ['screenshot', 'plan', '--server', address, '--view', '2d', '--out', path.join(place, 'names.png')])
  answers = ''
  expect([code, out.trimEnd().split('\n')[1]]).toEqual([EXIT.ok, `${names} Take the picture in parts (--shapes ... or --layer ...) or shorten the names.`])
})
