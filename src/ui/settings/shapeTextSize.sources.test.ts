import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../../testing/imports'

/** Who draws the part "Text size on shapes in this drawing" and who asks the store to resize: read from the sources. */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
/** Every source file under `src` that is no test, with its text. */
const SOURCES: ReadonlyArray<readonly [file: string, text: string]> = sourcesOf('src').map((file) => [file, readFileSync(resolve(ROOT, file), 'utf8')])
const filesThatSay = (word: RegExp): string[] => SOURCES.filter(([, text]) => word.test(text)).map(([file]) => file).sort()

describe('the sources and the text size on the shapes of a drawing', () => {
  it('the dialog Settings alone draws the part: its heading stands in one file, which the list of the parts alone reads', () => {
    expect(filesThatSay(/Text size on shapes/)).toEqual(['src/ui/settings/ShapeTextSizePart.tsx'])
    expect(filesThatSay(/from '[./\w]*\/ShapeTextSizePart'/)).toEqual(['src/ui/settings/parts.ts'])
  })

  it('nothing but that part asks the store to resize: no command, no menu, no row of the Design tab and no bar over a shape', () => {
    expect(filesThatSay(/\bsetShapeTextSize\b/)).toEqual(['src/store/docStore.ts', 'src/ui/settings/ShapeTextSizePart.tsx'])
  })
})
