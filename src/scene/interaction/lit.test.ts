import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * "Dimmed shapes still take the pointer" (docs/design/ai-factory-core.md 5.3): a shape or a connector that is
 * stepped back because something else is lit is there for the pointer exactly as when it is not. Hovering,
 * pressing, the marquee, lining up and connecting all ask reach.ts what reacts, and reach.ts goes by the layers
 * and by "show only" alone. The rule holds for as long as nothing in this module asks how lit a thing is, which
 * is what this guards; the real app is where it is seen (a spotlight set, then real presses on what is dimmed).
 */

const HERE = fileURLToPath(new URL('.', import.meta.url))

function sources(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...sources(path))
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(path)
  }
  return found
}

describe('what is dimmed because something else is lit', () => {
  const files = [...sources(HERE), join(HERE, '..', 'InteractionLayer.tsx')]

  it('is not something this module knows of: no file reads how lit a shape or a connector is', () => {
    expect(files.length).toBeGreaterThan(30)
    for (const file of files) {
      const code = readFileSync(file, 'utf8')
      expect(code, file).not.toMatch(/\b(stationLook|connectorLook|emphasis|spotlight|useRun)\b/)
      // The model's rules for a new connector are read (create.ts); the run on the stage never is.
      expect(code, file).not.toMatch(/from '(\.\.\/)+factory(\/[^']*)?'/)
    }
  })
})
