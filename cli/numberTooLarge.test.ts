import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NONE_CHANGED } from '../src/api/refusedEnds'
import { NAME } from '../src/name.mjs'
import { ArchClient, numberTooLargeSaid } from './client'
import { EXIT } from './errors'
import { run } from './run'
import { DRAWING, serverWithDrawing, TOO_LARGE } from './testing/batchesTooLarge'
import type { ServerWithDrawing } from './testing/batchesTooLarge'

/**
 * `superglass apply <diagram> - --server <address>` with a number written too large to be a number: the command
 * names the operation and the field, and the batch is not sent.
 */

let server: ServerWithDrawing

beforeAll(async () => {
  server = await serverWithDrawing()
})

afterAll(async () => {
  await server.close()
})

async function apply(ops: string, ...flags: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io = { out: (text: string) => out.push(text), err: (text: string) => err.push(text), outBytes: () => {}, readStdin: async () => ops, env: {}, cwd: '/', home: '/' }
  const code = await run(['apply', DRAWING, '-', '--server', server.url, ...flags], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

describe('a number too large to be a number, through the command line', () => {
  it('a batch that holds a number too large to be a number is refused by the command, which names the operation and the field, and nothing is written', async () => {
    const stood = await server.stands()
    for (const { what, ops, refused } of TOO_LARGE) {
      const plain = await apply(ops)
      expect([what, plain.code, plain.out, plain.err]).toEqual([what, EXIT.refused, '', `${NAME.failure}${refused} ${NONE_CHANGED}`])
      const dry = await apply(ops, '--dry-run')
      expect([what, dry.code, dry.out, dry.err]).toEqual([what, EXIT.refused, '', `${NAME.failure}${refused} ${NONE_CHANGED}`])
      const json = await apply(ops, '--json')
      expect([what, json.code, json.out, (JSON.parse(json.err) as { error: string }).error]).toEqual([what, EXIT.refused, '', `${refused} ${NONE_CHANGED}`])
    }
    expect(await server.stands()).toEqual(stood)
  })

  it('a batch with no such number, and a body that is no batch, reach the server byte for byte', async () => {
    const heard: string[] = []
    const listener = createServer((request, answer) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        heard.push(Buffer.concat(chunks).toString('utf8'))
        answer.setHeader('Content-Type', 'application/json').end('{}')
      })
    })
    await new Promise<void>((listening) => listener.listen(0, '127.0.0.1', listening))
    try {
      const client = new ArchClient(`http://127.0.0.1:${(listener.address() as AddressInfo).port}`)
      const ops = [{ op: 'addShape', label: '1e999', hint: 'Infinity, -Infinity and NaN', position: { x: 1e308, z: -0 }, lift: 5e-324, waypoints: [{ x: 1.5e29, z: null }], style: null }]
      await client.applyOps(DRAWING, ops)
      await client.applyOps(DRAWING, ops, 3, true)
      await client.create({ name: '-1e999', ops })
      await client.request('POST', '/api/extensions/one', { ops: [{ lift: Infinity }] })
      expect(heard).toEqual([JSON.stringify({ ops }), JSON.stringify({ ops, dryRun: true }), JSON.stringify({ name: '-1e999', ops }), '{"ops":[{"lift":null}]}'])
      await expect(client.applyOps(DRAWING, [...ops, { op: 'addShape', waypoints: [{ x: 0 }, { x: -Infinity }] }])).rejects.toThrow(numberTooLargeSaid(1, 'addShape', 'waypoints[1].x'))
      await expect(client.create({ ops: [{ op: 'addShape', label: Infinity }] })).rejects.toThrow(numberTooLargeSaid(0, 'addShape', 'label'))
      expect(heard).toHaveLength(4)
    } finally {
      await new Promise((closed) => listener.close(closed))
    }
  })
})
