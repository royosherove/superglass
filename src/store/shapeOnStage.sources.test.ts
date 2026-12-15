import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'

/*
 * The folders of the stage that read every shape as the stage draws it (shapeOnStage.ts): under a phase from
 * which on a shape stands elsewhere or is another shape, what they lay out stands by the shape that is drawn.
 * Held by the sources: a file there that read the open diagram from its store by itself would read the shape of
 * the file, and one that read what a shape says of later phases would answer the question a second time.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** One line a folder. */
const FOLDERS_THAT_READ_SHAPES_AS_DRAWN: readonly string[] = ['src/scene/names']

const STORE_OF_THE_DIAGRAM = 'src/store/docStore.ts'
/** The one way such a file reads the open diagram outside a component; a component hears it by `useDocWithShapesOnStage`. */
const HANDED_TO_THE_DOOR = 'withShapesOnStage(useDoc.getState().doc)'
const NAMES_THE_STORE = /\buseDoc\b/
const ASKS_OF_LATER_PHASES = /\.later\b|\bshapeAsOf\b/

/** The places of a file that read the open diagram past the door, or what a shape says of later phases: `file:line`, and what the file takes from the store beside `useDoc`. */
function readsPastTheDoor(file: string): string[] {
  const takesMore = importsOf(file)
    .filter((line) => line.runs && fileOf(line.from, file) === STORE_OF_THE_DIAGRAM && line.takes !== '{ useDoc }')
    .map((line) => `${file} takes ${line.takes} from the store`)
  const lines = readFileSync(resolve(ROOT, file), 'utf8').split('\n')
  const reading = lines.flatMap((line, at) => {
    if (line.startsWith('import ')) return []
    const beside = line.replaceAll(HANDED_TO_THE_DOOR, '')
    return NAMES_THE_STORE.test(beside) || ASKS_OF_LATER_PHASES.test(beside) ? [`${file}:${at + 1}`] : []
  })
  return [...takesMore, ...reading]
}

describe('the folders of the stage that read every shape as the stage draws it, held by the sources', () => {
  it('no file of such a folder reads the open diagram but by handing it to withShapesOnStage, and none asks what a shape says of later phases', () => {
    const files = FOLDERS_THAT_READ_SHAPES_AS_DRAWN.flatMap((folder) => sourcesOf(folder))
    expect(files.length).toBeGreaterThan(0)
    expect(files.flatMap(readsPastTheDoor)).toEqual([])
  })
})
