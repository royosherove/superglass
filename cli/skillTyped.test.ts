import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../src/api'
import { exportOptions, outputCommands } from './commands/output'
import { skillDir } from './paths'
import { OPS } from './vocabulary'

const page = (file: string): string => readFileSync(path.join(skillDir(), file), 'utf8')
/** The one line of a page that begins with these words. */
const lineThatBegins = (text: string, start: string): string => text.split('\n').find((line) => line.startsWith(start)) ?? ''

describe('what the skill tells an agent to type', () => {
  it('writes out one updateWhere that changes what its rule names, and names every field of the operation', () => {
    const line = lineThatBegins(page('SKILL.md'), '- **Many things by a rule**')
    const written = /`(\{ "op": "updateWhere"[^`]*)`/.exec(line)?.[1] ?? 'null'
    const op = JSON.parse(written) as { shapes: { concept: string } } | null
    expect(op, 'an updateWhere written out in the line').not.toBeNull()

    const { concept } = op!.shapes
    const before = createFromOps('Stores', [
      { op: 'addShape', concept, label: 'Orders' },
      { op: 'addShape', concept, label: 'Users' },
    ]).doc
    const applied = applyOps(before, [op])
    expect(applied.results[0].matched).toBe(2)
    for (const id of Object.keys(before.nodes)) expect(applied.doc.nodes[id].style).not.toEqual(before.nodes[id].style)

    const { fields } = OPS.find((doc) => doc.op === 'updateWhere')!
    for (const field of fields) expect(line).toMatch(new RegExp(`\`${field}\\b`))
  })

  it('names for a deck only flags that export takes, each beside the option it becomes', () => {
    // A flag, with the key and the value that are typed after --option.
    const flags = lineThatBegins(page('SKILL.md'), '| `pptx`').match(/--[a-z-]+(?: \w+=\w+)?/g) ?? []
    expect(flags).toContain('--option slideTitles=false')

    const { options } = outputCommands.find((command) => command.name === 'export')!
    const { values } = parseArgs({ args: flags.flatMap((flag) => flag.split(' ')), options, allowNegative: true, strict: true })
    const made = Object.entries(exportOptions({ values, positionals: [] }, 'export'))
    expect(made).toHaveLength(flags.length)

    const paragraphs = page('export-options.md')
      .split('\n\n')
      .map((paragraph) => paragraph.replace(/\s+/g, ' '))
    const paragraph = paragraphs.find((text) => !text.startsWith('|') && flags.every((flag) => text.includes(`\`${flag}\``))) ?? ''
    for (const [option, value] of made) expect(paragraph).toContain(`\`${option}: ${value}\``)
  })
})
