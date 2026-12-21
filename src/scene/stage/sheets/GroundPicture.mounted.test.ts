import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Where the canvas picture is drawn: in the group of the sheets, which the stage and the embedded viewer mount
 * and nothing else. The small pictures of cards and the small model inside a shape mount neither, so they keep
 * the colour of the canvas.
 */

const SRC = fileURLToPath(new URL('../../../', import.meta.url))

/** The files of the sources that draw, but for their rows. */
function drawing(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) return drawing(path)
    return entry.name.endsWith('.tsx') && !entry.name.includes('.test.') ? [path] : []
  })
}

/** The files that mount the part of this name. */
const mounts = (part: string): string[] =>
  drawing(SRC)
    .filter((path) => readFileSync(path, 'utf8').includes(`<${part}`))
    .map((path) => relative(SRC, path).split('\\').join('/'))
    .sort()

describe('where the canvas picture is drawn', () => {
  it('is mounted by the sheets alone, and the sheets by the stage and the embedded viewer alone', () => {
    expect(mounts('GroundPicture ')).toEqual(['scene/LayerSheets.tsx'])
    expect(mounts('LayerSheets ')).toEqual(['embed/viewer/StillStage.tsx', 'scene/SceneCanvas.tsx'])
  })
})
