import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { withoutComments } from '../testing/quotedTexts'

/**
 * One file answers the two questions of the background: `src/model/backgroundOf.ts`. `backgroundOf` answers the
 * one that the diagram on the stage is drawn on, `documentBackground` the one that the document says. These rows
 * read every source file that is no test under the folders of the first table and hold that none of them reads
 * the background of the settings itself, but for the files that stay; that the files of the second table ask for
 * the word of the document; and that no answer of `backgroundOf` is laid as the background of settings.
 *
 * A reading is found by how it is spelled, not by its type: the word after a dot or as a text in square
 * brackets behind `settings` or behind a name that was given the settings (`const said = doc.settings`,
 * `{ settings: said }`), and the word between the braces of a destructuring that is laid from the settings
 * (`const { background } = doc.settings`, `const { settings: { background } } = doc`), a selector that answers
 * the settings among them (`useDoc((s) => s.doc.settings)`). A line that lays the
 * word (`settings.background = ...`) reads nothing. A comment is no reading: the comments of a file are made
 * blank before it is searched, each line where it was.
 */
const ASK_THE_READER = [
  'src/api',
  'src/embed',
  'src/export',
  'src/look',
  'src/samples',
  'src/scene',
  'src/sim',
  'src/ui',
]

/** The files under those folders that stay as they are, each with its count of readings. */
const STAY = [
  { file: 'src/look/hand.ts', readings: 1, because: 'its caller hands it the look together with the background of the document' },
  { file: 'src/export/dialog/settings.ts', readings: 1, because: 'the settings of its dialog say the page that a person chose for a file' },
  { file: 'src/export/testing/printShop.ts', readings: 1, because: 'it lays the settings of a drawing that tests make' },
]

/** The files that write, keep, compare or list the background of the document. */
const ASK_THE_DOCUMENT = [
  { file: 'src/look/palette.ts', because: 'a look replaces the background of the document and gives it back' },
  { file: 'src/look/inLookOf.ts', because: 'two versions of a document are compared in one look' },
  { file: 'src/ui/look/drawingLook.ts', because: 'the message of a look says whether the background of the document changed' },
  { file: 'src/samples/browser/catalog.ts', because: 'the card of an example lists the background of its document' },
  { file: 'src/commands/defs/canvasGradientCommand.ts', because: 'the first colour of a gradient is written from the background of the document' },
  { file: 'src/api/diff.ts', because: 'what changed between two versions of a document is said' },
  { file: 'src/api/outline.ts', because: 'the outline lists the settings of the document' },
  { file: 'src/api/ops.ts', because: 'an operation answers what it wrote into the settings of the document' },
]

/** The files that draw the picture or the run of the canvas: they ask for the canvas of the diagram on the stage. */
const DRAW_THE_CANVAS = ['src/scene/stage/sheets/GroundPicture.tsx', 'src/scene/stage/Backdrop.tsx', 'src/export/flat/build.ts', 'src/export/glb.ts']

/** The files that lay a page of their own under a drawing: each by the writer of the file of the reader, so that a diagram inside a shape stands on it too. */
const LAY_A_PAGE = [
  { file: 'src/export/capture.ts', call: 'onePage(found, page)' },
  { file: 'src/export/flat/sankey.ts', call: 'shownOnPage(doc, canvas)' },
]

/** The files that hand the settings on whole and ask neither: a picture that the document names is used and packed whichever diagram is open. */
const HAND_THE_SETTINGS_ON = [
  { file: 'src/files/refs.ts', call: 'canvasPictureId(doc.settings)' },
  { file: 'src/files/pack.ts', call: 'canvasPictureFill(doc, doc.settings)' },
]

/** A name declared as what stands after it, to the end of its line. */
const declaredAs = (value: string) => new RegExp(String.raw`\b(?:const|let|var)\s+(\w+)\b[^=\n]*=\s*${value}\s*!?\s*;?\s*$`, 'gm')
/** A selector whose answer is `holder`, to the last bracket of the call that it is handed to. */
const selected = (holder: string) => String.raw`[^\n;]*=>\s*[^\n;(),]*${holder}\s*!?\s*\)+`
/** How a name is given the settings: declared as them or as what a selector answers, or handed them under their key. */
const GIVEN = [declaredAs(String.raw`[^\n;]*\bsettings`), declaredAs(selected(String.raw`\bsettings`)), /\bsettings\s*:\s*(\w+)\s*[,}]/g]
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
    new RegExp(String.raw`${BRACES}\s*=(?![=>])(?:[^\n;]*${holder}\s*!?|${selected(holder)})\s*;?\s*$`, 'gm'),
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

/** The code of a source file, its comments made blank. */
const codeOf = (file: string): string => withoutComments(file, readFileSync(file, 'utf8'))

/** `text` from the bracket at `from` to the one that closes it, both among it. */
function between(text: string, from: number): string {
  let depth = 0
  for (let at = from; at < text.length; at++) {
    if ('({['.includes(text[at])) depth++
    else if (')}]'.includes(text[at]) && --depth === 0) return text.slice(from, at + 1)
  }
  return text.slice(from)
}

/** A call of the reader of what is seen, whole, that is not one side of a comparison. */
const SEEN = String.raw`(?<![.\w$])backgroundOf\((?:[^()]|\([^()]*\))*\)(?!\s*[!=]==)`
/** What may stand before an answer that is the value itself: a choice between two, never a call that turns it into another. */
const OR_ELSE = String.raw`(?:[^\n;(){},]*(?:\?\?|\|\||&&|[?:])\s*)?`
/** A name declared as that answer, straight or by a selector. */
const NAMED_AS_SEEN = new RegExp(String.raw`\b(?:const|let|var)\s+(\w+)\b[^=\n]*=\s*(?:[^\n;]*=>\s*)?${OR_ELSE}${SEEN}`, 'g')
/** Where settings, or a patch of them, are written between braces. */
const LAYS_SETTINGS = [/\bsettings\s*(?::|=(?![=>]))\s*(?=\{)/g, /(?=\{\s*\.\.\.[^,{}]*\bsettings\s*,)/g, /\b(?:updateSettings|patchSettings)\s*(?=\()/g]

/** The lines of a source text that lay an answer of `backgroundOf` as the background of settings, counted from 1. */
function writesOfTheSeen(source: string, file = 'made-up.ts'): number[] {
  const text = withoutComments(file, source)
  const names = [...text.matchAll(NAMED_AS_SEEN)].map((found) => found[1])
  const value = `${OR_ELSE}(?:${[SEEN, ...names.map((name) => String.raw`(?<![.\w$])${name}\b(?!\s*[.(\[])`)].join('|')})`
  const laid = new RegExp(String.raw`(?:\bbackground|\[?['"]background['"]\]?)\s*:\s*${value}${names.includes('background') ? String.raw`|[{,]\s*background\s*[,}]` : ''}`)
  const assigned = new RegExp(String.raw`(?:${settingsNames(text).join('|')})\s*!?\s*(?:\.\s*background|\[\s*['"]background['"]\s*\])\s*=(?![=>])\s*${value}`, 'g')
  const places = [...text.matchAll(assigned)].map((found) => found.index)
  for (const lays of LAYS_SETTINGS) for (const found of text.matchAll(lays)) if (laid.test(between(text, found.index + found[0].length))) places.push(found.index)
  return [...new Set(places.map((at) => text.slice(0, at).split('\n').length))].sort((a, b) => a - b)
}

describe('the background of the settings is read by one file', () => {
  it('no file under the folders of the table reads it but through the reader', () => {
    const stays = (reading: string) => STAY.some(({ file }) => reading.startsWith(`${file}:`))
    expect(readingsUnder(ASK_THE_READER).filter((reading) => !stays(reading))).toEqual([])
  })

  it.each(STAY)('$file stays with $readings: $because', ({ file, readings }) => {
    expect(readingsIn(readFileSync(file, 'utf8'), file)).toHaveLength(readings)
  })

  it('the table names a folder at the least, and a folder that holds no source file is refused', () => {
    expect(ASK_THE_READER.length).toBeGreaterThan(0)
    expect(() => readingsUnder(['src/scene/emptied'], () => [])).toThrow('src/scene/emptied holds no source file')
  })
})

describe('the background of the document is asked by its own name', () => {
  it.each(ASK_THE_DOCUMENT)('$file: $because', ({ file }) => {
    const code = codeOf(file)
    expect(code).toMatch(/\bdocumentBackground\(/)
    expect(code).not.toMatch(/(?<!\/)\bbackgroundOf\b/)
  })

  it.each(DRAW_THE_CANVAS)('%s draws the canvas of the diagram on the stage', (file) => {
    const code = codeOf(file)
    expect(code).toMatch(/\bcanvasOf\(/)
    expect(code).not.toMatch(/\b(?:canvasRunForAFile|canvasPictureFill|backdropRun)\([^)]*\bsettings\b/)
  })

  it.each(LAY_A_PAGE)('$file lays its page by $call, and writes no background itself', ({ file, call }) => {
    const code = codeOf(file)
    expect(code).toContain(call)
    expect(code).not.toMatch(/\bsettings\.background\s*=(?!=)|\.settings,\s*background\b/)
  })

  it.each(HAND_THE_SETTINGS_ON)('$file hands the settings of the document on whole', ({ file, call }) => {
    const code = codeOf(file)
    expect(code).toContain(call)
    expect(code).not.toMatch(/(?<!\/)\b(?:backgroundOf|documentBackground)\b/)
  })
})

describe('what is seen is never laid as the background of settings', () => {
  it('in no source file that asks for it', () => {
    const asking = sourcesOf('src').filter((file) => /\bbackgroundOf\b/.test(readFileSync(file, 'utf8')))
    expect(asking.length).toBeGreaterThan(1)
    expect(asking.flatMap((file) => writesOfTheSeen(readFileSync(file, 'utf8'), file).map((line) => `${file}:${line}`))).toEqual([])
  })

  it.each([
    'draft.settings.background = backgroundOf(doc)',
    "draft.settings['background'] = backgroundOf(useDoc.getState().doc)",
    'const own = backgroundOf(doc)\ndraft.settings.background = own',
    'const own = useDoc((s) => backgroundOf(s.doc))\nborrow((draft) => {\n  draft.settings.background = own\n})',
    'const said = draft.settings\nsaid.background = backgroundOf(doc)',
    'return { ...doc, settings: { ...doc.settings, background: backgroundOf(doc) } }',
    'const background = backgroundOf(doc)\nreturn { ...doc, settings: { ...doc.settings, background } }',
    'draft.settings = { ...draft.settings, background: chosen ?? backgroundOf(doc) }',
    'return keep(own ? { ...doc.settings, background: backgroundOf(older) } : doc.settings)',
    'updateSettings({ background: backgroundOf(doc) })',
    'const ground = backgroundOf(doc)\npatchSettings({ showGrid: true, background: ground })',
  ])('a write that is found: %s', (text) => {
    expect(writesOfTheSeen(text)).not.toEqual([])
  })

  it.each([
    'const background = backgroundOf(doc)\npaintMark(plate, { tone, background, resolution })',
    'const background = backgroundOf(doc)\nreturn <Shape background={background} settings={{ ...doc.settings, showGrid }} />',
    'const seen = backgroundOf(doc)\npatchSettings({ background: chosen })',
    'const seen = backgroundOf(doc)\ndraft.settings.background = page',
    'const own = documentBackground(doc)\ndraft.settings.background = own',
    'const moved = backgroundOf(after) !== backgroundOf(before)\nupdateSettings({ background: moved ? page : own })',
    'const same = draft.settings.background === backgroundOf(doc)',
    '// draft.settings.background = backgroundOf(doc)',
  ])('no write of it: %s', (text) => {
    expect(writesOfTheSeen(text)).toEqual([])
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
    'const { background, showGrid } = usePartOnStage((drawn) => drawn.settings)',
    'const { background } = useDoc(useShallow((s) => s.doc.settings))',
    'const said = usePartOnStage((drawn) => drawn.settings)\nreturn said.background',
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
    'const { background } = lookOf(doc.settings)',
    'const { background } = useDoc((s) => lookOf(s.doc.settings))',
    'const said = lookOf(doc.settings)\nreturn said.background',
  ])('no reading of the settings: %s', (text) => {
    expect(readingsIn(text)).toEqual([])
  })
})
