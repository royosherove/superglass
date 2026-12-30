import { expect, it } from 'vitest'
import { importsOf } from '../../testing/imports'

/** The window comes when it is opened: the page's first download holds the few lines that say whether it is open. */
it('the page starts without the window “Export several diagrams”, and the window without what packs a .zip', () => {
  const named = (file: string): string[] => importsOf(file).filter(({ takes }) => takes !== '').map(({ from }) => from)
  expect(named('src/ui/exportSeveral/ExportSeveralDialog.tsx')).toEqual(['react', '../../store/uiStore', '../kit'])
  expect(importsOf('src/ui/exportSeveral/severalMade.ts').filter(({ from, runs }) => from === 'jszip' && runs).map(({ takes }) => takes)).toEqual([''])
})
