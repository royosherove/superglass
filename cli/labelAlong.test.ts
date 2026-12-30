import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * Where a connector's label stands along its line, on the command line (`labelAlong`):
 * `connect` and `update-connector` take `--label-along`, `superglass apply` takes the field, and each prints the
 * place the operation's answer reads back. Run in-process on a file.
 */

let root: string
let file: string

interface Ran {
  code: number
  out: string
  err: string
}

async function arch3d(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** Applies operations to the file through `superglass apply`. */
async function apply(ops: unknown[]): Promise<Ran> {
  const batch = path.join(root, 'batch.json')
  await writeFile(batch, JSON.stringify(ops))
  return arch3d(['apply', file, batch])
}

const saved = async (): Promise<any> => JSON.parse(await readFile(file, 'utf8'))

const START = [{ op: 'addShape', label: 'Alpha' }, { op: 'addShape', label: 'Beta' }, { op: 'connect', from: 'Alpha', to: 'Beta', label: 'calls' }]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-along-'))
  await writeFile(path.join(root, 'along.ops.json'), JSON.stringify(START))
})

let made = 0
beforeEach(async () => {
  file = path.join(root, `along-${++made}.superglass.json`)
  expect((await arch3d(['new', 'Along', '--file', file, '--from-ops', path.join(root, 'along.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('superglass connect and update-connector: --label-along', () => {
  it('connect puts the text of a new connector there and says so', async () => {
    const ran = await arch3d(['connect', file, 'Beta', 'Alpha', '--label', 'answers', '--label-along', '0.7'])
    expect(ran.err).toBe('')
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toContain('Added connector e2; its label stands 0.7 of the way along its line')
    expect((await saved()).edges.e2).toMatchObject({ label: 'answers', labelAlong: 0.7 })
  })

  it('update-connector puts the text there, and auto gives its place back to the app', async () => {
    const put = await arch3d(['update-connector', file, 'e1', '--label-along', '0.25'])
    expect(put.code).toBe(EXIT.ok)
    expect(put.out).toContain('Updated connector e1; its label stands 0.25 of the way along its line')
    expect((await saved()).edges.e1.labelAlong).toBe(0.25)
    const kept = await arch3d(['update-connector', file, 'e1', '--dashed'])
    expect(kept.out).toContain('Updated connector e1')
    expect(kept.out).not.toContain('its label stands')
    expect((await saved()).edges.e1.labelAlong).toBe(0.25)
    const back = await arch3d(['update-connector', file, 'Alpha', 'Beta', '--label-along', 'auto'])
    expect(back.code).toBe(EXIT.ok)
    expect(back.out).not.toContain('its label stands')
    expect('labelAlong' in (await saved()).edges.e1).toBe(false)
  })

  it('a reverse says where the text stands now, measured from the new start', async () => {
    await arch3d(['update-connector', file, 'e1', '--label-along', '0.25'])
    const turned = await arch3d(['update-connector', file, 'e1', '--reverse'])
    expect(turned.out).toContain('Updated connector e1; its label stands 0.75 of the way along its line')
    expect((await saved()).edges.e1.labelAlong).toBe(0.75)
  })

  it('refuses what is no place in a sentence that says what is allowed, and changes nothing', async () => {
    for (const written of ['2', '-0.1', 'middle', '']) {
      const refused = await arch3d(['update-connector', file, 'e1', '--label-along', written])
      expect(refused.code, written).toBe(EXIT.usage)
      expect(refused.err, written).toContain(`--label-along takes a number from 0 (the start of the line) to 1 (its end), or "auto" for where the app puts the text; got "${written}".`)
    }
    expect((await arch3d(['connect', file, 'Beta', 'Alpha', '--label', 'answers', '--label-along', '1.5'])).code).toBe(EXIT.usage)
    expect('labelAlong' in (await saved()).edges.e1).toBe(false)
    expect(Object.keys((await saved()).edges)).toEqual(['e1'])
  })

  it('refuses a number that only JavaScript reads as one: the option takes a decimal', async () => {
    for (const written of ['0x1', '0b1', '0o1']) {
      const refused = await arch3d(['update-connector', file, 'e1', `--label-along=${written}`])
      expect(refused.code, written).toBe(EXIT.usage)
      expect(refused.err, written).toContain(`or "auto" for where the app puts the text; got "${written}".`)
    }
    expect('labelAlong' in (await saved()).edges.e1).toBe(false)
  })

  it('takes a decimal as a shell or a script prints one: with no leading zero, with an exponent', async () => {
    expect((await arch3d(['update-connector', file, 'e1', '--label-along', '.25'])).code).toBe(EXIT.ok)
    expect((await saved()).edges.e1.labelAlong).toBe(0.25)
    expect((await arch3d(['update-connector', file, 'e1', '--label-along', '1e-1'])).code).toBe(EXIT.ok)
    expect((await saved()).edges.e1.labelAlong).toBe(0.1)
  })

  it('refuses a place for a connector with no text in the operation’s own sentence', async () => {
    const refused = await arch3d(['connect', file, 'Beta', 'Alpha', '--label-along', '0.5'])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"labelAlong" says where a connector\'s label stands along its line, and this connector has no label. Give "label" as well, or leave "labelAlong" out.')
  })

  it('update-connector refuses a place for a connector whose text was emptied, and puts none', async () => {
    expect((await arch3d(['update-connector', file, 'e1', '--label', ''])).code).toBe(EXIT.ok)
    const refused = await arch3d(['update-connector', file, 'e1', '--label-along', '0.3'])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"labelAlong" says where a connector\'s label stands along its line, and e1 has no label. Give "label" as well, or leave "labelAlong" out.')
    expect('labelAlong' in (await saved()).edges.e1).toBe(false)
  })

  it('a text of spaces is no text: update-connector forgets the place with it', async () => {
    await arch3d(['update-connector', file, 'e1', '--label-along', '0.25'])
    expect((await saved()).edges.e1.labelAlong).toBe(0.25)
    expect((await arch3d(['update-connector', file, 'e1', '--label', '   '])).code).toBe(EXIT.ok)
    expect('labelAlong' in (await saved()).edges.e1).toBe(false)
  })

  it('the help of both commands has the option', async () => {
    const connect = (await arch3d(['connect', '--help'])).out
    expect(connect).toContain('  --label-along <0..1>   where that text stands along the line: 0 is its start, 1 its end (default: auto,')
    const update = (await arch3d(['update-connector', '--help'])).out
    expect(update).toContain('  --label-along <0..1>   where the text stands along the line: 0 is its start, 1 its end; auto gives its')
    expect((await arch3d(['update-connector', file, 'e1'])).err).toContain('Say what to change: --label, --label-along, --from-side')
  })
})

describe('superglass apply: "labelAlong"', () => {
  it('prints the place the answer reads back, and null gives it back', async () => {
    const put = await apply([{ op: 'updateConnector', connector: 'e1', labelAlong: 0.3 }])
    expect(put.code).toBe(EXIT.ok)
    expect(put.out).toContain('Updated connector e1; its label stands 0.3 of the way along its line')
    expect((await saved()).edges.e1.labelAlong).toBe(0.3)
    expect((await apply([{ op: 'updateConnector', connector: 'e1', labelAlong: null }])).code).toBe(EXIT.ok)
    expect('labelAlong' in (await saved()).edges.e1).toBe(false)
  })

  it('refuses a number out of range in the operation’s sentence, and its help lists the field', async () => {
    const refused = await apply([{ op: 'updateConnector', connector: 'e1', labelAlong: 1.4 }])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"labelAlong" must be between 0 and 1, not 1.4.')
    const help = (await arch3d(['apply', '--help', 'all'])).out
    expect(help).toContain('from!, to!, label, labelAlong: 0..1 (where the label stands along the line: 0 its start, 1 its end; left out: where the router puts it)')
    expect(help).toContain('label, labelAlong: 0..1 (as in connect; null gives the label\'s place back to the router)')
  })
})
