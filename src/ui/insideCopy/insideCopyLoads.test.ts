import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith } from '../../testing/imports'

/** What the page loads of the copies inside shapes before a person asks for one: the commands and the mounts of their windows. */

const LATER = ['src/ui/insideCopy/PutCopyBody.tsx', 'src/ui/insideCopy/putCopyHere.ts', 'src/ui/insideCopy/putCopySaid.ts', 'src/ui/insideCopy/workspaceToCopy.ts', 'src/ui/insideCopy/UpdateCopyBody.tsx', 'src/ui/insideCopy/updateCopyHere.ts', 'src/ui/insideCopy/updateCopySaid.ts', 'src/ui/insideCopy/InsideCopyLine.tsx']

describe('what of the copies inside shapes loads with the app', () => {
  it('the commands bring no window, no list and nothing that lays a copy', () => {
    const { files } = loadedWith('src/ui/insideCopy/insideCopyCommands.ts')
    for (const file of LATER) expect(files).not.toContain(file)
  })

  it('the place in the panel names its line for later alone, and what tells a copy reads no original', () => {
    const named = importsOf('src/ui/insideCopy/InsideCopyPlace.tsx').filter((line) => line.runs && line.takes !== '')
    expect(named.map((line) => line.from)).toEqual(['react', '../../store/docStore', './copyInHand'])
    const { files } = loadedWith('src/ui/insideCopy/copyInHand.ts')
    for (const file of [...LATER, 'src/model/followCopy.ts']) expect(files).not.toContain(file)
  })

  it('the mount of each window takes its body by `import()` alone', () => {
    for (const mount of ['PutCopyDialog', 'UpdateCopyDialog']) {
      const named = importsOf(`src/ui/insideCopy/${mount}.tsx`).filter((line) => line.runs && line.takes !== '')
      expect(named.map((line) => line.from).filter((from) => from !== 'react')).toEqual(['../../store/uiStore', '../kit'])
    }
  })
})
