import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The tools of the view stand in a file of their own, so that the person's stage and the other tools can be
 * worked on at once. Read from the two sources as text: each view tool is registered once in that file and in the
 * file of the server not at all, and that file reads nothing from the file of the server, which reads it.
 */

const source = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8')

/** The names of the tools that a source registers, in its order. */
const registered = (text: string): string[] => [...text.matchAll(/\.registerTool\(\s*'([^']+)'/g)].map((found) => found[1])

const VIEW_TOOLS = ['get_view', 'select', 'show_only', 'show_all', 'focus_layers', 'set_view', 'open_inner_diagram', 'close_inner_diagram', 'say', 'show_scenario']

/** How often a source registers each view tool, by its name. */
const timesIn = (file: string): Record<string, number> => {
  const names = registered(source(file))
  return Object.fromEntries(VIEW_TOOLS.map((tool) => [tool, names.filter((name) => name === tool).length]))
}

describe('the file of the view tools', () => {
  it('registers each of the ten view tools once', () => {
    expect(timesIn('./viewTools.ts')).toEqual(Object.fromEntries(VIEW_TOOLS.map((tool) => [tool, 1])))
  })

  it('leaves none of them in the file of the server, which still registers the other tools', () => {
    expect(registered(source('./server.ts')).length).toBeGreaterThan(0)
    expect(timesIn('./server.ts')).toEqual(Object.fromEntries(VIEW_TOOLS.map((tool) => [tool, 0])))
  })

  it('imports nothing from the file of the server', () => {
    expect(source('./viewTools.ts')).not.toMatch(/['"]\.\/server(?:\.ts)?['"]/)
  })
})
