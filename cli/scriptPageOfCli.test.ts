import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../server/app'
import { ADDRESS, bakery, contexts, cut, handed, headingStands, jsonBlocksOf, kindsNamed, lengthAndSteps, SAID_OF_BOUNDS, serverWithBakery, TAKEN } from '../server/testing/scriptOfPage'
import { readScript } from '../src/api/takeScript'
import { FILM_TICKS } from '../src/export/keptRecordingFilm'
import type { TakeScript } from '../src/api/takeScript'
import { videoOf } from '../src/export/testing/videoOfViewport'
import { NAME } from '../src/name.mjs'
import { read } from '../src/testing/pages'
import { exportOptions } from './commands/output'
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

/** The commands that the example prints: the first makes the video, the second makes it in the size of a slide. */
const COMMANDS = [...EXAMPLE.matchAll(/```bash\n(.*)\n```/g)].map(([, typed]) => typed)

/** A command of the page run as typed, with what a row adds, against the server of this file and beside the file of steps: its exit code and what it printed, line by line. */
async function ran(typed: string, more: string[] = []): Promise<{ exit: number; printed: string[] }> {
  const [command, ...args] = typed.split(' ')
  expect(command).toBe(NAME.command)
  await writeFile(path.join(root, 'walk.json'), `${FILE}\n`)
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') }
  const exit = await run([...args, ...more, '--server', running.url], io)
  return { exit, printed: out.join('\n').split('\n') }
}

describe('the row of docs/cli.md on a video made by a script', () => {
  it('says the bounds that it names with the numbers of the code', () => {
    for (const said of [SAID_OF_BOUNDS.seconds, SAID_OF_BOUNDS.gifSeconds, SAID_OF_BOUNDS.text]) expect(ROW).toContain(said)
  })

  it('names the kinds of view command that a script takes, and no other kind', () => {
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
    handed.length = 0
    const { exit, printed } = await ran(COMMANDS[0])
    expect(exit).toBe(EXIT.ok)
    expect(handed).toEqual([script()])
    const [wrote, said, ...more] = printed
    const [, saidByThePage] = cut(EXAMPLE, 'Wrote /', '\n```').split('\n')
    expect(wrote).toMatch(/^Wrote .*walk\.mp4 \(.*, rendered by the app in headless Chromium\)$/)
    expect(said).toBe(saidByThePage)
    expect(more).toEqual([])
  })
})

describe('the size of a video made by a script in docs/cli.md', () => {
  /** The two options of the size as the row types them. */
  const OPTIONS = ROW.match(/`(--option viewport\.width=\d+ --option viewport\.height=\d+)`/)?.[1] ?? ''
  /** The viewport that such options nest to. */
  const viewport = (typed: string): { width: number; height: number } => {
    const [width, height] = ['width', 'height'].map((side) => Number(typed.match(new RegExp(`viewport\\.${side}=(\\d+)`))?.[1]))
    return { width, height }
  }

  it('types the size in its row as two options, with the video that they give, and says that --width and --height are not it', () => {
    expect(OPTIONS).not.toBe('')
    expect(ROW).toContain(`For a video in the size of a slide, ${videoOf(viewport(OPTIONS))} pixels, add \`${OPTIONS}\`; \`--width\` and \`--height\` are the size of a picture and are refused here.`)
  })

  it('prints the command once more with the options of the row, and it makes the video: the page that films has the size typed', async () => {
    expect(COMMANDS).toEqual([COMMANDS[0], `${COMMANDS[0]} ${OPTIONS}`])
    expect(EXAMPLE).toContain(`the size of the video, ${videoOf(viewport(COMMANDS[1]))} pixels:`)
    contexts.length = 0
    handed.length = 0
    expect((await ran(COMMANDS[1])).exit).toBe(EXIT.ok)
    expect(contexts).toEqual([{ viewport: viewport(COMMANDS[1]), deviceScaleFactor: 1 }])
    expect(handed).toEqual([script()])
  })

  it.each(['--width', '--height'])('%s beside the script is refused, and the answer says where the size of the video goes', async (flag) => {
    contexts.length = 0
    const { exit, printed } = await ran(COMMANDS[0], [flag, '1920'])
    expect(exit).toBe(EXIT.refused)
    expect(printed.join(' ')).toContain('send the size of the video as "options.viewport" with "width" and "height"')
    expect(contexts).toEqual([])
  })
})

describe('what docs/cli.md says of the film of a kept recording', () => {
  /** The row of the command in the table of Output. */
  const FILM_ROW = ROWS.find((row) => row.startsWith(`| \`${NAME.command} export <diagram> --what recording --out `)) ?? ''

  it('types the option that leaves the hover out and the three that add to the film, and the command reads each as typed', () => {
    const typed = [...FILM_ROW.matchAll(/`--option (\w+=(?:true|false))`/g)].map(([, pair]) => pair)
    expect(typed).toEqual(FILM_TICKS.map((tick) => `${tick}=${tick !== 'hover'}`))
    expect(exportOptions({ values: { option: typed }, positionals: [] }, 'export')).toEqual(Object.fromEntries(FILM_TICKS.map((tick) => [tick, tick !== 'hover'])))
  })
})
