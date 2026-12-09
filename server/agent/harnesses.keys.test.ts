import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../app'
import { builtinHarnesses, builtinKeyVariables, CONFIG_FILE, loadConfig, ownKeyVariables, parseConfig } from './harnesses'

/**
 * Where a recipe may say how its agent gets a credential (docs/agent.md, "Adding a harness" and safety rule
 * 12): in a built-in recipe or a config file somebody named when the server started, never in the workspace's
 * own `agent.json`, which also may not set a variable named as a key is.
 */

const MARKER = 'placeholder-marker-not-a-key-0006-abcdef'
const mine = (more: Record<string, unknown> = {}) => ({ id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], ...more })
const BUILTIN = builtinHarnesses().map((recipe) => recipe.id)
const NAMED_FILE = 'a file named with --agent-config or SUPERGLASS_AGENT_CONFIG when the server starts (the server then reads that file in place of this one)'
/** Which variable, said once and by its first sixty characters, and why it stops the file. */
const isAKey = (variable: string, id: string): string =>
  `The harness "${id}" sets the variable "${variable.length > 60 ? `${variable.slice(0, 60)}…` : variable}". A variable whose name ends in _API_KEY, _TOKEN or _SECRET is taken for a key, and the workspace's own agent.json holds none: it travels with the diagrams. `
/** What a recipe of a named file may say, and whose program the variable then reaches. */
const THERE = 'There a recipe may set it, or name it as its "keyEnv" and find it set where the server is started: either way it reaches the program of a recipe that names it, and no other agent\'s.'
/** The sentence for a variable named as a key is: which, why, what to take out, and the file to name. */
const refusal = (variable: string, id = 'mine'): string => `${isAKey(variable, id)}Take the variable out of this file, and move what this file says to ${NAMED_FILE}. ${THERE}`
/** The same where the recipe has the id of a built-in one whose own list has the variable: the short road comes first. */
const shortRoad = (variable: string, id: string, name: string): string =>
  `${isAKey(variable, id)}Take the variable out of this file and set it where the server is started: the program of the built-in ${name} is handed it, and no other agent's. ` +
  `This file's own recipe "${id}" stands in the built-in one's place and is handed no key: take the recipe out too, or move what this file says to ${NAMED_FILE}. ${THERE}`

let folder: string
let count = 0

/** A config file with these recipes: its path. */
async function written(harnesses: unknown[]): Promise<string> {
  const file = path.join(folder, `agent-${++count}.json`)
  await writeFile(file, JSON.stringify({ harnesses }))
  return file
}

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'arch3d-keys-'))
})

afterAll(async () => {
  await rm(folder, { recursive: true, force: true })
})

describe('the workspace\'s own agent.json', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(['SOME_API_KEY', 'GITHUB_TOKEN', 'CLIENT_SECRET', 'my_api_key', 'ANTHROPIC_API_KEY'])('is not used where a recipe sets %s: the sentence names the variable, why, and what to do instead', async (variable) => {
    const file = await written([mine({ env: { [variable]: MARKER } })])
    const config = await loadConfig(file)
    expect(config.harnesses.map((recipe) => recipe.id)).toEqual(BUILTIN)
    expect(config.error).toBe(`${file} is not used: ${refusal(variable)}`)
  })

  it.each(['model', 'effort'] as const)('is not used where its list of %s sets such a variable', async (kind) => {
    const config = await loadConfig(await written([mine({ [kind]: { options: [{ id: 'one' }], args: [`--${kind}`, `{${kind}}`], env: { OPENAI_API_KEY: MARKER } } })]))
    expect(config.harnesses.map((recipe) => recipe.id)).toEqual(BUILTIN)
    expect(config.error).toContain(refusal('OPENAI_API_KEY'))
  })

  it('is not used where a recipe sets the variable a built-in recipe names for its key: each is named as a key is', async () => {
    const variables = builtinKeyVariables()
    expect(variables).toContain('ANTHROPIC_API_KEY')
    for (const variable of variables) expect((await loadConfig(await written([mine({ env: { [variable]: MARKER } })]))).error, variable).toContain(refusal(variable))
  })

  it.each(builtinHarnesses().flatMap((builtin) => ownKeyVariables(builtin).map((variable) => [builtin.id, variable, builtin.name] as const)))(
    'names the short road first where a recipe with the built-in id %s sets %s, which that built-in recipe lists as its own',
    async (id, variable, name) => {
      const config = await loadConfig(await written([mine({ id, env: { [variable]: MARKER } })]))
      expect(config.error).toContain(shortRoad(variable, id, name))
      expect(config.error).not.toContain(MARKER)
    },
  )

  it('names the file alone where the recipe has a built-in id and the variable is on another built-in\'s list', async () => {
    expect((await loadConfig(await written([mine({ id: 'kiro', env: { ANTHROPIC_API_KEY: MARKER } })]))).error).toContain(refusal('ANTHROPIC_API_KEY', 'kiro'))
  })

  it('says the value of such a variable in no sentence, in no answer of the list and in no line the server writes', async () => {
    const workspace = path.join(folder, 'diagrams')
    await mkdir(workspace, { recursive: true })
    await writeFile(path.join(workspace, CONFIG_FILE), JSON.stringify({ harnesses: [mine({ env: { GITHUB_TOKEN: MARKER }, model: { options: [{ id: 'one' }], args: ['--model', '{model}'], env: { MODEL_SECRET: MARKER } } })] }))
    const lines: string[] = []
    for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...said: unknown[]) => void lines.push(said.map(String).join(' ')))
    const server = await startServer({ dir: workspace, port: 0, appDir: path.join(folder, 'app') })
    try {
      const answer = await (await fetch(`${server.url}/api/agent/harnesses`)).text()
      expect((JSON.parse(answer) as { configError: string }).configError).toContain('sets the variable "GITHUB_TOKEN".')
      expect(answer).not.toContain(MARKER)
      expect((JSON.parse(answer) as { harnesses: Array<{ id: string }> }).harnesses.map((harness) => harness.id)).toEqual(BUILTIN)
    } finally {
      await server.close()
    }
    expect((await loadConfig(path.join(workspace, CONFIG_FILE))).error).not.toContain(MARKER)
    expect(lines.join('\n')).not.toContain(MARKER)
  })

  it.each([
    ['keyEnv', { keyEnv: 'MINE_KEY' }],
    ['signIn', { signIn: ['login'] }],
    ['bedrock', { bedrock: { MINE_USE_BEDROCK: '1' } }],
  ])('is not used where a recipe carries "%s", and names the field', async (field, more) => {
    const config = await loadConfig(await written([mine(more)]))
    expect(config.harnesses.map((recipe) => recipe.id)).toEqual(BUILTIN)
    expect(config.error).toContain(`The harness "mine": "${field}" says where a key comes from, and is read only from a file named with --agent-config or SUPERGLASS_AGENT_CONFIG when the server starts, never from the workspace's own agent.json.`)
  })

  it('still takes a recipe that sets variables named otherwise, and one that says "signedOut" and "untested"', async () => {
    const config = await loadConfig(await written([mine({ env: { MINE_MODE: 'quiet', TOKENS_MOST: '100', API_KEY_FILE: 'key.txt', AWS_SECRET_ACCESS_KEY: MARKER, AWS_BEARER_TOKEN_BEDROCK: MARKER, ['N'.repeat(200)]: 'the longest name' }, untested: true, signedOut: { args: ['whoami'], says: 'Nobody Here', note: 'Sign in first.' } })]))
    expect(config.error).toBeUndefined()
    expect(config.harnesses.at(-1)).toMatchObject({ id: 'mine', untested: true, signedOut: { args: ['whoami'], says: 'nobody here', note: 'Sign in first.' } })
  })

  it('says a name of 200 characters once, by its first sixty, and takes no longer name for a variable: the sentence has a bound', async () => {
    const longest = `${'N'.repeat(194)}_TOKEN`
    const file = await written([mine({ env: { [longest]: MARKER } })])
    const { error } = await loadConfig(file)
    expect(error).toBe(`${file} is not used: ${refusal(longest)}`)
    expect(error).not.toContain('N'.repeat(61))
    const tooLong = `N${longest}`
    const one = { options: [{ id: 'one' }] }
    for (const more of [{ env: { [tooLong]: MARKER } }, { model: { ...one, args: ['{model}'], env: { [tooLong]: MARKER } } }, { effort: { ...one, args: ['{effort}'], env: { [tooLong]: MARKER } } }]) {
      const error = (await loadConfig(await written([mine(more)]))).error
      expect(error, Object.keys(more)[0]).toContain('variable names')
      expect(error, Object.keys(more)[0]).not.toContain(tooLong)
    }
    for (const more of [{ keyEnv: tooLong }, { bedrock: { [tooLong]: '1' } }]) expect(() => parseConfig({ harnesses: [mine(more)] }, 'named'), Object.keys(more)[0]).toThrow()
  })

  it.each([
    ['without its quotation marks', (value: string) => `{ "harnesses": [{ "id": "mine", "program": "mine", "args": ["{prompt}"], "env": { "GITHUB_TOKEN": ${value} } }] }`],
    ['in single quotation marks', (value: string) => `{ "harnesses": [{ "id": "mine", "program": "mine", "args": ["{prompt}"], "env": { "GITHUB_TOKEN": '${value}' } }] }`],
  ])('says no character of a value that was written %s: a mistake of JSON is said without the file\'s own text', async (_how, text) => {
    // Letters that stand in no path and in no sentence of this server, so that one of them said back is seen.
    const value = 'ÞÆÐÞÆÐÞÆÐÞÆÐÞÆÐÞÆÐ'
    const file = path.join(folder, `agent-${++count}.json`)
    await writeFile(file, text(value))
    for (const namedWith of [undefined, '--agent-config']) {
      const error = (await loadConfig(file, namedWith)).error ?? ''
      expect(error.startsWith(`${file} is not used: It is not valid JSON`)).toBe(true)
      for (const letter of new Set(value)) expect(error, letter).not.toContain(letter)
    }
  })

  it('says where a mistake of JSON is, where the reader says it', async () => {
    const file = path.join(folder, `agent-${++count}.json`)
    await writeFile(file, '{\n  "harnesses": [\n    { "id": "mine" "program": "mine" }\n  ]\n}')
    expect((await loadConfig(file)).error).toBe(`${file} is not used: It is not valid JSON: the mistake is at line 3, column 20.`)
    await writeFile(file, '')
    expect((await loadConfig(file)).error).toBe(`${file} is not used: It is not valid JSON.`)
  })

  it('gives a recipe that takes the id of Claude Code none of its ways to a key', async () => {
    const config = await loadConfig(await written([mine({ id: 'claude' })]))
    const claude = config.harnesses.find((recipe) => recipe.id === 'claude')
    expect(claude?.program).toBe('mine')
    expect(claude?.keyEnv).toBeUndefined()
    expect(claude?.bedrock).toBeUndefined()
    expect(claude?.signIn).toBeUndefined()
  })
})

describe('a config file somebody named', () => {
  it.each(['--agent-config', 'SUPERGLASS_AGENT_CONFIG'])('may say where a key comes from, and may set a variable named as a key is (%s)', async (namedWith) => {
    const config = await loadConfig(await written([mine({ keyEnv: 'MINE_KEY', bedrock: { MINE_USE_BEDROCK: '1' }, signIn: ['key', 'bedrock'], env: { SOME_API_KEY: MARKER } })]), namedWith)
    expect(config.error).toBeUndefined()
    expect(config.harnesses.at(-1)).toMatchObject({ id: 'mine', keyEnv: 'MINE_KEY', bedrock: { MINE_USE_BEDROCK: '1' }, signIn: ['key', 'bedrock'] })
  })

  it.each([
    [{ signIn: ['key'] }, '"signIn" names "key", so "keyEnv" must name the variable the key travels in.'],
    [{ signIn: ['bedrock'] }, '"signIn" names "bedrock", so "bedrock" must hold the variables that switch it on.'],
    [{ signIn: ['login'], keyEnv: 'MINE_KEY' }, '"keyEnv" names a variable for a key, so "signIn" must name "key" too, or be left out.'],
    [{ signIn: [] }, '"signIn" must be a list of one or more of login, key, bedrock, each once.'],
    [{ signIn: ['login', 'login'] }, '"signIn" must be a list of one or more of login, key, bedrock, each once.'],
    [{ signIn: ['password'] }, '"signIn" must be a list of one or more of login, key, bedrock, each once.'],
    [{ keyEnv: 'NOT A NAME' }, '"keyEnv" must be the name of the variable its key travels in.'],
    [{ bedrock: {} }, '"bedrock" must map 1 to 20 variable names to strings: what makes the program ask Amazon Bedrock.'],
    [{ untested: 3 }, '"untested" must be true, false or one sentence of up to 300 characters on how far it was tried.'],
    [{ signedOut: { args: ['whoami'] } }, '"signedOut" must be { "args", "says", "note" }: the arguments that ask who is signed in, words of its answer when nobody is, and the note to show then.'],
    [{ signedOut: { args: ['whoami'], says: 'nobody', note: 'Sign in first.', shell: true } }, '"signedOut" has a field this server does not know: "shell". The fields are args, says and note.'],
  ])('refuses %j with a sentence', (more, sentence) => {
    expect(() => parseConfig({ harnesses: [mine(more)] }, 'named')).toThrow(`The harness "mine": ${sentence}`)
  })

  it('reads "untested": false as a recipe that says nothing of it', () => {
    expect(parseConfig({ harnesses: [mine({ untested: false })] }, 'named').harnesses).toEqual([{ id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text' }])
  })
})

describe('the built-in recipes', () => {
  const builtin = (id: string) => builtinHarnesses().find((recipe) => recipe.id === id)

  it('give Claude Code its own login, a key in ANTHROPIC_API_KEY and Amazon Bedrock', () => {
    expect(builtin('claude')).toMatchObject({ signIn: ['login', 'key', 'bedrock'], keyEnv: 'ANTHROPIC_API_KEY', bedrock: { CLAUDE_CODE_USE_BEDROCK: '1' } })
  })

  it('give Claude Code no check of who is signed in: it would start the program once more wherever a list is read', () => {
    expect(builtin('claude')?.signedOut).toBeUndefined()
  })

  it('give Kiro CLI and Codex CLI their own login alone, and no variable for a key: neither program was there to be read', () => {
    for (const id of ['kiro', 'codex']) {
      expect(builtin(id)?.signIn, id).toEqual(['login'])
      expect(builtin(id)?.keyEnv, id).toBeUndefined()
      expect(builtin(id)?.bedrock, id).toBeUndefined()
    }
  })
})
