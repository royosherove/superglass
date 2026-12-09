import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from '../../mcp/backend'
import { NAME } from '../../src/name.mjs'
import { ArchClient } from '../client'
import { EXIT } from '../errors'
import { arch3d } from './testing'

/**
 * A program that is pointed at the ADDRESS of an app with a sign-in in front: the
 * sign-in answers it with a redirect to its own site, or with 401, and never with Superglass. The program cannot
 * sign in by a browser, and says so, with the way programs do reach that app.
 */

let root: string
const open: Server[] = []

/** Something that answers every request the way a sign-in in front of an app answers a program. */
async function answering(status: number, headers: Record<string, string> = {}): Promise<string> {
  const server = createServer((_req, res) => res.writeHead(status, headers).end())
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  open.push(server)
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-sign-in-'))
})

afterAll(async () => {
  for (const server of open) server.close()
  await rm(root, { recursive: true, force: true })
})

const ELSEWHERE = { Location: 'https://sign-in.example.com/login?client_id=placeholder' }

/** The whole sentence: it names the port forward and no page (the page that says how to open one is not written yet). */
const said = (address: string): string => `${address} asks for a sign-in in a browser, which a program cannot give. Programs reach this app through the port forward: SUPERGLASS_SERVER=http://127.0.0.1:4417`

describe('a program pointed at an address that asks for a sign-in', () => {
  it('knows a sign-in by a redirect to another site or by 401, and nothing else by it', async () => {
    expect(await new ArchClient(await answering(302, ELSEWHERE)).ask()).toBe('sign-in')
    expect(await new ArchClient(await answering(401)).ask()).toBe('sign-in')
    const own = await answering(404)
    expect(await new ArchClient(own).ask()).toBeNull()
    // A redirect inside the same site is no sign-in.
    expect(await new ArchClient(await answering(302, { Location: '/elsewhere' })).ask()).toBeNull()
    expect(await new ArchClient('http://127.0.0.1:1').ask()).toBeNull()
  })

  it('still has no health there: nothing takes a sign-in for a server', async () => {
    expect(await new ArchClient(await answering(302, ELSEWHERE)).health()).toBeNull()
  })

  it('says so on the command line, with the way programs reach the app, and not that no server answers', async () => {
    const address = await answering(302, ELSEWHERE)
    const ran = await arch3d(root, ['list', '--server', address])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.err).toContain(said(address))
    expect(ran.err).not.toContain('docs/')
    expect(ran.err).not.toContain(`No ${NAME.display} server is answering`)
    const fromTheVariable = await arch3d(root, ['list'], { env: { SUPERGLASS_SERVER: address } })
    expect(fromTheVariable.err).toContain('asks for a sign-in in a browser')
  })

  it('says so in the MCP server', async () => {
    const address = await answering(401)
    const pinned = new Backend({ server: address, env: {} })
    await expect(pinned.connect()).rejects.toThrow(said(address))
    await pinned.close()
  })

  it('says so in doctor’s line of the server, and gives no line that starts an app on this computer', async () => {
    const address = await answering(302, ELSEWHERE)
    const ran = await arch3d(root, ['doctor', '--server', address])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toContain(`no   ${address} asks for a sign-in in a browser, which a program cannot give.`)
    expect(ran.out).not.toContain('To start the app on this computer')
  })
})
