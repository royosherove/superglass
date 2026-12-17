import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { headersSaying } from '../src/api/wire.mjs'
import { createDocument, createNode } from '../src/model/defaults'
import { thereIn } from '../src/model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../src/model/phasesFixture'
import { serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { PHASE_WAY } from '../server/pictureNames'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import { arch3d as commandLine } from './host/testing'

/**
 * What `export` and `screenshot` do with --phase: they ask for the drawing as of that phase, say which phase the
 * file is of, and name the file after it. A server that says nothing of the phase runs a build from before the
 * option: its file is not written. The stand-in server here says the phase in a header, as a server does, or
 * says nothing of it.
 */

let server: Server
let address: string
let place: string
/** The options of every export that the stand-in server was asked for, in order. */
const asked: Array<Record<string, unknown>> = []
/** Whether the stand-in is of a build that knows "phase". */
let knows = true
/** A header of the phase as no server of the build writes it: percent-encoding that is cut short. */
const UNDECODABLE = '%E0%A4%A'
/** A name of a phase as a server may say it: a line break and a terminal's escape in it, made from code points. */
const HOSTILE = `Pilot${String.fromCodePoint(0x0a, 0x1b)}[2J`

beforeAll(async () => {
  place = await mkdtemp(path.join(tmpdir(), 'picture-phase-'))
  const health = JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: place, diagrams: 1, app: true })
  server = createServer((req, res) => {
    const sent: Buffer[] = []
    req.on('data', (part: Buffer) => sent.push(part))
    req.on('end', () => {
      if (req.method !== 'POST') return void res.writeHead(200, { 'Content-Type': 'application/json' }).end(health)
      const { options } = JSON.parse(Buffer.concat(sent).toString('utf8')) as { options: Record<string, unknown> }
      asked.push(options)
      // The server says the phase by its name, whatever word found it.
      const named = options.phase === 'undecodable' ? UNDECODABLE : encodeURIComponent(options.phase === 'hostile' ? HOSTILE : 'Pilot')
      const mark = knows && options.phase !== undefined ? headersSaying({ phase: named }) : {}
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

describe.each(['export', 'screenshot'] as const)('%s --phase', (command) => {
  it('sends the word typed after it as "phase"', async () => {
    expect((await sent(command, '--phase', 'Pilot')).phase).toBe('Pilot')
  })

  it('sends nothing of it where it was not typed, and --option phase= goes as every key does', async () => {
    expect(await sent(command)).not.toHaveProperty('phase')
    expect((await sent(command, '--option', 'phase=p_pilot')).phase).toBe('p_pilot')
  })

  it('says in its help what the option does, in the one sentence that the server has for it', async () => {
    const row = await helpRow(command, '--phase <name>')
    expect(row.words).toBe(`--phase <name> ${PHASE_WAY}`)
    expect(row.after).toBe('--in')
  })

  it('says under "Wrote ..." which phase the file is of, by the name that the server says, and "phase" with --json', async () => {
    const out = path.join(place, `said-${command}.png`)
    const ran = await commandLine(place, [command, 'plan', '--server', address, '--out', out, '--phase', 'p_pilot'])
    expect(ran.out.split('\n').slice(1).join('\n').trim()).toBe('This file is of the drawing as of “Pilot”.')
    const json = await commandLine(place, [command, 'plan', '--server', address, '--out', out, '--phase', 'p_pilot', '--json'])
    expect(JSON.parse(json.out)).toMatchObject({ out, phase: 'Pilot' })
    const whole = await commandLine(place, [command, 'plan', '--server', address, '--out', out, '--json'])
    expect(JSON.parse(whole.out)).not.toHaveProperty('phase')
  })

  it('says it on the error stream where the file goes to standard output, with nothing in the name that a terminal would obey', async () => {
    const format = command === 'export' ? ['--format', 'png'] : []
    const piped = await commandLine(place, [command, 'plan', '--server', address, ...format, '--out', '-', '--phase', 'hostile'])
    expect([piped.code, piped.out]).toEqual([EXIT.ok, 'a picture'])
    const lines = piped.err.trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toBe('This file is of the drawing as of “Pilot \\u001b[2J”.')
  })
})

/** The sentence of the command where the server does not say that it took the option. */
const older = (): string =>
  `The ${NAME.display} server at ${address} runs an older build than this command and does not know --phase: stop it and start it again (${commandName()} stop --server ${address}, then ${commandName()} serve --background with the port and the folder it was started with).`

describe.each(['export', 'screenshot'] as const)('%s --phase to a server whose header of the phase does not decode', (command) => {
  it('is refused in the sentence for a server that did not take the option, with exit 5, and no file is written', async () => {
    const out = path.join(place, `undecoded-${command}.png`)
    const ran = await commandLine(place, [command, 'plan', '--server', address, '--out', out, '--phase', 'undecodable'])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.err).toBe(`${NAME.command}: ${older()}`)
    expect(ran.out).toBe('')
    expect(existsSync(out)).toBe(false)
  })
})

describe.each(['export', 'screenshot'] as const)('%s --phase to a server of a build from before the option', (command) => {
  it.each([['--phase', 'Pilot'], ['--option', 'phase=Pilot']])('%s %s is refused in one sentence that names the server and the flag, with exit 5, and no file is written', async (...flags) => {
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

  it('a file asked without --phase is written as that server hands it', async () => {
    knows = false
    const out = path.join(place, `whole-${command}.png`)
    const ran = await commandLine(place, [command, 'plan', '--server', address, '--out', out])
    expect(ran.code).toBe(EXIT.ok)
    expect(existsSync(out)).toBe(true)
  })
})

describe('a file of a drawing as of a phase, by the command itself', () => {
  /** A folder with the drawing in three phases, and one with a drawing that has no phases. */
  let folder: string
  const { pilot: PILOT } = FIXTURE_PHASES

  beforeAll(async () => {
    folder = path.join(place, 'drawn')
    await mkdir(folder)
    await writeFile(path.join(folder, `ticket${TECH.drawing.written}`), serializeDocument(phasesFixture()))
    const plain = createDocument('Plain')
    plain.nodes.n_a = createNode({ id: 'n_a', layerId: plain.layers[0].id, label: 'A' })
    await writeFile(path.join(folder, `plain${TECH.drawing.written}`), serializeDocument(plain))
  })

  it('an SVG with --phase is of that phase, and the command names it after the phase', async () => {
    const into = await mkdtemp(path.join(place, 'named-'))
    const ran = await commandLine(into, ['export', 'ticket', '--dir', folder, '--format', 'svg', '--phase', 'pilot'])
    expect(ran.code, ran.all).toBe(EXIT.ok)
    const written = path.join(into, 'Ticket to pull request in three phases, as of Pilot.svg')
    expect(ran.out.split('\n')[1]).toBe('This file is of the drawing as of “Pilot”.')
    const svg = await readFile(written, 'utf8')
    const drawn = [...new Set([...svg.matchAll(/ data-id="([^"]+)"/g)].map((found) => found[1]))].sort()
    const { shapes, connectors } = thereIn(phasesFixture(), PILOT, null)
    expect(drawn).toEqual([...shapes, ...connectors].sort())
  })

  /** What a command says where its file is refused: its one line, with the exit of a refusal and no file written. */
  async function refused(command: 'export' | 'screenshot', drawing: string, ...flags: string[]): Promise<string> {
    const out = path.join(place, `refused-${command}.png`)
    const ran = await commandLine(place, [command, drawing, '--dir', folder, '--out', out, ...flags])
    expect(ran.code, ran.all).toBe(EXIT.refused)
    expect(ran.out).toBe('')
    expect(existsSync(out)).toBe(false)
    expect(ran.err).not.toContain('options.')
    return ran.err
  }

  it.each(['export', 'screenshot'] as const)('%s says --phase where a word names no phase, where the drawing has none, and beside a run', async (command) => {
    expect(await refused(command, 'ticket', '--phase', 'Pilat')).toBe(`${NAME.command}: --phase: No phase “Pilat”. The phases are “Today”, “Pilot”, “Scale”. Did you mean "Pilot"?`)
    expect(await refused(command, 'plain', '--phase', 'Pilot')).toBe(`${NAME.command}: --phase: No phase “Pilot”. This drawing has no phases. To add one, apply the operation setPhase with a "name".`)
    expect(await refused(command, 'ticket', '--phase', 'Pilot', '--scenario', 's_ticket')).toBe(`${NAME.command}: --phase is for the diagram as it is drawn in one phase: leave --scenario out.`)
  })

  it('export says --phase where the file is the JSON file', async () => {
    const ran = await commandLine(place, ['export', 'ticket', '--dir', folder, '--format', 'json', '--out', '-', '--phase', 'Pilot'])
    expect([ran.code, ran.out, ran.err]).toEqual([EXIT.refused, '', `${NAME.command}: The JSON file is the drawing itself, with every phase: leave --phase out.`])
  })
})
