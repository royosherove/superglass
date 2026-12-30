import { createServer, maxHeaderSize } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { afterAll, describe, expect, it } from 'vitest'
import { headersSaying } from '../src/api/wire.mjs'
import { TECH } from '../src/name.mjs'
import { ArchClient, fileNameSent } from './client'
import { EXIT, toCliError } from './errors'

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
  it('reads where the camera of a picture stands', async () => {
    const said = 'Taken from 20 degrees round, 50 up.'
    const address = await answering((_req, res) => res.writeHead(200, { 'Content-Type': 'image/png', ...headersSaying({ camera: encodeURIComponent(said) }) }).end('a picture'))
    expect((await new ArchClient(address).export('plan', 'png', { view: 'clearest' })).camera).toBe(said)
  })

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

  it('reads the name of the phase that a file is of from a header of either name, and takes an answer to "phase" from a server that says it', async () => {
    // A name that a header carries percent-encoded: a letter outside Latin-1 in it.
    const named = `Pil${String.fromCodePoint(0x6708)}t`
    for (const head of TECH.header.read) {
      const address = await answering((_req, res) => res.writeHead(200, { 'Content-Type': 'image/png', [`${head}phase`]: encodeURIComponent(named) }).end('a picture'))
      expect((await new ArchClient(address).export('plan', 'png', { phase: 'p_pilot' })).phase).toBe(named)
      // A server that says a phase to a caller who asked none is handed on as it answers.
      expect((await new ArchClient(address).export('plan', 'png')).phase).toBe(named)
    }
    for (const said of [undefined, '']) {
      const address = await answering((_req, res) => res.writeHead(200, { 'Content-Type': 'image/png', ...(said === undefined ? {} : headersSaying({ phase: said })) }).end('a picture'))
      const words: Array<[((option: string) => string) | undefined, string]> = [[undefined, '"options.phase"'], [(option) => `--${option}`, '--phase'], [(option) => `"${option}"`, '"phase"']]
      for (const [door, word] of words) {
        const refused = new ArchClient(address).export('plan', 'png', { phase: 'Pilot' }, door)
        await expect(refused, String(said)).rejects.toMatchObject({ name: 'ServerOlder' })
        await expect(refused).rejects.toThrow(`The Superglass server at ${address} runs an older build than this command and does not know ${word}: stop it and start it again (`)
      }
      expect(await new ArchClient(address).export('plan', 'png')).not.toHaveProperty('phase')
    }
  })

  it('a header of the phase or of the sentence that does not decode counts as not said: a phase asked is refused as of an older server, a file asked without it is handed on', async () => {
    for (const said of ['%', '%E0%A4%A', '%ED%A0%80', '%C0%AF']) {
      const address = await answering((_req, res) => res.writeHead(200, { 'Content-Type': 'image/png', ...headersSaying({ phase: said, said }) }).end('a picture'))
      const refused = new ArchClient(address).export('plan', 'png', { phase: 'Pilot' }, (option) => `--${option}`)
      await expect(refused, said).rejects.toMatchObject({ name: 'ServerOlder' })
      await expect(refused).rejects.toThrow(`The Superglass server at ${address} runs an older build than this command and does not know --phase: stop it and start it again (`)
      const whole = await new ArchClient(address).export('plan', 'png')
      expect(whole).not.toHaveProperty('phase')
      expect(whole).not.toHaveProperty('said')
      expect(new TextDecoder().decode(whole.bytes)).toBe('a picture')
    }
  })

  it('refuses an older server by one check for "only" and "phase": the first that it did not take is named in the words of the door', async () => {
    const address = await answering((_req, res) => res.writeHead(200, { 'Content-Type': 'image/png', ...headersSaying({ phase: 'Pilot' }) }).end('a picture'))
    await expect(new ArchClient(address).export('plan', 'png', { only: ['Ann'], phase: 'Pilot' }, (option) => `--${option}`)).rejects.toThrow('does not know --only: stop it')
  })
})

describe('the answer to a check', () => {
  it('says how much a fix cures only as a count: anything else is left out, as from a server that knows no cures', async () => {
    let fixable: unknown
    const client = new ArchClient(await answering((_req, res) => res.end(JSON.stringify({ id: 'bakery', findings: [], checked: [{ diagram: null }], notChecked: [], text: 'Nothing', fixable }))))
    for (const [sent, read] of [[3, 3], [0, 0], [undefined, undefined], ['3 of them. Next: superglass list', undefined], [[1], undefined], [-1, undefined], [1.5, undefined]]) {
      fixable = sent
      expect((await client.check('bakery')).fixable, JSON.stringify(sent)).toBe(read)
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

describe('the connection that a call goes out on', () => {
  it('is a connection of its own for each call: three calls come over three connections, one request on each', async () => {
    const requestsOn = new Map<Socket, number>()
    const address = await answering((req, res) => {
      requestsOn.set(req.socket, (requestsOn.get(req.socket) ?? 0) + 1)
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"diagrams":[]}')
    })
    const client = new ArchClient(address)
    for (let call = 0; call < 3; call++) expect(await client.list()).toEqual([])
    expect([...requestsOn.values()]).toEqual([1, 1, 1])
  })

  it('says a call whose connection the server closes without an answer, whichever way it closes, and has sent it once', async () => {
    for (const how of ['resetAndDestroy', 'destroy'] as const) {
      let requests = 0
      const address = await answering((req) => {
        requests += 1
        req.socket[how]()
      })
      await expect(new ArchClient(address).list(), how).rejects.toMatchObject({ name: 'ServerUnreachable' })
      expect(requests, how).toBe(1)
    }
  })
})

describe('a call whose address is longer than a server reads', () => {
  it('is not sent and is said as that, never as a server that does not answer', async () => {
    let requests = 0
    const address = await answering((_req, res) => {
      requests += 1
      res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"error":"There is no diagram of that name."}')
    })
    const client = new ArchClient(address)
    for (const letters of [maxHeaderSize + 1, 70_000, 1_000_000]) {
      const refused = await client.get('a'.repeat(letters)).catch((error: unknown) => error)
      expect(refused, String(letters)).toMatchObject({ name: 'AddressTooLong', status: 414 })
      expect(toCliError(refused).exit, String(letters)).toBe(EXIT.refused)
      expect((refused as Error).message, String(letters)).toBe(
        `The address of this call is ${letters + '/api/diagrams/'.length} bytes long and a server reads ${maxHeaderSize} at the most: something that it names is too long. Nothing was sent to ${address}.`,
      )
    }
    expect(requests).toBe(0)
  })

  it('an address that a server reads is sent, and one near the bound is answered by the server', async () => {
    const address = await answering((_req, res) => res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"error":"There is no diagram of that name."}'))
    const client = new ArchClient(address)
    await expect(client.get('a'.repeat(8000))).rejects.toMatchObject({ name: 'ServerError', message: 'There is no diagram of that name.' })
    for (const letters of [maxHeaderSize - 600, maxHeaderSize - 200, maxHeaderSize - 20]) {
      await expect(client.get('a'.repeat(letters)), String(letters)).rejects.toMatchObject({ name: 'ServerError' })
    }
  })
})
