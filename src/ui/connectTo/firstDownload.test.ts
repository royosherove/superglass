import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith } from '../../testing/imports'

/**
 * "Connect this shape to…" and the app's first download: the command and the dialog's mount are there from the
 * start; what is seen only after asking (the dialog's body, what its rows say, how typing narrows them) comes at
 * the command's first run. Held from the text of the imports.
 */

const LIST = 'src/ui/connectTo/choices.ts'
const BODY = 'src/ui/connectTo/ConnectToBody.tsx'
const ASKS = 'src/ui/connectTo/asks.ts'

describe('what of "Connect this shape to…" loads with the app', () => {
  it('the command brings neither the dialog’s body nor its list', () => {
    const { files } = loadedWith('src/ui/connectTo/commands.ts')
    expect(files).not.toContain(BODY)
    expect(files).not.toContain(LIST)
    expect(files).not.toContain(ASKS)
  })

  it('“Add a loop” brings neither the dialog’s body nor its list', () => {
    const { files } = loadedWith('src/commands/defs/homeLoop.ts')
    expect(files).not.toContain(BODY)
    expect(files).not.toContain(LIST)
    expect(files).not.toContain(ASKS)
  })

  it('the dialog’s mount takes its body by `import()` alone, and nothing of the list', () => {
    const named = importsOf('src/ui/connectTo/ConnectToDialog.tsx').filter((line) => line.runs && line.takes !== '')
    expect(named.map((line) => line.from)).not.toContain('./ConnectToBody')
    expect(named.map((line) => line.from)).not.toContain('./choices')
    expect(named.map((line) => line.from)).not.toContain('./asks')
  })
})
