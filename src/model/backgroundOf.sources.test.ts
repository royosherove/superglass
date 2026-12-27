import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { withoutComments } from '../testing/quotedTexts'

/**
 * One file answers the background that the diagram on the stage is drawn on: `src/model/backgroundOf.ts`. These
 * rows read every source file that is no test under the folders of the table and hold that none of them reads
 * the background of the settings itself.
 *
 * A reading is found by how it is spelled, not by its type: the word after a dot or as a text in square
 * brackets behind `settings` or behind a name that was given the settings (`const said = doc.settings`,
 * `{ settings: said }`), and the word between the braces of a destructuring that is laid from the settings
 * (`const { background } = doc.settings`, `const { settings: { background } } = doc`). A line that lays the
 * word (`settings.background = ...`) reads nothing. A comment is no reading: the comments of a file are made
 * blank before it is searched, each line where it was.
 */
const ASK_THE_READER = [
  'src/scene/interaction',
  'src/scene/factory',
  'src/scene/sankey',
  'src/ui',
]

/** A name declared as what stands after it, to the end of its line. */
const declaredAs = (value: string) => new RegExp(String.raw`\b(?:const|let|var)\s+(\w+)\b[^=\n]*=\s*${value}\s*!?\s*;?\s*$`, 'gm')
/** How a name is given the settings: declared as them, or handed them under their key. */
const GIVEN = [declaredAs(String.raw`[^\n;]*\bsettings`), /\bsettings\s*:\s*(\w+)\s*[,}]/g]
/** The word asked of what stands before: after a dot, or as a text in square brackets; never laid. */
const ASKED = String.raw`\s*!?\s*(?:\??\.\s*background\b|(?:\?\.)?\s*\[\s*['"\x60]background['"\x60]\s*\])(?!\s*=(?![=>]))`
/** The word between the braces of a destructuring. */
const BRACES = String.raw`\{[^{}]*\bbackground\b[^{}]*\}`

/** The names of a text that hold settings: `settings`, and a name given them. */
function settingsNames(text: string): string[] {
  const names = new Set(['settings'])
  for (const given of GIVEN) for (const found of text.matchAll(given)) names.add(found[1])
  return [...names]
}

/** The lines of a source text that read the background of settings, counted from 1. */
function readingsIn(source: string, file = 'made-up.ts'): number[] {
  const text = withoutComments(file, source)
  const holders = settingsNames(text).map((name) => (name === 'settings' ? String.raw`\bsettings\b` : String.raw`(?<![.\w$])${name}\b`))
  const read = holders.flatMap((holder) => [
    new RegExp(holder + ASKED, 'g'),
    new RegExp(String.raw`${BRACES}\s*=(?![=>])[^\n;]*${holder}\s*!?\s*;?\s*$`, 'gm'),
    new RegExp(String.raw`${holder}\s*:\s*${BRACES}[\s,\w]*\}\s*=(?![=>])`, 'g'),
  ])
  const lines = read.flatMap((reading) => [...text.matchAll(reading)].map((found) => text.slice(0, found.index).split('\n').length))
  return [...new Set(lines)].sort((a, b) => a - b)
}

/** Every reading under the folders, as `file:line`. A folder that holds no source file is refused. */
function readingsUnder(folders: readonly string[], filesOf: (folder: string) => string[] = sourcesOf): string[] {
  return folders.flatMap((folder) => {
    const files = filesOf(folder)
    if (files.length === 0) throw new Error(`${folder} holds no source file`)
    return files.flatMap((file) => readingsIn(readFileSync(file, 'utf8'), file).map((line) => `${file}:${line}`))
  })
}

describe('the background of the settings is read by one file', () => {
  it('no file under the folders of the table reads it but through the reader', () => {
    expect(readingsUnder(ASK_THE_READER)).toEqual([])
  })

  it('the table names a folder at the least, and a folder that holds no source file is refused', () => {
    expect(ASK_THE_READER.length).toBeGreaterThan(0)
    expect(() => readingsUnder(['src/scene/emptied'], () => [])).toThrow('src/scene/emptied holds no source file')
  })
})

describe('a reading of the background of the settings is found however it is spelled', () => {
  it.each([
    'const ink = inkFor(doc.settings.background)',
    'const ground = useDoc((s) => s.doc.settings.background)',
    'const ground = doc.settings?.background',
    'const ground = doc.settings!.background',
    'const ground = doc.settings\n  .background',
    "const ground = doc.settings['background']",
    'const ground = doc.settings["background"]',
    'const ground = doc.settings?.[\x60background\x60]',
    'const { background } = doc.settings',
    'const { showGrid, background: ground } = settings',
    'const {\n  background,\n  gridSize,\n} = doc.settings',
    'const { settings: { background } } = doc',
    'const said = doc.settings\nreturn said.background',
    "const said = doc.settings\nreturn said['background']",
    'const said = doc.settings\nconst { background } = said',
    'const { settings: said } = doc\nreturn said.background',
    'if (settings.background === other) return',
    'const ground = useDoc.getState().doc.settings.background',
    'const paper = sheet?.settings.background',
    'const moved = after.settings.background !== before.settings.background',
  ])('%s', (text) => {
    expect(readingsIn(text)).not.toEqual([])
  })

  it('says the line of each reading', () => {
    expect(readingsIn('const said = doc.settings\n\nconst a = said.background\nconst { background } = doc.settings\n')).toEqual([3, 4])
  })

  it.each([
    'const ground = backgroundOf(doc)',
    'const ground = useDoc((s) => backgroundOf(s.doc))',
    'const ground = backgroundOf(useDoc.getState().doc)',
    'const paper = sheet ? backgroundOf(sheet) : undefined',
    'const moved = backgroundOf(after) !== backgroundOf(before)',
    'const ink = lookOf(doc.settings)',
    'const from = doc.settings.backgroundFrom',
    'const { backgroundPicture } = doc.settings',
    'paintMark(plate, { tone, background, resolution })',
    'const key = spec.background',
    'const style = { background: tint }',
    'draft.settings.background = chosen',
    "draft.settings['background'] = chosen",
    '// const ground = doc.settings.background',
    '/* const { background } = doc.settings */',
    'const { background } = spec',
  ])('no reading of the settings: %s', (text) => {
    expect(readingsIn(text)).toEqual([])
  })
})
