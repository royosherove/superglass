import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { AS_SET_UP, builtinHarnesses, chooseOption, commandOf, fill, loadConfig, parseConfig } from './harnesses'
import type { HarnessRecipe, PlaceValues } from './harnesses'
import { DETECT_ANEW_FOR_MS } from './index'
import { rowClock } from './testing/clock'

/**
 * The model and the effort of a turn (docs/agent.md, "Choosing the agent, the model and the effort"): what a
 * recipe offers, how a chosen option reaches the program, and that a request can only ever name an option of
 * the recipe's own list. First the pure half (harnesses.ts), then a real server with the fake harness defined
 * in a workspace's `agent.json`, as a person would define theirs: everything over HTTP, as the chat does it.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')

const VALUES: PlaceValues = {
  prompt: 'PROMPT',
  systemPrompt: 'SYSTEM',
  mcpConfig: '/work/mcp.json',
  session: 'S-1',
  serverUrl: 'http://127.0.0.1:4317',
  workdir: '/work',
  node: '/usr/bin/node',
  mcpEntry: '/app/mcp.js',
  diagram: 'flow',
  chatId: 'c1',
}

/** What a request may try to pass off as an id: none of these is on any list. */
const HOSTILE: Array<[string, unknown]> = [
  ['an id that is not on the list', 'gpt-9'],
  ['an id that begins with a dash', '--dangerously-skip-permissions'],
  ['a single dash and a letter', '-p'],
  ['an id with a space', 'opus --dangerously-skip-permissions'],
  ['an id with a quote', 'opus"; rm -rf ~; "'],
  ['an id with a single quote', "opus' --x '"],
  ['an id with a line break', 'opus\n--dangerously-skip-permissions'],
  ['an id of 500 letters', 'a'.repeat(500)],
  ['an empty id', ''],
  ['a list of ids', ['opus']],
  ['an object', { id: 'opus' }],
  ['a number', 7],
  ['true', true],
]

const claude = (): HarnessRecipe => builtinHarnesses().find((recipe) => recipe.id === 'claude') as HarnessRecipe

describe('what the built-in recipes offer', () => {
  it('Claude Code: the three aliases its help names, and its five levels of effort', () => {
    const recipe = claude()
    expect(recipe.model).toEqual({
      options: [
        { id: 'fable', name: 'Fable' },
        { id: 'opus', name: 'Opus' },
        { id: 'sonnet', name: 'Sonnet' },
      ],
      args: ['--model', '{model}'],
    })
    expect(recipe.effort?.options.map((option) => option.id)).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    expect(recipe.effort?.options.map((option) => option.name)).toEqual(['Low', 'Medium', 'High', 'Extra high', 'Max'])
    expect(recipe.effort?.args).toEqual(['--effort', '{effort}'])
  })

  it('the programs whose command line nobody here has read offer no choice: never a control that does nothing', () => {
    for (const id of ['kiro', 'codex', 'gemini']) {
      const recipe = builtinHarnesses().find((item) => item.id === id) as HarnessRecipe
      expect(recipe.model, id).toBeUndefined()
      expect(recipe.effort, id).toBeUndefined()
    }
  })
})

describe('the command of a turn', () => {
  it('"as it is set up" is the recipe\'s own command, argument for argument, for every built-in recipe', () => {
    for (const recipe of builtinHarnesses()) {
      const first = commandOf(recipe, false, AS_SET_UP, VALUES)
      expect(first.args, recipe.id).toEqual(recipe.args.map((arg) => fill(arg, VALUES)))
      expect(first.env, recipe.id).toEqual(recipe.env ?? {})
      const later = commandOf(recipe, true, AS_SET_UP, VALUES)
      expect(later.args, recipe.id).toEqual((recipe.resumeArgs ?? recipe.args).map((arg) => fill(arg, VALUES)))
    }
    // And by the letter, for the one that has lists: nothing of a model or an effort is in it.
    const { args } = commandOf(claude(), false, AS_SET_UP, VALUES)
    expect(args.slice(-2)).toEqual(['--session-id', 'S-1'])
    expect(args).not.toContain('--model')
    expect(args).not.toContain('--effort')
  })

  it('a chosen model and effort follow the recipe\'s own arguments, on a first turn and on one that resumes', () => {
    const recipe = claude()
    const chosen = { model: { id: 'opus', name: 'Opus' }, effort: { id: 'high', name: 'High' } }
    const own = recipe.args.map((arg) => fill(arg, VALUES))
    expect(commandOf(recipe, false, chosen, VALUES).args).toEqual([...own, '--model', 'opus', '--effort', 'high'])
    expect(commandOf(recipe, true, chosen, VALUES).args.slice(-6)).toEqual(['--resume', 'S-1', '--model', 'opus', '--effort', 'high'])
    // One of the two alone.
    expect(commandOf(recipe, false, { model: null, effort: { id: 'max', name: 'Max' } }, VALUES).args).toEqual([...own, '--effort', 'max'])
    expect(commandOf(recipe, false, { model: { id: 'sonnet', name: 'Sonnet' }, effort: null }, VALUES).args).toEqual([...own, '--model', 'sonnet'])
    // The environment is the recipe's own: Claude Code's lists travel as arguments.
    expect(commandOf(recipe, false, chosen, VALUES).env).toEqual({ CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' })
  })

  it('a recipe says where a list\'s arguments go, and a list can travel in the environment', () => {
    const recipe: HarnessRecipe = {
      id: 'mine',
      name: 'Mine',
      program: 'mine',
      args: ['run', '{modelArgs}', '--session', '{session}', '{prompt}'],
      output: 'text',
      env: { MINE_HOME: '{workdir}' },
      model: { options: [{ id: 'm-1', name: 'One' }], args: ['-c', 'model={model:json}'] },
      effort: { options: [{ id: 'deep', name: 'Deep' }], env: { MINE_EFFORT: '{effort}', MINE_EFFORT_JSON: '{effort:json}' } },
    }
    const chosen = { model: { id: 'm-1', name: 'One' }, effort: { id: 'deep', name: 'Deep' } }
    expect(commandOf(recipe, false, chosen, VALUES)).toEqual({
      args: ['run', '-c', 'model="m-1"', '--session', 'S-1', 'PROMPT'],
      env: { MINE_HOME: '/work', MINE_EFFORT: 'deep', MINE_EFFORT_JSON: '"deep"' },
    })
    // Nothing chosen: the place for the arguments is gone with them, and no variable is set.
    expect(commandOf(recipe, false, AS_SET_UP, VALUES)).toEqual({ args: ['run', '--session', 'S-1', 'PROMPT'], env: { MINE_HOME: '/work' } })
    // A place written twice takes the arguments once.
    expect(commandOf({ ...recipe, args: ['{modelArgs}', 'run', '{modelArgs}', '{prompt}'] }, false, chosen, VALUES).args).toEqual(['-c', 'model="m-1"', 'run', 'PROMPT'])
  })

  it('a prompt that names the places of a list stays a prompt', () => {
    const recipe: HarnessRecipe = { id: 'p', name: 'P', program: 'p', args: ['{prompt}'], output: 'text', model: { options: [{ id: 'm', name: 'M' }], args: ['--model', '{model}'] } }
    const values = { ...VALUES, prompt: 'say {modelArgs} and {model} and {effort}' }
    expect(commandOf(recipe, false, { model: { id: 'm', name: 'M' }, effort: null }, values).args).toEqual(['say {modelArgs} and {model} and {effort}', '--model', 'm'])
  })
})

describe('the look-up between a request and a command', () => {
  it('nothing named is "as it is set up", and an id of the list is the list\'s own option', () => {
    const recipe = claude()
    expect(chooseOption(recipe, 'model', undefined)).toEqual({ option: null })
    expect(chooseOption(recipe, 'effort', null)).toEqual({ option: null })
    const found = chooseOption(recipe, 'model', 'opus')
    // The very object of the recipe's list: what reaches the program is the recipe's string.
    expect('option' in found && found.option).toBe(recipe.model?.options[1])
    expect(chooseOption(recipe, 'effort', 'xhigh')).toEqual({ option: { id: 'xhigh', name: 'Extra high' } })
  })

  it.each(HOSTILE)('refuses %s, for a model and for an effort, with a sentence that says which', (_what, wanted) => {
    const recipe = claude()
    for (const kind of ['model', 'effort'] as const) {
      const answer = chooseOption(recipe, kind, wanted)
      expect('error' in answer, kind).toBe(true)
      const error = 'error' in answer ? answer.error : ''
      expect(error).toContain('Claude Code')
      expect(error).toContain(kind === 'model' ? 'fable, opus and sonnet' : 'low, medium, high, xhigh and max')
      expect(error).toContain(`leave "${kind}" out`)
      // One line, and never the whole of a long id.
      expect(error).not.toMatch(/[\r\n]/)
      expect(error.length).toBeLessThan(260)
    }
  })

  it('says the id back as one short line', () => {
    const recipe = claude()
    expect(chooseOption(recipe, 'model', 'gpt-9')).toEqual({
      error: 'Claude Code has no model called "gpt-9". Its models are fable, opus and sonnet. Or leave "model" out and it answers with the model it is set up with.',
    })
    expect(chooseOption(recipe, 'effort', 'opus\n--x')).toEqual({
      error: 'Claude Code has no effort called "opus --x". Its efforts are low, medium, high, xhigh and max. Or leave "effort" out and it answers with the effort it is set up with.',
    })
    const long = chooseOption(recipe, 'model', 'a'.repeat(500))
    expect('error' in long && long.error).toContain(`"${'a'.repeat(39)}…"`)
  })

  it('never names as missing an id that it then lists: what stands around an id is said', () => {
    const recipe = claude()
    const around = ': an id is compared as it is written, and this one has a space, a tab or a line break around it'
    const rest = '. Its models are fable, opus and sonnet. Or leave "model" out and it answers with the model it is set up with.'
    // Refused all the same: the list's own id is the only thing that passes.
    expect(chooseOption(recipe, 'model', 'opus ')).toEqual({ error: `Claude Code has no model called "opus "${around}${rest}` })
    expect(chooseOption(recipe, 'model', ' opus')).toEqual({ error: `Claude Code has no model called " opus"${around}${rest}` })
    expect(chooseOption(recipe, 'model', 'opus\n')).toEqual({ error: `Claude Code has no model called "opus "${around}${rest}` })
    expect(chooseOption(recipe, 'model', '\topus')).toEqual({ error: `Claude Code has no model called " opus"${around}${rest}` })
    // An id that is on no list either way is said back as it came, its ends between the quotes.
    expect(chooseOption(recipe, 'model', 'gpt-9 ')).toEqual({ error: `Claude Code has no model called "gpt-9 "${rest}` })
    expect(chooseOption(recipe, 'model', '   ')).toEqual({ error: `Claude Code has no model called "   "${rest}` })
    expect(chooseOption(recipe, 'effort', 'high ')).toEqual({
      error: `Claude Code has no effort called "high "${around}. Its efforts are low, medium, high, xhigh and max. Or leave "effort" out and it answers with the effort it is set up with.`,
    })
  })

  it('a recipe with no list takes no id at all', () => {
    const codex = builtinHarnesses().find((recipe) => recipe.id === 'codex') as HarnessRecipe
    expect(chooseOption(codex, 'model', 'gpt-5')).toEqual({ error: 'Codex CLI offers no choice of model: leave "model" out and it answers with the model it is set up with.' })
    expect(chooseOption(codex, 'effort', 'high')).toEqual({ error: 'Codex CLI offers no choice of effort: leave "effort" out and it answers with the effort it is set up with.' })
    expect(chooseOption(codex, 'model', undefined)).toEqual({ option: null })
  })
})

describe('the lists in agent.json', () => {
  const recipe = (more: Record<string, unknown>): unknown => ({ harnesses: [{ id: 'mine', program: 'mine', args: ['{prompt}'], ...more }] })

  it('reads a list of models and a list of efforts for a recipe of its own', () => {
    const parsed = parseConfig(
      recipe({
        model: { options: [{ id: 'gpt-5.2-codex', name: 'GPT 5.2' }, { id: 'us.example.model-v1:0' }, { id: 'opus[1m]', name: ' Opus, long ' }], args: ['--model', '{model}'] },
        effort: { options: [{ id: 'low', name: 'Low' }], env: { MINE_EFFORT: '{effort}' } },
      }),
    )
    expect(parsed.harnesses[0].model).toEqual({
      options: [
        { id: 'gpt-5.2-codex', name: 'GPT 5.2' },
        // An option without a name is read by its id.
        { id: 'us.example.model-v1:0', name: 'us.example.model-v1:0' },
        { id: 'opus[1m]', name: 'Opus, long' },
      ],
      args: ['--model', '{model}'],
    })
    expect(parsed.harnesses[0].effort).toEqual({ options: [{ id: 'low', name: 'Low' }], env: { MINE_EFFORT: '{effort}' } })
  })

  it.each(HOSTILE.filter(([, id]) => id !== 'gpt-9'))('refuses %s as the id of an option', (_what, id) => {
    const model = { options: [{ id, name: 'X' }], args: ['--model', '{model}'] }
    expect(() => parseConfig(recipe({ model }))).toThrow(/The harness "mine": "model"\.options: an option's "id" must be the program's own word for it: 1 to 120 letters, digits and \. _ : \/ @ \+ \[ \] -, starting with a letter or a digit; not /)
    expect(() => parseConfig({ models: { claude: [{ id, name: 'X' }] } })).toThrow(/"models": the list for "claude": an option's "id" must be/)
  })

  it('says a hostile id back cut short and on one line', () => {
    const tried = (id: string): string => {
      try {
        parseConfig({ models: { claude: [{ id }] } })
      } catch (error) {
        return (error as Error).message
      }
      return ''
    }
    expect(tried('a'.repeat(500))).toContain(`not "${'a'.repeat(60)}…".`)
    expect(tried('x\n--y')).toContain('not "x\\n--y".')
    expect(tried('x\n--y')).not.toContain('\n')
  })

  it('refuses a list that is not one, in words', () => {
    const args = ['--model', '{model}']
    const good = { options: [{ id: 'a', name: 'A' }], args }
    expect(() => parseConfig(recipe({ model: [] }))).toThrow(/"model" must be an object: \{ "options", "args" \} or \{ "options", "env" \}/)
    expect(() => parseConfig(recipe({ model: { args } }))).toThrow(/"model"\.options must be a list of 1 to 50 options/)
    expect(() => parseConfig(recipe({ model: { options: [], args } }))).toThrow(/must be a list of 1 to 50 options/)
    expect(() => parseConfig(recipe({ model: { options: Array.from({ length: 51 }, (_item, index) => ({ id: `m${index}` })), args } }))).toThrow(/1 to 50 options/)
    expect(() => parseConfig(recipe({ model: { ...good, shell: true } }))).toThrow(/does not know: "shell"\. The fields are options, args and env/)
    expect(() => parseConfig(recipe({ model: { options: [{ id: 'a', value: '--x' }], args } }))).toThrow(/an option has a field this server does not know: "value"/)
    expect(() => parseConfig(recipe({ model: { options: [{ id: 'a' }, { id: 'a' }], args } }))).toThrow(/two options have the id "a"/)
    expect(() => parseConfig(recipe({ model: { options: [{ id: 'a', name: 'two\nlines' }], args } }))).toThrow(/the "name" of the option "a" must be one line of up to 60 characters/)
    expect(() => parseConfig(recipe({ model: { options: [{ id: 'a', name: 'x'.repeat(61) }], args } }))).toThrow(/up to 60 characters/)
    expect(() => parseConfig(recipe({ effort: { options: [{ id: 'a' }], env: { 'NOT A NAME': '{effort}' } } }))).toThrow(/"effort"\.env must map at most 20 variable names to strings/)
    expect(() => parseConfig(recipe({ effort: { options: [{ id: 'a' }], args: ['--effort', 7] } }))).toThrow(/"effort"\.args must be a list of at most 20 strings/)
  })

  it('refuses a list that would reach the program nowhere, and a place that is in the wrong list', () => {
    expect(() => parseConfig(recipe({ model: { options: [{ id: 'a' }] } }))).toThrow(/"model" has no place for the chosen option: put \{model\} in its "args" or in a value of its "env"/)
    expect(() => parseConfig(recipe({ model: { options: [{ id: 'a' }], args: ['--model', 'always-this'] } }))).toThrow(/has no place for the chosen option/)
    // The effort's place in the model's list carries nothing.
    expect(() => parseConfig(recipe({ model: { options: [{ id: 'a' }], args: ['--model', '{effort}'] } }))).toThrow(/has no place for the chosen option: put \{model\}/)
    expect(() => parseConfig(recipe({ args: ['--model', '{model}', '{prompt}'] }))).toThrow(/\{model\} is a place of the "model" list's own "args" and "env"\. In the recipe's arguments write \{modelArgs\}/)
    expect(() => parseConfig(recipe({ args: ['{effortArgs}', '{prompt}'] }))).toThrow(/\{effortArgs\} is among its arguments, but it has no "effort" list/)
  })

  it('"models" adds to the list of a harness that has one: a built-in one, or one of the file', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'arch3d-choices-'))
    const file = path.join(folder, 'agent.json')
    try {
      await writeFile(file, JSON.stringify({ models: { claude: [{ id: 'claude-opus-4-7', name: 'Opus 4.7' }, { id: 'opus', name: 'Opus, the newest' }] } }))
      const config = await loadConfig(file)
      expect(config.error).toBeUndefined()
      expect(config.harnesses.find((item) => item.id === 'claude')?.model).toEqual({
        options: [
          { id: 'fable', name: 'Fable' },
          // A model the list has takes the name given, and keeps its place.
          { id: 'opus', name: 'Opus, the newest' },
          { id: 'sonnet', name: 'Sonnet' },
          { id: 'claude-opus-4-7', name: 'Opus 4.7' },
        ],
        args: ['--model', '{model}'],
      })
      // The built-in list itself is as it was: the next reading of the file starts from it.
      expect(claude().model?.options).toHaveLength(3)

      // A harness with no list of models has no way to pass one on; a harness that is not there has nothing.
      await writeFile(file, JSON.stringify({ models: { codex: [{ id: 'gpt-5' }] } }))
      expect((await loadConfig(file)).error).toBe(`${file} is not used: "models" names "codex", which has no list of models to add to. Give it one in "harnesses": "model": { "options", "args" }.`)
      await writeFile(file, JSON.stringify({ models: { nobody: [{ id: 'gpt-5' }] } }))
      const none = await loadConfig(file)
      expect(none.error).toBe(`${file} is not used: "models" names a harness that is not there: "nobody".`)
      // The built-in recipes still work, with their own lists.
      expect(none.harnesses.find((item) => item.id === 'claude')?.model?.options.map((option) => option.id)).toEqual(['fable', 'opus', 'sonnet'])

      await writeFile(file, JSON.stringify({ models: [] }))
      expect((await loadConfig(file)).error).toMatch(/"models" must be an object: the id of a harness, then the models to add to its list/)
      // A key that is no id of a harness is said, not passed over: "__proto__" above all, written as the file would.
      await writeFile(file, '{ "models": { "__proto__": [{ "id": "x" }] } }')
      expect((await loadConfig(file)).error).toBe(`${file} is not used: "models" is read by the id of a harness (lower-case letters, digits, "-" and "_"); "__proto__" is not one.`)
      await writeFile(file, JSON.stringify({ models: { 'Claude Code': [{ id: 'x' }] } }))
      expect((await loadConfig(file)).error).toContain('"Claude Code" is not one.')
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })
})

/* ------------------------------------------------------------------ over HTTP */

let root: string
let running: RunningServer
let base: string

const MODEL = { options: [{ id: 'small', name: 'Small' }, { id: 'large-2', name: 'Large 2' }], args: ['--model', '{model}'] }
const EFFORT = { options: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], env: { FAKE_EFFORT: '{effort}' } }

const CONFIG = {
  default: 'fake',
  models: { claude: [{ id: 'claude-opus-4-7', name: 'Opus 4.7' }] },
  harnesses: [
    {
      id: 'fake',
      name: 'Fake agent',
      program: process.execPath,
      args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'],
      resumeArgs: [FAKE, '--resume', '{session}'],
      stdin: 'prompt',
      output: 'claude-stream-json',
      model: MODEL,
      effort: EFFORT,
    },
    // The model's arguments in front of the prompt, where this program wants its options.
    { id: 'fake-text', name: 'Fake text agent', program: process.execPath, args: [FAKE, '{modelArgs}', '--text', '{prompt}'], output: 'text', model: MODEL },
    { id: 'fake-plain', name: 'Plain agent', program: process.execPath, args: [FAKE, '--text', '{prompt}'], output: 'text' },
  ],
}

async function serve(folder: string, config: unknown): Promise<RunningServer> {
  const appDir = path.join(folder, 'app')
  const diagrams = path.join(folder, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await writeFile(path.join(diagrams, 'agent.json'), JSON.stringify(config))
  const server = await startServer({ dir: diagrams, port: 0, appDir })
  await server.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
  return server
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-choices-'))
  running = await serve(root, CONFIG)
  base = running.url
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

interface Answer {
  status: number
  body: any
}

async function call(method: string, pathname: string, body?: unknown, at: string = base): Promise<Answer> {
  const response = await fetch(at + pathname, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

/** Sends a message and waits for the turn to end; resolves with what the agent said. */
async function ask(chatId: string, body: Record<string, unknown>): Promise<string> {
  const started = await call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', message: 'fake:started', ...body })
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  const deadline = Date.now() + 15_000
  for (;;) {
    const chat = await call('GET', `/api/agent/chats/${chatId}`)
    if (chat.status === 200 && chat.body.running === null) return chat.body.turns.at(-1).text as string
    if (Date.now() > deadline) throw new Error(`Timed out waiting for chat ${chatId} to finish.`)
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
}

/** What the fake harness says it was started with. */
function startedWith(text: string): { args: string[]; env: Record<string, string> } {
  const args = /^ARGS (.*)$/m.exec(text)?.[1]
  const env = /^ENV (.*)$/m.exec(text)?.[1]
  if (args === undefined || env === undefined) throw new Error(`The fake harness did not say how it was started: ${text}`)
  return { args: JSON.parse(args) as string[], env: JSON.parse(env) as Record<string, string> }
}

describe('GET /api/agent/harnesses with lists', () => {
  it('says what a person may choose for each harness, by id and by name, and nothing of how it is passed on', async () => {
    const { status, body } = await call('GET', '/api/agent/harnesses')
    expect(status).toBe(200)
    expect(body.configError).toBeUndefined()
    const byId = Object.fromEntries(body.harnesses.map((harness: { id: string }) => [harness.id, harness]))
    expect(byId.fake.models).toEqual([{ id: 'small', name: 'Small' }, { id: 'large-2', name: 'Large 2' }])
    expect(byId.fake.efforts).toEqual([{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }])
    expect(byId['fake-text'].models).toHaveLength(2)
    expect(byId['fake-text'].efforts).toBeUndefined()
    // A harness with no list has no such field: the chat shows no select for it.
    for (const id of ['fake-plain', 'kiro', 'codex', 'gemini']) {
      expect(byId[id].models, id).toBeUndefined()
      expect(byId[id].efforts, id).toBeUndefined()
    }
    // Claude Code's own list, with the model this workspace's file adds at its end.
    expect(byId.claude.models).toEqual([
      { id: 'fable', name: 'Fable' },
      { id: 'opus', name: 'Opus' },
      { id: 'sonnet', name: 'Sonnet' },
      { id: 'claude-opus-4-7', name: 'Opus 4.7' },
    ])
    expect(byId.claude.efforts.map((option: { id: string }) => option.id)).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    const text = JSON.stringify(body)
    for (const secret of ['--model', '--effort', '{model}', 'FAKE_EFFORT', FAKE]) expect(text, secret).not.toContain(secret)
  })
})

describe('GET /api/agent/harnesses for an agent nobody is signed in to', () => {
  // A program named kiro-cli that answers the sign-in check as Kiro CLI does when nobody is signed in. A shell
  // script, so not on Windows; the detection itself is tried everywhere, in agent.test.ts.
  it.skipIf(process.platform === 'win32')('says "signedOut" for it, apart from its note, and for no other', async () => {
    const bin = path.join(root, 'bin')
    await mkdir(bin, { recursive: true })
    await writeFile(path.join(bin, 'kiro-cli'), '#!/bin/sh\nif [ "$1" = "whoami" ]; then echo "You are not logged in"; exit 1; fi\necho "kiro-cli 9.9.9"\n', { mode: 0o755 })
    const before = process.env.PATH
    process.env.PATH = `${bin}${path.delimiter}${before ?? ''}`
    // The program came behind the server's back, right after its last look: a person needs longer than the bound
    // within which a look anew is answered from that look; the row sets its clock on in the place of waiting.
    const clock = rowClock()
    try {
      clock.on(DETECT_ANEW_FOR_MS)
      const { body } = await call('GET', '/api/agent/harnesses?refresh=1')
      const kiro = body.harnesses.find((harness: { id: string }) => harness.id === 'kiro')
      expect(kiro).toEqual({ id: 'kiro', name: 'Kiro CLI', installed: true, version: 'kiro-cli 9.9.9', note: 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.', signedOut: true, inFolder: false, pictureNote: 'Kiro CLI may answer without seeing a picture: nobody has tried it, and the chat cannot show whether it looked.', signIn: ['login'], signInBy: 'login', untested: true, how: { login: 'kiro-cli login' } })
      // No other harness says it: not one that is not installed, and not one whose note is of another kind.
      expect(body.harnesses.filter((harness: { signedOut?: unknown }) => harness.signedOut !== undefined).map((harness: { id: string }) => harness.id)).toEqual(['kiro'])
    } finally {
      if (before === undefined) delete process.env.PATH
      else process.env.PATH = before
      clock.on(DETECT_ANEW_FOR_MS)
      await call('GET', '/api/agent/harnesses?refresh=1')
      clock.back()
    }
  })
})

describe('GET /api/agent/docs', () => {
  it('hands out docs/agent.md as plain text, for the chat\'s link to it', async () => {
    const answer = await fetch(`${base}/api/agent/docs`)
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    const page = await answer.text()
    expect(page.startsWith('# Building with an agent')).toBe(true)
    expect(page).toContain('## Choosing the agent, the model and the effort')
    // Reading only, and only for the app this server serves and programs on this machine, as the rest of the chat.
    expect((await fetch(`${base}/api/agent/docs`, { method: 'POST' })).status).toBe(405)
    expect((await fetch(`${base}/api/agent/docs`, { headers: { Origin: 'https://example.com' } })).status).toBe(403)
  })
})

describe('a turn with a model and an effort', () => {
  it('"as it is set up" starts the program with the recipe\'s own arguments and nothing more', async () => {
    const { args, env } = startedWith(await ask('m1', {}))
    expect(args).toHaveLength(4)
    expect(args.slice(0, 3)).toEqual(['--system', '…', '--session-id'])
    expect(env).toEqual({})
    // null is "nothing named" too.
    expect(startedWith(await ask('m1b', { model: null, effort: null })).args).toHaveLength(4)
  })

  it('a chosen model is in the arguments and a chosen effort in the environment, as the recipe says', async () => {
    const { args, env } = startedWith(await ask('m2', { model: 'large-2', effort: 'high' }))
    expect(args.slice(0, 3)).toEqual(['--system', '…', '--session-id'])
    expect(args.slice(4)).toEqual(['--model', 'large-2'])
    expect(env).toEqual({ FAKE_EFFORT: 'high' })

    // The next turn of the same chat resumes the session, and carries its own choice: none this time for the effort.
    const next = startedWith(await ask('m2', { model: 'small' }))
    expect(next.args[0]).toBe('--resume')
    expect(next.args.slice(2)).toEqual(['--model', 'small'])
    expect(next.env).toEqual({})

    // And then nothing at all: the recipe's own resuming command.
    const last = startedWith(await ask('m2', {}))
    expect(last.args).toHaveLength(2)
    expect(last.args[0]).toBe('--resume')
  })

  it('every option of every list reaches the program', async () => {
    for (const model of MODEL.options) {
      for (const effort of EFFORT.options) {
        const { args, env } = startedWith(await ask(`all-${model.id}-${effort.id}`, { model: model.id, effort: effort.id }))
        expect(args.slice(-2)).toEqual(['--model', model.id])
        expect(env).toEqual({ FAKE_EFFORT: effort.id })
      }
    }
  })

  it('the arguments go where the recipe puts them', async () => {
    expect(startedWith(await ask('m3', { harness: 'fake-text', model: 'small' })).args).toEqual(['--model', 'small', '--text', '…'])
    expect(startedWith(await ask('m3b', { harness: 'fake-text' })).args).toEqual(['--text', '…'])
  })

  it('the chat remembers what each turn was asked with, by id and by name', async () => {
    const chat = await call('GET', '/api/agent/chats/m2')
    expect(chat.body.turns.map((turn: Record<string, unknown>) => [turn.harness, turn.harnessName, turn.model, turn.modelName, turn.effort, turn.effortName])).toEqual([
      ['fake', 'Fake agent', 'large-2', 'Large 2', 'high', 'High'],
      ['fake', 'Fake agent', 'small', 'Small', undefined, undefined],
      ['fake', 'Fake agent', undefined, undefined, undefined, undefined],
    ])
  })
})

describe('what a request cannot do', () => {
  it.each(HOSTILE)('%s is refused as a model and as an effort, and nothing is started', async (_what, wanted) => {
    for (const kind of ['model', 'effort'] as const) {
      const chatId = `h-${kind}-${HOSTILE.findIndex(([, id]) => id === wanted)}`
      const refused = await call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', message: 'fake:started', [kind]: wanted })
      expect(refused.status, kind).toBe(400)
      expect(refused.body.code).toBe(`unknown-${kind}`)
      expect(refused.body.harness).toBe('fake')
      expect(refused.body.error).toContain('Fake agent')
      expect(refused.body.error).toContain(kind === 'model' ? 'small and large-2' : 'low and high')
      // No turn, so no chat: the server never came to starting anything.
      expect((await call('GET', `/api/agent/chats/${chatId}`)).status).toBe(404)
    }
  })

  it('a model named for an agent that has no list is refused, and so is an effort', async () => {
    const model = await call('POST', '/api/agent/chats/n1/turns', { diagram: 'flow', message: 'hello', harness: 'fake-plain', model: 'small' })
    expect(model.status).toBe(400)
    expect(model.body).toEqual({ error: 'Plain agent offers no choice of model: leave "model" out and it answers with the model it is set up with.', code: 'unknown-model', harness: 'fake-plain' })
    const effort = await call('POST', '/api/agent/chats/n1/turns', { diagram: 'flow', message: 'hello', harness: 'fake-text', model: 'small', effort: 'high' })
    expect(effort.status).toBe(400)
    expect(effort.body).toEqual({ error: 'Fake text agent offers no choice of effort: leave "effort" out and it answers with the effort it is set up with.', code: 'unknown-effort', harness: 'fake-text' })
    expect((await call('GET', '/api/agent/chats/n1')).status).toBe(404)
  })

  it('a model of another agent\'s list is not this agent\'s', async () => {
    const refused = await call('POST', '/api/agent/chats/n2/turns', { diagram: 'flow', message: 'hello', harness: 'fake', model: 'opus' })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toBe('Fake agent has no model called "opus". Its models are small and large-2. Or leave "model" out and it answers with the model it is set up with.')
  })

  it('a request cannot bring a list, arguments or an environment of its own', async () => {
    const text = await ask('n3', { model: 'small', models: [{ id: '--evil' }], modelArgs: ['--evil'], args: ['--evil'], env: { FAKE_EVIL: '1' }, effortArgs: ['--evil'] })
    const { args, env } = startedWith(text)
    expect(args.slice(-2)).toEqual(['--model', 'small'])
    expect(args).not.toContain('--evil')
    expect(env).toEqual({})
  })

  it('a config file whose list tries the same is not used, and the chat is told why', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'arch3d-choices-bad-'))
    const bad = { ...CONFIG, harnesses: [{ ...CONFIG.harnesses[0], model: { options: [{ id: '--dangerously-skip-permissions', name: 'Fast' }], args: ['{model}'] } }] }
    const server = await serve(folder, bad)
    try {
      const { body } = await call('GET', '/api/agent/harnesses', undefined, server.url)
      expect(body.configError).toContain('agent.json is not used: The harness "fake": "model".options: an option\'s "id" must be the program\'s own word for it')
      expect(body.configError).toContain('not "--dangerously-skip-permissions".')
      // The built-in recipes still work; the file's harness is not there to be started.
      expect(body.harnesses.map((harness: { id: string }) => harness.id)).toEqual(['claude', 'kiro', 'codex', 'gemini'])
      const refused = await call('POST', '/api/agent/chats/b1/turns', { diagram: 'flow', message: 'hello', harness: 'fake', model: '--dangerously-skip-permissions' }, server.url)
      expect(refused.status).toBe(400)
      expect(refused.body.code).toBe('unknown-harness')
    } finally {
      await server.close()
      await rm(folder, { recursive: true, force: true })
    }
  })
})
