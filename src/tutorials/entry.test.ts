import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * What of the tutorials is in the first paint: four small files of src/tutorials and no other. The files of the
 * app that are loaded at the start (the commands, the mount and Escape's step) reach those four and nothing
 * else of the feature; the engine, the card, the ring, the list, the offer and the lessons load when first asked for.
 * Held from the text of the imports.
 */

const FIRST_PAINT = ['doors', 'address', 'progress', 'running']

/** The modules a file imports for real (not for a type alone, not by `import()`), as it writes them. */
function importsOf(path: string): string[] {
  const text = readFileSync(new URL(path, import.meta.url), 'utf8')
  const out: string[] = []
  for (const match of text.matchAll(/^import\s+(type\s+)?[^'"]*?from\s+'([^']+)'|^import\s+'([^']+)'/gm)) {
    if (match[1]) continue
    out.push(match[2] ?? match[3])
  }
  return out
}

/** Of those, the ones of the feature: a file of src/tutorials or src/ui/tutorials, by its name without a folder. */
function ofTheFeature(path: string, from: 'tutorials' | 'ui' | 'app'): string[] {
  return importsOf(path)
    .filter((module) => (from === 'tutorials' ? module.startsWith('./') : from === 'ui' ? module.startsWith('./') || module.includes('/tutorials/') : module.includes('/tutorials/')))
    .map((module) => module.slice(module.lastIndexOf('/') + 1))
}

describe('the first paint', () => {
  it('has four files of src/tutorials, which import each other and nothing else of the feature', () => {
    for (const file of FIRST_PAINT) {
      for (const module of ofTheFeature(`./${file}.ts`, 'tutorials')) expect(FIRST_PAINT, `${file}.ts imports ./${module}`).toContain(module)
    }
  })

  it('reaches no other file of the feature from the commands and from the mount', () => {
    for (const module of ofTheFeature('../ui/tutorials/commands.ts', 'ui')) expect(FIRST_PAINT, `commands.ts imports ${module}`).toContain(module)
    for (const module of ofTheFeature('../ui/tutorials/mount.tsx', 'ui')) expect(FIRST_PAINT, `mount.tsx imports ${module}`).toContain(module)
  })

  it('loads the card, the list, the offer, the engine and the whole handle only when asked', () => {
    const mount = readFileSync(new URL('../ui/tutorials/mount.tsx', import.meta.url), 'utf8')
    for (const module of ['./TutorialLayer', './TutorialsList', './Offer', '../../tutorials/engine', '../../tutorials/handle']) expect(mount, module).toContain(`import('${module}')`)
  })

  it('reaches the feature from the app through the commands and the mount alone', () => {
    expect(ofTheFeature('../commands/defs/help.ts', 'app')).toEqual(['commands'])
    expect(ofTheFeature('../App.tsx', 'app')).toEqual(['mount'])
    for (const module of ofTheFeature('../commands/defs/tools.ts', 'app')) expect(FIRST_PAINT, `tools.ts imports ${module}`).toContain(module)
  })
})
