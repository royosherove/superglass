import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { importsIn, sourcesOf } from '../testing/imports'

/** `newPdfDocument` (./pdfPixels.ts) as the one maker of a document of the PDF's library, held by the sources of the app. */

/** The maker's own source: the one that is handed the library's class and constructs it. */
const MAKER = 'src/export/pdfPixels.ts'

/** The library as an import names it: the package, or a file of it. */
const LIBRARY = /^jspdf(?:\/|$)/

/** True for a source that loads the library's code: an import of it that runs. */
const loadsTheLibrary = (source: string): boolean => importsIn(source).some(({ from, runs }) => runs && LIBRARY.test(from))

/** A source without the lines that import types alone: the class's name there is no class in hand. */
const withoutTypeImports = (source: string): string => source.replace(/^import\s+type\b[^\n]*$/gm, '')

/**
 * The names under which a source holds the library's class: each that it gives it (`jsPDF: Name`, `jsPDF as
 * Name`), the name that it gives the library's default export, and the class's own name where the source takes
 * it bare (`{ jsPDF }`) or behind a dot.
 */
function namesOfTheClass(source: string): string[] {
  const given = [...source.matchAll(/\bjsPDF\s*(?::|\bas\b)\s*(\w+)/g)].map(([, name]) => name)
  const byDefault = [...source.matchAll(/\bimport\s+(\w+)\s*(?:,[^'"`]*)?\bfrom\s*['"]jspdf(?:\/[^'"]*)?['"]/g)].map(([, name]) => name)
  const itsOwn = /[{,]\s*jsPDF\s*[},]|\.\s*jsPDF\b/.test(source) ? ['jsPDF'] : []
  return [...given, ...byDefault, ...itsOwn]
}

/** How often a name stands in a source as a word of its own, its comments read too. */
const timesIn = (source: string, name: string): number => source.match(new RegExp(String.raw`\b${name}\b`, 'g'))?.length ?? 0

/**
 * True for a source that loads the library and may make a document itself: it holds the class under no name that
 * these rows know, or under a name that stands anywhere but where it is taken and as the first word handed to
 * the maker.
 */
function makesItsOwn(source: string): boolean {
  const code = withoutTypeImports(source)
  const names = namesOfTheClass(code)
  return names.length === 0 || names.some((name) => timesIn(code, name) !== 2 || !code.includes(`newPdfDocument(${name},`))
}

/** True for a source that names the library in a quoted text which the reader of imports does not read as an import: it could load the library by that text. */
function namesTheLibraryInAText(source: string): boolean {
  const quoted = source.match(/(['"`])jspdf(?:\/[^'"`]*)?\1/g)?.length ?? 0
  return quoted > importsIn(source).filter(({ from }) => LIBRARY.test(from)).length
}

/** True for a source that types a value as the library's class itself: handed that value, it could construct it. */
const typesAValueAsTheClass = (source: string): boolean => /\btypeof\s+jsPDF\b/.test(source)

/** True for a source, other than the maker's own, that could make a document of the library past the maker. */
const mayMakeADocument = (source: string): boolean => (loadsTheLibrary(source) && makesItsOwn(source)) || namesTheLibraryInAText(source) || typesAValueAsTheClass(source)

/** How a source of the app asks the maker, as the three that make a PDF do. */
const ASKS = "const { jsPDF: JsPdf } = await import('jspdf')\nconst one = newPdfDocument(JsPdf, 960, 540)\n"

describe('newPdfDocument, the one maker of a document of the PDF’s library', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const textOf = (file: string): string => readFileSync(`${root}/${file}`, 'utf8')
  const sources = sourcesOf('src')

  it('is handed the library’s class by each source of the app that loads the library (a drawing’s PDF, a story’s slides, the business case), which does nothing else with the class; and no other TypeScript source of src/ names the library in a text of its own or types a value as its class', () => {
    expect(sources.filter((file) => loadsTheLibrary(textOf(file)))).toEqual(['src/export/case/pdf.ts', 'src/export/pdf.ts', 'src/export/story/slides.ts'])
    expect(sources.filter((file) => file !== MAKER && mayMakeADocument(textOf(file)))).toEqual([])
  })

  it('constructs the class that it is handed once: its own source names that class twice, where it is handed it and where it constructs it, and loads no code of the library', () => {
    const maker = textOf(MAKER)
    expect(loadsTheLibrary(maker) || namesTheLibraryInAText(maker)).toBe(false)
    expect(maker.match(/\(JsPdf: typeof jsPDF\b/g)).toHaveLength(1)
    expect(maker.match(/\bnew JsPdf\(/g)).toHaveLength(1)
    expect(timesIn(maker, 'JsPdf')).toBe(2)
    expect(timesIn(maker, 'typeof jsPDF')).toBe(1)
  })

  it.each([
    ['asks the maker alone', ASKS],
    ['asks the maker alone, and takes more of the library than its class', "const { jsPDF: JsPdf, GState } = await import('jspdf')\nconst pdf = newPdfDocument(JsPdf, 960, 540)\npdf.setGState(new GState({ opacity: 0.5 }))"],
    ['asks the maker alone, and loads the converter beside the library', "const [{ jsPDF: JsPdf }, { svg2pdf }] = await Promise.all([import('jspdf'), import('svg2pdf.js')])\nconst pdf = newPdfDocument(JsPdf, 960, 540)"],
    ['is handed a document, imports the library’s types alone and names the library in a comment', "import type { jsPDF } from 'jspdf'\n// jsPDF (jspdf) decodes a picture itself.\nexport const titled = (pdf: jsPDF): jsPDF => pdf.setProperties({ title: 'A drawing' })"],
  ])('tells nothing of a source that %s', (_, source) => {
    expect(mayMakeADocument(source)).toBe(false)
  })

  it.each([
    ['never asks the maker', "const { jsPDF: JsPdf } = await import('jspdf')\nconst pdf = new JsPdf()"],
    ['constructs the class under the name that it gave it', `${ASKS}const other = new JsPdf()`],
    ['constructs the class under its own name', "import { jsPDF } from 'jspdf'\nconst one = newPdfDocument(jsPDF, 960, 540)\nconst other = new jsPDF()"],
    ['constructs the library’s default export under a name of its own', "import Doc from 'jspdf'\nconst one = newPdfDocument(Doc, 960, 540)\nconst other = new Doc()"],
    ['lays the class into a second name', `${ASKS}const Pages = JsPdf\nconst other = new Pages()`],
    ['constructs the class in brackets', `${ASKS}const other = new (JsPdf)()`],
    ['constructs the class by Reflect.construct', `${ASKS}const other = Reflect.construct(JsPdf, [])`],
    ['calls the class without new', `${ASKS}const other = (JsPdf as unknown as () => unknown)()`],
    ['names the maker in a comment alone and takes the class behind a dot', "const lib = await import('jspdf')\n// newPdfDocument( is not asked here\nconst Pages = lib.jsPDF\nconst other = new Pages()"],
    ['loads the library by its file', "const { jsPDF } = await import('jspdf/dist/jspdf.es.min.js')\nconst other = new jsPDF()"],
    ['loads the library by a template', 'const { jsPDF } = await import(`jspdf`)\nconst other = new jsPDF()'],
    ['loads the library by a name in a constant', "const name = 'jspdf'\nconst { jsPDF } = await import(name)\nconst other = new jsPDF()"],
    ['is handed the class and imports its type alone', "import type { jsPDF } from 'jspdf'\nexport const make = (Class: typeof jsPDF) => new Class()"],
    ['makes a document by another’s constructor, typed as the class', `${ASKS}const other = new (one.constructor as typeof JsPdf)()`],
  ])('tells a source that may make a document itself: one that %s', (_, source) => {
    expect(mayMakeADocument(source)).toBe(true)
  })
})
