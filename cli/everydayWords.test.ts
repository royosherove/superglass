import { parseArgs } from 'node:util'
import { describe, expect, it } from 'vitest'
import { GLOBAL_OPTIONS } from './command'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { COMMANDS, run } from './run'

/** An everyday word typed where the command of this app has another name. */

async function refused(...args: string[]): Promise<string> {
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
  expect(await run(args, io)).toBe(EXIT.usage)
  expect(out).toEqual([])
  return err.join('\n').split('\n')[0]
}

describe('an everyday word that is no command', () => {
  it.each([
    ['remove', 'delete'],
    ['rm', 'delete'],
    ['del', 'delete'],
    ['ls', 'list'],
    ['create', 'new'],
    ['picture', 'screenshot'],
    ['validate', 'check'],
    ['lint', 'check'],
  ])('%s is answered with %s, and with no other command', async (word, command) => {
    expect(COMMANDS.map(({ name }) => name)).toContain(command)
    for (const line of [[word, 'checkout'], ['help', word]]) expect(await refused(...line)).toBe(`superglass: There is no command called "${word}". Did you mean "${command}"?`)
  })

  it.each([
    ['gallery', 'one page with every diagram live', 'embed --all --offline -o gallery.html'],
    ['contact-sheet', 'a picture of each diagram, once for each', 'screenshot <diagram> --out <file.png>'],
  ])('%s is answered with the line that makes it, of a command and options that are there', async (word, what, line) => {
    for (const typed of [[word], ['help', word]]) expect(await refused(...typed)).toBe(`superglass: There is no command called "${word}". For ${what}: ${commandName()} ${line}`)
    const [name, ...rest] = line.split(' ')
    const command = COMMANDS.find((one) => one.name === name)!
    expect(() => parseArgs({ args: rest, options: { ...GLOBAL_OPTIONS, ...command.options }, allowPositionals: true, strict: true })).not.toThrow()
  })

  // To change a drawing: apply, open and update-connector. To make a picture file: screenshot and export.
  it.each(['edit', 'render', 'image'])('%s fits more than one command, so none is offered', async (word) => {
    expect(await refused(word, 'checkout')).toBe(`superglass: There is no command called "${word}".`)
  })

  it.each(['show', 'open'])('%s is a command itself', (word) => {
    expect(COMMANDS.map(({ name }) => name)).toContain(word)
  })

  it('a slip of the hand is still measured by its letters', async () => {
    expect(await refused('conect')).toBe('superglass: There is no command called "conect". Did you mean "connect"?')
  })
})
