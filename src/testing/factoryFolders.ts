import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Factory, OpenedFile } from '../openFactory/model'
import { readFactory } from '../openFactory/read'
import { placeOf } from '../openFactory/tree'

/** The made-up factory folders of the tests (src/openFactory/fixtures), as the files that a door would open. */

export const FACTORY_FIXTURES = fileURLToPath(new URL('../openFactory/fixtures', import.meta.url))

/** The made-up folders that can be read, "busy" the one with the most ways on. */
export const READABLE = ['tiny', 'ticket-line', 'page-line', 'odd', 'as-the-examples', 'busy']

/** The files of a made-up folder that the spec names, by path. */
export function fixtureFiles(name: string, at = ''): OpenedFile[] {
  return readdirSync(path.join(FACTORY_FIXTURES, name, at), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry): OpenedFile[] => {
      const here = at === '' ? entry.name : `${at}/${entry.name}`
      if (entry.isDirectory()) return fixtureFiles(name, here)
      return placeOf(here) === null ? [] : [{ path: here, bytes: readFileSync(path.join(FACTORY_FIXTURES, name, here)) }]
    })
}

/** The files as a factory; it fails the case where they are refused. */
export function factoryOf(files: readonly OpenedFile[]): Factory {
  const factory = readFactory(files)
  if ('refused' in factory) throw new Error(`refused: ${JSON.stringify(factory)}`)
  return factory
}
