import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PACKETS_SHOW } from '../src/api/packetsShow'
import { EXIT } from './errors'
import { run } from './run'

/** `superglass apply` hands on what a batch says of where packets show. Run in-process on a file. */

let root: string
let file: string

/** Runs the command line and answers how it ended with everything that it wrote. */
async function superglass(...args: string[]): Promise<{ code: number; said: string }> {
  const said: string[] = []
  const hear = (text: string): void => void said.push(text)
  const code = await run([...args, '--dir', root], {
    out: hear,
    err: hear,
    outBytes: () => {},
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  })
  return { code, said: said.join('\n') }
}

async function apply(ops: unknown[], ...flags: string[]): Promise<{ code: number; said: string }> {
  const batch = path.join(root, 'batch.json')
  await writeFile(batch, JSON.stringify(ops))
  return superglass('apply', file, batch, ...flags)
}

const timesSaid = (text: string): number => text.split(PACKETS_SHOW).length - 1
const bytes = (): Promise<string> => readFile(file, 'utf8')

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-packets-'))
  file = path.join(root, 'mill.superglass.json')
  const ops = path.join(root, 'mill.ops.json')
  await writeFile(ops, JSON.stringify([{ op: 'addShape', id: 'wheel', label: 'Wheel' }, { op: 'addShape', id: 'stone', label: 'Stone' }, { op: 'connect', id: 'axle', from: 'wheel', to: 'stone' }]))
  expect((await superglass('new', 'Mill', '--file', file, '--from-ops', ops)).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('superglass apply, where packets show', () => {
  it('says it once for a batch that sets two words of the data flow, in a dry run too, which writes nothing', async () => {
    const ops = [{ op: 'updateConnector', connector: 'axle', flow: { size: 9 } }, { op: 'setSettings', sim: { maxPackets: 40 } }]
    const before = await bytes()
    const dry = await apply(ops, '--dry-run')
    expect([dry.code, timesSaid(dry.said), await bytes()]).toEqual([EXIT.ok, 1, before])
    const laid = await apply(ops)
    expect([laid.code, timesSaid(laid.said)]).toEqual([EXIT.ok, 1])
    expect(await bytes()).not.toBe(before)
  })

  it('says nothing of it for a batch that sets none', async () => {
    const laid = await apply([{ op: 'updateConnector', connector: 'axle', label: 'turns' }])
    expect([laid.code, timesSaid(laid.said)]).toEqual([EXIT.ok, 0])
  })
})
