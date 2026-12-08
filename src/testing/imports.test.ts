import { describe, expect, it } from 'vitest'
import { fileOf, importsIn, loadedWith, sourcesOf } from './imports'

describe('what a source text imports', () => {
  it('reads names, a default, a namespace, and a line that only loads', () => {
    expect(importsIn("import { a, b as c } from './names'\nimport all from './default'\nimport * as space from './space'\nimport './loads'\n")).toEqual([
      { from: './names', runs: true, takes: '{ a, b as c }' },
      { from: './default', runs: true, takes: 'all' },
      { from: './space', runs: true, takes: '* as space' },
      { from: './loads', runs: true, takes: '' },
    ])
  })

  it('reads double quotes as single ones', () => {
    const text = 'import { a } from "./names"\nimport "./loads"\nexport { b } from "./passed"\nconst later = import("./lazy")\n'
    expect(importsIn(text).map((one) => one.from)).toEqual(['./names', './loads', './passed', './lazy'])
  })

  it('reads a clause that is broken over several lines, and says it on one', () => {
    expect(importsIn("import {\n  a,\n  b,\n} from './broken'\nexport {\n  c,\n} from './passed'\n")).toEqual([
      { from: './broken', runs: true, takes: '{ a, b, }' },
      { from: './passed', runs: true, takes: '{ c, }' },
    ])
  })

  it('a line of types alone does not run', () => {
    expect(importsIn("import type { A } from './types'\nexport type { B } from './passed'\n")).toEqual([
      { from: './types', runs: false, takes: '{ A }' },
      { from: './passed', runs: false, takes: '{ B }' },
    ])
  })

  it('a line with a type among its names runs: the file is loaded', () => {
    expect(importsIn("import { type A, b } from './mixed'\n")).toEqual([{ from: './mixed', runs: true, takes: '{ type A, b }' }])
  })

  it('a line whose default import is named `type` runs', () => {
    expect(importsIn("import type, { a } from './named'\nimport type from './default'\n").map((one) => one.runs)).toEqual([true, true])
  })

  it('reads what a file passes on: names, everything, everything under one name', () => {
    expect(importsIn("export { a } from './names'\nexport * from './star'\nexport * as space from './space'\n")).toEqual([
      { from: './names', runs: true, takes: '{ a }' },
      { from: './star', runs: true, takes: '*' },
      { from: './space', runs: true, takes: '* as space' },
    ])
  })

  it('reads a lazy import() wherever it stands in a line', () => {
    expect(importsIn("  const { draw } = await import('./lazy')\n")).toEqual([{ from: './lazy', runs: true, takes: '' }])
  })

  it('reads an import with comments among its names, and leaves them out of what it takes', () => {
    expect(importsIn("import {\n  a, // the first\n  /** The second. */\n  b,\n} from './broken'\nimport { c /* the third */ } from './inLine'\n")).toEqual([
      { from: './broken', runs: true, takes: '{ a, b, }' },
      { from: './inLine', runs: true, takes: '{ c }' },
    ])
  })

  it('reads what a file passes on with a comment among its names, a brace in the comment too', () => {
    expect(importsIn("export {\n  a, // once in {braces}\n} from './passed'\n")).toEqual([{ from: './passed', runs: true, takes: '{ a, }' }])
  })

  it('reads a comment wherever a statement may be broken: before the path, inside the call of a lazy import()', () => {
    const text = "import type /* here */ { A } from /* and here */ './types'\nimport /* here */ './loads'\nconst later = import(/* here */ './lazy')\n"
    expect(importsIn(text)).toEqual([
      { from: './types', runs: false, takes: '{ A }' },
      { from: './loads', runs: true, takes: '' },
      { from: './lazy', runs: true, takes: '' },
    ])
  })

  it('reads a statement that a comment stands before on its line, wherever the comment began', () => {
    const text = "/* why */ import { a } from './after'\n/* a comment\n   of two lines */ export { b } from './passed'\n"
    expect(importsIn(text).map((one) => one.from)).toEqual(['./after', './passed'])
  })

  it('reads a statement that follows another on its line, and one written without white space', () => {
    const text = "start(); import { a } from './second'\nfunction start() {} export * from './third'\nimport{b}from'./tight'\nimport type{B}from'./tightTypes'\n"
    expect(importsIn(text)).toEqual([
      { from: './second', runs: true, takes: '{ a }' },
      { from: './tight', runs: true, takes: '{b}' },
      { from: './tightTypes', runs: false, takes: '{B}' },
      { from: './third', runs: true, takes: '*' },
    ])
  })

  it('reads no line that only speaks of importing, and no export of the file\'s own', () => {
    expect(importsIn("// taken from './comment'\nconst said = \"read from './string'\"\nexport const from = './value'\nexport { said }\n")).toEqual([])
  })

  it('reads no statement that is commented out on its line', () => {
    expect(importsIn("// import { a } from './one'\n/* import { b } from './two' */\n// export * from './three'\n")).toEqual([])
  })

  it('reads a type that is written with import() as a lazy import that runs: more than the compiler loads', () => {
    expect(importsIn("let face: typeof import('./face')\nexport type Kind = import('./kinds').Kind\n")).toEqual([
      { from: './face', runs: true, takes: '' },
      { from: './kinds', runs: true, takes: '' },
    ])
  })
})

describe('the file an import names', () => {
  const sample = 'src/testing/sample/'

  it('is the file of that name', () => {
    expect(fileOf('./imports', 'src/testing/imports.test.ts')).toBe('src/testing/imports.ts')
  })

  it('is a component of that name', () => {
    expect(fileOf('./Shown', `${sample}next.ts`)).toBe(`${sample}Shown.tsx`)
  })

  it('is the index of a folder of that name', () => {
    expect(fileOf('./part', `${sample}next.ts`)).toBe(`${sample}part/index.ts`)
  })

  it('is a file that is no TypeScript, under its own name', () => {
    expect(fileOf('./look.css', `${sample}next.ts`)).toBe(`${sample}look.css`)
  })

  it('is the path as it is written where no file is there', () => {
    expect(fileOf('./notThere', 'src/testing/imports.ts')).toBe('src/testing/notThere')
  })

  it('is none for a package, with a dot in its name too', () => {
    expect(fileOf('react', `${sample}entry.ts`)).toBeNull()
    expect(fileOf('svg2pdf.js', `${sample}entry.ts`)).toBeNull()
  })
})

describe('what is loaded with a file', () => {
  const own = loadedWith('src/testing/imports.test.ts')
  const sample = loadedWith('src/testing/sample/entry.ts')

  it('is the file itself and every file its imports lead to', () => {
    expect(own.files).toEqual(['src/testing/imports.test.ts', 'src/testing/imports.ts'])
  })

  it('names each package, with a file that imports it', () => {
    expect([...own.packages]).toEqual([
      ['vitest', 'src/testing/imports.test.ts'],
      ['node:fs', 'src/testing/imports.ts'],
      ['node:path', 'src/testing/imports.ts'],
      ['node:url', 'src/testing/imports.ts'],
    ])
  })

  it('is not what a line of types names: nothing of that is there when the code runs', () => {
    expect(sample.files).not.toContain('src/testing/sample/typesOnly.ts')
  })

  it('is what the files it loads pass on: a component and the index of a folder, as any file of TypeScript', () => {
    expect(sample.files).toEqual(['src/testing/sample/Shown.tsx', 'src/testing/sample/entry.ts', 'src/testing/sample/next.ts', 'src/testing/sample/part/index.ts'])
  })

  it('keeps a file that is no TypeScript apart from the packages, by its path', () => {
    expect([...sample.others]).toEqual([['src/testing/sample/look.css', 'src/testing/sample/next.ts']])
    expect([...sample.packages]).toEqual([])
  })
})

describe('the source files of a folder', () => {
  it('are its files of TypeScript and its subfolders\', a component among them, and nothing else', () => {
    expect(sourcesOf('src/testing/sample')).toEqual(['src/testing/sample/Shown.tsx', 'src/testing/sample/entry.ts', 'src/testing/sample/next.ts', 'src/testing/sample/part/index.ts', 'src/testing/sample/typesOnly.ts'])
  })

  it('are no test', () => {
    const own = sourcesOf('src/testing')
    expect(own).toContain('src/testing/imports.ts')
    expect(own).not.toContain('src/testing/imports.test.ts')
  })
})
