import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { exportReady, EXPORT_READY_MS } from '../server/testing/exportReady'
import { FILM_TICKS } from '../src/export/keptRecordingFilm'
import { NAME } from '../src/name.mjs'
import { optionsInFlags } from './commands/output'
import { EXIT } from './errors'
import { arch3d as commandLine } from './host/testing'

/**
 * `hover`, `pointer`, `canvasTools` and `labels` on the command line: the help of `export` names them in the row of
 * --option, a refusal that names one says it as it is typed, and an export that has nothing to show for one
 * writes no file.
 */

const MINE = 'Written before the export.\n'
/** Each option as it is typed to change the film: the hover is on where it is left out, the others are off. */
const TYPED = FILM_TICKS.map((tick) => `--option ${tick}=${tick !== 'hover'}`)

let root: string
let dir: string
let places = 0

/** A new empty folder for the file of a case. */
async function emptyPlace(): Promise<string> {
  const place = path.join(root, `place-${++places}`)
  await mkdir(place)
  return place
}

/** `export` of the drawing of these cases into `out`, with what else was typed. */
const exported = (out: string, ...typed: string[]): ReturnType<typeof commandLine> => commandLine(root, ['export', 'rope-walk', '--dir', dir, '--out', out, ...typed])

beforeAll(exportReady, EXPORT_READY_MS)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'ticks-as-typed-'))
  dir = path.join(root, 'diagrams')
  expect((await commandLine(root, ['new', 'Rope walk', '--dir', dir])).code).toBe(EXIT.ok)
})

describe('hover, pointer, canvasTools and labels on the command line', () => {
  it('stand in the row of --option of the help of export, each as it is typed, with what the film shows for them', async () => {
    const help = (await commandLine(root, ['export', '--help'])).out
    const from = help.indexOf('  --option <key=value>')
    const row = help.slice(from, help.indexOf('\n\n', from))
    for (const typed of TYPED) expect(row).toContain(typed)
    expect(row.replace(/\s+/g, ' ')).toContain('(the film of a kept recording shows what the pointer brought up; hover=false leaves it out; the arrow at the pointer, the tools of the canvas, the phase and the command are each off where left out)')
    expect(row).toContain('and for a 3D model: sheets, labels, base')
    // The lines of the film stand within the 100 letters of their neighbours.
    const lines = row.split('\n')
    const first = lines.findIndex((line) => line.includes(TYPED[0]))
    const last = lines.findIndex((line) => line.endsWith('are each off where left out)'))
    expect(last).toBeGreaterThan(first)
    for (const line of lines.slice(first, last + 1)) expect(line.length).toBeLessThanOrEqual(100)
  })

  it.each([...FILM_TICKS])('are said as they are typed in a refusal that names one: %s', (tick) => {
    for (const command of ['export', 'screenshot']) {
      expect(optionsInFlags(`"options.${tick}" must be true or false.`, command)).toBe(`--option ${tick} must be true or false.`)
      expect(optionsInFlags(`"options.${tick}" goes with the film of a kept recording alone: leave it out.`, command)).toBe(`--option ${tick} goes with the film of a kept recording alone: leave it out.`)
    }
  })

  it('say the option of the labels of a picture as each command types it', () => {
    const refused = '"options.labels" goes with the film of a kept recording and with a 3D model of the diagram alone: leave it out, or say how the labels of a picture are drawn with "options.labelMode".'
    const typed = '--option labels goes with the film of a kept recording and with a 3D model of the diagram alone: leave it out, or say how the labels of a picture are drawn with'
    expect(optionsInFlags(refused, 'export')).toBe(`${typed} --option labelMode.`)
    expect(optionsInFlags(refused, 'screenshot')).toBe(`${typed} --labels.`)
  })

  it.each([
    ['the story as text', ['--what', 'story', '--format', 'md'], 'tale.md', 'pointer=true', '--option pointer goes with the film of a kept recording alone: leave it out.'],
    ['a picture as svg', ['--format', 'svg'], 'plan.svg', 'pointer=true', '--option pointer goes with the film of a kept recording alone: leave it out.'],
    ['a picture as svg with the hover', ['--format', 'svg'], 'plan.svg', 'hover=true', '--option hover goes with the film of a kept recording alone: leave it out.'],
    ['a picture as svg with a word for a value', ['--format', 'svg'], 'plan.svg', 'canvasTools=maybe', '--option canvasTools must be true or false.'],
    ['a 3D model with a word for its labels', ['--format', 'glb'], 'walk.glb', 'labels=FALSE', '--option labels must be true or false.'],
    ['a picture as svg with its labels', ['--format', 'svg'], 'plan.svg', 'labels=true', '--option labels goes with the film of a kept recording and with a 3D model of the diagram alone: leave it out.'],
  ] as const)('refuse an export that has nothing to show for them in one line, and no file is written: %s', async (_what, kind, name, option, says) => {
    const place = await emptyPlace()
    const refused = await exported(path.join(place, name), ...kind, '--option', option)
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toBe(`${NAME.command}: ${says}`)
    expect(refused.out).toBe('')
    expect(await readdir(place)).toEqual([])
    // A file that stood at --out keeps its bytes.
    await writeFile(path.join(place, name), MINE)
    expect((await exported(path.join(place, name), ...kind, '--option', option)).code).toBe(EXIT.refused)
    expect(await readFile(path.join(place, name), 'utf8')).toBe(MINE)
    expect(await readdir(place)).toEqual([name])
  })

  it('ask nothing where they are false: the picture is written as with none', async () => {
    const place = await emptyPlace()
    const [plain, off] = [path.join(place, 'plain.svg'), path.join(place, 'off.svg')]
    expect((await exported(plain, '--format', 'svg')).code).toBe(EXIT.ok)
    expect((await exported(off, '--format', 'svg', '--option', 'hover=false', '--option', 'pointer=false', '--option', 'canvasTools=false', '--option', 'labels=false')).code).toBe(EXIT.ok)
    expect(await readFile(off, 'utf8')).toBe(await readFile(plain, 'utf8'))
  })
})
