import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { builtinHarnesses } from './harnesses'
import { linesFor } from './nine'

describe('the lines to copy for an agent\'s program', () => {
  it('are lines of the built-in recipe\'s own sentences: what its note and its sign-in note tell a person to run', () => {
    for (const recipe of builtinHarnesses()) {
      for (const line of Object.values(linesFor(recipe))) expect(`${recipe.note} ${recipe.signedOut?.note ?? ''}`, recipe.id).toContain(line)
    }
    expect(linesFor({ id: 'claude', program: 'claude' })).toEqual({ install: 'npm install -g @anthropic-ai/claude-code', login: 'claude' })
    expect(linesFor({ id: 'kiro', program: 'kiro-cli' })).toEqual({ login: 'kiro-cli login' })
    expect(linesFor({ id: 'codex', program: 'codex' })).toEqual({ install: 'npm install -g @openai/codex', login: 'codex login' })
  })

  it('are none for a recipe of a file that took the id for another program, and none where the app has no line', () => {
    expect(linesFor({ id: 'claude', program: '/usr/bin/node' })).toEqual({})
    expect(linesFor({ id: 'gemini', program: 'gemini' })).toEqual({})
    expect(linesFor({ id: 'mine', program: 'mine' })).toEqual({})
  })

  it('docs/running.md says each of them in the row of its agent', () => {
    const rows = readFileSync(new URL('../../docs/running.md', import.meta.url), 'utf8').split('\n')
    for (const recipe of builtinHarnesses()) {
      const row = rows.find((one) => one.startsWith(`| ${recipe.name}`)) ?? ''
      for (const line of Object.values(linesFor(recipe))) expect(row, recipe.name).toContain(`\`${line}\``)
    }
  })
})
