import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
import { scaffoldOf } from './index'
import { example, textOf } from './testkit'
import { afterColon } from './words'

/** A hint of the catalogue as it stands after a name and a colon: one rule of casing on every page. */

describe('a hint after a colon', () => {
  it('lowers its first word, an article like any other, and ends the sentence', () => {
    expect(afterColon('Spins up for one task, then goes away')).toBe('spins up for one task, then goes away.')
    expect(afterColon('A rehearsal copy of production')).toBe('a rehearsal copy of production.')
    expect(afterColon('Off-hours replay of past work.')).toBe('off-hours replay of past work.')
  })

  it('keeps the capital of a name: a word of the concept\'s own name, a word written with a second capital', () => {
    expect(afterColon('Claude as a coding agent in the terminal', 'Claude Code')).toBe('Claude as a coding agent in the terminal.')
    expect(afterColon('Pipelines on Azure DevOps', 'Azure Pipelines')).toBe('Pipelines on Azure DevOps.')
    expect(afterColon('Pipelines as code', 'CI pipeline')).toBe('pipelines as code.')
    expect(afterColon('LLM inference through OpenRouter', 'OpenRouter')).toBe('LLM inference through OpenRouter.')
    expect(afterColon('GitHub Copilot agents inside VS Code', 'VS Code with Copilot')).toBe('GitHub Copilot agents inside VS Code.')
  })

  it('leaves no hint of the catalogue with a capital article, or with a word of its concept\'s name in lower case', () => {
    for (const { name, hint } of CONCEPTS) {
      const said = afterColon(hint, name)
      expect(said, name).not.toMatch(/^(A|An|The) /)
      const named = name.split(' ').find((word) => hint.startsWith(`${word} `))
      if (named !== undefined) expect(said.startsWith(`${named} `), `${name}: ${said}`).toBe(true)
    }
  })

  it('says a harness and an environment of the example by that one rule', () => {
    const starter = scaffoldOf(example())
    expect(textOf(starter, 'harnesses/claude-code/README.md')).toContain('\nClaude Code: Claude as a coding agent in the terminal, IDE, desktop or web.\n')
    expect(textOf(starter, 'environments/staging.md')).toContain('\nStaging: a rehearsal copy of production.\n')
  })
})
