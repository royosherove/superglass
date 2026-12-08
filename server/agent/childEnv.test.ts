import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { variableNames } from '../../src/api/variables.mjs'
import { addressVariables, childEnv } from './childEnv'
import { builtinHarnesses, ownKeyVariables, withoutKeys } from './harnesses'
import type { HarnessRecipe } from './harnesses'

const MARKER = 'placeholder-marker-not-a-key-0002'
const URL = 'http://127.0.0.1:4317'
const recipes = builtinHarnesses()
const claude = recipes.find((recipe) => recipe.id === 'claude') as HarnessRecipe
const codex = recipes.find((recipe) => recipe.id === 'codex') as HarnessRecipe

describe('what an agent\'s program finds in its environment', () => {
  it('is the server\'s environment with the recipe\'s own variables and the server\'s address under every name of its variable, where no key is named', () => {
    const server = { PATH: '/bin', HOME: '/home/me', HTTPS_PROXY: 'http://proxy' }
    expect(childEnv(server, codex, [codex], { FAKE_MODEL: 'x' }, {}, URL)).toEqual({ ...server, FAKE_MODEL: 'x', ...addressVariables(URL) })
  })

  it('hands the server\'s address under every name of its variable, whatever the server\'s own environment or the recipe says under any of them', () => {
    const names = variableNames('SERVER')
    const underEach = (address: string): Record<string, string> => Object.fromEntries(names.map((name) => [name, address]))
    expect(addressVariables(URL)).toEqual(underEach(URL))
    const env = childEnv({ PATH: '/bin', ...underEach('http://127.0.0.1:1') }, codex, [codex], underEach('http://127.0.0.1:2'), underEach('http://127.0.0.1:3'), URL)
    expect(env).toEqual({ PATH: '/bin', ...underEach(URL) })
    // Reading one name is no pass: the address has a name for today's word and one for each earlier word.
    expect(names.length).toBeGreaterThan(1)
  })

  it('leaves out a variable that another recipe names as its key', () => {
    const server = { PATH: '/bin', ANTHROPIC_API_KEY: MARKER, OTHER: 'kept' }
    const env = childEnv(server, codex, recipes, {}, {}, URL)
    expect(env.ANTHROPIC_API_KEY).toBeUndefined()
    expect(JSON.stringify(env)).not.toContain(MARKER)
    expect(env.OTHER).toBe('kept')
  })

  it('keeps the variable of the recipe\'s own key', () => {
    expect(childEnv({ ANTHROPIC_API_KEY: MARKER }, claude, recipes, {}, {}, URL).ANTHROPIC_API_KEY).toBe(MARKER)
  })

  it('lets the credential of the run win over the server\'s and the recipe\'s own value', () => {
    const env = childEnv({ ANTHROPIC_API_KEY: 'from-the-server' }, claude, recipes, { ANTHROPIC_API_KEY: 'from-the-recipe' }, { ANTHROPIC_API_KEY: MARKER }, URL)
    expect(env.ANTHROPIC_API_KEY).toBe(MARKER)
  })

  it('leaves out the variable a built-in recipe names as its key where a file has taken the built-in\'s place', () => {
    const mine: HarnessRecipe = { id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text' }
    const takesTheId: HarnessRecipe = { ...mine, id: 'claude', name: 'Claude Code' }
    const inForce = [mine, takesTheId]
    expect(childEnv({ ANTHROPIC_API_KEY: MARKER, PATH: '/bin' }, takesTheId, inForce, {}, {}, URL)).toEqual({ PATH: '/bin', ...addressVariables(URL) })
    expect(childEnv({ ANTHROPIC_API_KEY: MARKER, PATH: '/bin' }, mine, inForce, {}, {}, URL)).toEqual({ PATH: '/bin', ...addressVariables(URL) })
  })

  it.each(builtinHarnesses().map((builtin) => [builtin.id, builtin] as const))('hands the built-in %s each variable that its own recipe lists as a key, and hands it to no other recipe\'s program', (_id, own) => {
    const written: HarnessRecipe = { id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text' }
    const inForce = [...recipes, written]
    expect(ownKeyVariables(own).length).toBeGreaterThan(0)
    for (const variable of ownKeyVariables(own)) {
      const server = { [variable]: MARKER }
      expect(childEnv(server, own, inForce, {}, {}, URL)[variable], variable).toBe(MARKER)
      for (const other of inForce.filter((recipe) => recipe.id !== own.id)) expect(childEnv(server, other, inForce, {}, {}, URL), `${variable} for ${other.id}`).toEqual({ ...addressVariables(URL) })
    }
  })

  it('is said by the page for each built-in agent: its row holds the variables that its recipe lists', async () => {
    const page = (await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'agent.md'), 'utf8')).split('\n')
    for (const builtin of recipes) expect(page, builtin.name).toContain(`| ${builtin.name} | ${ownKeyVariables(builtin).map((variable) => `\`${variable}\``).join(', ')} |`)
  })

  it.each(['STRAY_API_KEY', 'GITHUB_TOKEN', 'CLIENT_SECRET', 'my_api_key'])('hands no program %s, named as a key is, where no recipe lists it', (variable) => {
    for (const recipe of recipes) expect(childEnv({ [variable]: MARKER, PATH: '/bin' }, recipe, recipes, {}, {}, URL), recipe.id).toEqual({ PATH: '/bin', ...addressVariables(URL) })
  })

  it('hands it to the recipe that sets it itself, which only a named file\'s can', () => {
    expect(childEnv({ GITHUB_TOKEN: 'from-the-server' }, codex, recipes, { GITHUB_TOKEN: MARKER }, {}, URL).GITHUB_TOKEN).toBe(MARKER)
  })

  it('lets a cloud role\'s three variables through whole: the third is named as a key is, and is none by itself', () => {
    const role = { AWS_ACCESS_KEY_ID: 'id', AWS_SECRET_ACCESS_KEY: 'secret', AWS_SESSION_TOKEN: 'token' }
    for (const recipe of recipes) expect(childEnv(role, recipe, recipes, {}, {}, URL), recipe.id).toEqual({ ...role, ...addressVariables(URL) })
  })

  it('lets a container\'s token through with the address it is sent to: a program in a container asks for its role by it, and it is no key by itself', () => {
    const role = { AWS_CONTAINER_CREDENTIALS_FULL_URI: 'http://169.254.170.23/v1/credentials', AWS_CONTAINER_AUTHORIZATION_TOKEN: 'token' }
    for (const recipe of recipes) expect(childEnv(role, recipe, recipes, {}, {}, URL), recipe.id).toEqual({ ...role, ...addressVariables(URL) })
    expect(withoutKeys({ ...role, STRAY_API_KEY: MARKER })).toEqual(role)
  })

  it('compares a variable\'s name in capitals, as Windows does: a listed name in another case is the same variable', () => {
    const named: HarnessRecipe = { id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text', keyEnv: 'MY_PASS' }
    const inForce = [...recipes, named]
    // A recipe's own key under a plain name, set in another case: its own program is handed it, and no other program.
    expect(childEnv({ My_Pass: MARKER }, named, inForce, {}, {}, URL).My_Pass).toBe(MARKER)
    expect(childEnv({ My_Pass: MARKER, MY_PASS: MARKER }, codex, inForce, {}, {}, URL)).toEqual({ ...addressVariables(URL) })
    expect(withoutKeys({ My_Pass: MARKER, PATH: '/bin' }, inForce)).toEqual({ PATH: '/bin' })
    // A built-in recipe's listed name in another case: its own program, and no other's.
    expect(childEnv({ Anthropic_Auth_Token: MARKER }, claude, inForce, {}, {}, URL).Anthropic_Auth_Token).toBe(MARKER)
    expect(childEnv({ Anthropic_Auth_Token: MARKER }, codex, inForce, {}, {}, URL)).toEqual({ ...addressVariables(URL) })
    // What is part of a cloud role passes in any case.
    const role = { aws_session_token: 'token', Aws_Container_Authorization_Token: 'token' }
    expect(withoutKeys(role)).toEqual(role)
  })

  it('hands Claude Code and Codex CLI the key of their models through another cloud, and no other agent\'s program', () => {
    for (const [own, variable] of [[claude, 'ANTHROPIC_FOUNDRY_API_KEY'], [codex, 'AZURE_OPENAI_API_KEY']] as const) {
      expect(childEnv({ [variable]: MARKER }, own, recipes, {}, {}, URL)[variable], variable).toBe(MARKER)
      for (const other of recipes.filter((recipe) => recipe.id !== own.id)) expect(childEnv({ [variable]: MARKER }, other, recipes, {}, {}, URL), `${variable} for ${other.id}`).toEqual({ ...addressVariables(URL) })
    }
  })

  it('keeps that variable for a recipe that names it as its own key, which only a named file\'s can', () => {
    const named: HarnessRecipe = { id: 'claude', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text', keyEnv: 'ANTHROPIC_API_KEY' }
    expect(childEnv({ ANTHROPIC_API_KEY: MARKER }, named, [named], {}, {}, URL).ANTHROPIC_API_KEY).toBe(MARKER)
  })
})

describe('the server\'s environment without the keys in it, for a program that needs none', () => {
  it('holds back what is named as a key is, what a built-in recipe lists and what a recipe in force names, and keeps the rest', () => {
    const named: HarnessRecipe = { id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text', keyEnv: 'MINE_CREDENTIAL' }
    const server = { PATH: '/bin', HTTPS_PROXY: 'http://proxy', AWS_SESSION_TOKEN: 'token', STRAY_API_KEY: MARKER, ANTHROPIC_API_KEY: MARKER, KIRO_API_KEY: MARKER, MINE_CREDENTIAL: MARKER }
    expect(withoutKeys(server, [named])).toEqual({ PATH: '/bin', HTTPS_PROXY: 'http://proxy', AWS_SESSION_TOKEN: 'token' })
    // Where the recipes in force are not known, a variable that only such a recipe names is not known for a key.
    expect(withoutKeys(server)).toEqual({ PATH: '/bin', HTTPS_PROXY: 'http://proxy', AWS_SESSION_TOKEN: 'token', MINE_CREDENTIAL: MARKER })
  })
})
