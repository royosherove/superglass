import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { isReadAsInstructions, READ_AS_INSTRUCTIONS } from './readAsInstructions'

describe('the files that agent programs read as their instructions', () => {
  it('each name is a Markdown file in small letters, stands once, and is found whatever its capitals', () => {
    expect(new Set(READ_AS_INSTRUCTIONS).size).toBe(READ_AS_INSTRUCTIONS.length)
    for (const name of READ_AS_INSTRUCTIONS) {
      expect(name).toMatch(/^[a-z.-]+\.md$/)
      expect(isReadAsInstructions(name.toUpperCase()), name).toBe(true)
    }
    for (const other of ['notes.md', 'claude.md.notes', 'claude', 'agents.md.md']) expect(isReadAsInstructions(other), other).toBe(false)
  })

  it('SECURITY.md names each of them', async () => {
    const page = (await readFile(new URL('../SECURITY.md', import.meta.url), 'utf8')).toLowerCase()
    for (const name of READ_AS_INSTRUCTIONS) expect(page, name).toContain(`\`${name}\``)
  })
})
