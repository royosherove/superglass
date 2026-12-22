import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../../../testing/imports'

/**
 * Where the canvas picture is drawn: in the group of the sheets, which the stage and the embedded viewer mount
 * and nothing else. The small pictures of cards and the small model inside a shape mount neither, so they keep
 * the colour of the canvas.
 */

/** The files of the sources that draw, but for their rows, sorted. */
const drawing = (): string[] => sourcesOf('src').filter((file) => file.endsWith('.tsx'))

/** The files that mount the part of this name. */
const mounts = (part: string): string[] => drawing().filter((file) => readFileSync(file, 'utf8').includes(`<${part}`))

describe('where the canvas picture is drawn', () => {
  it('is mounted by the sheets alone, and the sheets by the stage and the embedded viewer alone', () => {
    expect(mounts('GroundPicture ')).toEqual(['src/scene/LayerSheets.tsx'])
    expect(mounts('LayerSheets ')).toEqual(['src/embed/viewer/StillStage.tsx', 'src/scene/SceneCanvas.tsx'])
  })
})
