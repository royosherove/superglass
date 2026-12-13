import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Command } from '../cli/command'
import { NAME, nameForms, NPM_PACKAGE, TECH, techForms, type NameWords } from './name.mjs'

import { commandWords, placesOf } from '../scripts/name-guard.mjs'

/** The tab's title, as the page sets it for a drawing: read in a page of this case's own, so that the other rows stay in Node. */
async function tabTitle(): Promise<string[]> {
  const { window } = new JSDOM('<!doctype html><title></title>')
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true })
  try {
    const [{ act, createElement }, { createRoot }, { DocumentTitle }] = await Promise.all([import('react'), import('react-dom/client'), import('./ui/chrome/DocumentTitle')])
    const root = createRoot(window.document.createElement('div'))
    await act(async () => root.render(createElement(DocumentTitle)))
    const title = window.document.title
    await act(async () => root.unmount())
    return [title]
  } finally {
    for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) Reflect.deleteProperty(globalThis, key)
  }
}

/** The help of a module's commands, as `--help` prints each: asked of the command line once the made-up name stands. */
const helps = (commands: () => Promise<Command | readonly Command[]>) => async (): Promise<string[]> => {
  const { commandHelp } = await import('../cli/run')
  return [await commands()].flat().map(commandHelp)
}

/** What `start` and `doctor` say: every sentence of theirs, with made-up values where a sentence takes some, and the two lines to copy that they hand on. */
async function startAndDoctor(): Promise<string[]> {
  const { doctorWords, startAgain, startWords, stopLine } = await import('../cli/host/words')
  const sentences = [...Object.values(doctorWords), ...Object.values(startWords)].map((sentence) =>
    typeof sentence === 'string' ? sentence : (sentence as (...values: unknown[]) => string)(2, 'b', 'c', 'd'),
  )
  return [...sentences, startAgain('/work/diagrams'), stopLine('http://127.0.0.1:4318', {})]
}

/**
 * Each module that takes the name from the declaration, with the texts of it that a person reads. The cases
 * below put a made-up name in the declaration's place and ask each row for its texts: the made-up name stands in
 * them, and no letter of today's name outside a spelling that outlives the name.
 *
 * To add a module: one row. Its `texts` imports the module inside the function, so that the module is loaded
 * after the made-up name stands (once for a name: its rows share what was loaded), and returns what the module
 * says to a person: a help text, the sentences of a words file, what a function answers.
 */
const READERS: { module: string; texts: () => Promise<string[]> }[] = [
  // The command line: its whole top help, then the help of each command, a row for each module that holds some.
  { module: 'cli/run.ts', texts: async () => [(await import('../cli/run')).topHelp()] },
  { module: 'cli/commands/agentBench.ts', texts: helps(async () => (await import('../cli/commands/agentBench')).agentCommand) },
  { module: 'cli/commands/catalogue.ts', texts: helps(async () => (await import('../cli/commands/catalogue')).catalogueCommand) },
  { module: 'cli/commands/connectAgent.ts', texts: helps(async () => (await import('../cli/commands/connectAgent')).connectAgentCommand) },
  { module: 'cli/commands/describe.ts', texts: helps(async () => (await import('../cli/commands/describe')).describeCommand) },
  { module: 'cli/commands/diagrams.ts', texts: helps(async () => (await import('../cli/commands/diagrams')).diagramCommands) },
  { module: 'cli/commands/drawFrom.ts', texts: helps(async () => (await import('../cli/commands/drawFrom')).drawFromCommand) },
  // cli/commands/drawing.ts is no row: its help shows the mark that begins a shape's file, a spelling that outlives the name and stands there
  // as the small word alone, which this reading takes for the command.
  { module: 'cli/commands/extend.ts', texts: helps(async () => (await import('../cli/commands/extend')).extendCommands) },
  { module: 'cli/commands/factory.ts', texts: helps(async () => (await import('../cli/commands/factory')).factoryCommands) },
  { module: 'cli/commands/files.ts', texts: helps(async () => (await import('../cli/commands/files')).fileCommands) },
  { module: 'cli/commands/host.ts', texts: helps(async () => (await import('../cli/commands/host')).hostCommands) },
  { module: 'cli/commands/live.ts', texts: helps(async () => (await import('../cli/commands/live')).liveCommand) },
  { module: 'cli/commands/output.ts', texts: helps(async () => (await import('../cli/commands/output')).outputCommands) },
  { module: 'cli/commands/patterns.ts', texts: helps(async () => (await import('../cli/commands/patterns')).patternCommand) },
  { module: 'cli/commands/running.ts', texts: helps(async () => (await import('../cli/commands/running')).runningCommands) },
  { module: 'cli/commands/scaffold.ts', texts: helps(async () => (await import('../cli/commands/scaffold')).scaffoldCommand) },
  { module: 'cli/commands/view.ts', texts: helps(async () => (await import('../cli/commands/view')).viewCommand) },
  { module: 'cli/host/words.ts', texts: startAndDoctor },
  { module: 'src/ui/chrome/DocumentTitle.tsx', texts: tabTitle },
]

const WORDS = commandWords()

/** Where today's name stands in some texts outside a spelling that outlives it: each place with what stands around it. */
const todayIn = (texts: string[]) =>
  texts.flatMap((text) =>
    placesOf('what a person reads', text, WORDS)
      .filter((place) => place.shape !== 'a kept shape')
      .map((place) => text.slice(Math.max(0, place.index - 20), place.index + place.word.length + 20)),
  )

describe('a made-up name in the declaration’s place', () => {
  it('is told from today’s name by the guard’s own reading: a kept spelling stands, the name and the command do not', () => {
    expect(todayIn([`Set SUPERGLASS_PORT, then start ${NAME.display} with ${NAME.npx} serve.`])).toEqual([expect.stringContaining(NAME.display), expect.stringContaining(`${NAME.npx} serve`)])
  })

  describe.each<[what: string, words: NameWords]>([
    ['a short name', { display: 'Orb', article: 'an', command: 'orb' }],
    ['a long name with a space', { display: 'Blue Print Works', article: 'a', command: 'blue-print-works' }],
    ['a name in small letters that is its own command', { display: 'zorb', article: 'a', command: 'zorb' }],
    ['a name written all in capitals', { display: 'MADEUP', article: 'a', command: 'madeup' }],
  ])('%s', (_what, words) => {
    const madeUp = nameForms(words)

    // The first loading reads every module of the command line, and how long that takes is the machine's:
    // it stands here, once for a name and before its rows, under a bound of its own.
    beforeAll(async () => {
      vi.resetModules()
      vi.doMock('./name.mjs', () => ({ NAME: madeUp, EARLIER: [], nameForms, NPM_PACKAGE, TECH, techForms }))
      // A change of the name turns the name of package.json too, by which a checkout is known as the repository: here the file keeps today's name, so the kind is handed in.
      vi.doMock('../cli/host/installed', async (original) => ({ ...(await original<typeof import('../cli/host/installed')>()), installedAs: () => 'source' }))
      await import('../cli/run')
    }, 120_000)

    afterAll(() => {
      vi.doUnmock('./name.mjs')
      vi.doUnmock('../cli/host/installed')
      vi.resetModules()
    })

    it.each(READERS)('is what $module says, with no letter of today’s name', async ({ texts }) => {
      const said = await texts()
      expect(said.filter((text) => text.includes(madeUp.display) || text.includes(madeUp.command))).not.toEqual([])
      expect(todayIn(said)).toEqual([])
    })
  })
})

/** The lines of some texts that hold one of some endings. */
const linesWith = (endings: readonly string[], texts: readonly string[]) =>
  texts.flatMap((text) => text.split('\n')).filter((line) => endings.some((ending) => line.includes(ending)))

/**
 * What the command line says with made-up technical words in the declaration's place: its top help, what it
 * answers an empty diagram argument, and the help of each command. The made-up words lie over the declaration's
 * own, so every spelling that is read today is still read, and `notYet` names the forms that wait.
 */
async function commandLineWith(notYet: readonly string[]) {
  vi.resetModules()
  const tech = techForms({ word: 'kit', earlier: ['quib', TECH.word, ...TECH.earlier], notYet })
  vi.doMock('./name.mjs', () => ({ NAME, EARLIER: [], nameForms, NPM_PACKAGE, TECH: tech, techForms }))
  const { COMMANDS, commandHelp, topHelp } = await import('../cli/run')
  const { parseDiagramRef } = await import('../cli/where')
  let refusal = ''
  try {
    parseDiagramRef('', '/work', '/home/ada')
  } catch (error) {
    refusal = error instanceof Error ? error.message : String(error)
  }
  const top = topHelp()
  const helps = new Map(COMMANDS.map((command) => [command.name, commandHelp(command)]))
  const help = (command: string): string => helps.get(command) ?? ''
  return { ending: tech.drawing.written, head: tech.variable.written, skill: tech.skill.written, note: tech.startNote.written, extensionEnd: tech.extension.written, top, refusal, show: help('show'), start: help('start'), stop: help('stop'), extension: help('extension'), texts: [top, refusal, ...helps.values()] }
}

/** What the command line said under each declaration that was asked, by its forms that wait. */
const saidUnder = new Map<string, ReturnType<typeof commandLineWith>>()

/** `commandLineWith`, loaded once for a declaration: one that is asked again answers from its first loading. */
function commandLineSays(notYet: readonly string[]): ReturnType<typeof commandLineWith> {
  const forms = notYet.join(' ')
  const said = saidUnder.get(forms) ?? commandLineWith(notYet)
  saidUnder.set(forms, said)
  return said
}

describe('made-up technical words in the declaration’s place', () => {
  afterEach(() => {
    vi.doUnmock('./name.mjs')
    vi.resetModules()
  })

  it('the helps of the command line and its refusal of an empty diagram say a drawing’s ending as the declaration writes it: the earlier one while the form waits, the new one once it has turned, and no other letter turns with it; the server’s own help types none', async () => {
    const waiting = await commandLineSays(['drawing'])
    const turned = await commandLineSays([])
    // A text that types an ending by its letters says that ending under any declaration.
    expect(linesWith(TECH.drawing.read, [...waiting.texts, ...turned.texts])).toEqual([])
    expect(waiting.top).toContain(waiting.ending)
    expect(waiting.refusal).toContain(waiting.ending)
    expect(waiting.show).toContain(waiting.ending)
    expect(linesWith([turned.ending], waiting.texts)).toEqual([])
    expect(turned.texts).toEqual(waiting.texts.map((text) => text.replaceAll(waiting.ending, turned.ending)))
    // The server's own program starts a server where it is loaded, so its help is held by the text of its file.
    expect(linesWith(TECH.drawing.read, [readFileSync(new URL('../server/main.ts', import.meta.url), 'utf8')])).toEqual([])
  })

  it('the helps of show and of serve and the server’s own help say what a diagram’s file is in a sentence that names no ending', async () => {
    const { texts } = await commandLineSays([])
    const said = texts.join('\n')
    expect(said).toContain('\nPrints the whole document as JSON, as it is kept in its file: the main diagram at the top level\n')
    expect(said).toContain(' Diagrams are JSON files in the\nworkspace folder. ')
    // The server's own program starts a server where it is loaded, so its help is held by the text of its file.
    const server = readFileSync(new URL('../server/main.ts', import.meta.url), 'utf8').split('\n')
    expect(server.filter((line) => line.startsWith('  -d, --dir <folder>    workspace folder of diagram files (default ./diagrams, or '))).toHaveLength(1)
  })

  it('the helps of the command line say a variable’s name as the declaration writes it: with the earlier word while the form waits, with today’s once it has turned, and no other letter turns with it; the helps of the server’s own program and of the MCP process’s type none', async () => {
    const waiting = await commandLineSays(['variable'])
    const turned = await commandLineSays([])
    // A text that types a name by its letters says that name under any declaration.
    expect(linesWith(TECH.variable.read, [...waiting.texts, ...turned.texts])).toEqual([])
    expect(waiting.top).toContain(`${waiting.head}SERVER`)
    expect(linesWith([turned.head], waiting.texts)).toEqual([])
    expect(turned.texts).toEqual(waiting.texts.map((text) => text.replaceAll(waiting.head, turned.head)))
    // Each of the two programs starts where it is loaded, so its help is held by the text of its file.
    const programs = ['../server/main.ts', '../mcp/main.ts'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))
    expect(linesWith(TECH.variable.read, programs)).toEqual([])
  })

  it('the help of skill says the skill’s folder as the declaration writes the skill’s name: with the earlier word while the form waits, with today’s once it has turned, and no other letter turns with it', async () => {
    const waiting = await commandLineSays(['skill'])
    const turned = await commandLineSays([])
    /** The skill's folder as the help says it under each agent's own folder, and under a folder that a person names. */
    const folders = (names: readonly string[]) => names.flatMap((name) => [`/skills/${name}`, `<folder>/${name}`])
    // A text that types the folder by its letters says that folder under any declaration.
    expect(linesWith(folders(TECH.skill.read), [...waiting.texts, ...turned.texts])).toEqual([])
    expect(linesWith(folders([waiting.skill]), waiting.texts)).toHaveLength(5)
    expect(linesWith(folders([turned.skill]), waiting.texts)).toEqual([])
    expect(turned.texts).toEqual(waiting.texts.map((text) => text.replaceAll(waiting.skill, turned.skill)))
  })

  it('the helps of the command line name the note of start as the declaration writes it: with the earlier word while the form waits, with today’s once it has turned, and no other letter turns with it', async () => {
    const waiting = await commandLineSays(['startNote'])
    const turned = await commandLineSays([])
    // A text that types the note's name by its letters says that name under any declaration.
    expect(linesWith(TECH.startNote.read, [...waiting.texts, ...turned.texts])).toEqual([])
    expect(waiting.start).toContain(`(the file ${waiting.note},`)
    expect(waiting.stop).toContain(`${waiting.note}, is read in`)
    expect(linesWith([turned.note], waiting.texts)).toEqual([])
    expect(turned.texts).toEqual(waiting.texts.map((text) => text.replaceAll(waiting.note, turned.note)))
  })

  it('the help of extension says an extension’s ending as the declaration writes it: the earlier one while the form waits, the new one once it has turned, and no other letter turns with it', async () => {
    const waiting = await commandLineSays(['extension'])
    const turned = await commandLineSays([])
    // A text that types an ending by its letters says that ending under any declaration.
    expect(linesWith(TECH.extension.read, [...waiting.texts, ...turned.texts])).toEqual([])
    expect(linesWith([waiting.extensionEnd], [waiting.extension])).toHaveLength(2)
    expect(linesWith([turned.extensionEnd], waiting.texts)).toEqual([])
    expect(turned.texts).toEqual(waiting.texts.map((text) => text.replaceAll(waiting.extensionEnd, turned.extensionEnd)))
  })
})
