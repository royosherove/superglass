import { describe, expect, it } from 'vitest'
import { builtinHarnesses, parseConfig } from './harnesses'
import { listedInFolder, notInFolder } from './inFolder'

/** A recipe as a config file gives it: these keys, and whatever a case adds. */
const ofConfigFile = (more: Record<string, unknown> = {}) =>
  parseConfig({ harnesses: [{ id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text', ...more }] }).harnesses[0]

// The built-in recipes are read as data here and never started.
describe('whether the program of a recipe is started in a folder that a turn names', () => {
  it('Claude Code is; Codex CLI is not, for its own shell; Kiro CLI and Gemini CLI are not, for the files they need', () => {
    const answers = Object.fromEntries(builtinHarnesses().map((recipe) => [recipe.id, notInFolder(recipe)]))
    expect(answers).toEqual({ claude: null, codex: 'own-shell', kiro: 'needs-files', gemini: 'needs-files' })
  })

  it('a recipe of a config file is, unless it needs files written beside it', () => {
    expect(notInFolder(ofConfigFile())).toBeNull()
    expect(notInFolder(ofConfigFile({ files: [] }))).toBeNull()
    expect(notInFolder(ofConfigFile({ files: [{ path: 'settings.json', text: '{}' }] }))).toBe('needs-files')
  })
})

describe('what the list of agents says of a recipe as inFolder', () => {
  const recipes = [...builtinHarnesses(), ofConfigFile(), ofConfigFile({ id: 'mine-files', files: [{ path: 'settings.json', text: '{}' }] })]

  it('a server that answers this computer alone says true of the recipes that are started in a folder, and false of the rest', () => {
    const said = Object.fromEntries(recipes.map((recipe) => [recipe.id, listedInFolder(recipe, true)]))
    expect(said).toEqual({ claude: true, codex: false, kiro: false, gemini: false, mine: true, 'mine-files': false })
  })

  it('a server that other computers can reach says false of every recipe', () => {
    for (const recipe of recipes) expect(listedInFolder(recipe, false), recipe.id).toBe(false)
  })

  it('an agent whose recipe is not found is said false', () => {
    expect(listedInFolder(undefined, true)).toBe(false)
  })
})
