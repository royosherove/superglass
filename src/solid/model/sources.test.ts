import { readdirSync, readFileSync } from 'node:fs'
import { sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../../testing/imports'
import { scanSource } from './testing/scan'
import { faultsOf, isCarried, ROADS_CLOSED } from './testing/sourceRules'
import type { LetBe } from './testing/sourceRules'

const FOLDER = fileURLToPath(new URL('.', import.meta.url))

/** The one file that may name the roads, to close them. */
const SEAL = 'seal.ts'

/**
 * What one file alone may name, because holding it is that file's work: the page's end makes the worker, the seal
 * closes the roads by their names, the worker's own file hands its realm to the seal, and the reader of glTF makes
 * text of the bytes of its JSON, which the language's own reader of JSON takes as text alone.
 */
const LET_BE: Record<string, LetBe> = {
  'client.ts': { words: ['Worker'] },
  'gltf.ts': { words: ['TextDecoder'] },
  [SEAL]: { words: ['Reflect'], texts: ROADS_CLOSED },
  'reader.worker.ts': { words: ['globalThis'] },
}

/** The sources a build can carry: every source under the folder that is no test. What lies under testing/ is for tests alone. */
const carried = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' })
  .map((name) => name.split(sep).join('/'))
  .filter(isCarried)

describe('the sources that read a model file', () => {
  it('are the files of this folder', () => {
    expect(carried).toEqual(expect.arrayContaining(['index.ts', 'stored.ts']))
  })

  it.each(carried)('%s runs no pattern, has no road out and imports nothing from outside', (name) => {
    expect(faultsOf(readFileSync(FOLDER + name, 'utf8'), LET_BE[name])).toEqual([])
  })

  it('one of them names the roads, each once, to close them; its one other string is a sentence', () => {
    const names = scanSource(readFileSync(FOLDER + SEAL, 'utf8')).texts.filter((text) => !text.includes(' '))
    expect(names).toEqual(ROADS_CLOSED)
  })

  it.each(['stl.ts', 'reader.worker.ts', 'paint.tsx', 'formats/obj.ts', 'formats/deep/ply.mjs', 'old.js'])('%s would be read', (path) => {
    expect(isCarried(path)).toBe(true)
  })

  it.each(['stl.test.ts', 'formats/obj.test.tsx', 'testing/made.ts', 'formats/testing/files.ts', 'notes.md', 'cube.stl'])('%s is not: a test, a thing for tests alone, or no source', (path) => {
    expect(isCarried(path)).toBe(false)
  })
})

describe('what is under testing/ is for tests alone', () => {
  const TESTING = 'src/solid/model/testing/'

  it.each(['src', 'server', 'cli', 'mcp'])('no source of %s imports it', (folder) => {
    // A file under any folder named testing is itself for tests alone: it may read what is here.
    const importers = sourcesOf(folder).filter((file) => !file.startsWith(TESTING) && !file.includes('/testing/') && importsOf(file).some(({ from }) => fileOf(from, file)?.startsWith(TESTING)))
    expect(importers).toEqual([])
  })
})

describe('what the rules refuse', () => {
  it.each([
    ['a pattern written out', 'const numbers = /[-\\d.]+/g', 'it holds the pattern /[-\\d.]+/g'],
    ['a pattern after a word that takes a value', 'return /a+/.test(line)', 'it holds the pattern /a+/'],
    ['a pattern with a slash in a class', 'const path = /[/]+/', 'it holds the pattern /[/]+/'],
    ['a split by a pattern', 'line.split(/\\s+/)', 'it splits by something that is not a string of one character'],
    ['a split by two characters', "line.split(', ')", 'it splits by something that is not a string of one character'],
    ['a split by a name', 'line.split(by)', 'it splits by something that is not a string of one character'],
    ['a pattern made by name', 'new RegExp(words)', 'it names RegExp, which runs a pattern'],
    ['match', 'line.match(words)', 'it names match, which runs a pattern'],
    ['matchAll', 'line.matchAll(words)', 'it names matchAll, which runs a pattern'],
    ['replace', "line.replace('a', 'b')", 'it names replace, which runs a pattern'],
    ['replaceAll', "line.replaceAll('a', 'b')", 'it names replaceAll, which runs a pattern'],
    ['search', 'line.search(words)', 'it names search, which runs a pattern'],
    ['text made of bytes', 'new TextDecoder().decode(bytes)', 'it names TextDecoder, which makes text of bytes or a number of text'],
    ['letters made of bytes', 'String.fromCharCode(...bytes)', 'it names fromCharCode, which makes text of bytes or a number of text'],
    ['a number read out of text by the engine', 'const x = parseFloat(word)', 'it names parseFloat, which makes text of bytes or a number of text'],
    ['a number made of text', 'const x = Number(word)', 'it names Number, which makes text of bytes or a number of text'],
    ['the text of a whole file', 'const all = await file.text()', 'it names text, which makes text of bytes or a number of text'],
    ['a pattern straight after the bracket of an if', 'if (ok) /(a+)+$/.test(line)', 'it holds the pattern /(a+)+$/'],
    ['a pattern word behind a pattern that looks like a division', "if (ok) /'/.test(a); const found = b.match(c); const q = 'x'", 'it names match, which runs a pattern'],
    ['a pattern run by test', 'slow.test(text)', 'it names test, which runs a pattern'],
    ['a pattern run by exec', 'slow.exec(text)', 'it names exec, which runs a pattern'],
    ['a pattern made by a name in a string', "new Maker('(a+)+$', 'RegExp')", 'a string of it names RegExp'],
    ['a pattern made by two halves of a name', "const Maker = Reflect.get(globalThis, 'Reg' + 'Exp')", 'it names Reflect, by which code reaches its realm or makes another'],
    ['a pattern of addresses', "new URLPattern({ pathname: '/(a+)+b' })", 'it names URLPattern, by which code reaches its realm or makes another'],
    ['the network by two halves of a name', "globalThis['fe' + 'tch']('/api/files')", 'it names globalThis, by which code reaches its realm or makes another'],
    ['the network by an escape in a string', "Reflect.get(self, '\\x66etch')('/api/files')", 'it names self, by which code reaches its realm or makes another'],
    ['the network by the page', "window['fe' + 'tch']('/api/files')", 'it names window, by which code reaches its realm or makes another'],
    ['a worker made inside the worker', "new Worker(URL.createObjectURL(new Blob(['postMessage(1)'])))", 'it names Worker, by which code reaches its realm or makes another'],
    ['an address made of bytes', 'URL.createObjectURL(file)', 'it names createObjectURL'],
    ['a file outside the folder, by its address', "new URL('../../factory/lucks/count.worker.ts', import.meta.url)", 'a string of it names a place outside the folder'],
    ['a shared worker', "new SharedWorker('/x.js')", 'it names SharedWorker, by which code reaches its realm or makes another'],
    ['a socket that streams', "new WebSocketStream('wss://elsewhere.invalid')", 'it names WebSocketStream, by which code reaches its realm or makes another'],
    ['a font that is fetched', "void new FontFace('a', 'url(https://elsewhere.invalid/a.woff)').load()", 'it names FontFace, by which code reaches its realm or makes another'],
    ['code made of a text', "const made = eval('1 + 1')", 'it names eval, by which code reaches its realm or makes another'],
    ['a function made of a text', "const made = new Function('return 1')()", 'it names Function, by which code reaches its realm or makes another'],
    ['a store of the browser', 'const root = await navigator.storage.getDirectory()', 'it names navigator, by which code reaches its realm or makes another'],
    ['a fetch', "await fetch('/api/files')", 'it names fetch'],
    ['a global named by a string', "Reflect.get(globalThis, 'fetch')", 'a string of it names fetch'],
    ['a global named in a template', 'scope[`${kind}WebSocket`]', 'a string of it names WebSocket'],
    ['a request', 'new XMLHttpRequest()', 'it names XMLHttpRequest'],
    ['an import while it runs', "await import('./stl')", 'it imports while it runs: import('],
    ['a picture the browser would get', 'const picture = new Image()', 'it makes a picture that the browser would go and get: new Image'],
    ['a store of the browser', "indexedDB.open('models')", 'it names indexedDB'],
    ['an import from the folder above', "import { MAX_TRIANGLES } from '../build'", 'it imports ../build, from outside the folder'],
    ['an import of a package', "import { Mesh } from 'three'", 'it imports three, from outside the folder'],
    ['an import of what is for tests', "import './testing/made'", 'it imports ./testing/made, which is for tests alone'],
  ])('%s', (_, source, fault) => {
    expect(faultsOf(source)).toContain(fault)
  })
})

describe('what the rules let one file be', () => {
  it('a word and a string that are named for it, and no other', () => {
    const source = "new Worker(new URL('./reader.worker.ts', import.meta.url))\nconst roads = ['fetch']"
    expect(faultsOf(source, { words: ['Worker'], texts: ['fetch'] })).toEqual([])
    expect(faultsOf(source, { words: ['Reflect'] })).toEqual(['it names Worker, by which code reaches its realm or makes another', 'a string of it names fetch'])
  })

  it('a word that makes text of bytes, where it is named for the file, and nowhere else', () => {
    const source = 'const root = JSON.parse(new TextDecoder().decode(bytes))'
    expect(faultsOf(source, { words: ['TextDecoder'] })).toEqual([])
    expect(faultsOf(source)).toEqual(['it names TextDecoder, which makes text of bytes or a number of text'])
  })
})

describe('what the rules let be', () => {
  it.each([
    ['a split by one character', "line.split(',')"],
    ['a question asked of a number', 'const whole = Number.isFinite(value) ? value : Number.NaN'],
    ['a thing that is named text', 'const text = lines.length'],
    ['a split by an escape', "line.split('\\n')"],
    ['a division, and another', 'const mean = (low + high) / 2 / steps'],
    ['a division on two lines', 'const share = part / whole\nconst rest = whole / part'],
    ['a division after a string and after a bracket', "const odd = 'a'.length / sides[0] / 2"],
    ['two divisions after the bracket of a call', 'const inset = ((side(axis) - spread(axis) / longest) / 2) * steps'],
    ['a comment that names a road or holds a pattern', 'const a = 1 // no fetch here, and no /pattern/ either\n/* nor match(/x/) */'],
    ['a string that holds slashes', "const path = 'a/b/c'"],
    ['a word that only holds a refused one', 'const refetched = searching + rematch'],
    ['an import from the folder', "import type { ModelBody } from './index'\nimport { LATTICE } from './stored'"],
    ['an expression in a template', 'const said = `${part / whole} of ${whole}`'],
  ])('%s', (_, source) => {
    expect(faultsOf(source)).toEqual([])
  })
})
