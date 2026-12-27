import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readScript, SCRIPT_BOUNDS } from '../src/api/takeScript'
import type { TakeScript } from '../src/api/takeScript'
import { DID, MAX_UI_ACTIONS } from '../src/api/view'
import { TAKE_FILM } from '../src/export/recording'
import { videoOf } from '../src/export/testing/videoOfViewport'
import { REST, takeOfScript } from '../src/record/takeScripted'
import type { ScriptStage } from '../src/record/takeScripted'
import { anchorOf, onOneLine, read } from '../src/testing/pages'
import type { RunningServer } from './app'
import { KEPT_BY_A_SERVER } from './recordingsOfDrawing'
import { NEEDS } from './recordingsRoute'
import { Exporter, ExportError, givesUpAfter, STAGE_SIZE } from './render'
import type { ExporterOptions } from './render'
import { bakery, BAKERY_ID, contexts, cut, handed, HEADING, headingStands, jsonBlocksOf, kindsNamed, lengthAndSteps, SAID_OF_BOUNDS, serverWithBakery, TAKEN } from './testing/scriptOfPage'

/**
 * What docs/api.md says of a video made by a script, held against the code: its numbers are read from the code,
 * its example is cut out of the page and sent to a server of this file, and each refusal that it quotes is what
 * is answered, with its status. No Chromium is started and no row waits.
 */

vi.mock('playwright-core', async () => (await import('./testing/scriptOfPage')).standInBrowser())

const PAGE = 'docs/api.md'

/** What the page says under the heading, as far as the rule that ends its part: on one line where a sentence is looked for. */
const PART = cut(read(PAGE), `\n### ${HEADING}\n`, '\n---\n')
const SAYS = onOneLine(PART)

/** The body of the example: the first block of JSON of the part. */
const EXAMPLE = jsonBlocksOf(PART)[0] as { format: string; options: { what: string; script: unknown } }

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'script-page-of-api-'))
  running = await serverWithBakery(root)
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** The export of the drawing asked of the server of this file, by a program or with the headers that a page sends. */
const exported = (body: unknown, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(`${running.url}/api/diagrams/${BAKERY_ID}/export`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

/** What the server answers a film of the drawing with these options: its status and its sentence. */
async function answered(options: Record<string, unknown>, headers?: Record<string, string>): Promise<{ status: number; says: unknown }> {
  const answer = await exported({ format: 'mp4', options }, headers)
  return { status: answer.status, says: ((await answer.json()) as { error?: unknown }).error }
}

const ONE_STEP = [{ at: 0, actions: [{ type: 'showAll' }] }]

describe('the part of docs/api.md on a video made by a script', () => {
  it('stands under a heading of its own, and the rows of the formats and of a recording lead there', () => {
    expect(headingStands()).toBe(true)
    expect(PART).not.toBe('')
    const rows = read(PAGE).split('\n')
    for (const first of ['| `mp4`, `webm`, `gif` |', '| `recording` |']) expect(rows.find((row) => row.startsWith(first))).toContain(`(#${anchorOf(HEADING)})`)
  })

  it('says of a kept recording alone that its film takes take, timeout and the three ticks and no other option', () => {
    const row = read(PAGE).split('\n').find((line) => line.startsWith('| `recording` |')) ?? ''
    expect(row).not.toContain('The film takes `take`')
    expect(row).toContain('The film of a kept recording takes `take`, `timeout`, `pointer`, `canvasTools` and `labels`, and no other option.')
  })

  it('says each bound of one script with the number of the code', () => {
    for (const said of Object.values(SAID_OF_BOUNDS)) expect(SAYS).toContain(said)
    expect(SAYS).toContain(`${givesUpAfter(undefined, true) / 60_000} minutes`)
  })

  it('has no number in its table of bounds that the code does not hold', () => {
    const table = cut(PART, '| A script may hold |', '\n\n')
    const held = [SCRIPT_BOUNDS.seconds, SCRIPT_BOUNDS.gifSeconds, SCRIPT_BOUNDS.steps, SCRIPT_BOUNDS.actions, MAX_UI_ACTIONS, SCRIPT_BOUNDS.bytes / (1024 * 1024), SCRIPT_BOUNDS.depth, SCRIPT_BOUNDS.ids, SCRIPT_BOUNDS.labelReads, SCRIPT_BOUNDS.goingsIn, REST.mostMs / 1000, givesUpAfter(undefined, true) / 60_000]
    const numbers = (table.match(/\d[\d,]*/g) ?? []).map((number) => Number(number.replaceAll(',', '')))
    expect(numbers.length).toBeGreaterThanOrEqual(held.length)
    expect(numbers.filter((number) => !held.includes(number))).toEqual([])
  })

  it('names the kinds of view command that a script takes, and no other kind', () => {
    expect(kindsNamed(PART)).toEqual(TAKEN)
  })

  it('has an example that reads well against its drawing, with the length and the steps that the page says', () => {
    expect(EXAMPLE).toMatchObject({ format: 'mp4', options: { what: 'recording' } })
    const script = readScript(bakery(), EXAMPLE.options.script, { gif: false })
    expect(script).not.toHaveProperty('refused')
    expect(SAYS).toContain(`${lengthAndSteps(script as TakeScript)}.`)
  })

  it('has an example that a server makes a film of, and quotes the sentence of its header, which travels percent-encoded', async () => {
    handed.length = 0
    const answer = await exported(EXAMPLE)
    expect(answer.status).toBe(200)
    expect(new TextDecoder().decode(await answer.arrayBuffer())).toBe('film')
    expect(handed).toEqual([readScript(bakery(), EXAMPLE.options.script, { gif: false })])
    const header = answer.headers.get('x-superglass-said') ?? ''
    const said = decodeURIComponent(header)
    expect(header).not.toBe(said)
    expect(PART).toContain(`\n${said}\n`)
    expect(PART).toContain(header.slice(0, 'The%20film%20is'.length))
  })
})

describe('each refusal that docs/api.md quotes of a script is what is answered, with its status', () => {
  /** The sentence stands in the part, to the letter. */
  const quoted = (sentence: string): string => {
    expect(SAYS).toContain(`\`${sentence}\``)
    return sentence
  }

  it('400 by a server on this computer: a kind that is not taken, a take beside the script, another option, no recording, a script that is too large', async () => {
    const tooLarge = [{ at: 0, actions: [{ type: 'showAll', note: 'x'.repeat(SCRIPT_BOUNDS.bytes) }] }]
    expect(await answered({ what: 'recording', script: [{ at: 0, actions: [{ type: 'toast', message: 'Fresh bread' }] }] })).toEqual({ status: 400, says: quoted('steps[0]: actions[0] (toast): a script takes the view commands view, showOnly, showAll, focusLayers, openDiagram and closeDiagram, and no other kind.') })
    expect(await answered({ what: 'recording', script: ONE_STEP, take: 'any' })).toEqual({ status: 400, says: quoted('A film is of a kept recording ("options.take") or of a script ("options.script"): leave one of the two out.') })
    expect(await answered({ what: 'recording', script: ONE_STEP, mode: '2d' })).toEqual({ status: 400, says: quoted('A film of a script shows what its steps do: leave "options.mode" out.') })
    expect(await answered({ what: 'recording', script: ONE_STEP, width: 800 })).toEqual({ status: 400, says: quoted('A film of a script shows what its steps do: leave "options.width" out, and send the size of the video as "options.viewport" with "width" and "height".') })
    expect(await answered({ what: 'recording', script: ONE_STEP, viewport: 'wide' })).toEqual({ status: 400, says: quoted('"options.viewport" beside a script holds "width" and "height", each a number of pixels, and nothing else.') })
    expect(await answered({ script: ONE_STEP })).toEqual({ status: 400, says: quoted('A script ("options.script") goes with the export of a recording: send "what": "recording" in "options" with it, or leave the script out.') })
    expect(await answered({ what: 'recording', script: tooLarge })).toEqual({ status: 400, says: quoted(`A script is ${SAID_OF_BOUNDS.text} at the most.`) })
  })

  it('403 to a page of this computer that the server does not serve, before the script is looked at', async () => {
    expect(await answered({ what: 'recording', script: 'no script' }, { origin: 'http://127.0.0.1:1' })).toEqual({ status: 403, says: quoted(NEEDS['needs-the-app']) })
  })

  it('400 where the export is made with no server and 403 by a server that answers other computers, before the script is looked at', async () => {
    const asked = async (made: ExporterOptions): Promise<unknown> => new Exporter(made).export(bakery(), 'mp4', { what: 'recording', script: 'no script' }).catch((error: unknown) => (error instanceof ExportError ? { status: error.status, says: error.message } : error))
    expect(await asked({ appUrl: () => null, alone: true })).toEqual({ status: 400, says: quoted(KEPT_BY_A_SERVER) })
    expect(await asked({ appUrl: () => null, files: root })).toEqual({ status: 403, says: quoted(NEEDS['needs-this-computer']) })
  })

  it('504 where the picture does not come to rest after a step, within the bound of the code: no pause of the row is a wait', async () => {
    const stage: ScriptStage = {
      begin: () => {
        throw new Error('No take begins on a stage that never rests.')
      },
      act: async (actions) => actions.map(() => ({ did: DID.done })),
      atRest: () => false,
      pause: async () => undefined,
    }
    const ended = (await takeOfScript({ ticks: 30, steps: [{ tick: 0, actions: [{ type: 'showAll' }] }] }, stage, REST).catch((error: unknown) => error)) as Error & { status?: number }
    expect({ status: ended.status, says: ended.message }).toEqual({ status: 504, says: quoted(`steps[0]: the stage did not come to rest within ${REST.mostMs / 1000} seconds, so no film was made.`) })
  })
})

describe('what docs/api.md says of the size of a video made by a script', () => {
  /** The paragraph of the size, on one line. */
  const SIZE = onOneLine(cut(PART, '**The size of the video.**', '\n\n'))
  const { width, height, least, most } = STAGE_SIZE

  it('names each option that goes beside a script, and the door takes each', async () => {
    expect(SAYS).toContain('**Beside `script`** the options take `duration`, `viewport` and `timeout`. Every other option is refused by its name.')
    expect(SAYS).not.toContain('and nothing else. `duration`')
    handed.length = 0
    expect((await exported({ format: 'mp4', options: { what: 'recording', script: ONE_STEP, duration: 2, viewport: {}, timeout: 60_000 } })).status).toBe(200)
    expect(handed).toHaveLength(1)
  })

  it('says the size where none is asked, the bounds of a side and the longest side of a film with the numbers of the code', () => {
    expect(SIZE).toContain(`Without \`viewport\` the video is ${width} × ${height} pixels.`)
    expect(SIZE).toContain(`A side below ${least} counts as ${least} and a side above ${most} as ${most}, a fraction is rounded, and a side that is left out stays at ${width} or ${height}.`)
    expect(SIZE).toContain(`it is never more than ${TAKE_FILM.side} pixels on a side`)
    expect(SAYS).not.toContain(`The video is ${width} × ${height} pixels.`)
  })

  it('gives for each size that it names the video that the film maker plans of it', () => {
    const given = [...SIZE.matchAll(/(\d+) × (\d+) gives (\d+ × \d+)/g)]
    expect(given).toHaveLength(2)
    for (const [, wide, high, video] of given) expect(videoOf({ width: Number(wide), height: Number(high) })).toBe(video)
  })

  it('prints a viewport for a slide that the server takes: the page that films is of that size, and so is the video', async () => {
    const [, printed = ''] = SIZE.match(/`"viewport": (\{[^`]*\})`/) ?? []
    const viewport = JSON.parse(printed) as { width: number; height: number }
    expect(SIZE).toContain(`the video is then ${videoOf(viewport)} pixels`)
    contexts.length = 0
    expect((await exported({ format: 'mp4', options: { what: 'recording', script: ONE_STEP, viewport } })).status).toBe(200)
    expect(contexts).toEqual([{ viewport, deviceScaleFactor: 1 }])
    expect(viewport.width / viewport.height).toBe(16 / 9)
  })

  it('says of the film of a kept recording alone that it has the size where none is asked', () => {
    const row = read(PAGE).split('\n').find((line) => line.startsWith('| `recording` |')) ?? ''
    expect(row).toContain(`The film of a kept recording is ${width} × ${height} pixels`)
    expect(row).not.toContain(`It is ${width} × ${height} pixels`)
  })
})

describe('the row of docs/api.md on a kept recording, of its three options beside another export', () => {
  it('quotes the sentence that the server answers a picture with', async () => {
    const row = read(PAGE).split('\n').find((line) => line.startsWith('| `recording` |')) ?? ''
    const quoted = row.match(/Beside any other export each of the three is refused by its name unless it is `false`, as in `([^`]+)`/)?.[1]
    const answer = await exported({ format: 'svg', options: { pointer: true } })
    expect({ status: answer.status, says: ((await answer.json()) as { error?: unknown }).error }).toEqual({ status: 400, says: quoted })
    const unasked = await exported({ format: 'svg', options: { pointer: false } })
    expect(unasked.status).toBe(200)
    expect((await unasked.text()).startsWith('<')).toBe(true)
  })
})
