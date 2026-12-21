import { describe, expect, it } from 'vitest'
import { FIRST_RUN_SAMPLE } from '../../samples'
import { fileOf, importsOf } from '../../testing/imports'
import { refusedIn } from './stageText.ts'
import { latePart, SWAPPED_OUT } from './viewerCuts.ts'

/**
 * The source files that the build of the viewer takes for an entry: what the entry imports and what those
 * import, with the stand-in where the build lays one for a file and without the late parts that it cuts.
 */
function roadOf(entry: string): string[] {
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

describe('the road of the viewer through the sources', () => {
  const road = roadOf('src/embed/viewer/viewerFrame.tsx')

  it('reaches the stage and the two files that ask for the examples of the app', () => {
    expect(road).toEqual(expect.arrayContaining(['src/scene/nodes/NodeBadge.tsx', 'src/persistence/builtInExample.ts', 'src/persistence/startup.ts']))
  })

  it('takes the stand-in of the examples and no file of theirs', () => {
    expect(road).toContain(SWAPPED_OUT['src/samples/index.ts'])
    expect(road.filter((file) => file.startsWith('src/samples/'))).toEqual([])
  })

  it('leaves out a late part that the build cuts and every file that a stand-in stands for', () => {
    expect(road.filter((file) => file.startsWith('src/tutorials/lessons/') || Object.hasOwn(SWAPPED_OUT, file))).toEqual([])
  })
})

describe('a text of the stage that names an example', () => {
  it('is refused by the build: the id of the example that a first visit opens', () => {
    expect(refusedIn(`open(${JSON.stringify(FIRST_RUN_SAMPLE)})`)).toEqual(['an example of the app'])
  })
})
