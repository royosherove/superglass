import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../../src/name.mjs'
import { builtinHarnesses } from './harnesses'
import type { HarnessRecipe } from './harnesses'

/**
 * The key under which a recipe is handed the tools. Where a row needs a key that is not the one written today,
 * it lays a made-up declaration over the real one: today's technical word is `kit`, and the two before it are
 * `quib` and, older, `zed`.
 */

/** The recipes over the made-up declaration. */
async function recipesOf(notYet: string[]): Promise<typeof import('./harnesses')> {
  const declared = await vi.importActual<typeof import('../../src/name.mjs')>('../../src/name.mjs')
  vi.resetModules()
  vi.doMock('../../src/name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }) }))
  return import('./harnesses')
}

afterEach(() => {
  vi.doUnmock('../../src/name.mjs')
  vi.resetModules()
})

function recipeOf(recipes: HarnessRecipe[], id: string): HarnessRecipe {
  const found = recipes.find((recipe) => recipe.id === id)
  if (!found) throw new Error(`No built-in recipe is called "${id}".`)
  return found
}

/** Every list of arguments that a recipe may be started with: its own, those for a folder of the person's, and those for a turn that is given the web, in such a folder and out of one. */
function listsOf(recipe: HarnessRecipe): string[][] {
  const given = [recipe, recipe.inFolder, ...(['all', ['example.com']] as const).flatMap((web) => [false, true].map((inFolder) => recipe.web?.(web, inFolder)))]
  return given.flatMap((lists) => (lists ? [lists.args, lists.resumeArgs ?? []] : []))
}

/** A recipe of a person's own that takes the file of the tools. */
const own = (more: Partial<HarnessRecipe> = {}): HarnessRecipe => ({ id: 'own', name: 'Own agent', program: 'agent', args: ['--mcp-config', '{mcpConfig}', '{prompt}'], output: 'text', ...more })

/** The options behind which a recipe names the server by its key. */
const NAMES_THE_SERVER = ['--agent', '--allowed-mcp-server-names']

/** Where a recipe holds a key of the MCP server, and which keys stand there: in every string of its lists, of its files and of its environment, and as a key of an object `mcpServers`. */
function keysIn(recipe: HarnessRecipe): Record<string, string[]> {
  const found = new Map<string, Set<string>>()
  const holds = (where: string, key: string): void => void found.set(where, (found.get(where) ?? new Set()).add(key))
  const inText = (text: string): void => {
    for (const [, key] of text.matchAll(/mcp__([a-z0-9]+)__/g)) holds("a tool's name", key)
    for (const [, key] of text.matchAll(/@([a-z0-9]+)\//g)) holds("a tool's name", key)
    for (const [, key] of text.matchAll(/^@([a-z0-9]+)$/g)) holds('the whole server', key)
    for (const [, key] of text.matchAll(/mcp_servers\.([a-z0-9]+)\./g)) holds('mcp_servers.', key)
    for (const [, key] of text.matchAll(/agents\/([a-z0-9]+)\.json$/g)) holds("the profile's path", key)
  }
  const walk = (value: unknown): void => {
    if (typeof value === 'string') inText(value)
    else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (NAMES_THE_SERVER.includes(value[index - 1])) holds(value[index - 1], item)
        walk(item)
      })
    } else if (typeof value === 'object' && value !== null) {
      for (const [key, item] of Object.entries(value)) {
        if (key === 'mcpServers') for (const server of Object.keys(item)) holds('mcpServers', server)
        walk(item)
      }
    }
  }
  walk([listsOf(recipe), recipe.files ?? [], recipe.env ?? {}])
  for (const file of recipe.files ?? []) if (file.path.includes('agents/')) holds("the profile's name", (file.json as { name: string }).name)
  return Object.fromEntries([...found].map(([where, keys]) => [where, [...keys]]))
}

describe('the key under which a recipe is handed the tools', () => {
  it("the chat's file and the allowed tools carry one key: the key that Claude Code's recipe names its tools by is the key that its file is written under, while the form waits and once it has turned", async () => {
    for (const [notYet, written] of [[['mcpKey'], 'quib'], [[], 'kit']] as const) {
      const { builtinHarnesses: builtin, CHAT_TOOLS, DENIED_TOOLS, toolsKey } = await recipesOf([...notYet])
      const claude = recipeOf(builtin(), 'claude')
      expect(toolsKey(claude), written).toBe(written)
      const lists = listsOf(claude)
      // Its own two lists, the two for a folder, and the two of each of the four turns that are given the web.
      expect(lists).toHaveLength(12)
      for (const list of lists) {
        const named = (from: string, to: string): string[] => list.slice(list.indexOf(from) + 1, list.indexOf(to)).filter((name) => name.startsWith('mcp__'))
        expect(named('--allowedTools', '--disallowedTools')).toEqual(CHAT_TOOLS.map((tool) => `mcp__${written}__${tool}`))
        expect(named('--disallowedTools', '--permission-prompts')).toEqual(DENIED_TOOLS.map((tool) => `mcp__${written}__${tool}`))
      }
    }
  })

  it("a recipe of a person's own that names tools by an earlier key gets its file under that key, and one that names none gets the key that is written", async () => {
    const { toolsKey } = await recipesOf(['mcpKey'])
    const withArgs = (...more: string[]): HarnessRecipe => own({ args: [...own().args, ...more] })
    const withFile = (json: unknown): HarnessRecipe => own({ files: [{ path: 'agent.json', json }] })
    expect(toolsKey(own())).toBe('quib')
    // A tool, the whole server, and every tool of the server, as Claude Code's rules name them.
    for (const named of ['mcp__zed__add_shapes', 'mcp__zed', 'mcp__zed__*']) expect(toolsKey(withArgs('--allowedTools', named)), named).toBe('zed')
    // A tool and the whole server as a profile of Kiro's names them, in a file's JSON.
    expect(toolsKey(withFile({ allowedTools: ['@zed/add_shapes'] }))).toBe('zed')
    expect(toolsKey(withFile({ tools: ['@zed'] }))).toBe('zed')
    // In the arguments of a turn that goes on, in the environment, and where a gateway names the tool.
    expect(toolsKey(own({ resumeArgs: ['--allowedTools', 'zed___add_shapes'] }))).toBe('zed')
    expect(toolsKey(own({ env: { ALLOWED: 'mcp__zed__add_shapes,mcp__zed__get_diagram' } }))).toBe('zed')
    // With an earlier key and today's: today's.
    expect(toolsKey(withArgs('--allowedTools', 'mcp__zed__add_shapes', 'mcp__kit__add_shapes'))).toBe('kit')
    // A longer word that begins as a key does, and the host of a mail address, name none.
    expect(toolsKey(withArgs('mcp__zeds__add_shapes', '@zeds/add_shapes', 'zeds___add_shapes', 'mcp__zed.example', 'someone@zed.example', 'someone@zed'))).toBe('quib')
    // Once the form has turned, a recipe that names no tool gets today's key.
    expect((await recipesOf([])).toolsKey(own())).toBe('kit')
  })

  it('every built-in recipe hands the server on and names its tools by the one key that is written', () => {
    const written = [TECH.mcpKey.written]
    const recipes = builtinHarnesses()
    expect(recipes.map((recipe) => recipe.id)).toEqual(['claude', 'kiro', 'codex', 'gemini'])
    expect(keysIn(recipeOf(recipes, 'claude'))).toEqual({ "a tool's name": written })
    expect(keysIn(recipeOf(recipes, 'kiro'))).toEqual({ '--agent': written, "a tool's name": written, 'the whole server': written, mcpServers: written, "the profile's path": written, "the profile's name": written })
    expect(keysIn(recipeOf(recipes, 'codex'))).toEqual({ 'mcp_servers.': written })
    expect(keysIn(recipeOf(recipes, 'gemini'))).toEqual({ '--allowed-mcp-server-names': written, mcpServers: written })
  })
})
