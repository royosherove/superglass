import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import { FIRST_RUN_SAMPLE } from '../../samples'
import { fileOf, importsIn, importsOf } from '../../testing/imports'
import { refusedIn } from './stageText.ts'
import { latePart, SWAPPED_OUT } from './viewerCuts.ts'

/**
 * The source files that the build of the viewer takes for an entry: what the entry imports and what those
 * import, with the stand-in where the build lays one for a file and without the late parts that it cuts.
 */
function roadOf(entry: string): string[] {
  const taken = new Set<string>([entry])
  const ahead = [entry]
  for (let file = ahead.pop(); file !== undefined; file = ahead.pop()) {
    for (const { from, runs, takes } of importsOf(file)) {
      if (!runs || (takes === '' && latePart(file, from) === 'cut')) continue
      const asked = fileOf(from, file)
      if (asked === null) continue
      const next = Object.hasOwn(SWAPPED_OUT, asked) ? SWAPPED_OUT[asked] : asked
      if (!/\.tsx?$/.test(next) || taken.has(next)) continue
      taken.add(next)
      ahead.push(next)
    }
  }
  return [...taken].sort()
}

/** Whether a text holds a statement that only loads a file (`import './sheet.css'`): it takes nothing, as a late asking does, and is none. */
const onlyLoads = (text: string, from: string): boolean => text.split('\n').some((line) => /^\s*import\s+['"]/.test(line) && line.includes(`'${from}'`))

/**
 * What a source file of the repository asks for late, each part as the file writes it: `import('./part')`. The
 * type of a part (`typeof import('./part')`) asks for nothing when the code runs.
 */
function askedLateBy(file: string): string[] {
  const text = readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8').replace(/\btypeof\s+import\(/g, 'typeof (')
  return importsIn(text)
    .filter(({ from, runs, takes }) => runs && takes === '' && !onlyLoads(text, from))
    .map(({ from }) => from)
}

/** The files that work out a run and read its record: a still drawing has no run. */
const OF_A_RUN = ['src/factory/engine/simulate.ts', 'src/factory/engine/reader.ts', 'src/factory/waits/chain.ts']

/** The files that a still drawing never calls: the talk with a server and with an agent, the reading of a run, and what a hand writes in the flat view. Each has a stand-in whose functions say so. */
const NEVER_CALLED = ['src/remote/sync.ts', 'src/remote/viewReach.ts', 'src/ui/agent/asking.ts', 'src/model/apartEdit.ts', ...OF_A_RUN]

/** The files among them that nothing on the road asks for: their stand-ins wait for the day when something does. */
const ASKED_BY_NOBODY = ['src/ui/agent/asking.ts']

/** A value that the app works out anew in every window: its stand-in gives one of the same form. */
const OF_ONE_FORM: Readonly<Record<string, RegExp | undefined>> = { clientId: /^browser-[a-z0-9]*$/ }

/** The names that a line of imports takes out of a file: `{ a, b as c }` gives a and b; a type is no name of the built file. */
const namesIn = (takes: string): string[] =>
  (takes.match(/\{([^}]*)\}/)?.[1] ?? '')
    .split(',')
    .map((name) => name.trim().split(/\s+as\s+/)[0])
    .filter((name) => name !== '' && !name.startsWith('type '))

describe('the road of the viewer through the sources', () => {
  const road = roadOf('src/embed/viewer/viewerFrame.tsx')

  it('reaches the stage and the two files that ask for the examples of the app', () => {
    expect(road).toEqual(expect.arrayContaining(['src/scene/nodes/NodeBadge.tsx', 'src/persistence/builtInExample.ts', 'src/persistence/startup.ts']))
  })

  it('takes the stand-in of the examples and no file of theirs', () => {
    expect(road).toContain(SWAPPED_OUT['src/samples/index.ts'])
    expect(road.filter((file) => file.startsWith('src/samples/'))).toEqual([])
  })

  it('takes the small model of a diagram inside a shape with the 3D export that makes it, and no file of the writer of a model file', () => {
    expect(road).toEqual(expect.arrayContaining(['src/scene/miniature/Miniature.tsx', 'src/scene/miniature/make.ts', 'src/export/glb.ts']))
    expect(road.filter((file) => file.includes('GLTFExporter'))).toEqual([])
  })

  it('takes with the 3D export no font of the flat files, no painter of their pictures and no data of a font', () => {
    const ofFonts = ['src/export/glbMonoFonts.ts', 'src/export/flat/raster.ts', 'src/export/flat/fonts.ts', 'src/export/flat/fontData.ts']
    expect(road.filter((file) => ofFonts.includes(file))).toEqual([])
  })

  it('asks late, in each of its files, only for a part that the tables of the build name', () => {
    const notNamed = road.flatMap((file) => askedLateBy(file).filter((part) => latePart(file, part) === undefined).map((part) => `${file} -> ${part}`))
    expect(notNamed).toEqual([])
  })

  it('leaves out a late part that the build cuts and every file that a stand-in stands for', () => {
    expect(road.filter((file) => file.startsWith('src/tutorials/lessons/') || Object.hasOwn(SWAPPED_OUT, file))).toEqual([])
  })

  it('is given, for each name that it takes of a part that a still drawing never calls, a function or the value of the app itself, a table as the app writes it', async () => {
    const untrue: string[] = []
    for (const file of road) {
      for (const { from, runs, takes } of importsOf(file)) {
        const asked = runs ? fileOf(from, file) : null
        if (asked === null || !NEVER_CALLED.includes(asked)) continue
        const [app, still]: Record<string, unknown>[] = await Promise.all([import(`../../../${asked}`), import(`./${basename(SWAPPED_OUT[asked])}`)])
        for (const name of namesIn(takes)) {
          const form = OF_ONE_FORM[name]
          const held = form ? form.test(String(app[name])) && form.test(String(still[name])) : typeof still[name] === 'function' ? typeof app[name] === 'function' : isDeepStrictEqual(still[name], app[name])
          if (!held) untrue.push(`${name} of ${asked}, taken by ${file}`)
        }
      }
    }
    expect(untrue).toEqual([])
  })

  it('takes the stand-ins of the talk with a server and of the reach into the view, asks for no question to an agent, and takes neither the connection, the chat nor the commands of the view that only that talk asks for', () => {
    expect(road).toEqual(expect.arrayContaining(NEVER_CALLED.filter((file) => !ASKED_BY_NOBODY.includes(file)).map((file) => SWAPPED_OUT[file])))
    expect(road.filter((file) => ASKED_BY_NOBODY.some((asked) => [asked, SWAPPED_OUT[asked]].includes(file)))).toEqual([])
    const left = ['src/remote/live.ts', 'src/remote/uiActions.ts', 'src/remote/agent.ts', 'src/ui/agent/agent.ts', 'src/ui/agent/store.ts', 'src/commands/defs/view.ts']
    expect(road.filter((file) => left.includes(file))).toEqual([])
  })

  it('takes the stand-in of the reader of a brand', () => {
    expect(road).toContain(SWAPPED_OUT['src/look/brandRead.ts'])
  })

  it('takes the id of the command that finds a command, and neither the commands of help nor the tutorials that they list', () => {
    expect(road).toEqual(expect.arrayContaining(['src/ui/lanes/onOpen.ts', 'src/commands/defs/findACommandId.ts']))
    expect(importsOf('src/commands/defs/findACommandId.ts')).toEqual([])
    const left = ['src/commands/defs/help.ts', 'src/ui/tutorials/commands.ts', 'src/tutorials/doors.ts', 'src/ui/extendGuide/guideCommand.ts']
    expect(road.filter((file) => left.includes(file))).toEqual([])
  })

  it('takes the stand-in of the controller of the stage, and none of the gestures and of the drags of handles that only the controller begins', () => {
    expect(road).toContain(SWAPPED_OUT['src/scene/interaction/controller.ts'])
    const left = [
      'src/scene/interaction/gestures/move.ts',
      'src/scene/interaction/gestures/marquee.ts',
      'src/scene/interaction/gestures/connect.ts',
      'src/scene/interaction/gestures/place.ts',
      'src/scene/handles/edgeDrags.ts',
      'src/scene/handles/labelDrag.ts',
      'src/scene/handles/loopPoints.ts',
      'src/commands/place.ts',
    ]
    expect(road.filter((file) => left.includes(file))).toEqual([])
  })

  it('takes the stand-ins of the engine of the runs, of the reader of a run and of its waits, and none of the three files', () => {
    expect(road).toEqual(expect.arrayContaining(OF_A_RUN.map((file) => SWAPPED_OUT[file])))
    expect(road.filter((file) => OF_A_RUN.includes(file))).toEqual([])
  })

  it('takes the stand-ins of the buttons at the end of the name of a layer, and neither the buttons of the interface nor the menus that only they bring', () => {
    const buttons = ['src/scene/stage/sheets/TabEye.tsx', 'src/scene/stage/sheets/TabPin.tsx', 'src/scene/stage/sheets/TabTick.tsx']
    expect(road).toEqual(expect.arrayContaining(['src/scene/stage/sheets/NameTab.tsx', ...buttons.map((file) => SWAPPED_OUT[file])]))
    const left = [...buttons, 'src/ui/kit/index.ts', 'src/ui/kit/Menu.tsx', 'src/ui/layers/tagMenu.ts', 'src/ui/layers/layerMenu.ts', 'src/ui/layers/CutPin.tsx', 'src/scene/overlay/menuRows.ts']
    expect(road.filter((file) => left.includes(file))).toEqual([])
  })

  it('takes no source file of the folder of the monospace font: the table of the outlines of its signs is no part of a viewer', () => {
    expect(road.filter((file) => file.startsWith('src/assets/fonts/dejavu-sans-mono/'))).toEqual([])
  })

  it('takes the file that lays the letters of a text out as paths with a stand-in of the table that it reads: a still drawing is sent no picture', async () => {
    const table = 'src/assets/fonts/dejavu-sans-mono/monoOutlines.ts'
    expect(importsOf('src/art/lettersPath.ts').map(({ from }) => fileOf(from, 'src/art/lettersPath.ts'))).toContain(table)
    expect(road).toContain('src/art/lettersPath.ts')
    expect(road).toContain(SWAPPED_OUT[table])
    expect(road).not.toContain(table)
    // Whatever is read of the stand-in says what a still drawing cannot do, to its reader and to the console.
    const told = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { MONO_OUTLINES } = await import('./noMonoOutlines.ts')
    const sentence = 'The viewer shows a still drawing: it cannot lay the words of a picture out as paths.'
    for (const key of ['unitsPerEm', 'regular', 'bold'] as const) expect(() => MONO_OUTLINES[key], key).toThrow(sentence)
    expect(told.mock.calls).toEqual([[sentence], [sentence], [sentence]])
    told.mockRestore()
  })
})

describe('a text of the stage that names an example', () => {
  it('is refused by the build: the id of the example that a first visit opens', () => {
    expect(refusedIn(`open(${JSON.stringify(FIRST_RUN_SAMPLE)})`)).toEqual(['an example of the app'])
  })
})
