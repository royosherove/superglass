import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { packageRoot } from './paths'
import { COMMANDS, commandHelp, run } from './run'
import { OPS, opsAsked } from './vocabulary'

/** One operation looked up from a shell: `superglass apply --help <operation>`, and an operation typed as a command. */

async function typed(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: () => undefined,
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: '/opt/nowhere',
    home: '/opt/nowhere/home',
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const IN_BRIEF = COMMANDS.filter(({ name }) => name === 'apply').map(commandHelp).join('')

describe('apply --help with an operation', () => {
  it.each(OPS.map(({ op }) => op))('says %s alone: what it does, its fields, an example and its rules, then how it is sent', async (op) => {
    const { code, out } = await typed('apply', '--help', op)
    expect(code).toBe(EXIT.ok)
    expect(out.startsWith(`${opsAsked(op)}\n\n`)).toBe(true)
    expect(out.slice(opsAsked(op).length)).toBe(`\n\n"!" marks a required field. Operations are sent as a list: ${commandName()} apply <diagram> <ops.json|->\nThe rules of every list: ${commandName()} apply --help`)
  })

  it('reads the word after -h and after "help apply" the same way', async () => {
    const { out } = await typed('apply', '--help', 'linkSubDiagram')
    expect((await typed('apply', '-h', 'linkSubDiagram')).out).toBe(out)
    expect((await typed('help', 'apply', 'linkSubDiagram')).out).toBe(out)
  })

  it('is the help in brief where no word stands after --help', async () => {
    for (const line of [['apply', '--help'], ['apply', 'checkout', '--help'], ['apply', 'checkout', 'ops.json', '-h'], ['help', 'apply'], ['help', 'apply', '--json']]) expect((await typed(...line)).out).toBe(IN_BRIEF)
    expect(IN_BRIEF).toContain('superglass apply --help <operation>')
  })

  it('refuses a word that is no operation, with the nearest name, and a second word', async () => {
    const near = await typed('apply', '--help', 'linkSubDiagam')
    expect([near.code, near.out]).toEqual([EXIT.usage, ''])
    expect(near.err).toContain('There is no operation called "linkSubDiagam". Did you mean "linkSubDiagram"?')
    const two = await typed('apply', '--help', 'addShape', 'connect')
    expect([two.code, two.out]).toEqual([EXIT.usage, ''])
    expect(two.err).toContain('"apply --help" takes one word; "connect" is one too many.')
  })

  it('leaves the help of every other command as it is, whatever stands after --help', async () => {
    for (const command of COMMANDS.filter(({ name }) => name !== 'apply')) expect((await typed(command.name, '--help', 'addShape')).out).toBe(commandHelp(command))
  })

  it('stands in docs/cli.md', async () => {
    expect(await readFile(path.join(packageRoot(), 'docs', 'cli.md'), 'utf8')).toContain('`superglass apply --help <operation>`')
  })
})

const said = (op: string): string => `${op} is an operation, not a command: send it with ${commandName()} apply <diagram> <file|->. Its fields: ${commandName()} apply --help ${op}`
const hyphened = (op: string): string => op.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
const isCommand = (name: string): boolean => COMMANDS.some((command) => command.name === name)

describe('an operation typed as a command', () => {
  it.each(OPS.map(({ op }) => op).filter((op) => !isCommand(op)))('%s is answered with the way to send it and to look it up', async (op) => {
    const answered = await typed(op, 'checkout')
    expect([answered.code, answered.out]).toEqual([EXIT.usage, ''])
    expect(answered.err).toContain(said(op))
    expect(answered.err).not.toContain('There is no command')
    expect(answered.err.includes(`The command for it: ${commandName()} ${hyphened(op)}`)).toBe(isCommand(hyphened(op)))
  })

  it('is answered the same way when it is written with hyphens, and under "help"', async () => {
    expect((await typed('remove-layer', 'checkout', 'l1')).err).toContain(said('removeLayer'))
    expect((await typed('help', 'linkSubDiagram')).err).toContain(said('linkSubDiagram'))
    expect((await typed('linkSubDiagram', '--help')).err).toContain(said('linkSubDiagram'))
  })

  it('names the command that does it, where there is one', async () => {
    expect((await typed('addShape', 'checkout')).err).toContain(`The command for it: ${commandName()} add-shape`)
  })
})
