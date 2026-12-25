import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../server/app'
import { ADDRESS, bakery, cut, handed, headingStands, jsonBlocksOf, kindsNamed, lengthAndSteps, SAID_OF_BOUNDS, serverWithBakery, TAKEN } from '../server/testing/scriptOfPage'
import { readScript } from '../src/api/takeScript'
import type { TakeScript } from '../src/api/takeScript'
import { NAME } from '../src/name.mjs'
import { read } from '../src/testing/pages'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * What docs/cli.md says of a video made by a script, held against the code: the numbers of its row are read
 * from the code, and its example is cut out of the page and run as printed, the file of steps and the command,
 * against a server of this file whose browser is a stand-in. No Chromium is started.
 */

vi.mock('playwright-core', async () => (await import('../server/testing/scriptOfPage')).standInBrowser())

const PAGE = read('docs/cli.md')
const ROWS = PAGE.split('\n')

/** The row of the command in the table of Output. */
const ROW = ROWS.find((row) => row.startsWith(`| \`${NAME.command} export <diagram> --what recording --script `)) ?? ''

/** The example: the file of steps, the command and what it prints. */
const EXAMPLE = cut(PAGE, '\nA video made by a script: ', '\n#### ')

/** The file of steps as the page prints it, and the script that it holds. */
const FILE = cut(EXAMPLE, '[\n', '\n```')
const script = (): TakeScript => readScript(bakery(), jsonBlocksOf(EXAMPLE)[0], { gif: false }) as TakeScript

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'script-page-of-cli-'))
  running = await serverWithBakery(root)
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the row of docs/cli.md on a video made by a script', () => {
  it('says the bounds that it names with the numbers of the code', () => {
    for (const said of [SAID_OF_BOUNDS.seconds, SAID_OF_BOUNDS.gifSeconds, SAID_OF_BOUNDS.text]) expect(ROW).toContain(said)
  })

  it('names the four kinds of view command that a script takes, and no other kind', () => {
    expect(kindsNamed(ROW)).toEqual(TAKEN)
  })

  it('points to the heading of docs/api.md, which stands', () => {
    expect(ROW).toContain(`(${ADDRESS})`)
    expect(headingStands()).toBe(true)
  })

  it('has its flag in the table of flags, under the length of a video', () => {
    expect(ROWS[ROWS.findIndex((row) => row.startsWith('| `--duration <s>`')) + 1]).toMatch(/^\| `--script <file\\\|->` \| `script` \| /)
  })
})

describe('the example of docs/cli.md of a video made by a script', () => {
  it('holds steps that read well against its drawing, with the length and the steps that the page prints', () => {
    expect(script()).not.toHaveProperty('refused')
    expect(EXAMPLE).toContain(`${lengthAndSteps(script())}.`)
  })

  it('is a command that makes the video as printed, and prints under Wrote the sentence that the page prints', async () => {
    const [, typed = ''] = EXAMPLE.match(/```bash\n(.*)\n```/) ?? []
    const [command, ...args] = typed.split(' ')
    expect(command).toBe(NAME.command)
    await writeFile(path.join(root, 'walk.json'), `${FILE}\n`)
    const out: string[] = []
    const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') }
    handed.length = 0
    expect(await run([...args, '--server', running.url], io)).toBe(EXIT.ok)
    expect(handed).toEqual([script()])
    const [wrote, said, ...more] = out.join('\n').split('\n')
    const [, saidByThePage] = cut(EXAMPLE, 'Wrote /', '\n```').split('\n')
    expect(wrote).toMatch(/^Wrote .*walk\.mp4 \(.*, rendered by the app in headless Chromium\)$/)
    expect(said).toBe(saidByThePage)
    expect(more).toEqual([])
  })
})
