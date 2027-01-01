import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { headersSaying } from '../src/api/wire.mjs'
import { createDocument, createNode } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { ONLY_WAY } from '../server/pictureNames'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import { arch3d as commandLine } from './host/testing'

/**
 * What `export` and `screenshot` ask a server for with --only: the names typed after it, as a list. The server
 * holds the drawing and reads the names; the commands say in their help what the option does. They write the
 * picture of a server that says it took the option: the stand-in here says so in a header, as a server does, or
 * says nothing of it, as a build from before the option.
 */

let server: Server
let address: string
let place: string
/** The options of every export that the stand-in server was asked for, in order. */
const asked: Array<Record<string, unknown>> = []
/** Whether the stand-in is of a build that knows "only". */
let knows = true

beforeAll(async () => {
  place = await mkdtemp(path.join(tmpdir(), 'picture-only-'))
  const health = JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: place, diagrams: 1, app: true })
  server = createServer((req, res) => {
    const sent: Buffer[] = []
    req.on('data', (part: Buffer) => sent.push(part))
    req.on('end', () => {
      if (req.method !== 'POST') return void res.writeHead(200, { 'Content-Type': 'application/json' }).end(health)
      const { options } = JSON.parse(Buffer.concat(sent).toString('utf8')) as { options: Record<string, unknown> }
      asked.push(options)
      const mark = knows && options.only !== undefined ? headersSaying({ only: '1' }) : {}
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="plan.png"', ...mark }).end('a picture')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

beforeEach(() => {
  knows = true
})

afterAll(async () => {
  await new Promise((closed) => (server.close(closed), server.closeAllConnections()))
})

/** The options that a command sent with these flags. */
async function sent(command: 'export' | 'screenshot', ...flags: string[]): Promise<Record<string, unknown>> {
  asked.length = 0
  const ran = await commandLine(place, [command, 'plan', '--server', address, '--out', path.join(place, `${command}.png`), ...flags])
  expect(ran.code).toBe(EXIT.ok)
  expect(asked).toHaveLength(1)
  return asked[0]
}

/** The row of an option in the help of a command, its words on one line. */
async function helpRow(command: 'export' | 'screenshot', option: string): Promise<{ words: string; after: string }> {
  const help = (await commandLine(place, [command, '--help'])).out
  const rows = help.split(/\n(?=  -)/)
  const at = rows.findIndex((row) => row.startsWith(`  ${option}`))
  expect(at).toBeGreaterThan(0)
  return { words: rows[at].split('\n\n')[0].replace(/\s+/g, ' ').trim(), after: rows[at - 1].trim().split(/\s/)[0] }
}

describe.each(['export', 'screenshot'] as const)('%s --only', (command) => {
  it('sends the names typed after it as a list, the blanks round each dropped', async () => {
    expect((await sent(command, '--only', 'Ann, Bob the Builder ,n_cy')).only).toEqual(['Ann', 'Bob the Builder', 'n_cy'])
  })

  it('sends nothing of it where it was not typed, and --option only= goes as every key does', async () => {
    expect(await sent(command)).not.toHaveProperty('only')
    expect((await sent(command, '--option', 'only=Ann')).only).toBe('Ann')
  })

  it('says in its help what the option does, in the one sentence that the server has for it', async () => {
    const row = await helpRow(command, '--only <a,b,…>')
    expect(row.words).toBe(`--only <a,b,…> ${ONLY_WAY}`)
    expect(row.after).toBe(command === 'export' ? '--layer' : '--shapes')
  })
})

describe.each(['export', 'screenshot'] as const)('%s --only to a server of a build from before the option', (command) => {
  /** The sentence of the command where the server does not say that it took the option. */
  const older = (): string =>
    `The ${NAME.display} server at ${address} runs an older build than this command and does not know --only: stop it and start it again (${commandName()} stop --server ${address}, then ${commandName()} serve --background with the port and the folder it was started with).`

  it.each([['--only', 'Ann,Bob'], ['--option', 'only=Ann']])('%s %s is refused in one sentence that names the server and the flag, with exit 5, and no file is written', async (...flags) => {
    knows = false
    asked.length = 0
    const out = path.join(place, `older-${command}.png`)
    const ran = await commandLine(place, [command, 'plan', '--server', address, '--out', out, ...flags])
    expect(asked).toHaveLength(1)
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.err).toBe(`${NAME.command}: ${older()}`)
    expect(ran.out).toBe('')
    expect(existsSync(out)).toBe(false)
  })

  it('nothing of the picture goes to standard output with --out -, and --json says the sentence', async () => {
    knows = false
    // To standard output `export` is told its format; a screenshot is a PNG.
    const format = command === 'export' ? ['--format', 'png'] : []
    const piped = await commandLine(place, [command, 'plan', '--server', address, ...format, '--out', '-', '--only', 'Ann'])
    expect([piped.code, piped.out]).toEqual([EXIT.unavailable, ''])
    const json = await commandLine(place, [command, 'plan', '--server', address, '--out', path.join(place, `older-${command}.png`), '--only', 'Ann', '--json'])
    expect(json.code).toBe(EXIT.unavailable)
    expect(JSON.parse(json.err).error).toBe(older())
  })

  it('a picture asked without --only is written as that server hands it', async () => {
    knows = false
    const out = path.join(place, `whole-${command}.png`)
    const ran = await commandLine(place, [command, 'plan', '--server', address, '--out', out])
    expect(ran.code).toBe(EXIT.ok)
    expect(existsSync(out)).toBe(true)
  })
})

describe('what is refused of the shapes of a picture is said by the flags that were typed', () => {
  /** A folder with the drawing "plan": Ann and Bob on its one layer. */
  let folder: string

  beforeAll(async () => {
    folder = path.join(place, 'drawn')
    await mkdir(folder)
    const doc = createDocument('Plan')
    for (const label of ['Ann', 'Bob']) doc.nodes[`n_${label.toLowerCase()}`] = createNode({ id: `n_${label.toLowerCase()}`, layerId: doc.layers[0].id, label })
    await writeFile(path.join(folder, `plan${TECH.drawing.written}`), serializeDocument(doc))
  })

  /** What a command says where its picture is refused: its one line, with the exit of a refusal and no file written. */
  async function refused(command: 'export' | 'screenshot', ...flags: string[]): Promise<string> {
    const out = path.join(place, `refused-${command}.png`)
    const ran = await commandLine(place, [command, 'plan', '--dir', folder, '--out', out, ...flags])
    expect(ran.code, ran.all).toBe(EXIT.refused)
    expect(ran.out).toBe('')
    expect(existsSync(out)).toBe(false)
    expect(ran.err).not.toContain('options.')
    return ran.err
  }

  it.each(['export', 'screenshot'] as const)('%s says --only and --layer', async (command) => {
    expect(await refused(command, '--only', 'Nobody')).toBe(`${NAME.command}: --only "Nobody" is not the id or the label of a shape in this diagram.`)
    expect(await refused(command, '--option', 'only=Nobody')).toBe(`${NAME.command}: --only "Nobody" is not the id or the label of a shape in this diagram.`)
    expect(await refused(command, '--only', 'Ann,Bob,Ann')).toBe(`${NAME.command}: --only names 3 shapes and this diagram has 2.`)
    expect(await refused(command, '--only', 'Ann', '--layer', 'Layer 1')).toBe(`${NAME.command}: --only keeps the frame of the whole diagram and --layer closes in: send one of the two.`)
    expect(await refused(command, '--only', 'Ann', '--scenario', 'A day')).toBe(`${NAME.command}: --only is for a picture of the diagram as it is drawn: leave --scenario out.`)
    expect(await refused(command, '--layer', 'Nowhere')).toMatch(new RegExp(`^${NAME.command}: --layer "Nowhere" is not a layer of this diagram\\. Its layers, top first: `))
  })

  it('screenshot says --shapes, its own flag; export, which takes the shapes by their key, says --option shapes', async () => {
    expect(await refused('screenshot', '--shapes', 'Nobody')).toBe(`${NAME.command}: --shapes "Nobody" is not the id or the label of a shape in this diagram.`)
    expect(await refused('screenshot', '--only', 'Ann', '--shapes', 'Bob')).toBe(`${NAME.command}: --only keeps the frame of the whole diagram and --shapes closes in: send one of the two.`)
    expect(await refused('export', '--option', 'shapes=Nobody')).toBe(`${NAME.command}: --option shapes "Nobody" is not the id or the label of a shape in this diagram.`)
    expect(await refused('export', '--option', 'shapes=Ann,Nobody')).toBe(`${NAME.command}: --option shapes "Nobody" is not the id or the label of a shape in this diagram.`)
    expect(await refused('export', '--only', 'Ann', '--option', 'shapes=Bob')).toBe(`${NAME.command}: --only keeps the frame of the whole diagram and --option shapes closes in: send one of the two.`)
  })

  it('export says --only where the format is no picture', async () => {
    const ran = await commandLine(place, ['export', 'plan', '--dir', folder, '--format', 'svg', '--out', '-', '--only', 'Ann'])
    expect([ran.code, ran.out, ran.err]).toEqual([EXIT.refused, '', `${NAME.command}: --only is for a picture (png, jpeg, webp), not for svg.`])
  })
})
