import { readdirSync, readFileSync, statSync } from 'node:fs'
import { posix } from 'node:path'
import type { Plugin } from 'vitest/config'

/**
 * The modules that compile in the shapes' artwork: each globs the text of its pictures eagerly as it loads. Named
 * once, for the two plugins that read a glob of these files in their own way: the worker's build leaves the
 * pictures out (`workerWithoutArtwork` in vite.config.ts), and a test run takes them as one table
 * (`artworkAndPacksAsOneTable`).
 * A new module under src/art that globs pictures is named here.
 */
const ARTWORK_FILES = ['/src/art/registry.ts', '/src/art/official/loader.ts', '/src/art/official/rest.ts', '/src/art/official/resources.ts']

/** Whether the file that the bundler asks under this path is one of the modules that compile in the artwork. */
export const isArtworkFile = (file: string): boolean => ARTWORK_FILES.some((path) => file.endsWith(path))

/** The module that compiles in the files of the packs. A list of its own, for the test runs alone: the worker's build leaves the artwork out and needs the packs. */
const PACK_FILES = ['/src/packs/shipped.ts']

/** Whether a test run takes the globs of this module as tables: the modules of the artwork, and the one of the packs. */
export const isReadAsTable = (file: string): boolean => isArtworkFile(file) || PACK_FILES.some((path) => file.endsWith(path))

/** An eager glob of raw texts as these modules write it, with its pattern. */
const GLOB_OF_TEXTS = /import\.meta\.glob\(\s*'([^']+)',\s*\{\s*query: '\?raw',\s*import: 'default',\s*eager: true\s*\}\s*\)/g

/** A pattern that this reader takes as the bundler does: from the module's own folder, a star within one name. */
const READ = /^\.\.?\/(?:[^*?[\]{}()!/]|\*(?!\*)|\/(?!\/))+$/

const namesIn = (folder: string): string[] => (statSync(folder, { throwIfNoEntry: false })?.isDirectory() ? readdirSync(folder) : [])

/** The names that one part of a pattern takes: a star is any run of characters, and never a name that begins with a dot or the folder of the packages. */
function fits(part: string): (name: string) => boolean {
  const written = new RegExp(`^${part.replace(/[.+^$|\\]/g, '\\$&').replace(/\*/g, '.*')}$`)
  return (name) => written.test(name) && !(part.startsWith('*') && name.startsWith('.')) && name !== 'node_modules'
}

/** The files that a pattern names from a folder, as whole paths in the bundler's order: sorted as whole paths, not folder by folder. */
function filesNamed(pattern: string, folder: string): string[] {
  let found = [folder]
  for (const part of pattern.split('/')) {
    found = part.includes('*') ? found.flatMap((at) => namesIn(at).filter(fits(part)).map((name) => posix.join(at, name))) : found.map((at) => posix.join(at, part))
  }
  return found.filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile()).sort()
}

/** What an eager glob of raw texts gives a module of this folder: the text of each file under the key that the bundler writes, in its order. */
function tableOf(pattern: string, folder: string): Record<string, string> {
  if (!READ.test(pattern)) throw new Error(`the pattern '${pattern}' is not one that artworkAndPacksAsOneTable reads (src/packs/artworkTable.ts)`)
  return Object.fromEntries(
    filesNamed(pattern, folder).map((file) => {
      const key = posix.relative(folder, file)
      return [key.startsWith('../') ? key : `./${key}`, readFileSync(file, 'utf8')]
    }),
  )
}

/**
 * A test run takes the artwork and the files of the packs as one table. The bundler makes one module of each file
 * that a glob names, and a test file asks the runner for each of them one by one; here each eager glob of raw texts
 * in the named modules is answered where it stands by one table, read from the disk when the module is asked for:
 * the same keys in the same order with the same texts (./artworkTable.test.ts holds each against the glob itself).
 * For the tests alone: server/vitest.config.ts is read by the runner only, and vite.config.ts takes the plugin only
 * while the runner is the one that reads it, so the app, its build and the development server get every file as
 * before. A named module in which no such glob is found stops the run.
 *
 * A runner that watches the files keeps the globs as the bundler answers them: each file is then a module of
 * its own, and the tests that read it run again when it changes.
 */
export function artworkAndPacksAsOneTable(): Plugin {
  let watching = false
  return {
    name: 'artwork-and-packs-as-one-table',
    enforce: 'pre',
    configureVitest({ vitest }) {
      watching = vitest.config.watch
    },
    transform(code, id) {
      // The module itself alone: an id with a query asks for another form of the file (its text), and no glob runs there.
      if (watching || !isReadAsTable(id)) return null
      const answered = code.replace(GLOB_OF_TEXTS, (_glob, pattern: string) => `JSON.parse(${JSON.stringify(JSON.stringify(tableOf(pattern, posix.dirname(id))))})`)
      if (answered === code) this.error(`${id}: no eager glob of raw texts was found to answer with one table (see artworkAndPacksAsOneTable in src/packs/artworkTable.ts)`)
      return { code: answered, map: null }
    },
  }
}
