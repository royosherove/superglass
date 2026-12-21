import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadedWith, sourcesOf } from '../../testing/imports'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { diagramOf, drawnOf, leftOutOfFile, refusalOf } from './testing/text'

afterEach(() => vi.unstubAllGlobals())

/** The text of a source, by its path from the root of the repository: found from the place of this file, wherever the rows are started. */
const textOf = (file: string): string => readFileSync(fileURLToPath(new URL(`../../../${file}`, import.meta.url)), 'utf8')

/** What a source would name to read a file, to ask an address or to run a text. */
const REACHES_OUT = /\bfetch\b|XMLHttpRequest|\bimport\(|\brequire\(|node:|\beval\b|new Function|\bURL\b|\bprocess\./
const LOADS_THE_READER = "load: () => import('./index')"

/** Lines that would read another file or ask an address, were they run. The paths and the address are of this row's own make. */
const REACHES = [
  '!include /opt/parts/common.puml',
  '!include http://127.0.0.1:9/common.puml',
  '!includeurl http://127.0.0.1:9/common.puml',
  '!include_many /opt/parts/*.puml',
  '!include_once /opt/parts/once.puml',
  '!includesub /opt/parts/common.puml!PART',
  '!include <kit/common>',
  '!import /opt/parts/kit.zip',
  '!theme plain from /opt/themes',
  '!$data = %load_json("http://127.0.0.1:9/data.json")',
  '!$home = %getenv("HOME")',
]

describe('the preprocessor of a PlantUML file', () => {
  it('is never run: each of its lines is counted, and a function of it in a label stays the words that it is', () => {
    const file = diagramOf(...REACHES, '[%getenv("HOME") and %load_json("/opt/x.json") and $name] as a', '!define KIT yes', '!pragma layout smetana')
    expect(drawnOf(file).shapes).toEqual([{ kind: 'box', label: '%getenv("HOME") and %load_json("/opt/x.json") and $name' }])
    expect(leftOutOfFile(file)).toMatchObject({ preprocessor: REACHES.length + 2 })
  })

  it('opens no file and asks no address: a reading that tried either would fail here', () => {
    const asked = vi.fn(() => {
      throw new Error('the reader asked an address')
    })
    for (const door of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker']) vi.stubGlobal(door, asked)
    expect(drawnOf(diagramOf(...REACHES, 'component a', 'a --> [b] : %load_json("http://127.0.0.1:9/data.json")')).shapes).toHaveLength(2)
    const c4 = diagramOf('!include <C4/C4_Container>', '!includeurl http://127.0.0.1:9/C4_Context.puml', '!include /opt/c4/C4_Component.puml', 'Person(buyer, "Buyer")', 'System_Boundary(shop, "Shop") {', 'Container(web, "Web")', '}', 'Rel(buyer, web, "uses")')
    expect([drawnOf(c4).shapes.length, drawnOf(c4).zones.length, drawnOf(c4).connectors.length]).toEqual([2, 1, 1])
    expect(leftOutOfFile(c4)).toEqual({ preprocessor: 3 })
    expect(asked).not.toHaveBeenCalled()
  })

  it('is read by sources that load no package and no part of Node, and that name no way to read a file or to ask an address', () => {
    // The whole reader, with the step that lays the drawing out: no package and nothing of the window.
    const { files, packages, others } = loadedWith('src/import/plantuml/index.ts')
    expect([...packages.keys()]).toEqual([])
    expect(files.filter((file) => /^src\/(store|scene|ui|commands|remote|persistence)\//.test(file))).toEqual([])
    // What is loaded beside TypeScript: modules of the app's own, which name no way out either.
    expect([...others.keys()].filter((file) => !/^src\/[\w/]+\.mjs$/.test(file))).toEqual([])
    for (const other of others.keys()) expect(textOf(other)).not.toMatch(REACHES_OUT)
    const sources = sourcesOf('src/import/plantuml').filter((file) => !file.includes('/testing/') && !file.endsWith('.test.ts'))
    expect(sources).toContain('src/import/plantuml/read.ts')
    // The one line of the folder that loads a file: the row of the list, which loads this reader when the first such file comes.
    for (const file of sources) expect(textOf(file).replace(LOADS_THE_READER, '')).not.toMatch(REACHES_OUT)
  })

  it('skips the body of `!procedure` to `!endprocedure`, of a function, and of a long definition: none of their lines draws', () => {
    const file = diagramOf('!procedure $box($name)', 'component $name', '!endprocedure', '!unquoted function twice($a)', 'component InFunction', '!return $a + $a', '!endfunction', '!definelong KIT', 'component InDefinition', '!enddefinelong', '!function $one($a) !return $a', 'component After')
    expect(drawnOf(file).shapes).toEqual([{ kind: 'box', label: 'After' }])
    expect(leftOutOfFile(file)).toEqual({ preprocessor: 11 })
  })

  it('skips the lines under `!ifdef` to its `!endif`, an `!if` inside it too, and under `!else`: none of them draws', () => {
    const file = diagramOf('!ifdef KIT', 'component UnderIfdef', '!if (%true())', 'component UnderIf', '!endif', '!else', 'component UnderElse', '!endif', '!ifndef KIT', 'component UnderIfndef', '!endif', 'component After')
    expect(drawnOf(file).shapes).toEqual([{ kind: 'box', label: 'After' }])
    expect(leftOutOfFile(file)).toEqual({ preprocessor: 11 })
  })

  it('draws nothing of `!while`, of `!foreach` and of a function that calls itself: what would grow without end is not run', () => {
    const file = diagramOf('!while 1 == 1', 'component Again', '!endwhile', '!foreach $i in [1, 2, 3]', 'component Each', '!endfor', '!function $grow($x)', '!return $grow($x + 1)', '!endfunction', '$grow(1)', 'component After')
    expect(drawnOf(file).shapes).toEqual([{ kind: 'box', label: 'After' }])
    expect(leftOutOfFile(file)).toEqual({ preprocessor: 9, notRead: 1 })
  })

  it('refuses a file that draws only with the macros of an include, and says so', () => {
    expect(refusalOf(diagramOf('!include <kit/shapes>', 'Kit_Person(buyer, "Buyer")', 'Kit_Zone(shop, "Shop") {', 'Kit_Box(web, "Web")', '}', 'Kit_Line(buyer, web, "uses")'))).toEqual({ kind: 'own', key: 'macros' })
    expect(refusalOf(diagramOf('!include /opt/parts/all.puml'))).toEqual({ kind: 'own', key: 'macros' })
    expect(refusalOf(diagramOf('Kit_Box(a, "A")'))).toEqual({ kind: 'own', key: 'macros' })
  })

  it('opens what a file draws itself beside an include and a macro, and counts the macro as not read', () => {
    const file = diagramOf('!include /opt/parts/all.puml', 'Kit_Person(buyer, "Buyer")', 'component Web')
    expect(drawnOf(file).shapes).toEqual([{ kind: 'box', label: 'Web' }])
    expect(leftOutOfFile(file)).toEqual({ preprocessor: 1, notRead: 1 })
  })
})
