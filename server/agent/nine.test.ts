import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { terminalLinesOf } from '../../src/remote/agentSetup'
import { builtinHarnesses } from './harnesses'
import { linesFor } from './nine'

describe('the lines to copy for an agent\'s program', () => {
  it('are lines of the built-in recipe\'s own sentences: its notes say the line that installs in brackets and the line that signs in between quotation marks', () => {
    const held: string[] = []
    for (const recipe of builtinHarnesses()) {
      const notes = `${recipe.note} ${recipe.signedOut?.note ?? ''}`
      const { install, login } = linesFor(recipe)
      if (install !== undefined) expect(notes, recipe.id).toContain(`(${install})`)
      if (login !== undefined) expect(notes, recipe.id).toContain(`"${login}"`)
      held.push(...Object.keys(linesFor(recipe)).map(() => recipe.id))
    }
    expect([new Set(held).size, held.length]).toEqual([4, 7])
    expect(linesFor({ id: 'claude', program: 'claude' })).toEqual({ install: 'npm install -g @anthropic-ai/claude-code', login: 'claude' })
    expect(linesFor({ id: 'kiro', program: 'kiro-cli' })).toEqual({ login: 'kiro-cli login' })
    expect(linesFor({ id: 'codex', program: 'codex' })).toEqual({ install: 'npm install -g @openai/codex', login: 'codex login' })
    expect(linesFor({ id: 'gemini', program: 'gemini' })).toEqual({ install: 'npm install -g @google/gemini-cli', login: 'gemini' })
  })

  it('are none for a recipe of a file that took the id for another program, and none where the app has no line', () => {
    expect(linesFor({ id: 'claude', program: '/usr/bin/node' })).toEqual({})
    expect(linesFor({ id: 'gemini', program: '/opt/tools/another-agent' })).toEqual({})
    expect(linesFor({ id: 'mine', program: 'mine' })).toEqual({})
  })

  it('pass the page\'s reader of lines unchanged, all seven', () => {
    const said = builtinHarnesses().map((recipe) => linesFor(recipe)).filter((how) => Object.keys(how).length > 0)
    expect(said.map((how) => terminalLinesOf(how))).toEqual(said)
    expect(said.flatMap((how) => Object.values(how))).toHaveLength(7)
  })

  it('docs/running.md says each of them in the row of its agent', () => {
    const rows = readFileSync(new URL('../../docs/running.md', import.meta.url), 'utf8').split('\n')
    for (const recipe of builtinHarnesses()) {
      const row = rows.find((one) => one.startsWith(`| ${recipe.name}`)) ?? ''
      for (const line of Object.values(linesFor(recipe))) expect(row, recipe.name).toContain(`\`${line}\``)
    }
  })

  it('docs/agent.md says which built-in agents have both lines in `how` and which the line that signs in alone', () => {
    const page = readFileSync(new URL('../../docs/agent.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    const names = (keys: string) => builtinHarnesses().filter((recipe) => Object.keys(linesFor(recipe)).join() === keys).map((recipe) => recipe.name)
    const both = names('install,login')
    expect(page).toContain(`\`install\` and \`login\` for the built-in ${both.slice(0, -1).join(', ')} and ${both.at(-1)}, \`login\` alone for the built-in ${names('login').join()}, neither for a recipe that a config file wrote`)
  })
})
