import { describe, expect, it } from 'vitest'
import { credentialFor, waysOf } from './credentials'
import { builtinHarnesses } from './harnesses'
import type { HarnessRecipe } from './harnesses'

const MARKER = 'placeholder-marker-not-a-key-0001'
const claude = builtinHarnesses().find((recipe) => recipe.id === 'claude') as HarnessRecipe
const kiro = builtinHarnesses().find((recipe) => recipe.id === 'kiro') as HarnessRecipe
const plain: HarnessRecipe = { id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text' }

describe('the ways a recipe can get its credential', () => {
  it('are the ones it names', () => {
    expect(waysOf(claude)).toEqual(['login', 'key', 'bedrock'])
    expect(waysOf(kiro)).toEqual(['login'])
  })

  it('are its own login, and a key or Bedrock where it has the variables for them, when it names none', () => {
    expect(waysOf(plain)).toEqual(['login'])
    expect(waysOf({ ...plain, keyEnv: 'MINE_KEY', bedrock: { MINE_USE_BEDROCK: '1' } })).toEqual(['login', 'key', 'bedrock'])
  })
})

describe('the credential for a recipe, for a run', () => {
  it('is the program\'s own login, and hands nothing over, where nothing else is set', () => {
    expect(credentialFor(claude, {})).toEqual({ by: 'login', env: {} })
    expect(credentialFor(claude, { ANTHROPIC_API_KEY: '' })).toEqual({ by: 'login', env: {} })
  })

  it('is the key of the server\'s own environment, in the variable the recipe names', () => {
    expect(credentialFor(claude, { ANTHROPIC_API_KEY: MARKER })).toEqual({ by: 'key', env: { ANTHROPIC_API_KEY: MARKER } })
  })

  it('is Bedrock where the server was started through Bedrock and the recipe has it: the recipe\'s variables and no key', () => {
    expect(credentialFor(claude, { SUPERGLASS_AGENT_THROUGH: 'bedrock' })).toEqual({ by: 'bedrock', env: { CLAUDE_CODE_USE_BEDROCK: '1' } })
    expect(credentialFor(kiro, { SUPERGLASS_AGENT_THROUGH: 'bedrock' }).by).toBe('login')
  })

  it('lets a key win over Bedrock', () => {
    expect(credentialFor(claude, { SUPERGLASS_AGENT_THROUGH: 'bedrock', ANTHROPIC_API_KEY: MARKER }).by).toBe('key')
  })

  it('takes no key for a recipe that names no variable for one, whatever the environment holds', () => {
    expect(credentialFor(kiro, { ANTHROPIC_API_KEY: MARKER, KIRO_API_KEY: MARKER })).toEqual({ by: 'login', env: {} })
  })

  it('takes no key for a recipe whose ways leave the key out', () => {
    expect(credentialFor({ ...plain, keyEnv: 'MINE_KEY', signIn: ['login'] }, { MINE_KEY: MARKER })).toEqual({ by: 'login', env: {} })
  })
})
