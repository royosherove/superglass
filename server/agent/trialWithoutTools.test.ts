import { describe, expect, it } from 'vitest'
import { TOOLS_PLACES, withoutTools } from './agentTrial'
import { AS_SET_UP, builtinHarnesses, CHAT_TOOLS, commandOf, fill, fillJson, uses } from './harnesses'
import type { HarnessRecipe, PlaceValues } from './harnesses'

/** What a trial starts for each built-in recipe, as far as the recipe says it: its arguments, its files and its variables, with no tools of the app. */

/** A value for every place that says which place it filled. */
const VALUES: PlaceValues = {
  prompt: 'the question of the row',
  systemPrompt: 'the standing sentence of the row',
  mcpConfig: '/opt/row-folder/mcp.json',
  session: 'row-session',
  serverUrl: 'http://127.0.0.1:9',
  workdir: '/opt/row-folder',
  node: '/opt/row-programs/node',
  mcpEntry: '/opt/row-programs/tools.js',
  diagram: 'row-diagram',
  chatId: 'row-chat',
}
/** The words by which a turn is handed the tools: the values of their places, the words of their line, a server's command in a file. */
const WORDS_OF_TOOLS = [...TOOLS_PLACES.map((place) => VALUES[place]), '--chat-id', '--server', CHAT_TOOLS.join(','), 'mcp_servers', '"command"', '--mcp-config']

/** What the recipe starts, filled as the server fills it. */
function started(recipe: HarnessRecipe): { args: string[]; env: Record<string, string>; files: Record<string, unknown> } {
  const files = Object.fromEntries((recipe.files ?? []).map((file) => [file.path, file.text !== undefined ? fill(file.text, VALUES) : fillJson(file.json, VALUES)]))
  return { ...commandOf(recipe, false, AS_SET_UP, VALUES), files }
}
const named = (recipe: HarnessRecipe): string[] => WORDS_OF_TOOLS.filter((word) => JSON.stringify(started(recipe)).includes(word))
const builtin = (id: string): HarnessRecipe => builtinHarnesses().find((recipe) => recipe.id === id) ?? expect.fail(`no built-in recipe ${id}`)

describe('what a trial starts for a built-in recipe', () => {
  it('is asked of recipes that hand a turn the tools: these rows hold something', () => {
    const handing = builtinHarnesses().filter((recipe) => named(recipe).length > 0)
    expect(handing.map((recipe) => recipe.id)).toEqual(expect.arrayContaining(['claude', 'kiro', 'codex', 'gemini']))
  })

  it.each(builtinHarnesses().map((recipe) => [recipe.id, recipe] as const))('%s: names no file of the tools, no program of them and no address of the app', (_id, recipe) => {
    const bare = withoutTools(recipe)
    expect(named(bare)).toEqual([])
    expect(TOOLS_PLACES.filter((place) => uses(bare, place))).toEqual([])
  })

  it.each(builtinHarnesses().map((recipe) => [recipe.id, recipe] as const))('%s: is still asked the question, with every argument that is not of the tools in its place', (_id, recipe) => {
    const whole = started(recipe).args
    const bare = started(withoutTools(recipe)).args
    // What stays stays in its order, and the question is among it where the recipe hands it as an argument.
    expect(whole.filter((arg) => bare.includes(arg))).toEqual(bare)
    expect(bare.includes(VALUES.prompt)).toBe(whole.includes(VALUES.prompt))
    // No option is left without the value that was taken from it: the last word of what went was no option.
    expect(bare.at(-1)).toBe(whole.filter((arg) => !WORDS_OF_TOOLS.some((word) => arg.includes(word))).at(-1))
  })

  it('leaves Codex CLI its command without the three settings of the tools', () => {
    expect(started(withoutTools(builtin('codex'))).args).toEqual(['exec', '--skip-git-repo-check', '--sandbox', 'read-only', VALUES.prompt])
  })

  it('leaves Claude Code the word that takes no tools but those of a named file, and names no file', () => {
    const { args } = started(withoutTools(builtin('claude')))
    expect(args).toContain('--strict-mcp-config')
    expect(args).not.toContain('--mcp-config')
    expect(args[args.indexOf('--strict-mcp-config') - 1]).toBe('--include-partial-messages')
  })

  it('writes the files of Kiro CLI and of Gemini CLI with no server in them, and every other member as it was', () => {
    for (const id of ['kiro', 'gemini']) {
      const [whole] = Object.values(started(builtin(id)).files) as Array<{ mcpServers: Record<string, unknown> }>
      const [bare] = Object.values(started(withoutTools(builtin(id))).files) as Array<{ mcpServers: Record<string, unknown> }>
      expect(Object.keys(whole.mcpServers), id).toHaveLength(1)
      expect(bare, id).toEqual({ ...whole, mcpServers: {} })
    }
  })

  it('turns nothing of the recipe that a turn is started by', () => {
    for (const recipe of builtinHarnesses()) {
      const before = JSON.stringify(started(recipe))
      withoutTools(recipe)
      expect(JSON.stringify(started(recipe)), recipe.id).toBe(before)
    }
  })
})
