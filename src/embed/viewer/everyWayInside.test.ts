import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf } from '../../testing/imports'
import { latePart, SWAPPED_OUT } from '../build/viewerCuts.ts'

/**
 * Every way that opens a diagram inside a shape, held to the stage of a reader. The still stage of the viewer
 * has one way in, ./wayInside.ts, which holds a diagram inside to the bounds of the stage before the move. A
 * file that the viewer takes and that opens a diagram in another way asks whether the stage is a reader's
 * (src/scene/readersStage.ts) and opens nothing there. The press of a person is such a file
 * (src/ui/linked/goInside.ts): it asks the stage before anything else and hands the press of a reader to the
 * way in, so whatever calls it (the mark in a shape's corner, the small model) is held with it.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))

/** The source files that the build of the viewer takes, as src/embed/build/viewerRoad.test.ts walks them. */
function roadOfTheViewer(): string[] {
  const entry = 'src/embed/viewer/viewerFrame.tsx'
  const taken = new Set<string>([entry])
  const ahead = [entry]
  for (let file = ahead.pop(); file !== undefined; file = ahead.pop()) {
    for (const { from, runs, takes } of importsOf(file)) {
      if (!runs || (takes === '' && latePart(file, from) === 'cut')) continue
      const asked = fileOf(from, file)
      if (asked === null) continue
      const next = Object.hasOwn(SWAPPED_OUT, asked) ? SWAPPED_OUT[asked] : asked
      if (!/\.tsx?$/.test(next) || taken.has(next)) continue
      taken.add(next)
      ahead.push(next)
    }
  }
  return [...taken].sort()
}

/** A call of a move that opens a diagram inside a shape: the move itself, the step of the store. */
const OPENS = /\b(?:openDiagramOf|enterDiagram)\(/

/** The way in of a reader, which asks the bounds before the move. */
const THE_WAY_IN = 'src/embed/viewer/wayInside.ts'

/** The press of a person, where every handler of a press meets. */
const THE_PRESS = 'src/ui/linked/goInside.ts'

/** The files that are the moves themselves: each opens what its caller asks, and its callers are held here. */
const THE_MOVES = ['src/scene/diagramTransition.ts', 'src/store/docStore.ts']

/**
 * The files whose calls the build leaves out of the file that is handed out, each with what they are for:
 * nothing that the viewer runs reaches them.
 */
const LEFT_OUT_BY_THE_BUILD: Readonly<Record<string, string>> = {
  'src/persistence/view.ts': 'the view of a tab that comes to the front and of a reload: the viewer has no tabs and brings no view back',
}

const textOf = (file: string): string => readFileSync(`${ROOT}${file}`, 'utf8')

describe('every way that opens a diagram inside a shape, in the files that the viewer takes', () => {
  const opening = roadOfTheViewer().filter((file) => !THE_MOVES.includes(file) && OPENS.test(textOf(file)))

  it('is the way in of a reader, or stands in a file that asks whether the stage is a reader’s', () => {
    expect(opening).toContain(THE_WAY_IN)
    expect(opening.filter((file) => file !== THE_WAY_IN && !Object.hasOwn(LEFT_OUT_BY_THE_BUILD, file) && !textOf(file).includes('stageIsAReaders()'))).toEqual([])
  })

  it('the press of a person asks the stage before it reads the shape, and on the stage of a reader calls what was handed to the stage and nothing more', () => {
    const press = textOf(THE_PRESS)
    const body = press.slice(press.indexOf('export function goInsideByPress('))
    const [first, second] = body.split('\n').slice(1)
    expect(first).toMatch(/^  if \(stageIsAReaders\(\)\) return handedToTheStage\(\)\.goesInside\?\.\(asked\[0\]\) \?\? Promise\.resolve\(false\)$/)
    expect(body.indexOf(second)).toBeLessThan(body.indexOf('openDiagramOf('))
    expect(opening).toContain(THE_PRESS)
  })

  it('the way in is handed to the stage by the viewer, which says no answerer of a click of its own', () => {
    const way = textOf(THE_WAY_IN)
    expect(way).toMatch(/handToTheStage\(\{\n\s+goesInside: goInside,/)
    expect(way).not.toContain('clicksInsideAreAnsweredBy')
  })

  it('every file that the table excuses still opens a diagram and asks nothing of the stage', () => {
    expect(Object.keys(LEFT_OUT_BY_THE_BUILD).filter((file) => !opening.includes(file) || textOf(file).includes('stageIsAReaders()'))).toEqual([])
  })

  it('the way in asks the counts and the routes of the diagram inside before its one move', () => {
    const way = textOf(THE_WAY_IN)
    const move = way.lastIndexOf('openDiagramOf(')
    expect(way.match(/\bopenDiagramOf\(/g)).toHaveLength(1)
    expect([way.indexOf('overTheBound('), way.indexOf('await routesPastTheBound(')].every((asked) => asked > 0 && asked < move)).toBe(true)
  })
})
