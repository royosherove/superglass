import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { BlockOptions } from '../src/embed/block/blockOptions.ts'

/**
 * For the browser tests of an embedded diagram in a made-up page: how the viewer's file is built with a handle
 * of the test in the script of its frame, and how a test hears what its page complained of.
 */

/** The folder of the repository. */
export const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The diagram of the first page, as far as a test reads it. */
export interface FirstPageDiagram {
  name: string
  views: unknown[]
  nodes: Record<string, { explodesTo?: string }>
}

/** What a test reads of the sources once the viewer is built: they import their neighbours without their endings, which the type check of this folder does not follow. */
export interface ViewerBuilt {
  /** The block of a diagram as its maker writes it into a page. */
  blockOf: (diagram: object, options?: BlockOptions) => { div: string }
  diagram: FirstPageDiagram
}

/**
 * Builds the viewer into a folder as `npm run build:viewer` does, with one thing more: the script of its frame
 * ends with the lines of a test, which lay a handle on the window that says what the stage shows.
 */
export async function viewerWith(folder: string, handle: string): Promise<ViewerBuilt> {
  mkdirSync(folder, { recursive: true })
  const entry = join(folder, 'frame-with-a-handle.tsx')
  writeFileSync(entry, `import ${JSON.stringify(join(ROOT, 'src/embed/viewer/viewerFrame.tsx'))}\n${handle}`)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder, firstPageIn: folder, entry })
  const { blockOf } = await import(pathToFileURL(join(ROOT, 'src/embed/block/blockTestkit.ts')).href)
  return { blockOf, diagram: JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8')) }
}

/** What a page complains of from here on: the errors and warnings of its console and the errors that nothing caught, in the order they came. */
export function heardOf(page: Page): string[] {
  const said: string[] = []
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
  return said
}

/**
 * What a reading of a stage says once the stage has come to rest: two readings in a row that agree. After the
 * first three every reading comes 300 ms after the one before it, so that no later pair is nearer than one turn
 * of the watch by which a stage looks at itself and may begin a move (FREE_WATCH of src/scene/stage/constants.ts).
 */
export async function rested(read: () => Promise<number[]>): Promise<number[]> {
  let earlier: number[] = []
  await expect
    .poll(
      async () => {
        const [before, now] = [earlier, await read()]
        earlier = now
        return before.join() === now.join()
      },
      { intervals: [100, 250, 300] },
    )
    .toBe(true)
  return earlier
}
