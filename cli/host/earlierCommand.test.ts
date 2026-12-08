import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { EARLIER, NAME } from '../../src/name.mjs'
import { nowNamed, sayTheNewCommand } from './earlierCommand'

/** A name of today and the two that the product had before it, all made up: the cases hold whatever the declaration says. */
const NEWER = { command: 'newer' }
const BEFORE = [{ command: 'oldest' }, { command: 'olden' }]

describe('the command, started by a name that it had before', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'earlier-command-'))
  afterAll(() => rmSync(folder, { recursive: true, force: true }))

  it.each(['olden', 'oldest'])('says the new command where the path that it was started by ends with %s', (old) => {
    expect(nowNamed(`/usr/local/bin/${old}`, NEWER, BEFORE)).toBe(`${old} is now newer: the old name keeps working for now.`)
  })

  it.each([
    ['today’s command', '/usr/local/bin/newer'],
    ['its own file, as Node starts it', '/opt/newer/cli/bin.js'],
    ['a word that no earlier name had', '/usr/local/bin/other'],
    ['a longer word that begins with an old command', '/usr/local/bin/olden-days'],
  ])('says nothing where it was started by %s', (_what, startedBy) => {
    expect(nowNamed(startedBy, NEWER, BEFORE)).toBeUndefined()
  })

  it('says nothing where no path is given, and nothing of the names that the declaration holds while the program is started by its own file', () => {
    expect(nowNamed(undefined, NEWER, BEFORE)).toBeUndefined()
    expect(nowNamed(path.join('cli', 'bin.js'))).toBeUndefined()
    expect(EARLIER.map(({ command }) => nowNamed(`/usr/local/bin/${command}`))).toEqual(EARLIER.map(({ command }) => (command === NAME.command ? undefined : `${command} is now ${NAME.command}: the old name keeps working for now.`)))
  })

  it('says it once, on the stream that it is given, and then holds the file’s own path: a child that is started by that path says nothing', () => {
    const file = path.join(folder, 'bin.js')
    const link = path.join(folder, 'olden')
    writeFileSync(file, '')
    symlinkSync(file, link)
    const argv = ['node', link, '--version']
    const said: string[] = []
    sayTheNewCommand(argv, (line) => said.push(line), NEWER, BEFORE)
    expect(said).toEqual(['olden is now newer: the old name keeps working for now.\n'])
    expect(argv).toEqual(['node', realpathSync(file), '--version'])
    sayTheNewCommand(argv, (line) => said.push(line), NEWER, BEFORE)
    expect(said).toHaveLength(1)
  })

  it('says it and leaves the path as it was given where the path names no file: Node found the program by its ending', () => {
    writeFileSync(path.join(folder, 'oldest.js'), '')
    const argv = ['node', path.join(folder, 'oldest'), '--version']
    const said: string[] = []
    sayTheNewCommand(argv, (line) => said.push(line), NEWER, BEFORE)
    expect([said, argv]).toEqual([['oldest is now newer: the old name keeps working for now.\n'], ['node', path.join(folder, 'oldest'), '--version']])
  })

  it('says nothing where `--json` is among the arguments: a failure is then one JSON object on that stream, and nothing may stand before it', () => {
    const argv = ['node', '/usr/local/bin/olden', 'list', '--json']
    const said: string[] = []
    sayTheNewCommand(argv, (line) => said.push(line), NEWER, BEFORE)
    expect([said, argv]).toEqual([[], ['node', '/usr/local/bin/olden', 'list', '--json']])
  })

  it('leaves the arguments as they are where it was started by today’s command', () => {
    const argv = ['node', '/usr/local/bin/newer', '--version']
    const said: string[] = []
    sayTheNewCommand(argv, (line) => said.push(line), NEWER, BEFORE)
    expect([said, argv]).toEqual([[], ['node', '/usr/local/bin/newer', '--version']])
  })
})
