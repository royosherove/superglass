import { describe, expect, it } from 'vitest'
import { loadedWith } from '../../testing/imports'

/**
 * What comes along when a movie's path is loaded. `src/api/movies.ts` reads `./path` and `./views` (the two
 * crossings of `src/layering.test.ts`) to say what is too fast in the answer of an
 * operation, and `src/api` runs in Node, on the server, in the MCP server and in the command line: so nothing of
 * the window may come with them. Of the packages, three.js alone: the rig's view maths and the story's planner
 * reckon with its vectors, and draw nothing. The same is held of `src/export/movie.ts`, which the server reads
 * to know which film a movie has before it starts a browser: of the export it loads itself and the limits of
 * a film (`src/export/filmLimits.ts`: numbers and sentences, which load no file at all) and nothing else.
 */
/** The limits of a film, which `src/export/movie.ts` reads: data and sentences alone. */
const FILM_LIMITS = 'src/export/filmLimits.ts'

describe.each(['src/scene/movie/path.ts', 'src/scene/movie/views.ts', 'src/export/movie.ts'])('what is loaded with %s', (entry) => {
  const loaded = loadedWith(entry)

  it('loads no React and no store: of the packages, three.js alone', () => {
    expect([...loaded.packages.keys()].filter((name) => name !== 'three')).toEqual([])
  })

  it('loads no file of the page: no store, no interface, no command, no runtime, no export, nothing that is kept or sent', () => {
    const page = ['src/store/', 'src/ui/', 'src/commands/', 'src/persistence/', 'src/remote/', 'src/app/']
    const runtime = ['src/factory/runStore.ts', 'src/factory/stage.ts', 'src/factory/playback.ts', 'src/scene/bridge.ts']
    expect(loaded.files.filter((file) => page.some((folder) => file.startsWith(folder)) || runtime.includes(file) || file.endsWith('.tsx'))).toEqual([])
    const ofTheExport = entry === 'src/export/movie.ts' ? [entry, FILM_LIMITS] : [entry]
    expect(loaded.files.filter((file) => file.startsWith('src/export/') && !ofTheExport.includes(file))).toEqual([])
    // Of what is no TypeScript: the declared name, which imports nothing, and the reader of the variables' names, which
    // imports the declared name alone and reads no environment by itself (a sentence of a file's size asks it for a name).
    expect([...loaded.others.keys()].filter((file) => file !== 'src/name.mjs' && file !== 'src/api/variables.mjs')).toEqual([])
  })
})

describe('what is loaded with the limits of a film', () => {
  it('loads no file but itself and no package: its two imports are of types', () => {
    const loaded = loadedWith(FILM_LIMITS)
    expect(loaded.files.filter((file) => file !== FILM_LIMITS)).toEqual([])
    expect([...loaded.packages.keys()]).toEqual([])
    expect([...loaded.others.keys()]).toEqual([])
  })
})
