// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FORMATS } from '../../import/formats'
import { chooseShell } from '../../store/shellChoice'
import { paletteRows } from '../palette/model'
import { allCommands } from '../registry'
import { registerAllCommands } from './index'
import { resetApp } from './testkit'

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

/** The commands that the list shows for what is typed, by their ids. */
const listed = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))

describe('the command that opens a diagram', () => {
  afterEach(() => chooseShell('full'))

  it.each(['drawio', 'draw.io'])('is found by typing %s, in the classic and in the simple list of commands', (typed) => {
    for (const shell of ['full', 'lean'] as const) {
      chooseShell(shell)
      expect(listed(typed), shell).toContain('file.open')
    }
  })

  it('holds the words of every format of the list among its keywords', () => {
    const keywords = allCommands().find((command) => command.id === 'file.open')?.keywords?.split(' ') ?? []
    expect(FORMATS.length).toBeGreaterThan(0)
    for (const row of FORMATS) expect(keywords, row.word).toEqual(expect.arrayContaining(row.keywords.split(' ')))
    expect(keywords.join(' ')).toBe(`load file import browse document json ${FORMATS.map((row) => row.keywords).join(' ')}`)
  })
})
