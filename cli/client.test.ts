import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, describe, expect, it } from 'vitest'
import { headersSaying } from '../src/api/wire.mjs'
import { TECH } from '../src/name.mjs'
import { ArchClient, fileNameSent } from './client'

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

  it('reads how many shapes a picture shows alone from a header of either name, and takes an answer to "only" from a server that says it', async () => {
    for (const head of TECH.header.read) {
      const address = await answering((_req, res) => res.writeHead(200, { 'Content-Type': 'image/png', [`${head}only`]: '3' }).end('a picture'))
      expect((await new ArchClient(address).export('plan', 'png', { only: ['Ann'] })).only).toBe(3)
    }
    for (const said of [undefined, '', '0', '-1', '1.5', 'yes', '3 shapes']) {
      const address = await answering((_req, res) => res.writeHead(200, { 'Content-Type': 'image/png', ...(said === undefined ? {} : headersSaying({ only: said })) }).end('a picture'))
      const refused = new ArchClient(address).export('plan', 'png', { only: ['Ann'] })
      await expect(refused, String(said)).rejects.toMatchObject({ name: 'ServerOlder' })
      await expect(refused).rejects.toThrow(`The Superglass server at ${address} runs an older build than this command and does not know "options.only": stop it and start it again (`)
      expect(await new ArchClient(address).export('plan', 'png')).not.toHaveProperty('only')
    }
  })
})

describe('the name of the file in an answer to an export', () => {
  it('is the name as the server wrote it, in its plain form and in its encoded one', () => {
    for (const name of ['Agent flow.svg', 'Ticket line - A busy day - results.md', 'Team "photo".png', 'Half\ufffd a pair.md', '100%.md']) {
      expect(fileNameSent(`attachment; filename="_"; filename*=UTF-8''${encodeURIComponent(name)}`)).toBe(name)
    }
    expect(fileNameSent('attachment; filename="Agent flow.svg"')).toBe('Agent flow.svg')
    expect(fileNameSent('attachment')).toBeUndefined()
  })

  it('is the last part of what was sent by either separator, decoded once: a name and no path', () => {
    const sent: [disposition: string, name: string][] = [
      ['filename="../x.md"', 'x.md'],
      ['filename="sub/x.md"', 'x.md'],
      ['filename="/etc/x.md"', 'x.md'],
      ['filename="..\\x.md"', 'x.md'],
      ['filename="C:\\work\\x.md"', 'x.md'],
      ["filename*=UTF-8''..%2Fx.md", 'x.md'],
      ["filename*=UTF-8''..%5Cx.md", 'x.md'],
      ["filename*=UTF-8''..%252Fx.md", '..%2Fx.md'],
      ['filename="..%2Fx.md"', '..%2Fx.md'],
      ['filename="sub/"', ''],
      ['filename=""', ''],
    ]
    for (const [disposition, name] of sent) expect(fileNameSent(`attachment; ${disposition}`), disposition).toBe(name)
  })

  it('is what the client hands on, with the kind’s own name where the answer names none', async () => {
    const named = await answering((_req, res) => res.writeHead(200, { 'Content-Disposition': 'attachment; filename="../../plan.svg"' }).end('<svg/>'))
    expect((await new ArchClient(named).export('plan', 'svg')).filename).toBe('plan.svg')
    const unnamed = await answering((_req, res) => res.writeHead(200).end('<svg/>'))
    expect((await new ArchClient(unnamed).export('plan', 'svg')).filename).toBe('diagram.svg')
  })

  it('ends the name that it makes itself as the app ends a file of that kind', async () => {
    const unnamed = await answering((_req, res) => res.writeHead(200).end('{}'))
    expect((await new ArchClient(unnamed).export('plan', 'json')).filename).toBe(`diagram${TECH.drawing.written}`)
    expect((await new ArchClient(unnamed).export('plan', 'jpeg')).filename).toBe('diagram.jpg')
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
