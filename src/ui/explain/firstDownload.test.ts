import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith } from '../../testing/imports'

/**
 * An explanation and the app's first download: the commands, the side panel's section and the dialog's mount
 * are there from the start; the dialog's body (the field, the marks' reader, the buttons over the field) comes
 * when something is first selected. Held from the text of the imports.
 */

const BODY = 'src/ui/explain/ExplainBody.tsx'
const MARKS = 'src/model/explanationMarks.ts'

describe('what of an explanation loads with the app', () => {
  it('the commands and the section bring neither the dialog’s body nor the marks’ reader', () => {
    for (const from of ['src/ui/explain/commands.ts', 'src/ui/explain/ExplainSection.tsx', 'src/ui/explain/menuRows.ts']) {
      const { files } = loadedWith(from)
      expect(files, from).not.toContain(BODY)
      expect(files, from).not.toContain(MARKS)
      expect(files, from).not.toContain('src/ui/explain/tools.ts')
    }
  })

  it('the dialog’s mount takes its body by `import()` alone', () => {
    const named = importsOf('src/ui/explain/ExplainDialog.tsx').filter((line) => line.runs && line.takes !== '')
    expect(named.map((line) => line.from)).not.toContain('./ExplainBody')
  })
})
