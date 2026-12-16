import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TECH } from '../src/name.mjs'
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

beforeAll(async () => {
  place = await mkdtemp(path.join(tmpdir(), 'screenshot-labels-'))
  const health = JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: place, diagrams: 1, app: true })
  server = createServer((req, res) => {
    const sent: Buffer[] = []
    req.on('data', (part: Buffer) => sent.push(part))
    req.on('end', () => {
      if (req.method !== 'POST') return void res.writeHead(200, { 'Content-Type': 'application/json' }).end(health)
      asked.push(JSON.parse(Buffer.concat(sent).toString('utf8')).options)
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="plan.png"' }).end('a picture')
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
  it('is left out for the flat view alone, whatever --labels says', async () => {
    expect(await labelModeSent('--view', '2d')).toBeUndefined()
    expect(await labelModeSent('--view', '2d', '--labels', 'flat')).toBeUndefined()
  })

  it('is that of a 3D picture where the flat view is asked with a camera: what --labels says, or names that face the camera', async () => {
    expect(await labelModeSent('--view', '2d', '--camera', 'iso', '--labels', 'flat')).toBe('flat')
    expect(await labelModeSent('--view', '2d', '--camera', 'iso')).toBe('billboard')
    expect(await labelModeSent('--view', '2d', '--camera', 'Plan')).toBe('billboard')
    expect(await labelModeSent('--camera', 'iso')).toBe('billboard')
    expect(await labelModeSent()).toBe('billboard')
  })
})
