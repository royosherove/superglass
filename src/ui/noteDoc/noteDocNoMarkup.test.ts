import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../../testing/imports'

/**
 * The words of a sticky note come from anyone: a paste, a file, an agent. They reach the page as text nodes and
 * the stage as glyphs, and in no other way: no file that draws a note hands a text to the browser as markup.
 */

const ROOT = path.resolve(__dirname, '../../..')
/** Where a note is drawn: its dialog, and its place on the stage once it has one. */
const FOLDERS = ['src/ui/noteDoc', 'src/scene/noteDoc']
const MAKES_MARKUP = /\b(?:dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|outerHTML)\b/

describe('the files that draw a sticky note', () => {
  it('make no markup of a text: none sets the markup of an element', () => {
    const files = FOLDERS.filter((folder) => existsSync(path.resolve(ROOT, folder))).flatMap(sourcesOf)
    expect(files).toContain('src/ui/noteDoc/NoteDocBody.tsx')
    expect(files.filter((file) => MAKES_MARKUP.test(readFileSync(path.resolve(ROOT, file), 'utf8')))).toEqual([])
  })
})
