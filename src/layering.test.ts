import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from './testing/imports'
import { WINDOW_PACKAGES } from './testing/windowPackages'

/**
 * Which folder may import which: the one table (the specification's 12, first paragraph: the engine and every
 * pure half run in Node, so none of them imports what stands on a screen or holds the stores of a browser).
 *
 * A row is a folder, with every source file under it, or one file. It says what that may NOT import (`never`)
 * or what ALONE it may import (`only`). A cell is how a path from the repository's root begins (`src/ui/`,
 * `src/factory/stage.ts`) or how a package's name begins (`react` is `react-dom` too). Only what a file imports
 * itself is read, a line of types and a lazy `import()` among it; what comes along behind an import is held
 * where it matters, by the tests of the two pure faces (`src/factory/lucks/index.test.ts`,
 * `src/factory/simulate/index.test.ts`).
 *
 * THE TABLE SAYS THE RULE THAT IS. An import that a row forbids and that stands today is a crossing, named by
 * the file and what it imports; a line of types ends in `: types`, or in the types themselves where the rule is
 * those and no other (`: type { Constraint }`). A row is green while its crossings are the ones named: a new one
 * fails it, and so does a named one that is gone, so the move that cures a crossing deletes its line here.
 *
 * A row may also say who ALONE may import what is its own (`readBy`): a cell is how the path of the importing
 * file begins. The row's own files read each other; test files are not asked.
 */

type Row = { who: string; rule: string; crossings?: readonly string[]; readBy?: readonly string[] } & ({ never: readonly string[] } | { only: readonly string[] })

/** What stands on a screen or is kept by a browser, and the packages that draw it. */
const WINDOW = ['src/ui/', 'src/scene/', 'src/commands/', 'src/store/', 'src/remote/', 'src/export/', 'src/persistence/', 'src/app/', 'src/sim/', 'src/App.tsx', 'src/main.tsx', ...WINDOW_PACKAGES]

/**
 * The files of `src/factory` that hold the stores of a browser or read them: the runtime's four, and beside
 * them what the stage remembers of the shapes at work and what the clock asks of the breakpoints.
 */
const RUNTIME = ['src/factory/index.ts', 'src/factory/runStore.ts', 'src/factory/playback.ts', 'src/factory/stage.ts', 'src/factory/workShown.ts', 'src/factory/breakStop.ts', 'src/factory/slideLight.ts']

/** What runs in Node alone: nothing under `src` imports it. */
const NODE_SIDE = ['server/', 'cli/', 'mcp/']

/** What only a browser runs. */
const BROWSER = [...WINDOW, ...RUNTIME]

/** What a pure folder of `src` keeps off: it runs in a browser and in Node alike. */
const EITHER_SIDE = [...BROWSER, ...NODE_SIDE]

const PURE = 'is pure: no store, no React, nothing of the interface, the scene or the runtime'
const IN_NODE = 'runs in Node: no store, no React, nothing of the interface, the scene or the runtime'

const ROWS: Row[] = [
  { who: 'src/model', rule: PURE, never: EITHER_SIDE },
  { who: 'src/find', rule: PURE, never: EITHER_SIDE },
  { who: 'src/peek', rule: PURE, never: EITHER_SIDE },
  { who: 'src/docTabs', rule: PURE, never: EITHER_SIDE },
  { who: 'src/pointer', rule: PURE, never: EITHER_SIDE },
  { who: 'src/visited', rule: PURE, never: EITHER_SIDE },
  { who: 'src/workMark', rule: PURE, never: EITHER_SIDE },
  { who: 'src/cornerMark', rule: PURE, never: EITHER_SIDE },
  { who: 'src/hereMarker', rule: PURE, never: EITHER_SIDE },
  { who: 'src/stageRoom', rule: PURE, never: EITHER_SIDE },
  { who: 'src/runDebug', rule: PURE, never: EITHER_SIDE },
  { who: 'src/flags', rule: PURE, never: EITHER_SIDE },
  { who: 'src/startEnd', rule: PURE, never: EITHER_SIDE },
  { who: 'src/threats', rule: PURE, never: EITHER_SIDE },
  { who: 'src/response', rule: PURE, never: EITHER_SIDE },
  { who: 'src/solid', rule: PURE, never: EITHER_SIDE },
  { who: 'src/files', rule: PURE, never: EITHER_SIDE },
  { who: 'src/drop', rule: PURE, never: EITHER_SIDE },
  { who: 'src/fromFile', rule: PURE, never: EITHER_SIDE },
  { who: 'src/openFactory', rule: PURE, never: EITHER_SIDE },
  { who: 'src/drawio', rule: PURE, never: EITHER_SIDE },
  { who: 'src/import', rule: PURE, never: EITHER_SIDE },
  { who: 'src/yaml', rule: PURE, never: EITHER_SIDE },
  { who: 'src/patterns', rule: PURE, never: EITHER_SIDE },
  { who: 'src/lanes', rule: PURE, never: EITHER_SIDE },
  { who: 'src/voice', rule: PURE, never: EITHER_SIDE },
  { who: 'src/packs', rule: PURE, never: EITHER_SIDE },
  { who: 'src/look', rule: PURE, never: EITHER_SIDE },
  { who: 'src/hoverFlow', rule: PURE, never: EITHER_SIDE },
  { who: 'src/freehand', rule: PURE, never: EITHER_SIDE },
  { who: 'src/art/writtenForFormat.ts', rule: PURE, never: EITHER_SIDE },
  {
    who: 'src/definition',
    rule: 'is pure: of the model it reads types alone and nothing else outside itself; the interface, the commands, the list of imports, the API, the server, the command line and MCP alone read it',
    only: ['src/definition/'],
    crossings: ['src/definition/words.ts -> src/model/types.ts: types', 'src/definition/write.ts -> src/model/types.ts: types'],
    readBy: ['src/ui/', 'src/commands/', 'src/import/', 'src/api/', 'server/', 'cli/', 'mcp/'],
  },
  {
    who: 'src/geometry',
    rule: PURE,
    never: EITHER_SIDE,
    crossings: [
      // The room of a name under a shape is the scene's file.
      'src/geometry/routing.ts -> src/scene/nodes/labelLayout.ts',
      'src/geometry/routing.ts -> src/scene/nodes/labelLayout.ts: types',
      'src/geometry/homeLoopLayout.ts -> src/scene/nodes/labelLayout.ts',
      // Where a copy stands beside its original: the line of a zone's title is the scene's, the clear space round a shape is a constant of a file that reads the model alone.
      'src/geometry/copyBeside.ts -> src/scene/nodes/textFit.ts',
      'src/geometry/copyBeside.ts -> src/commands/connected.ts',
      'src/geometry/shapes3d.ts -> three',
    ],
  },
  {
    who: 'src/api',
    rule: PURE,
    never: EITHER_SIDE,
    crossings: [
      // The room and the fit of a name on a shape are the scene's files: the check asks the drawing's own rule.
      'src/api/check.ts -> src/scene/nodes/labelLayout.ts',
      'src/api/check.ts -> src/scene/nodes/textFit.ts',
      // What a picture does to names is reckoned by the names' own rules too.
      'src/api/pictureNames.ts -> src/scene/names/nameRules.ts',
      // A text and the words of a note stand before every plate: the block that they take is that file's to say, and it reads neither three.js nor React.
      'src/api/pictureNames.ts -> src/scene/names/textsAndNotes.ts',
      'src/api/pictureNames.ts -> src/scene/nodes/labelLayout.ts',
      // What is too fast in a movie is reckoned by the film's own path: the doors say it in the answer of the operation that made it (src/scene/movie/loaded.test.ts holds what comes along).
      'src/api/movieFilm.ts -> src/scene/movie/path.ts',
      'src/api/movieFilm.ts -> src/scene/movie/views.ts',
      'src/api/pictureNames.ts -> src/scene/nodes/labelText.ts',
      'src/api/pictureNames.ts -> src/scene/nodes/textFit.ts',
      // And where the words beside the bars of a Sankey lie, which a picture frames with its shapes: that file reads neither three.js nor React.
      'src/api/pictureNames.ts -> src/scene/sankey/labelPlace.ts',
      // How much room a flat picture gives the names of the layers beside their rows is the rule of the stage that draws them.
      'src/api/smallWords.ts -> src/scene/stage/sheets/rowNames.ts',
      'src/api/ops.ts -> src/commands/navigate.ts',
      // Why every line stands under less motion is the sentence of the command of the person: a file of plain words that reads nothing.
      'src/api/switchStands.ts -> src/commands/defs/motionHeldWords.ts',
    ],
  },
  { who: 'src/factory/advice', rule: PURE, never: EITHER_SIDE },
  { who: 'src/factory/bottleneck', rule: PURE, never: EITHER_SIDE },
  { who: 'src/factory/build', rule: PURE, never: EITHER_SIDE },
  { who: 'src/factory/case', rule: PURE, never: EITHER_SIDE },
  {
    who: 'src/factory/engine',
    rule: PURE,
    never: EITHER_SIDE,
    crossings: [
      // The queue of events and the seeded chance are Basic's data flow's files.
      'src/factory/engine/chance.ts -> src/sim/rng.ts',
      'src/factory/engine/simulate.ts -> src/sim/eventQueue.ts',
      'src/factory/engine/simulate.ts -> src/sim/eventQueue.ts: types',
      'src/factory/engine/simulate.ts -> src/sim/rng.ts',
    ],
  },
  {
    who: 'src/factory/lenses',
    rule: 'imports no store, no React, nothing of the interface or the scene; of the runtime, two types only',
    never: EITHER_SIDE,
    crossings: [
      'src/factory/lenses/badge.ts -> src/factory/stage.ts: type { Badge }',
      'src/factory/lenses/badge.ts -> src/store/uiStore.ts: type { FactoryLens }',
      'src/factory/lenses/read.ts -> src/store/uiStore.ts: type { FactoryLens }',
      'src/factory/lenses/types.ts -> src/store/uiStore.ts: type { FactoryLens }',
    ],
  },
  {
    who: 'src/factory/lucks',
    rule: PURE,
    never: EITHER_SIDE,
    crossings: [
      // The page's half of the lucks: the one file that holds a store.
      'src/factory/lucks/live.ts -> src/factory/runStore.ts',
      'src/factory/lucks/live.ts -> src/store/docStore.ts',
      'src/factory/lucks/live.ts -> src/store/uiStore.ts',
      'src/factory/lucks/live.ts -> zustand',
      'src/factory/lucks/live.ts -> zustand: types',
    ],
  },
  { who: 'src/factory/movie', rule: PURE, never: EITHER_SIDE },
  {
    who: 'src/factory/observe',
    rule: PURE,
    never: EITHER_SIDE,
    crossings: ['src/factory/observe/findings.ts -> src/store/uiStore.ts: types', 'src/factory/observe/looks.ts -> src/store/uiStore.ts: types'],
  },
  {
    who: 'src/factory/simulate',
    rule: PURE,
    never: EITHER_SIDE,
    crossings: [
      // The face passes on Simulate's pure half, which lives in the interface's folder.
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/expect.ts',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/expect.ts: types',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/numbers.ts',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/plates.ts',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/plates.ts: types',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/presets.ts',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/presets.ts: types',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/score.ts',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/score.ts: types',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/text.ts',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/verdict.ts',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/whatIf.ts',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/whatIf.ts: types',
      'src/factory/simulate/index.ts -> src/ui/factory/simulate/model/words.ts',
    ],
  },
  {
    who: 'src/factory/story',
    rule: PURE,
    never: EITHER_SIDE,
    crossings: [
      // A caption's wrap is the stage's file, and its letters are measured as a readable name's are.
      'src/factory/story/captionFit.ts -> src/scene/factory/plateLayout.ts',
      'src/factory/story/captionFit.ts -> src/scene/names/nameRules.ts',
      'src/factory/story/dress.ts -> src/factory/runStore.ts: types',
    ],
  },
  { who: 'src/factory/teams', rule: PURE, never: EITHER_SIDE },
  { who: 'src/factory/traces', rule: PURE, never: EITHER_SIDE },
  { who: 'src/factory/waits', rule: PURE, never: EITHER_SIDE },
  { who: 'src/factory/words', rule: PURE, never: EITHER_SIDE },
  {
    who: 'server',
    rule: IN_NODE,
    never: BROWSER,
    // The last: which film a movie has, and why it has none, in the app's own sentence (src/scene/movie/loaded.test.ts holds what comes along).
    crossings: ['server/render.ts -> src/export/download.ts', 'server/render.ts -> src/export/pptx.ts', 'server/render.ts -> src/export/svg.ts', 'server/render.ts -> src/export/movie.ts', 'server/render.ts -> src/export/movie.ts: types'],
  },
  { who: 'cli', rule: IN_NODE, never: BROWSER },
  { who: 'mcp', rule: IN_NODE, never: BROWSER },
  {
    who: 'src/factory/findings',
    rule: 'imports the model, the engine and the words, the type of the bottleneck, and nothing else',
    // Of the model: its types, what an outcome's tone is (`src/model/factory.ts`, which the engine and the words read too),
    // and how a list of names is written.
    only: [
      'src/factory/findings/types.ts',
      'src/factory/findings/thresholds.ts',
      'src/factory/findings/sentences.ts',
      'src/factory/findings/findings.ts',
      'src/factory/engine/index.ts',
      'src/factory/words/index.ts',
      'src/model/types.ts',
      'src/model/factory.ts',
      'src/model/listWords.ts',
    ],
    // Of what work waits for, the type of the bottleneck alone (ai-factory-toc.md, T6.2): no code of that folder,
    // which itself reads this one.
    crossings: ['src/factory/findings/findings.ts -> src/factory/waits/index.ts: type { Constraint }', 'src/factory/findings/types.ts -> src/factory/waits/index.ts: type { Constraint }'],
  },
  {
    who: 'src/factory/bottleneck/proof.ts',
    rule: 'imports neither the playbook nor one of its lists: of its own folder, what the plays read and the types',
    // "Prove it", in the first list, reads `proofAsks`: a list read from here would be read before it is made.
    never: ['src/factory/bottleneck/'],
    crossings: ['src/factory/bottleneck/proof.ts -> src/factory/bottleneck/plays/reads.ts', 'src/factory/bottleneck/proof.ts -> src/factory/bottleneck/types.ts: types'],
  },
  { who: 'src/ui/lineCard', rule: 'the pieces of a connector’s card read nothing of the card “What … is”: that card reads them', never: ['src/ui/whatIs/'] },
  {
    who: 'src/ui/putIn',
    rule: 'a zone drawn round shapes keeps them on the drawing: “Put in…” reads nothing that moves shapes into a diagram inside, and the offers’ maker reads its maker, never the other way round',
    never: ['src/model/wrap', 'src/model/unwrap', 'src/model/moveInto', 'src/ui/moveInto/', 'src/ui/suggest/take'],
  },
  {
    who: 'src/ui/shapeColours',
    rule: 'where a shape’s two colours are chosen nothing is painted: the chip, its chooser and its commands read no painter and no export',
    never: ['src/scene/', 'src/export/', 'src/geometry/'],
  },
  {
    who: 'src/scene/movie',
    rule: 'reckons a movie’s camera without a window: of the scene it reads the story’s planner and the rig’s view maths, and nothing that draws; no store, no React, no runtime, no export',
    only: ['src/scene/movie/', 'src/model/', 'src/factory/movie/', 'src/factory/engine/types.ts', 'src/scene/factory/director.ts', 'src/scene/stage/math.ts', 'src/scene/stage/constants.ts'],
  },
  {
    who: 'src/remote/viewReach.ts',
    rule: 'what an agent does with the view reads no part of the window: it asks the camera and the stores, and what a part of the window lends it stands on the bridge of the scene',
    never: ['src/ui/'],
  },
]

/** The files a row is about: the one it names, or every source file under the folder it names. */
function filesOf(row: Row): string[] {
  return /\.tsx?$/.test(row.who) ? [row.who] : sourcesOf(row.who)
}

/** Whether the row's rule forbids importing this file or package. */
function forbids(row: Row, target: string): boolean {
  const begins = (cell: string) => target.startsWith(cell)
  return 'only' in row ? !row.only.some(begins) : row.never.some(begins)
}

/** The imports of the row's files that its rule forbids, each as the table names a crossing, a line of types with its types. */
function crossingsOf(row: Row): string[] {
  const found = new Set<string>()
  for (const file of filesOf(row)) {
    for (const { from, runs, takes } of importsOf(file)) {
      const target = fileOf(from, file) ?? from
      if (forbids(row, target)) found.add(runs ? `${file} -> ${target}` : `${file} -> ${target}: type ${takes}`)
    }
  }
  return [...found].sort()
}

/** Whether a line of the table names this crossing: to the letter, or as `: types` whatever the types are. */
function names(line: string, crossing: string): boolean {
  return line === crossing || line === crossing.replace(/: type .*$/, ': types')
}

/** A row held against the tree: the crossings that the table does not name, and the named ones that are gone. */
function judge(row: Row): { unnamed: string[]; gone: string[] } {
  const named = row.crossings ?? []
  const found = crossingsOf(row)
  return {
    unnamed: found.filter((crossing) => !named.some((line) => names(line, crossing))),
    gone: named.filter((line) => !found.some((crossing) => names(line, crossing))),
  }
}

/** Every source file of the app and of what runs in Node. */
function everySource(): string[] {
  return ['src', ...NODE_SIDE.map((side) => side.slice(0, -1))].flatMap(sourcesOf)
}

/** Whether a file is the row's own: the one it names, or any file under the folder it names, whatever its kind. */
function isOf(row: Row, file: string): boolean {
  return /\.tsx?$/.test(row.who) ? file === row.who : file.startsWith(`${row.who}/`)
}

/** The source files that import what is the row's own though they are none of its files and begin as no cell of its `readBy`. */
function strangersReading(row: Row): string[] {
  const mayRead = (file: string) => isOf(row, file) || (row.readBy ?? []).some((cell) => file.startsWith(cell))
  return everySource().filter((file) => !mayRead(file) && importsOf(file).some(({ from }) => isOf(row, fileOf(from, file) ?? '')))
}

describe('which folder may import which', () => {
  for (const row of ROWS) {
    it(`${row.who} ${row.rule}`, () => {
      expect(judge(row)).toEqual({ unnamed: [], gone: [] })
    })

    it(`${row.who} is read: it has source files, and they import something`, () => {
      expect(filesOf(row).flatMap(importsOf).length).toBeGreaterThan(0)
    })

    if (row.readBy) {
      it(`${row.who} is imported by its own files and by those under ${row.readBy.join(', ')}, and by no other source file`, () => {
        expect(strangersReading(row)).toEqual([])
      })
    }
  }

  it('every folder of src/factory is a row, so that a new one says which rule it keeps', () => {
    const folders = new Set(sourcesOf('src/factory').flatMap((file) => /^src\/factory\/[^/]+(?=\/)/.exec(file) ?? []))
    expect([...folders].filter((folder) => !ROWS.some((row) => row.who === folder))).toEqual([])
  })
})

describe('how a row is judged, tried on the entry of src/testing/sample', () => {
  const sample = 'src/testing/sample/'
  const entry = `${sample}entry.ts`
  const code = `${entry} -> ${sample}next.ts`
  const types = `${entry} -> ${sample}typesOnly.ts`

  it('`never`: an import that begins as a cell is a crossing, a line of types with its types', () => {
    expect(judge({ who: entry, rule: '', never: [sample] })).toEqual({ unnamed: [code, `${types}: type { Kind }`], gone: [] })
  })

  it('`only`: an import that begins as no cell is a crossing', () => {
    expect(judge({ who: entry, rule: '', only: [`${sample}next.ts`] })).toEqual({ unnamed: [`${types}: type { Kind }`], gone: [] })
  })

  it.each([`${types}: types`, `${types}: type { Kind }`])('a crossing that the table names is no failure: %s', (line) => {
    expect(judge({ who: entry, rule: '', never: [sample], crossings: [code, line] })).toEqual({ unnamed: [], gone: [] })
  })

  it('a line of types that the table names by other types is not named', () => {
    expect(judge({ who: entry, rule: '', never: [sample], crossings: [code, `${types}: type { Other }`] })).toEqual({ unnamed: [`${types}: type { Kind }`], gone: [`${types}: type { Other }`] })
  })

  it('`readBy`: a file that imports the row’s and begins as no cell is found; one that begins as a cell is not', () => {
    expect(strangersReading({ who: `${sample}next.ts`, rule: '', never: [], readBy: [] })).toEqual([entry])
    expect(strangersReading({ who: `${sample}next.ts`, rule: '', never: [], readBy: [sample] })).toEqual([])
  })

  it('a crossing that the table names and that is not there is gone', () => {
    expect(judge({ who: entry, rule: '', never: [sample], crossings: [code, `${types}: types`, `${entry} -> ${sample}gone.ts`] })).toEqual({ unnamed: [], gone: [`${entry} -> ${sample}gone.ts`] })
  })
})
