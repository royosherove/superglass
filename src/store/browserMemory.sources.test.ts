import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'

/*
 * Whatever keeps something in the browser goes through the one door (browserMemory.ts). Held by the sources: a
 * file that named the storage itself would read and write past the door, and a listener that compared a key by
 * its letters would not hear a key that the door knows by other letters.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** Every source file under `src` that is no test, with its text. */
const SOURCES: ReadonlyArray<readonly [file: string, text: string]> = sourcesOf('src').map((file) => [file, readFileSync(resolve(ROOT, file), 'utf8')])

const DOOR = 'src/store/browserMemory.ts'
/** Persistence passes the door on beside its keys. */
const PASSES_THE_DOOR_ON = 'src/persistence/storage.ts'
/** It lays itself over the storage's own functions on purpose, so that a tutorial's tab keeps nothing. */
const PRACTICE_SESSION = 'src/persistence/practice.ts'

/** The helpers of tests: they lay and read what the page under a test keeps. Nothing of the app reads them. */
const HELPERS_OF_TESTS: readonly string[] = [
  'src/persistence/testing/app.ts',
  'src/store/doorTestkit.ts',
  'src/store/testkit.ts',
  'src/ui/agent/testing/picturesPage.ts',
  'src/ui/docTabs/testkit.ts',
  'src/ui/factory/added/testing.tsx',
  'src/ui/factory/addedViewsTesting.ts',
  'src/ui/patterns/testkit.ts',
]

const NAMES_THE_STORAGE = /\b(?:local|session)Storage\b/
const HEARS_THE_STORAGE = /\baddEventListener\(\s*'storage'/
/** An opening of a database of the browser, and the name that it is handed. */
const OPENS_A_DATABASE = /\bindexedDB\.open\(([^,)]*)/g
/** A name that the door made: the key under which the browser holds a key of the app, or the word that the browser is on. */
const ASKS_THE_DOOR = /\b(?:storedKey|wordInUse)\(/
/** An opening of a channel between tabs, and the name that it is handed. */
const OPENS_A_CHANNEL = /\bnew BroadcastChannel\(([^,)]*)/g
/** A file dialog that is shown, and what it is handed. */
const SHOWS_A_DIALOG = /FilePicker\(\{([^}]*)\}/g

/** Every place of the sources that a pattern finds: its file, and what the pattern's group holds there. */
const placesOf = (pattern: RegExp) => SOURCES.flatMap(([file, text]) => [...text.matchAll(pattern)].map(([, handed]) => [file, handed] as const))

/** Whether a file takes `declaredKey` from the door, or from where persistence passes it on, and calls it. */
function asksWhoseKey(file: string, text: string): boolean {
  const takesIt = importsOf(file).some((line) => {
    const from = fileOf(line.from, file)
    return line.runs && /\bdeclaredKey\b/.test(line.takes) && (from === DOOR || from === PASSES_THE_DOOR_ON)
  })
  return takesIt && /\bdeclaredKey\(/.test(text)
}

describe('the one door to what the browser remembers, held by the sources', () => {
  it('no file of src but the door and the practice session names the browser\'s storage, the tests and their helpers apart', () => {
    const naming = SOURCES.filter(([file, text]) => !HELPERS_OF_TESTS.includes(file) && NAMES_THE_STORAGE.test(text)).map(([file]) => file)
    expect(naming).toEqual([PRACTICE_SESSION, DOOR])
  })

  it('every file that hears the storage\'s event asks the door whose key it heard: thirteen files', () => {
    const hearing = SOURCES.filter(([, text]) => HEARS_THE_STORAGE.test(text))
    expect(hearing.map(([file]) => file)).toEqual([
      'src/persistence/autosave.ts',
      'src/store/typedLetters.ts',
      'src/tutorials/address.ts',
      'src/ui/agent/store.ts',
      'src/ui/rail/barChoice.ts',
      'src/ui/settings/cardAppearsChoices.ts',
      'src/ui/settings/cardStayChoices.ts',
      'src/ui/settings/layerNameChoices.ts',
      'src/ui/settings/loopArchChoices.ts',
      'src/ui/settings/scrollChoices.ts',
      'src/ui/settings/sheetFitChoices.ts',
      'src/ui/settings/textSizeChoices.ts',
      'src/ui/settings/zoneWallChoices.ts',
    ])
    expect(hearing.filter(([file, text]) => !asksWhoseKey(file, text)).map(([file]) => file)).toEqual([])
  })

  it('no file of src but the door asks the declaration for the prefix of a key', () => {
    expect(SOURCES.filter(([, text]) => /\bbrowserPrefix\b/.test(text)).map(([file]) => file)).toEqual([DOOR])
  })

  it('every file of src that opens a database of the browser hands it a name that the door made, and types none: two files', () => {
    const openings = SOURCES.flatMap(([file, text]) => [...text.matchAll(OPENS_A_DATABASE)].map(([, name]) => [file, name] as const))
    expect(openings.map(([file]) => file)).toEqual(['src/persistence/handles.ts', 'src/persistence/pictures.ts'])
    expect(openings.filter(([, name]) => !ASKS_THE_DOOR.test(name) || /['"`]/.test(name))).toEqual([])
  })

  it('every file of src that opens a channel between tabs or shows a file dialog names it by the word in use: two files', () => {
    const channels = placesOf(OPENS_A_CHANNEL)
    expect(channels.map(([file]) => file)).toEqual(['src/tutorials/address.ts', 'src/tutorials/address.ts'])
    expect(channels.filter(([, name]) => !name.startsWith('storedKey('))).toEqual([])
    const dialogs = placesOf(SHOWS_A_DIALOG)
    expect(dialogs.map(([file]) => file)).toEqual(['src/persistence/files.ts', 'src/persistence/files.ts'])
    expect(dialogs.filter(([, options]) => !/\bid: dialogId\(sort\)/.test(options))).toEqual([])
  })
})
