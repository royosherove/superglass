import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../../testing/imports'

/**
 * Where the backdrop of a canvas that runs is drawn: the stage of the scene mounts it, and the app and the
 * embedded viewer mount that stage. So the viewer shows the run with no line of its own.
 */

/** The files of the sources that draw, but for their rows, sorted. */
const drawing = (): string[] => sourcesOf('src').filter((file) => file.endsWith('.tsx') && !file.includes('.test.'))

/** The files that mount the part of this name. */
const mounts = (part: string): string[] => drawing().filter((file) => readFileSync(file, 'utf8').includes(`<${part} `))

/** The files that import from this file of the sources. */
const importers = (source: string): string[] => drawing().filter((file) => importsOf(file).some((line) => fileOf(line.from, file) === source))

describe('where the backdrop of a canvas that runs is drawn', () => {
  it('is mounted by the stage of the scene alone', () => {
    expect(mounts('Backdrop')).toEqual(['src/scene/Stage.tsx'])
    expect(importers('src/scene/stage/Backdrop.tsx')).toEqual(['src/scene/Stage.tsx'])
  })

  it('and that stage is imported by the app and the embedded viewer alone, each of which mounts it', () => {
    const stages = ['src/embed/viewer/StillStage.tsx', 'src/scene/SceneCanvas.tsx']
    expect(importers('src/scene/Stage.tsx')).toEqual(stages)
    expect(mounts('Stage').filter((file) => stages.includes(file))).toEqual(stages)
  })
})
