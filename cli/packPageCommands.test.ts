import { describe, expect, it } from 'vitest'
import { packPage, SET_ON_A_SHAPE, setPage } from '../src/api/packPage'
import { packFacts, setFacts } from '../src/model/packFacts'
import { NAME } from '../src/name.mjs'
import { DIAGRAM_ARGUMENT, GLOBAL_OPTIONS } from './command'
import type { Command } from './command'
import { COMMANDS } from './run'

/**
 * The commands that the made pages of builtin/ write, held to the commands' own tables: each is a command of
 * the terminal, each option beside it is one that the command takes, and each argument in angle brackets is
 * one that its usage names. The pages are made in src/api, which may not read the commands.
 */

const PAGES = [...packFacts().map((pack) => ({ id: pack.id, text: packPage(pack) })), ...setFacts().map((set) => ({ id: set.id, text: setPage(set) }))]

/** The items and paragraphs of a page, each on one line. */
const partsOf = (page: string): string[] => page.replace(/\n {2,}(?!- )/g, ' ').split('\n').filter((line) => line !== '')

const spansOf = (part: string): string[] => [...part.matchAll(/`([^`]*)`/g)].map(([, span]) => span)

/** The commands that a span of code writes: at its beginning, and behind a pipe. */
const WRITTEN = new RegExp(`(?:^|\\| )${NAME.command} ([a-z-]+)((?: (?!\\| )\\S+)*)`, 'g')

interface Written {
  command: Command | undefined
  name: string
  rest: string
}

const commandsOf = (part: string): Written[] =>
  spansOf(part).flatMap((span) => [...span.matchAll(WRITTEN)].map(([, name, rest]) => ({ command: COMMANDS.find((one) => one.name === name), name, rest })))

const optionsOf = (part: string): string[] => spansOf(part).flatMap((span) => [...span.matchAll(/(?<![\w-])--([a-z-]+)/g)].map(([, option]) => option))

const taken = (command: Command): string[] => Object.keys({ ...GLOBAL_OPTIONS, ...command.options })

const addShape = COMMANDS.find((one) => one.name === 'add-shape') as Command

describe('the commands that a made page of builtin/ writes', () => {
  it('each is a command of the terminal, and each argument in angle brackets beside it is one that its usage names', () => {
    const written = PAGES.flatMap((page) => partsOf(page.text).flatMap(commandsOf).map((one) => ({ ...one, page: page.id })))
    expect(written.filter((one) => one.command === undefined).map((one) => `${one.page}: ${one.name}`)).toEqual([])
    const unknown = written.flatMap((one) => (one.rest.match(/<[^>]+>/g) ?? []).filter((argument) => !(one.command as Command).usage.includes(argument)).map((argument) => `${one.page}: ${one.name} ${argument}`))
    expect(unknown).toEqual([])
    expect([...new Set(written.map((one) => one.name))].sort()).toEqual(['add-shape', 'apply', 'catalogue', 'check', 'new', 'run'])
    expect(written.length).toBeGreaterThan(PAGES.length * 4)
  })

  it('each option of an item is one that a command of the same item takes', () => {
    for (const page of PAGES) {
      for (const part of partsOf(page.text)) {
        const commands = commandsOf(part).flatMap((one) => (one.command === undefined ? [] : [one.command]))
        const takenHere = new Set(commands.flatMap(taken))
        expect(optionsOf(part).filter((option) => !takenHere.has(option)), `${page.id}: ${part}`).toEqual([])
      }
    }
    expect(PAGES.flatMap((page) => partsOf(page.text).flatMap(optionsOf)).length).toBeGreaterThan(PAGES.length * 9)
  })

  it('a pack’s page lists what the command that adds a shape can set on it: every option of the command but those that say what the shape is, in the order of its help', () => {
    expect([...SET_ON_A_SHAPE]).toEqual(Object.keys(addShape.options).filter((option) => !['concept', 'svg', 'standing'].includes(option)))
    const at = SET_ON_A_SHAPE.map((option) => addShape.help.indexOf(`\n  --${option} `))
    expect(at.every((place) => place > 0)).toBe(true)
    expect(at).toEqual([...at].sort((one, other) => one - other))
  })

  it('a pack’s page says what a diagram is in a command as the help of every command says it: an id, a name or a file; and the command that makes one takes a name', () => {
    expect(DIAGRAM_ARGUMENT).toMatch(/<diagram>\s+a diagram in the workspace, by id \(.*\) or by name \(.*\),\s+or a file /)
    expect((COMMANDS.find((one) => one.name === 'new') as Command).usage.startsWith(`${NAME.command} new <name> `)).toBe(true)
    for (const pack of packFacts()) expect(packPage(pack).replace(/\n {2,}/g, ' '), pack.id).toContain(`\`<diagram>\` is a diagram's id or name, or a file; \`${NAME.command} new <name>\` makes one.`)
  })

  it('the operation that a pack’s page pipes into apply is a list, as apply reads it from standard input', () => {
    const apply = COMMANDS.find((one) => one.name === 'apply') as Command
    expect(apply.usage).toContain('<ops.json|->')
    for (const pack of packFacts()) {
      const piped = packPage(pack).match(/`echo '(.*)' \| \S+ apply <diagram> -`/)?.[1]
      expect(JSON.parse(piped ?? 'null'), pack.id).toEqual([{ op: 'addShape', concept: pack.shapes[0].id }])
    }
  })
})
