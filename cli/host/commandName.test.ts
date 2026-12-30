import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { NAME } from '../../src/name.mjs'
import { packageRoot } from '../paths'
import { commandLine, commandName } from './installed'

/**
 * A sentence the command prints that gives a line to copy names the command through `commandName()`: the
 * command as it is typed in the folder a person stands in, from the repository as in a release, where the bare
 * command is on the PATH only after `npm link`. This file holds the function's answers and the one case that
 * finds a sentence that types the name itself.
 */

describe('the command’s name in a line to copy', () => {
  it(`is the command as it is typed where a person stands, from the repository too: never a bare ${NAME.command} that no link put on the PATH`, () => {
    expect(commandName(false)).toBe(commandLine(false))
    // The checkout these tests run in is no release, and they run in its folder: where npx finds the command.
    expect(commandName()).toBe('npx superglass')
  })

  it('is the launcher in a release, as it is typed in the folder a person stands in', () => {
    expect(commandName(true)).toBe(commandLine(true))
    expect(commandName(true)).toMatch(new RegExp(`^\\.[\\\\/]${NAME.pattern.command}$`))
  })
})

/** A string of a source file: where it begins and ends, and whether it is a template. */
interface Literal {
  from: number
  to: number
}

/**
 * The strings a source file's code holds, each whole: a template with the templates inside its `${…}`.
 * Comments are taken out first, by the caller.
 */
function literals(code: string): Literal[] {
  const found: Literal[] = []
  const closes = (at: number, quote: string): number => {
    for (let index = at + 1; index < code.length; index++) {
      if (code[index] === '\\') index++
      else if (code[index] === quote) return index
      else if (quote === '`' && code[index] === '$' && code[index + 1] === '{') index = closesBrace(index + 1)
      else if (quote !== '`' && code[index] === '\n') return at
    }
    return code.length
  }
  const closesBrace = (at: number): number => {
    for (let index = at + 1; index < code.length; index++) {
      if (code[index] === '}') return index
      if (code[index] === '{') index = closesBrace(index)
      else if (code[index] === "'" || code[index] === '"' || code[index] === '`') index = closes(index, code[index])
    }
    return code.length
  }
  for (let index = 0; index < code.length; index++) {
    if (code[index] !== "'" && code[index] !== '"' && code[index] !== '`') continue
    const to = closes(index, code[index])
    if (to > index) found.push({ from: index, to })
    index = to
  }
  return found
}

/** What a help text is: the value of a command's `help`, `usage` or `summary`, or a text with a help's headings. */
const HELP_BEFORE = /\b(help|usage|summary): $/
const HELP_INSIDE = /^(Usage: |Options$|Examples$)/m
/**
 * The command named with something after it, as a person would type it: by its letters, or by a form of the
 * declared name that ends with the command, laid into a template.
 */
const TYPED = new RegExp(`(?:\\b${NAME.pattern.command}|\\$\\{NAME\\.(?:command|npx|launcher)\\}) (--|[a-z<$])`)
/** Strings that name the command and are no line for a person to copy where they stand, each with why. */
const NOT_TO_COPY: readonly string[] = [
  // Written into the skill's own file, which an agent reads wherever the skill was put: it says which command wrote it.
  'Written by \\`${NAME.command} skill install\\`.',
  // The release's sh launcher, copied out of its release, names the file to run: it is no command typed with words after it.
  'Run the ${NAME.command} of the unpacked release',
  // An answer of the server names no folder of the disk, which the line for this copy may do: it names the command by its name.
  '"${NAME.command} doctor" gives the lines that add it.',
]

/** The strings of one source file that give the command with something after it to type, without asking the function. */
function typedByHand(source: string): string[] {
  const code = source.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '')
  return literals(code)
    .filter(({ from }) => !HELP_BEFORE.test(code.slice(Math.max(0, from - 12), from)))
    .map(({ from, to }) => code.slice(from + 1, to))
    .filter((text) => !HELP_INSIDE.test(text) && TYPED.test(text) && !NOT_TO_COPY.some((known) => text.includes(known)))
}

describe('every sentence of the command line that gives a line to copy', () => {
  const cli = path.join(packageRoot(), 'cli')
  const sources = readdirSync(cli, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))

  it('finds a sentence that types the name itself, and lets a help text and a sentence that asks the function be', () => {
    expect(typedByHand('throw new CliError(`Start one with "superglass serve --background".`)')).toHaveLength(1)
    expect(typedByHand("io.err('Open it with: superglass open <diagram>')")).toHaveLength(1)
    expect(typedByHand('throw new CliError(`Start one with "${NAME.command} serve --background".`)')).toHaveLength(1)
    expect(typedByHand('io.err(`Start it with: ${NAME.npx} start`)')).toHaveLength(1)
    expect(typedByHand('io.err(`${NAME.failure}${failure.message}`)')).toEqual([])
    expect(typedByHand('throw new CliError(`Start one with "${commandName()} serve --background".`)')).toEqual([])
    expect(typedByHand("const c = { usage: 'superglass stop [--server <url>]', help: `Stops it.\n\nExamples\n  superglass stop` }")).toEqual([])
    expect(typedByHand('// Typed as: superglass serve\nconst a = 1')).toEqual([])
  })

  it('names the command through commandName(), so that the line works in a release too', () => {
    expect(sources.length).toBeGreaterThan(30)
    const byHand = sources.flatMap((file) => typedByHand(readFileSync(path.join(cli, file), 'utf8')).map((text) => `cli/${file}: ${text.slice(0, 120)}`))
    expect(byHand).toEqual([])
  })
})
