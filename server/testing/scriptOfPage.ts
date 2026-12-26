import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { vi } from 'vitest'
import { applyOps } from '../../src/api'
import { SCRIPT_BOUNDS, SCRIPT_TAKES, SCRIPT_TICKS_A_SECOND } from '../../src/api/takeScript'
import type { TakeScript } from '../../src/api/takeScript'
import { MAX_UI_ACTIONS } from '../../src/api/view'
import { createDocument } from '../../src/model/defaults'
import type { ArchDocument } from '../../src/model/types'
import { REST } from '../../src/record/takeScripted'
import { anchorOf, read } from '../../src/testing/pages'
import { startServer } from '../app'
import type { RunningServer } from '../app'

/**
 * What the rows of the pages on a video made by a script share: the heading that the pages point to, the
 * numbers of the code as a page says them, the drawing that the example of every page is of, how an example is
 * cut out of a page, and a server whose browser is a stand-in.
 */

/** The heading of docs/api.md under which a video made by a script is told. */
export const HEADING = 'A video made by a script'

/** That heading as another page of docs/ links it. */
export const ADDRESS = `api.md#${anchorOf(HEADING)}`

/** Whether docs/api.md has that heading, so that a page that points there points to something. */
export const headingStands = (): boolean => read('docs/api.md').includes(`\n### ${HEADING}\n`)

/** The text of a page from the first place of `start` up to the next place of `end`; nothing where `start` is not there. */
export function cut(page: string, start: string, end: string): string {
  const from = page.indexOf(start)
  if (from < 0) return ''
  const to = page.indexOf(end, from + start.length)
  return to < 0 ? page.slice(from) : page.slice(from, to)
}

/** What a fenced block of JSON of a text holds, block by block: a block of a bullet stands in from the margin. */
export const jsonBlocksOf = (text: string): unknown[] => [...text.matchAll(/```json\n([\s\S]*?)\n *```/g)].map(([, block]) => JSON.parse(block) as unknown)

const counted = (count: number): string => count.toLocaleString('en-US')

/** Each bound of one script as a page says it, with the number that the code holds. */
export const SAID_OF_BOUNDS = {
  seconds: `${SCRIPT_BOUNDS.seconds} seconds`,
  gifSeconds: `${SCRIPT_BOUNDS.gifSeconds} seconds as a gif`,
  steps: `${SCRIPT_BOUNDS.steps} steps`,
  actions: `${SCRIPT_BOUNDS.actions} view commands in all`,
  actionsOfAStep: `${MAX_UI_ACTIONS} view commands in one step`,
  text: `${SCRIPT_BOUNDS.bytes / (1024 * 1024)} MB of text`,
  depth: `${SCRIPT_BOUNDS.depth} deep`,
  ids: `${counted(SCRIPT_BOUNDS.ids)} shapes and layers`,
  labels: `${counted(SCRIPT_BOUNDS.labelReads)} labels`,
  goingsIn: `${SCRIPT_BOUNDS.goingsIn} times in all`,
  rest: `${REST.mostMs / 1000} seconds for the picture to come to rest`,
  pictures: `${SCRIPT_TICKS_A_SECOND} pictures a second`,
} as const

type Kind = keyof typeof SCRIPT_TAKES
const KINDS = Object.keys(SCRIPT_TAKES) as Kind[]

/** The kinds of view command that a script takes. */
export const TAKEN: Kind[] = KINDS.filter((kind) => SCRIPT_TAKES[kind])

/** The kinds of view command that a text names in code marks. */
export const kindsNamed = (text: string): Kind[] => KINDS.filter((kind) => text.includes(`\`${kind}\``))

/** How the answer says the length and the steps of a script that was read. */
export const lengthAndSteps = ({ ticks, steps }: TakeScript): string => `${(ticks / SCRIPT_TICKS_A_SECOND).toFixed(1)} s, ${steps.length} steps`

/** The drawing that the example of every page is of: a counter and a till, and on a second layer an oven and a rack. */
export const bakery = (): ArchDocument =>
  applyOps(createDocument('Bakery orders'), [
    { op: 'addLayer', id: 'kitchen', name: 'Kitchen' },
    { op: 'addShape', id: 'counter', kind: 'box', label: 'Counter' },
    { op: 'addShape', id: 'till', kind: 'box', label: 'Till' },
    { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven', layer: 'kitchen' },
    { op: 'addShape', id: 'rack', kind: 'box', label: 'Cooling rack', layer: 'kitchen' },
    { op: 'connect', from: 'oven', to: 'rack' },
  ]).doc

/** The id that a server gives that drawing. */
export const BAKERY_ID = 'bakery-orders'

/** The scripts that the stand-in page was handed, as the server read them. */
export const handed: unknown[] = []

/** What each context of the stand-in browser was made with: the size of its page among it. */
export const contexts: unknown[] = []

/** What each start of the stand-in browser was handed: its flags among it. */
export const launches: unknown[] = []

/**
 * A stand-in of the browser of a server, in place of `playwright-core`: no Chromium is started. It notes what
 * each context is made with; its page notes the script that it is handed and gives back a film of four letters.
 */
export function standInBrowser(): Record<string, unknown> {
  let laid: unknown
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => void (laid = doc), doc: laid }) },
    bridge: { root: {}, camera: null },
    exportApi: {
      filmOfScript: async (script: unknown) => {
        handed.push(script)
        return new Blob(['film'])
      },
    },
  }
  const page = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the file.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: unknown) => {
      if (job === undefined) return undefined
      vi.stubGlobal('window', { __app: app })
      return inPage(job).finally(() => vi.unstubAllGlobals())
    },
  }
  const context = { newPage: async () => page, close: async () => undefined }
  return { chromium: { launch: async (started: unknown) => (launches.push(started), { newContext: async (made: unknown) => (contexts.push(made), context), close: async () => undefined }) } }
}

/**
 * A server on this computer alone, in a folder under `root`, that has an app and keeps the drawing of the
 * examples. Its browser is whatever the file of the row put in place of `playwright-core`.
 */
export async function serverWithBakery(root: string): Promise<RunningServer> {
  const [dir, appDir] = [path.join(root, 'ws'), path.join(root, 'app')]
  for (const made of [dir, appDir]) await mkdir(made)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  await writeFile(path.join(dir, `${BAKERY_ID}.superglass.json`), JSON.stringify(bakery()))
  return startServer({ dir, port: 0, appDir, agents: false })
}
