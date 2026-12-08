import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, describe, expect, it } from 'vitest'
import { TECH } from '../src/name.mjs'
import { ArchClient } from './client'

/**
 * The client beside a stand-in that answers as a server of today's technical word, or of an earlier one, would:
 * every spelling that the stand-in says is the declaration's.
 */

const open: Server[] = []

/** A stand-in server that gives every request this answer. */
async function answering(answer: (req: IncomingMessage, res: ServerResponse) => void): Promise<string> {
  const server = createServer(answer)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  open.push(server)
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** A stand-in whose health says this name. */
function healthNamed(name: string): Promise<string> {
  const health = JSON.stringify({ ok: true, name, api: 1, workspace: '/work/diagrams', diagrams: 0, app: true })
  return answering((_req, res) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(health))
}

afterAll(async () => {
  await Promise.all(open.map((server) => new Promise((closed) => (server.close(closed), server.closeAllConnections()))))
})

describe('the server that the client looks for', () => {
  it('knows a server whose health says today’s word or an earlier one as its name, and none that says another', async () => {
    for (const name of TECH.healthName.read) {
      expect(await new ArchClient(await healthNamed(name)).ask()).toMatchObject({ name, workspace: '/work/diagrams' })
    }
    expect(await new ArchClient(await healthNamed('another')).ask()).toBeNull()
  })
})

describe('the answer to an export', () => {
  it('reads what an export said and its renderer from an answer’s headers of either name', async () => {
    for (const head of TECH.header.read) {
      const headers = { 'Content-Type': 'image/svg+xml', [`${head}renderer`]: 'browser', [`${head}said`]: encodeURIComponent('One picture was left out.') }
      const address = await answering((_req, res) => res.writeHead(200, headers).end('<svg/>'))
      expect(await new ArchClient(address).export('plan', 'svg')).toMatchObject({ renderer: 'browser', said: 'One picture was left out.' })
    }
  })
})

describe('who the client says it is', () => {
  it('says who asks in the header of every word: the command line’s own name, and a label that it was given', async () => {
    const asked: IncomingMessage['headers'][] = []
    const address = await answering((req, res) => {
      asked.push(req.headers)
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}')
    })
    await new ArchClient(address).ask()
    await new ArchClient(address, 'mcp').ask()
    const underEachWord = (label: string): string[] => TECH.header.read.map(() => label)
    expect(asked.map((headers) => TECH.header.read.map((head) => headers[`${head}client`]))).toEqual([underEachWord('cli'), underEachWord('mcp')])
  })
})
