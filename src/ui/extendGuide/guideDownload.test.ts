import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith } from '../../testing/imports'

/**
 * The dialog that says what a person can add, and the app's first download: the command and the dialog's mount
 * are there from the start; the body, its words, its sheet, the table of the ways and the maker of a row's prompt
 * come when the dialog is first opened. Held from the text of the imports.
 */

const BODY = 'src/ui/extendGuide/ExtendGuideBody.tsx'
const LATE = [BODY, 'src/ui/extendGuide/guideWords.ts', 'src/extend/ways.ts', 'src/api/extendPrompt.ts']

describe('what of the dialog loads with the app', () => {
  it('the command brings neither the body, its words, the table nor the maker of a prompt', () => {
    const { files } = loadedWith('src/ui/extendGuide/guideCommand.ts')
    for (const late of LATE) expect(files, late).not.toContain(late)
  })

  it('the body brings its words, the table and the maker of a prompt, and its sheet with them', () => {
    const { files } = loadedWith(BODY)
    for (const late of LATE.slice(1)) expect(files, late).toContain(late)
    expect(importsOf(BODY).map((line) => line.from)).toContain('./extendGuide.css')
  })

  it('the mount takes its body by `import()` alone', () => {
    const named = importsOf('src/ui/extendGuide/ExtendGuideDialog.tsx').filter((line) => line.runs && line.takes !== '')
    expect(named.map((line) => line.from)).not.toContain('./ExtendGuideBody')
  })
})
