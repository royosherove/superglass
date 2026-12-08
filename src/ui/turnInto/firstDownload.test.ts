import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith } from '../../testing/imports'

/**
 * "Change shape…" and the app's first download: the command and the dialog's mount are there from the start;
 * what is seen only after asking (the dialog's body, what choosing does, its style sheet) comes when a shape is
 * first selected. Held from the text of the imports.
 */

const LATER = ['src/ui/turnInto/TurnIntoBody.tsx', 'src/ui/turnInto/change.ts', 'src/ui/turnInto/own.ts']

describe('what of "Change shape…" loads with the app', () => {
  it.each(['src/ui/turnInto/commands.ts', 'src/ui/turnInto/door.ts'])('%s (the command; what the bar’s button and the field "Kind" read of it) brings neither the dialog’s body nor what choosing does', (first) => {
    const { files } = loadedWith(first)
    for (const file of LATER) expect(files, file).not.toContain(file)
  })

  it('the dialog’s mount takes its body by `import()` alone: what it names is React, the interface’s store, the kit and the rule of the second press', () => {
    const named = importsOf('src/ui/turnInto/TurnIntoDialog.tsx').filter((line) => line.runs && line.takes !== '')
    expect(named.map((line) => line.from)).toEqual(['react', '../../store/uiStore', '../kit', './secondPress'])
    // That rule is a few lines that name no other file.
    expect([...loadedWith('src/ui/turnInto/secondPress.ts').files]).toEqual(['src/ui/turnInto/secondPress.ts'])
  })
})
