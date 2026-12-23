import { describe, expect, it } from 'vitest'
import { latePart, SWAPPED_OUT } from '../../embed/build/viewerCuts'
import { fileOf, importsOf } from '../../testing/imports'

const TURN = 'src/ui/canvas/turnsOnce.ts'
/** The files that a file imports, by their paths. */
const importedBy = (file: string) => importsOf(file).map(({ from }) => fileOf(from, file))

/**
 * The source files that the build of the viewer takes for its entry, as embed/build/viewerRoad.test.ts walks
 * them: with the stand-in where the build lays one and without the late parts that it cuts.
 */
function roadOfTheViewer(): string[] {
  const entry = 'src/embed/viewer/viewerFrame.tsx'
  const taken = new Set<string>([entry])
  const ahead = [entry]
  for (let file = ahead.pop(); file !== undefined; file = ahead.pop()) {
    for (const { from, runs, takes } of importsOf(file)) {
      if (!runs || (takes === '' && latePart(file, from) === 'cut')) continue
      const named = fileOf(from, file)
      if (named === null) continue
      const next = Object.hasOwn(SWAPPED_OUT, named) ? SWAPPED_OUT[named] : named
      if (!/\.tsx?$/.test(next) || taken.has(next)) continue
      taken.add(next)
      ahead.push(next)
    }
  }
  return [...taken]
}

describe('the embedded viewer', () => {
  it('reads start views and takes no file of the turn: it never turns', () => {
    const road = roadOfTheViewer()
    expect(road).toContain('src/ui/canvas/startView.ts')
    expect(road).not.toContain(TURN)
  })

  it('could not come by the turn through the reader of start views, which is handed it by the app', () => {
    expect(importedBy('src/ui/canvas/startView.ts')).not.toContain(TURN)
    expect(importedBy('src/app/boot.ts')).toContain(TURN)
  })
})
