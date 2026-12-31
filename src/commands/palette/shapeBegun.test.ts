// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { shapesPastFirstSets } from '../../model/arrivals'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { typedKinds } from '../../ui/lean/shapeRows'
import { registerEveryCommand } from '../defs/everyCommand'
import { fold } from '../fuzzy'
import { oldTitlesOf } from '../oldTitles'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { known, whatRowIs } from './order'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * THE LIST AS “/” OPENS IT, the key the app teaches for adding a shape by its name, on the real registry: a beginning of a shape's name, of three letters or
 * more, and the name whole, lead with a shape, but where the typing says a command to the end of a word (`aShapeBegunLeads` of ./order.ts). Walked for the
 * shapes the list can add, in the classic UI and in the simple one, in AI factory's Build and in Basic: the example “Ticket to merged pull request” on the
 * stage, nothing selected.
 *
 * HOW MUCH A RUN WALKS. A list on the whole registry takes about a twentieth of a second, and the names have some 9,600 different beginnings: all of them, in
 * the four lists, are most of an hour of one core. So a run walks every beginning that says some command to the end of a word (the rule's own edge: the only
 * typings it leaves to a command) and one in `ONE_IN` of the others: half a minute in all. SHAPE_BEGINNINGS_ONE_IN=1 walks every one.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface and how the list was last opened outlive a test: every other file of the folder reads the classic UI's list, opened for anything.
afterEach(() => {
  chooseShell('full')
  listOpened({ toAddAShape: false })
})

const ONE_IN = Number(process.env.SHAPE_BEGINNINGS_ONE_IN ?? 200)
/** Some 38,000 lists where every beginning is walked: the time of a test is not the measure here. */
const AS_LONG_AS_IT_TAKES = 3_600_000

/** The four lists: the classic UI and the simple one, each in AI factory's Build and in Basic. */
const LISTS: ReadonlyArray<[Shell, ListState]> = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

/** A name is begun from its third letter on. */
const FEWEST_LETTERS = 3
const A_LETTER = /[\p{L}\p{N}]/u

const isShape = (command: Command): boolean => whatRowIs(command.id).kind !== 'command'
const DATABASE = 'insert.concept.database'
const SENSOR = 'insert.concept.aws-res-iot-sensor'

/** The commands the list offers in one of the four lists. */
function commandsIn(shell: Shell, state: ListState): Command[] {
  chooseShell(shell)
  enter(state)
  return offered()
}

/** The ids of the list's rows for a typing, as “/” opens the list or as any other door does. */
const rowsFor = (commands: readonly Command[], typed: string, toAddAShape: boolean): string[] => listed(commands, typed, [], toAddAShape).map((row) => row.command.id)

/** Every beginning of a shape's name of three letters or more, and the name whole, as a person types them: in small letters, with no blank at the end. */
function beginningsOf(shape: Command): string[] {
  const name = fold(shape.title)
  const from = Math.min(FEWEST_LETTERS, name.length)
  return Array.from({ length: name.length - from + 1 }, (_, more) => name.slice(0, from + more).trimEnd()).filter((typed) => typed.length >= from)
}

/** A title's first word, its first two words and so on to the title whole: every beginning of it that ends with a word. */
const firstWordsOf = (title: string): string[] => [...title].flatMap((letter, at) => (A_LETTER.test(letter) && !A_LETTER.test(title.charAt(at + 1)) ? [title.slice(0, at + 1)] : []))

/**
 * Every typing that says a command to the end of a word, as the rule reads it: the first word or words of its title, and every name it goes by whole as the
 * list gathers them (`known` of ./order.ts): the titles it had, its other names, what it is asked by.
 */
function saidToAWordsEnd(command: Command): string[] {
  const { by } = known(command)
  return [...firstWordsOf(command.title), ...oldTitlesOf(command.id), ...by.names, ...by.asked, ...by.debuggers]
}

/**
 * The beginnings a run walks, each once: those that say a command to the end of a word, and one in `ONE_IN` of the others that begin the name of a shape
 * which takes the row while it is only begun. A shape past the first set of its pack takes it from no command until it is named.
 */
function walked(commands: readonly Command[]): string[] {
  const shapes = commands.filter((command) => !command.hidden && isShape(command))
  const past = shapesPastFirstSets()
  const takesTheRowBegun = new Set(shapes.filter((command) => !past.has(command.id.replace('insert.concept.', ''))).flatMap(beginningsOf))
  const saysACommand = new Set(commands.filter((command) => !isShape(command)).flatMap(saidToAWordsEnd).map(fold))
  return [...new Set(shapes.flatMap(beginningsOf))].filter((typed, at) => (at % ONE_IN === 0 && takesTheRowBegun.has(typed)) || saysACommand.has(typed))
}

/** The beginnings walked that do not lead with a shape after “/”, each with the row that leads. */
function notLedByAShape(shell: Shell, state: ListState): string[] {
  const commands = commandsIn(shell, state)
  return walked(commands)
    .flatMap((typed) => {
      const first = listed(commands, typed, [], true).at(0)?.command
      return first && isShape(first) ? [] : [`${typed}: ${first?.id ?? 'nothing found'}`]
    })
    .sort()
}

/**
 * THE TYPINGS THAT STAY A COMMAND AFTER “/”, one by one: each says a command to the end of a word and is only the beginning of a shape's name. The person sees
 * the command lit in the first row before Return; one letter more and the shape leads.
 */
// ITS OWN NAME WHOLE, a name of its definition. “agent” is the chat's where the list does not read what is meant; where it does, the word is the shape “AI agent”.
const AGENT = 'agent: agent.chat' // Agent runtime, Agent loop, Agent console, Agent step
const FACTORY = 'factory: factory.interface.factory' // Factory engineer, Factory stage
const LEARN = 'learn: help.tutorials' // Learn station
const TRACE = 'trace: edit.mark' // Traces and evals. Greyed with nothing selected: a greyed row stays where its name puts it.
// A WORD THAT THE TABLES OF ./alsoSaid.ts GIVE IT.
const CARD = 'card: whatIs.open' // Card terminal
const CARD_STAYS = 'card: settings.cardStay' // Card terminal. The simple UI leads with the command that lets the card stay.
const CHANGE = 'change: shape.turnInto' // Change stream
const CHAT = 'chat: agent.chat' // Chat message, ChatGPT Desktop
const LINE = 'line: tool.connect' // Linear
const LIVE = 'live: agent.liveEvents' // Live fault handling
const NEW = 'new: file.new' // New ticket
const PACK = 'pack: insert.myShapes' // Package
const SEARCH = 'search: select.byName' // Searchable documents
const SHARE = 'share: file.export' // Shared filesystem
// THE WHOLE FIRST WORD OF ITS TITLE.
const BACK = 'back: visited.back' // Backward compatibility check
const CHECK = 'check: arrange.checkPicture' // Check point
const HAND = 'hand: tool.hand' // Handoff, Handoff from an agent
const HELP = 'help: help.tutorials' // Help desk
const HOLD = 'hold: run.follow' // Holdout scenarios
const LINE_COLOUR = 'line: style.line.ink' // Linear. The classic Basic list leads with the colour of a line where the others lead with the tool that draws one.
const LET = 'let: layer.letDown' // Letter
const MARK = 'mark: edit.mark' // Market stall
const OPEN = 'open: file.open' // OpenCode, OpenRouter, OpenAI in AWS Bedrock, Open 3D Engine
const RUN = 'run: run.toggle' // Run log
const SPREAD = 'spread: layer.spreadMore' // Spreadsheet
const STOP = 'stop: agent.stop' // Stop and ask
const STOP_AND = 'stop and: flow.stop' // Stop and ask. Its first two words: the lists of Basic offer the command.
const TOP = 'top: view.top' // Topic
const WHAT = 'what: whatIs.open' // WhatsApp

/** Which of them each list holds, in the order of the letters. */
const STAYS_A_COMMAND: Record<string, readonly string[]> = {
  'full B0': [BACK, CARD, CHANGE, CHAT, CHECK, FACTORY, HAND, HELP, HOLD, LEARN, LET, LINE, LIVE, MARK, NEW, OPEN, PACK, RUN, SEARCH, SHARE, SPREAD, STOP, TOP, TRACE, WHAT],
  'full BASIC': [AGENT, BACK, CARD, CHANGE, CHECK, FACTORY, HAND, LEARN, LET, LINE_COLOUR, LIVE, MARK, OPEN, PACK, SPREAD, STOP_AND, STOP, TOP, TRACE, WHAT],
  'lean B0': [BACK, CARD_STAYS, CHANGE, CHAT, CHECK, FACTORY, HAND, HELP, HOLD, LEARN, LET, LINE, LIVE, MARK, NEW, OPEN, PACK, RUN, SEARCH, SHARE, SPREAD, STOP, TOP, TRACE, WHAT],
  'lean BASIC': [BACK, CARD_STAYS, CHANGE, CHAT, CHECK, FACTORY, HAND, HELP, LEARN, LET, LINE, LIVE, MARK, NEW, OPEN, PACK, SEARCH, SHARE, SPREAD, STOP_AND, STOP, TOP, TRACE, WHAT],
}

describe('the list as “/” opens it, the key that adds a shape by its name', () => {
  it.each(LISTS)('leads with a shape for each beginning walked of a shape’s name, but for a typing that says a command to the end of a word (the %s UI, %s)', (shell, state) => {
    expect(notLedByAShape(shell, state)).toEqual(STAYS_A_COMMAND[`${shell} ${state}`])
  }, AS_LONG_AS_IT_TAKES)

  it.each(LISTS)('leads with Database for “data” (the %s UI, %s)', (shell, state) => {
    expect(rowsFor(commandsIn(shell, state), 'data', true)[0]).toBe(DATABASE)
  })

  it.each(['data', 'sav', 'sel', 'aws bedrock agentcore'])('moves no row but the shape for “%s”: under it stands the list that any other door opens', (typed) => {
    const commands = commandsIn('lean', 'BASIC')
    const [shape, ...rest] = rowsFor(commands, typed, true)
    const asItWas = rowsFor(commands, typed, false)
    expect(asItWas.indexOf(shape)).toBeGreaterThan(0)
    expect(rest).toEqual(asItWas.filter((id) => id !== shape))
  })

  it.each([
    ['open', 'file.open', 'openc', 'insert.concept.opencode'],
  ])('keeps the command for “%s”, the whole first word of its title (%s), and leads with the shape one letter on: “%s”', (word, command, more, shape) => {
    const commands = commandsIn('lean', 'BASIC')
    expect([rowsFor(commands, word, true)[0], rowsFor(commands, more, true)[0]]).toEqual([command, shape])
  })

  it.each(['aws iot: sen', 'aws iot: sensor'])('leads with the resource icon “AWS IoT: Sensor” for its name typed with its colon: “%s”', (typed) => {
    expect(rowsFor(commandsIn('lean', 'BASIC'), typed, true)[0]).toBe(SENSOR)
  })

  it('gives the row from a command typed whole to a shape of that very name: in Simulate “step” opened by any other door is the command, after “/” the shape', () => {
    const commands = commandsIn('full', 'SIM')
    expect([rowsFor(commands, 'step', false)[0], rowsFor(commands, 'step', true)[0]]).toEqual(['run.stepForward', 'insert.concept.step'])
  })
})

describe('a list that any other door opens', () => {
  it('leads for “data” in the simple UI’s Basic with the data flow’s four commands, the shape fifth, as before', () => {
    expect(rowsFor(commandsIn('lean', 'BASIC'), 'data', false).slice(0, 5)).toEqual(['flow.toggle', 'flow.faster', 'flow.slower', 'flow.stop', DATABASE])
  })

  it('finds a resource icon by its name typed with its colon too, behind the rows it led with: “aws iot: sensor” lists “AWS IoT: Sensor”', () => {
    expect(rowsFor(commandsIn('lean', 'BASIC'), 'aws iot: sensor', false)).toContain(SENSOR)
  })

  it('is the simple UI’s list of shapes behind “Shape…” as it was, also after the list of commands was opened by “/”', () => {
    const commands = commandsIn('lean', 'BASIC')
    const shapesFor = (typed: string): string[] => typedKinds(commands, typed).map((row) => row.command.id)
    const before = shapesFor('sav')
    listOpened({ toAddAShape: true })
    expect(shapesFor('sav')).toEqual(before)
  })
})
