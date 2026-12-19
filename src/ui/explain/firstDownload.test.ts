import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith } from '../../testing/imports'

/**
 * An explanation and the app's first download: the commands, the side panel's section and the dialog's mount
 * are there from the start; the dialog's body (the field, the buttons over the field) comes when something is
 * first selected. The marks' reader loads with the stage, which draws a sticky note that is a document, so the
 * section, which reaches the stage's modules, is not asked about it. Held from the text of the imports.
 */

const BODY = 'src/ui/explain/ExplainBody.tsx'
const MARKS = 'src/model/explanationMarks.ts'

describe('what of an explanation loads with the app', () => {
  it('the commands and the section bring neither the dialog’s body nor the buttons over its field', () => {
    for (const from of ['src/ui/explain/commands.ts', 'src/ui/explain/ExplainSection.tsx', 'src/ui/explain/menuRows.ts']) {
      const { files } = loadedWith(from)
      expect(files, from).not.toContain(BODY)
      expect(files, from).not.toContain('src/ui/explain/tools.ts')
    }
  })

  it('the commands and the menu rows do not bring the marks’ reader; the stage does, for a note that is a document', () => {
    for (const from of ['src/ui/explain/commands.ts', 'src/ui/explain/menuRows.ts']) {
      expect(loadedWith(from).files, from).not.toContain(MARKS)
    }
    expect(loadedWith('src/scene/nodes/NodeLabel.tsx').files).toContain(MARKS)
  })

  it('the dialog’s mount takes its body by `import()` alone', () => {
    const named = importsOf('src/ui/explain/ExplainDialog.tsx').filter((line) => line.runs && line.takes !== '')
    expect(named.map((line) => line.from)).not.toContain('./ExplainBody')
  })
})
