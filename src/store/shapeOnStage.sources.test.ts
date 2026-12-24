import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'

/*
 * Who on the stage reads every shape as the stage draws it (shapeOnStage.ts): under a phase from which on a
 * shape stands elsewhere or is another shape, what they lay out, catch and frame stands by the shape that is
 * drawn. Held by the sources: a file there that read the open diagram from its store by itself would read the
 * shape of the file, and one that read what a shape says of later phases would answer the question a second time.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** One line a reader: a folder where every file of it keeps the rule, else the file. */
const READ_SHAPES_AS_DRAWN: readonly string[] = [
  'src/scene/names', // the readable names
  'src/scene/interaction/gestures/marquee.ts', // the selection box
  'src/scene/LayerSheets.tsx', // the sheets of the layers
  'src/scene/stage/rig', // the fit of the view with what the camera keeps
  'src/scene/stage/Rig.ts', // the camera rig: where the camera should be, and when
  'src/scene/miniature', // the small 3D model of the diagram inside a shape
  'src/scene/factory', // what a run draws at a shape
  'src/scene/flow', // what the data flow draws at a shape
  'src/scene/hereMarker', // the marker on what is selected
  'src/scene/startEnd', // the start and end flags
  'src/scene/breakpoints', // the signs of breakpoints
  'src/ui/stageRoom', // the bar over a selection with what the stage's room is told of the shapes in sight
  'src/ui/states', // the card "States": the key of the states of the shapes that the stage draws
  'src/ui/whatIs/onStage.ts', // where the card of a shape, the open card and the menus beside shapes stand
  'src/scene/overlay/menuTarget.ts', // what the right-click menu goes by when it is asked by its key, by a right click on a handle of a selection or by a long press
]

const filesOf = (reader: string): string[] => (/\.tsx?$/.test(reader) ? [reader] : sourcesOf(reader))
const textOf = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')

const STORE_OF_THE_DIAGRAM = 'src/store/docStore.ts'
/** The one way such a file reads the open diagram outside a component; a component hears it by `useDocWithShapesOnStage`, or a part of it by `usePartOnStage`. */
const HANDED_TO_THE_DOOR = 'withShapesOnStage(useDoc.getState().doc)'
/** The one read of the file that such a file keeps: the heights of the layers, at which the bodies of the shapes stand (src/scene/nodes/NodeMesh.tsx), so that a sheet stands with its shapes. */
const HEIGHTS_OF_THE_FILE = 'useDoc(useShallow((s) => s.doc.layers.map((l) => layerElevation(s.doc, l.id))))'
/** Such a file may hear the store: what it reads then, it reads by the door, and it takes no shape from the states that it is handed. */
const HEARS_THE_STORE = 'useDoc.subscribe('
const SHAPES_OF_A_STATE_HEARD = /\b(?:s|state|prev)\.doc\.(?:nodes|edges)\b/
const NAMES_THE_STORE = /\buseDoc\b/
const ASKS_OF_LATER_PHASES = /\.later\b|\bshapeAsOf\b/

/** The places of a file that read the open diagram past the door, or what a shape says of later phases: `file:line`, and what the file takes from the store beside `useDoc`. */
function readsPastTheDoor(file: string): string[] {
  const takesMore = importsOf(file)
    .filter((line) => line.runs && fileOf(line.from, file) === STORE_OF_THE_DIAGRAM && line.takes !== '{ useDoc }')
    .map((line) => `${file} takes ${line.takes} from the store`)
  const lines = textOf(file).split('\n')
  const reading = lines.flatMap((line, at) => {
    if (line.startsWith('import ')) return []
    const beside = [HANDED_TO_THE_DOOR, HEIGHTS_OF_THE_FILE, HEARS_THE_STORE].reduce((left, spelled) => left.replaceAll(spelled, ''), line)
    return NAMES_THE_STORE.test(beside) || ASKS_OF_LATER_PHASES.test(beside) || SHAPES_OF_A_STATE_HEARD.test(beside) ? [`${file}:${at + 1}`] : []
  })
  return [...takesMore, ...reading]
}

/** The functions of the stage that take the open diagram from its store where a call hands them none, each with how many things a call hands before the drawing: found in the sources. */
function takeTheDrawingOfTheStore(): Map<string, number> {
  const takers = new Map<string, number>()
  for (const file of sourcesOf('src/scene')) {
    for (const [, name, before] of textOf(file).matchAll(/export function (\w+)\(([^)]*)\bdoc: ArchDocument = getDoc\(\)/g)) takers.set(name, before.split(',').length - 1)
  }
  return takers
}

/** How many things the call hands whose bracket opens just before `from`. */
function handedFrom(text: string, from: number): number {
  let depth = 0
  let commas = 0
  let at = from
  for (; depth >= 0 && at < text.length; at++) {
    if ('([{'.includes(text[at])) depth++
    else if (')]}'.includes(text[at])) depth--
    else if (text[at] === ',' && depth === 0) commas++
  }
  return text.slice(from, at - 1).trim() === '' ? 0 : commas + 1
}

/** The calls of a file that leave such a function to take the drawing of the store: `file:line`, and the function. */
function callsThatHandNoDrawing(file: string, takers: ReadonlyMap<string, number>): string[] {
  const text = textOf(file)
  return [...takers].flatMap(([name, before]) =>
    [...text.matchAll(new RegExp(`(?<!function |[.\\w])${name}\\(`, 'g'))]
      .filter((call) => handedFrom(text, call.index + call[0].length) <= before)
      .map((call) => `${file}:${text.slice(0, call.index).split('\n').length} leaves ${name} to take the drawing of the store`),
  )
}

describe('who reads every shape as the stage draws it, held by the sources', () => {
  const files = READ_SHAPES_AS_DRAWN.flatMap(filesOf)

  it('no reader of the list reads the open diagram but by handing it to withShapesOnStage, and none asks what a shape says of later phases', () => {
    expect(files.length).toBeGreaterThan(0)
    expect(files.flatMap(readsPastTheDoor)).toEqual([])
  })

  it('no reader of the list calls a function that takes the open diagram from its store without handing it the drawing that it read', () => {
    const takers = takeTheDrawingOfTheStore()
    expect([...takers.keys()]).toContain('hiddenOnStage')
    expect(files.flatMap((file) => callsThatHandNoDrawing(file, takers))).toEqual([])
  })
})
