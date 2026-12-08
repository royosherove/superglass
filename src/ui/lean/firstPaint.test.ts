import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf } from '../../testing/imports'

/*
 * What of the simple UI's (UI-v2's) two lines is in the first download: their door, src/app/leanFolder.ts, and
 * not one byte of this folder. The door reaches the folder by `import()` alone; nothing else outside the folder
 * imports a file of it, for real, for a type or by passing it on; the folder's words and its sheet are its own;
 * and the folder imports no file of a view's own folder, which would ride with it and be made before its view
 * comes, but a view's file of words that itself imports nothing. Held from the text of the imports.
 */

const FOLDER = 'src/ui/lean/'
const DOOR = 'src/app/leanFolder.ts'
const WORDS = 'src/factory/words/leanLines.ts'
const VIEWS = ['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases'].map((view) => `src/ui/factory/${view}/`)
/** The views' files of words that the folder reads: a row of "More" names the fold of Story's page by that page's own word. */
const WORDS_OF_A_VIEW = ['src/ui/factory/story/storyWords.ts']

/** Every source file under src, by its path from the repository's root. */
function sources(folder = 'src'): string[] {
  return readdirSync(new URL(`../../../${folder}`, import.meta.url), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(`${folder}/${entry.name}`) : /\.tsx?$/.test(entry.name) ? [`${folder}/${entry.name}`] : []))
}
const text = (file: string): string => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')
/** The files of src that import `wanted`, in any way a file can. */
const importersOf = (wanted: (file: string) => boolean): string[] => sources().filter((file) => importsOf(file).some(({ from }) => wanted(fileOf(from, file) ?? '')))
const inFolder = (file: string): boolean => file.startsWith(FOLDER)
const isTest = (file: string): boolean => /\.test\.tsx?$/.test(file)

describe('the first download and the simple UI’s two lines', () => {
  it('reaches the folder in one place of the tree: the door asks for it by `import()`', () => {
    expect(text(DOOR)).toContain("import('../ui/lean')")
    expect(importersOf(inFolder).filter((file) => !inFolder(file) && !isTest(file))).toEqual([DOOR])
  })

  it('imports no file of the folder anywhere else outside it, for real, for a type or by passing it on; the app, the page’s start and its first drawing name the door; and the folder’s words are imported by the folder alone (a guard)', () => {
    expect(importsOf(DOOR).filter(({ from }) => inFolder(fileOf(from, DOOR) ?? '')).map(({ takes }) => takes)).toEqual([''])
    for (const file of ['src/App.tsx', 'src/main.tsx', 'src/app/boot.ts']) expect(importsOf(file).map(({ from }) => fileOf(from, file)), file).toContain(DOOR)
    expect(importersOf((file) => file === WORDS).filter((file) => !inFolder(file) && !isTest(file))).toEqual([])
    expect(text('src/factory/words/index.ts')).not.toContain('leanLines')
  })

  it('imports the folder’s sheet inside the folder alone; of the styles the page’s first file imports its three sheets and no fourth (a guard)', () => {
    expect(importersOf((file) => file === `${FOLDER}lean.css`)).toEqual([`${FOLDER}index.ts`])
    expect(importsOf('src/main.tsx').map(({ from }) => from).filter((from) => from.endsWith('.css') && from.startsWith('./'))).toEqual(['./styles/tokens.css', './styles/base.css', './styles/shell.css'])
  })

  it('imports no file of a view’s own folder into the folder, but a view’s file of words, which imports nothing (a guard)', () => {
    const fromViews = sources(FOLDER.slice(0, -1)).flatMap((file) => importsOf(file).map(({ from }) => fileOf(from, file) ?? '').filter((imported) => VIEWS.some((view) => imported.startsWith(view))))
    expect([...new Set(fromViews)].filter((file) => !WORDS_OF_A_VIEW.includes(file))).toEqual([])
    // Held by the fact as well as by the name: such a file holds words alone, so no line of a view's code rides with the folder.
    for (const file of WORDS_OF_A_VIEW) expect(importsOf(file), file).toEqual([])
  })
})
