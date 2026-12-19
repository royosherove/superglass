import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { importsOf, sourcesOf } from '../testing/imports'

/**
 * The scene's text renderer knows the label font alone (fonts.ts), which holds Latin. For any other character
 * it fetches a font from a public CDN, and where that fails the text is never drawn again. So whoever hands it
 * text asks `needsSystemFont` first (nodes/labelText.ts) and has the rest painted with the system's fonts
 * (nodes/systemText.tsx). A layer's name on its sheet's tab once went to it unasked, and so did the name of a
 * file on the shape that shows it.
 */

const ROOT = path.resolve(__dirname, '../..')

const handsTextOver = (file: string): boolean => importsOf(file).some((line) => line.from === '@react-three/drei' && /\bText\b/.test(line.takes))

describe('text handed to the text renderer', () => {
  it('is asked of `needsSystemFont` first, in every file that draws with it', () => {
    const files = sourcesOf('src').filter(handsTextOver)
    expect(files).not.toEqual([])
    expect(files.filter((file) => !/\bneedsSystemFont\(/.test(readFileSync(path.resolve(ROOT, file), 'utf8')))).toEqual([])
  })

  it('is never handed over by a file of a note that is a document: every block goes through the text of a label, which asks first', () => {
    const files = sourcesOf('src/scene/noteDoc')
    expect(files).not.toEqual([])
    expect(files.filter((file) => handsTextOver(file) || importsOf(file).some((line) => line.from === 'troika-three-text'))).toEqual([])
    expect(importsOf('src/scene/noteDoc/NoteDocPage.tsx').some((line) => line.from === '../nodes/NodeLabel' && /\bLabelText\b/.test(line.takes))).toBe(true)
  })
})
