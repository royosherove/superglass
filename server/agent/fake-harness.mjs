#!/usr/bin/env node
// A stand-in for an agent harness, for the tests of the agent service (agent.test.ts): it reads its prompt and
// plays a script, so the whole path from a message to the chat's event stream runs without a language model.
//
//   node fake-harness.mjs [--session-id <id> | --resume <id>] [--system <text>]   prompt on standard input,
//                                                                                  Claude Code's streamed JSON out
//   node fake-harness.mjs --text <prompt>                                          plain text out; the prompt
//                                                                                  is the argument after --text
//
// The script is the word after "fake:" in the person's message: hello (the default), slow, add, echo, started,
// crash, fail, toolerror, hang, stubborn, flood, subagent, background, bottleneck, everything, stuck, extend, tutorial, create, pictures, explain, link, leaks, wordless, where, names, drawfile, drawbare. `add` changes the diagram through the
// server's API, the way an agent's tools would; `explain` writes an explanation on each shape named after the word
// ("fake:explain API, Orders DB") in one apply_ops, as an agent asked to explain shapes does; `bottleneck` reports the four calls an agent makes for "What holds
// this factory back, and what would you try first?" and makes none of them (what is tried is the chat's line for
// each), `everything` those for "Try everything that costs nothing and tell me which gets most done" and `stuck`
// those for "Why is the lead agent stuck right now?", likewise; `started` answers with the arguments it was started with (the
// standing instructions and the prompt left out) and the environment variables whose names begin with FAKE_,
// which is how a test sees what a chosen model or effort added to the command; `hang` and `stubborn` start a
// child process and never end by themselves; `subagent` and `background` play a sub-agent the two ways Claude
// Code 2.1 writes one (the system events around the call are as in its real stream). `extend` sends the shipped
// example of a view ("Costs") to the server's shelf as the tool set_extension would, under the agent's label;
// `extend change` sends it with the column "tokens" added, `extend off` switches it off, `extend remove` takes
// it out, and `extend accept` asks the two routes that could add it for the person, which refuse. `tutorial`
// answers a turn about a tutorial (its prompt names no diagram and holds what the app says of the tutorial) with
// the line the app marked as the task in hand; on such a turn `add` and `extend` say that there is no diagram
// and ask the server nothing. `pictures` says what the app told of the pictures of the message (the last block
// before the message, read by the reader that is held against the server's writer) and how it finds each file, then
// asks the server for each picture as the tool get_message_pictures would; `pictures read` reports, in the place
// of that, a read of each file that is refused. `link` reports the call an agent that is given the web makes for
// each address in the message, and fetches none; `link refused` reports each as refused. `rewrite` asks the server
// to make the person's style guide the words after it on its line ("fake:rewrite Blue for every store."), as the
// tool set_style_guide would, for the chat it was told with --chat-id: the server's answer is the call's result,
// and what the agent says. Words on both sides of " | " are two calls, one after the other. `wordless` reports five
// calls, of which one only tries a change and three are refused, and ends its turn without a word to the person;
// `wordless changed` reports one more, a change that goes well.
// `where` answers with one line: the folder it stands in, what its environment says of that (PWD, OLDPWD), the
// folder the app's context names, and whether it was started to take a session up. `names` answers with one line:
// the names of the variables of its environment, in order, and no value of any.
// `drawfile` draws the one text file of the message as a new diagram, as the app told it to (./testing/drawsFile.mjs);
// `drawbare` draws it without the operations it was told to end on, so the new diagram has no note.
//
// `leaks` says the value of the variable that SUPERGLASS_FAKE_LEAKS names, cut across two chunks, as a program does
// that prints its own key. Where SUPERGLASS_FAKE_WRITES names a file, it writes there what it was started with: its
// arguments, its folder, and for each variable SUPERGLASS_FAKE_SET names (with commas between) whether it is set.
// Never a variable's value.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { AGENT_LABEL } from '../../src/api/agentLabel.mjs'
import { readPicturesBlock } from '../../src/api/chatPictures.mjs'
import { TASK_IN_HAND } from '../../src/api/tutorialMark.mjs'
import { variableValue } from '../../src/api/variables.mjs'
import { TECH } from '../../src/name.mjs'

// The stand-in is an agent that a person connected under the product's first name: it names the server and its tools by the earliest key.
const KEY = TECH.mcpKey.read.at(-1)
const tool = (name) => `mcp__${KEY}__${name}`

const argv = process.argv.slice(2)
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined)
const plain = argv.includes('--text')
const session = option('--resume') ?? option('--session-id') ?? 'fake-session'

const readInput = async () => {
  let text = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) text += chunk
  return text
}

// The prompt is the argument after --text (a recipe may add arguments behind it), or standard input.
const prompt = plain ? (option('--text') ?? '') : await readInput()
const message = prompt.split("[The person's message]\n").at(-1) ?? prompt
const script = /fake:([a-z]+)/.exec(message)?.[1] ?? option('--play') ?? 'hello'
const diagram = /Its id is "([^"]+)"/.exec(prompt)?.[1] ?? ''
const server = variableValue(process.env, 'SERVER') ?? ''
/** The scripts that ask the server's own routes, as an agent's tools would for the diagram on the stage. */
const ASKS_THE_SERVER = new Set(['add', 'explain', 'extend'])

/** How it was started, for the script `started`: its arguments without the long ones, and its own variables. */
const startedWith = () => {
  const after = (name) => (argv.includes(name) ? argv.indexOf(name) + 1 : -1)
  const long = new Set([after('--system'), after('--text')])
  const args = argv.map((arg, index) => (long.has(index) ? '…' : arg))
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith('FAKE_') && name !== 'FAKE_PIDS'))
  return `ARGS ${JSON.stringify(args)}\nENV ${JSON.stringify(env)}`
}

/**
 * Where it stands, for the script `where`: its working folder, the two variables a shell keeps of that, the folder
 * the context block names (null: none) and whether its arguments take a session up.
 */
const whereItStands = () => {
  const told = /^You were started in the folder (".*") of the person's computer\.$/m.exec(prompt)?.[1]
  const where = { cwd: process.cwd(), pwd: process.env.PWD ?? null, oldpwd: process.env.OLDPWD ?? null, told: told === undefined ? null : JSON.parse(told), resumed: argv.includes('--resume') }
  return `WHERE ${JSON.stringify(where)}`
}

/** What its environment holds, for the script `names`: the name of every variable, in order. Never a value. */
const namesItHolds = () => `NAMES ${JSON.stringify(Object.keys(process.env).sort())}`

const writes = variableValue(process.env, 'FAKE_WRITES')
if (writes) {
  const names = (variableValue(process.env, 'FAKE_SET') ?? '').split(',').filter(Boolean)
  const set = Object.fromEntries(names.map((name) => [name, Boolean(process.env[name])]))
  writeFileSync(writes, JSON.stringify({ args: argv, cwd: process.cwd(), set }))
}

/** The value of the variable SUPERGLASS_FAKE_LEAKS names, in two parts. */
const leaked = () => {
  const value = process.env[variableValue(process.env, 'FAKE_LEAKS') ?? ''] ?? ''
  const cut = Math.ceil(value.length / 2)
  return [`My key is ${value.slice(0, cut)}`, `${value.slice(cut)} and that is all.`]
}

const out = (event) => process.stdout.write(`${JSON.stringify(event)}\n`)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const delta = (text) => out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }, parent_tool_use_id: null })
const startText = () => out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, parent_tool_use_id: null })
const say = (...parts) => {
  startText()
  for (const part of parts) delta(part)
}
const toolUse = (id, name, input, parent = null) => out({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] }, parent_tool_use_id: parent })
const toolResult = (id, text, failed = false, parent = null) =>
  out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text }], ...(failed ? { is_error: true } : {}) }] }, parent_tool_use_id: parent })
const done = (result = '') => out({ type: 'result', subtype: 'success', is_error: false, result, session_id: session })
/** What Claude Code says about a sub-agent besides its call: that it started (and how), and that it ended. */
const task = (subtype, id, more) => out({ type: 'system', subtype, task_id: `task-${id}`, tool_use_id: id, session_id: session, ...more })

/** A child process and this one, on record, so a test can see that both are gone after a stop. */
const leaveChild = () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  if (process.env.FAKE_PIDS) writeFileSync(process.env.FAKE_PIDS, JSON.stringify({ pid: process.pid, child: child.pid, cwd: process.cwd() }))
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

/** One line for a picture as it was told and as its file is found: a path that cannot be opened is said, so that a wrong one fails a test. */
const fileLine = (picture) => {
  if (picture.path === undefined) return `PICTURE ${picture.n} told ${picture.type}, ${picture.bytes} bytes; no path was told`
  const told = `PICTURE ${picture.n} ${JSON.stringify(picture.path)} told ${picture.type}, ${picture.bytes} bytes`
  try {
    const bytes = readFileSync(picture.path)
    return `${told}; the file has ${bytes.length} bytes, sha256 ${sha256(bytes)}`
  } catch (error) {
    return `${told}; the file could not be opened (${error.code ?? 'no code'})`
  }
}

/** One picture asked of the server's own address, as the tool get_message_pictures asks it, under the agent's label: the line of what came, and whether a picture did. */
const servedLine = async (chat, turn, n) => {
  const answer = await fetch(`${server}/api/agent/chats/${chat}/pictures?turn=${turn}&picture=${n}`, { headers: { 'X-Superglass-Client': AGENT_LABEL } })
  const body = await answer.json().catch(() => ({}))
  if (!answer.ok) return { line: `NOT SERVED ${answer.status}: ${body.error ?? ''}`, shown: false }
  const [picture] = body.pictures
  if (picture.gone) return { line: `SERVED ${n} gone`, shown: false }
  const bytes = Buffer.from(picture.data, 'base64')
  return { line: `SERVED ${n} ${picture.type}, ${bytes.length} bytes, sha256 ${sha256(bytes)}`, shown: true }
}

/**
 * The script `pictures`, and its answer. Only what stands before the person's message is the app's: a message
 * that copies a picture's line names none. `called(name, input, result, ok)` is told of each call an agent would
 * make for it. Where it stands is written down first, so that a test finds the chat's working folder.
 */
const playPictures = async (called) => {
  if (process.env.FAKE_PIDS) writeFileSync(process.env.FAKE_PIDS, JSON.stringify({ pid: process.pid, cwd: process.cwd() }))
  const told = readPicturesBlock(prompt.slice(0, prompt.length - message.length))
  if (told === null || told.pictures.length === 0) return 'No picture was named to me.'
  if (/fake:pictures\s+read\b/.test(message)) {
    // A read that is refused with a reason that names the file: by the path as it was told, and as this process's own disk names the folder it stands in.
    for (const picture of told.pictures.filter((one) => one.path !== undefined)) {
      for (const file of [picture.path, path.join(process.cwd(), path.basename(picture.path))]) called('Read', { file_path: file }, `This agent reads no file here: ${file}`, false)
    }
    return `Tried to read ${told.pictures.length} ${told.pictures.length === 1 ? 'picture' : 'pictures'}.`
  }
  const lines = told.pictures.map(fileLine)
  if (server !== '') {
    for (const picture of told.pictures) {
      const { line, shown } = await servedLine(told.chat, told.turn, picture.n)
      called(tool('get_message_pictures'), { chat: told.chat, turn: told.turn, picture: picture.n }, line, shown)
      lines.push(line)
    }
  }
  return lines.join('\n')
}

/** What the tool set_style_guide amounts to: a request with the whole new text and the chat's own id, as its process was told it. Answers how each call went, in the server's words. */
const rewriteStyle = async () => {
  const calls = []
  for (const text of (/fake:rewrite ?(.*)$/m.exec(message)?.[1] ?? '').split(' | ')) {
    const answer = await fetch(`${server}/api/agent/style`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, chat: option('--chat-id') }) })
    calls.push({ text, ok: answer.ok, said: answer.ok ? 'The style guide is changed.' : ((await answer.json()).error ?? `The server answered ${answer.status}.`) })
  }
  return calls
}

/** Says so and stays at work with a child process until it is stopped, for `hang` and `stubborn`; `stubborn` ignores being asked. */
const stayAtWork = async (saysSo) => {
  if (script === 'stubborn') process.on('SIGTERM', () => undefined)
  leaveChild()
  saysSo()
  await new Promise(() => setInterval(() => undefined, 1000))
}

// Exit codes are set rather than forced, so that everything written is flushed before the process ends.
const playPlain = async () => {
  if (script === 'crash') {
    process.stderr.write('fake harness: no login\n')
    process.exitCode = 2
    return
  }
  if (script === 'started') {
    process.stdout.write(`${startedWith()}\n`)
    return
  }
  if (script === 'where') {
    process.stdout.write(`${whereItStands()}\n`)
    return
  }
  if (script === 'names') {
    process.stdout.write(`${namesItHolds()}\n`)
    return
  }
  if (script === 'pictures') {
    process.stdout.write(`${await playPictures(() => undefined)}\n`)
    return
  }
  if (script === 'hang' || script === 'stubborn') {
    await stayAtWork(() => process.stdout.write('Working on it\n'))
  }
  if (script === 'rewrite') {
    process.stdout.write(`${(await rewriteStyle()).at(-1).said}\n`)
    return
  }
  process.stdout.write(script === 'echo' ? prompt : `\u001b[32mPlain answer\u001b[0m to: ${message.trim()}\r\n`)
}

const play = async () => {
  out({ type: 'system', subtype: 'init', session_id: session, tools: [], mcp_servers: [{ name: KEY, status: 'connected' }] })

  // A turn about a tutorial names no diagram, and its agent is told to use no tool.
  if (diagram === '' && ASKS_THE_SERVER.has(script)) {
    say('No diagram is on the stage, ', 'so nothing was asked of the server.')
    done()
    return
  }

  // Two plays that talking is measured on (server/voice/testing/plays.mjs): several changes in one turn, and a diagram made.
  if (script === 'several' || script === 'diagram') return (await import('../voice/testing/plays.mjs')).playVoice({ script, diagram, server, say, tool, toolUse, toolResult, done })

  // The play of a file drawn from the chat (./testing/drawsFile.mjs). Only what stands before the person's message is the app's.
  if (script === 'drawfile' || script === 'drawbare') return (await import('./testing/drawsFile.mjs')).playDrawnFile({ written: prompt.slice(0, prompt.length - message.length), withTail: script === 'drawfile', server, say, tool, toolUse, toolResult, done })

  switch (script) {
    case 'create': {
      // A diagram made in the workspace, answered as the tool create_diagram answers (mcp/server.ts): the chat's line opens it.
      const name = 'Fake review'
      toolUse('t1', tool('create_diagram'), { name })
      const made = await (await fetch(`${server}/api/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': AGENT_LABEL }, body: JSON.stringify({ name }) })).json()
      toolResult('t1', `Created "${made.id}" (${made.name}): nothing in it yet.`)
      say('Made a diagram ', `called ${name}.`)
      done()
      break
    }
    case 'slow':
      say('one ')
      await pause(700)
      delta('two ')
      await pause(700)
      delta('three')
      done()
      break
    case 'add': {
      toolUse('t1', tool('get_diagram'), { id: diagram })
      const outline = await (await fetch(`${server}/api/diagrams/${diagram}/outline`)).text()
      toolResult('t1', outline)
      const shapes = [{ concept: 'queue', label: 'Fake queue' }]
      toolUse('t2', tool('add_shapes'), { id: diagram, shapes })
      const applied = await fetch(`${server}/api/diagrams/${diagram}/ops`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': AGENT_LABEL },
        body: JSON.stringify({ ops: shapes.map((shape) => ({ op: 'addShape', ...shape })) }),
      })
      toolResult('t2', `added ${applied.status}`)
      say('Added a queue ', 'called Fake queue.')
      done()
      break
    }
    case 'explain': {
      // What an agent asked to explain shapes sends: one batch, an updateShape with "explanation" for each shape named.
      const named = (/fake:explain\s+(.+)/.exec(message)?.[1] ?? '').split(',').map((name) => name.trim()).filter((name) => name !== '')
      const ops = named.map((shape) => ({ op: 'updateShape', shape, explanation: `What ${shape} is for, in the stand-in's words.` }))
      toolUse('t1', tool('apply_ops'), { id: diagram, ops })
      const applied = await fetch(`${server}/api/diagrams/${diagram}/ops`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': AGENT_LABEL },
        body: JSON.stringify({ ops }),
      })
      toolResult('t1', `explained ${applied.status}`)
      say('Explained ', `${named.join(', ')}.`)
      done()
      break
    }
    case 'echo':
      say(`ARGS ${JSON.stringify(argv)}\n`, `PROMPT ${prompt}`)
      done()
      break
    case 'bottleneck': {
      // The first question under the Bottleneck view's message box (ai-factory-toc.md, T8.4, first row), as a
      // harness reports an agent's calls for it: the load with the things to try, the first of them added as a
      // what-if by the line the run's text gives for it, as it stands (it has no name: the what-if goes by its
      // thing to try's), the run with it, and the person's tab taken to the view. Nothing is run or changed here.
      const week = 'One pull request in a busy week'
      const whatIf = 'Open when work is waiting'
      const calls = [
        [tool('run_scenario'), { id: diagram, scenario: week, part: 'load', plays: true }],
        [tool('set_scenario'), { id: diagram, scenario: week, addWhatIf: { preset: 'Works all hours', at: 'Reviewers', play: 'allHours' } }],
        [tool('run_scenario'), { id: diagram, scenario: week, part: 'load', whatIf, compare: 'noWhatIf' }],
        [tool('show_scenario'), { id: diagram, scenario: week, view: 'bottleneck', whatIf, time: 431100, pick: 'Reviewers' }],
      ]
      calls.forEach(([name, input], at) => {
        toolUse(`t${at + 1}`, name, input)
        toolResult(`t${at + 1}`, 'done')
      })
      say('Simulated: 308 done, was 108. ', 'The bottleneck is still Reviewers: too few at once now.')
      done()
      break
    }
    case 'everything': {
      // The second question (T8.4, second row), as a harness reports an agent's calls for it: the load with the
      // things to try, then each one under "2 Get the most out of it" and "3 Make everything else keep its pace"
      // that makes a what-if, added by the line the run's text gives for it and run. Nothing is run or changed here.
      const week = 'One pull request in a busy week'
      const tries = [
        ['Open when work is waiting', { preset: 'Works all hours', at: 'Reviewers', play: 'allHours' }],
        ['Send it only what needs it', { preset: 'Sends one in ten to people', at: 'Risk router', play: 'sendLess' }],
        ['Catch flawed work before it', { shape: 'CI pipeline', set: { catches: 0.6 }, play: 'catchBefore', name: 'Catch flawed work before it' }],
        ['Start no more than it finishes', { shape: 'Coding agents', set: { workers: 2 }, play: 'startLess', name: 'Start no more than it finishes' }],
        ['Take in what it can finish', { shape: 'New ticket', set: { every: 2268 }, play: 'takeIn', name: 'Take in what it can finish' }],
      ]
      const calls = [
        [tool('run_scenario'), { id: diagram, scenario: week, part: 'load', plays: true }],
        ...tries.flatMap(([whatIf, addWhatIf]) => [
          [tool('set_scenario'), { id: diagram, scenario: week, addWhatIf }],
          [tool('run_scenario'), { id: diagram, scenario: week, part: 'load', whatIf, compare: 'noWhatIf' }],
        ]),
      ]
      calls.forEach(([name, input], at) => {
        toolUse(`t${at + 1}`, name, input)
        toolResult(`t${at + 1}`, 'done')
      })
      say('Simulated. Open when work is waiting gets most done: 308, was 108. ', 'Start no more than it finishes only moved the line.')
      done()
      break
    }
    case 'stuck': {
      // The third question (T8.4, third row): where the person's playhead is, then what waits at that moment.
      const calls = [
        [tool('get_view'), { id: diagram }],
        [tool('run_scenario'), { id: diagram, scenario: 'An approval that waits over a weekend', at: 228002 }],
      ]
      calls.forEach(([name, input], at) => {
        toolUse(`t${at + 1}`, name, input)
        toolResult(`t${at + 1}`, 'done')
      })
      say('Simulated: Lead agent waits for an answer, 2.6 days so far. ', 'Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.')
      done()
      break
    }
    case 'extend': {
      // What the tools of an agent amount to on the server's shelf: a request under the agent's label for each.
      const costs = JSON.parse(readFileSync(new URL('../../src/extend/view/examples/costs.superglass-ext.json', import.meta.url), 'utf8'))
      const table = costs.content.dock.blocks[0]
      const withTokens = { ...costs, content: { ...costs.content, dock: { ...costs.content.dock, blocks: [{ ...table, columns: [...table.columns, 'tokens'] }] } } }
      const at = `${server}/api/extensions/${costs.id}`
      const ask = (method, address, body) =>
        fetch(address, { method, headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': AGENT_LABEL }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
      const what = /fake:extend\s+([a-z]+)/.exec(message)?.[1] ?? 'offer'
      const steps = {
        offer: [[tool('set_extension'), { extension: costs }, () => ask('PUT', at, costs)]],
        change: [[tool('set_extension'), { extension: withTokens }, () => ask('PUT', at, withTokens)]],
        off: [[tool('set_extension'), { id: costs.id, on: false }, () => ask('POST', `${at}/state`, { on: false })]],
        remove: [[tool('remove_extension'), { id: costs.id }, () => ask('DELETE', at)]],
        accept: [
          [tool('set_extension'), { extension: costs }, () => ask('PUT', `${at}?accept=1`, costs)],
          [tool('set_extension'), { id: costs.id, on: true }, () => ask('POST', `${at}/state`, { accepted: true })],
        ],
      }
      const answers = []
      for (const [index, [name, input, send]] of (steps[what] ?? steps.offer).entries()) {
        toolUse(`t${index + 1}`, name, input)
        const answer = await send()
        const body = await answer.json().catch(() => ({}))
        answers.push(answer.status)
        toolResult(`t${index + 1}`, body.error ?? `done ${answer.status}`, !answer.ok)
      }
      say(`The shelf answered ${answers.join(' and ')}. `, 'The card in the app has the button that adds it.')
      done()
      break
    }
    case 'tutorial': {
      // What the app says of a tutorial is in the prompt a line each, in quotes. The answer is the line of the
      // task in hand as the app wrote it, so that a walk reads an answer that reads like one. Only the lines
      // before the person's message are the app's: a message that repeats the mark names no task.
      const written = prompt.slice(0, prompt.length - message.length)
      const inHand = written.split('\n').find((line) => line.startsWith('"') && line.includes(TASK_IN_HAND))
      say(inHand === undefined ? 'The app names no task in hand.' : JSON.parse(inHand))
      done()
      break
    }
    case 'pictures': {
      // Each call is reported as Claude Code's stream reports one, so that the chat has its line for it.
      let calls = 0
      const answer = await playPictures((name, input, result, ok) => {
        calls += 1
        toolUse(`t${calls}`, name, input)
        toolResult(`t${calls}`, result, !ok)
      })
      say(answer)
      done()
      break
    }
    case 'rewrite': {
      const calls = await rewriteStyle()
      calls.forEach((call, at) => {
        toolUse(`t${at + 1}`, tool('set_style_guide'), { text: call.text })
        toolResult(`t${at + 1}`, call.said, !call.ok)
      })
      say(calls.at(-1).said)
      done()
      break
    }
    case 'started':
      say(startedWith())
      done()
      break
    case 'where':
      say(whereItStands())
      done()
      break
    case 'names':
      say(namesItHolds())
      done()
      break
    case 'leaks':
      say(...leaked())
      done()
      break
    case 'link': {
      // A pasted link, answered as an agent that is given the web answers it (Claude Code's own tool and its two fields): nothing is fetched.
      const addresses = message.match(/https?:\/\/[^\s<>"]+/g) ?? []
      const refused = /fake:link\s+refused\b/.test(message)
      addresses.forEach((url, index) => {
        toolUse(`w${index}`, 'WebFetch', { url, prompt: 'What does this page say?' })
        toolResult(`w${index}`, refused ? 'Permission to use WebFetch has been denied.' : 'A stand-in read nothing: no address is fetched in a test.', refused)
      })
      say(refused ? 'I could not read ' : 'Read ', `${addresses.length} of the pages you linked.`)
      done()
      break
    }
    case 'crash':
      say('About to break')
      process.stderr.write('fake harness: something broke\nfake harness: giving up\n')
      process.exitCode = 3
      break
    case 'fail':
      out({ type: 'result', subtype: 'success', is_error: true, result: 'Credit balance is too low', session_id: session })
      break
    case 'toolerror':
      toolUse('t1', tool('connect_shapes'), { id: diagram, connections: [{ from: 'A', to: 'Nowhere' }] })
      toolResult('t1', 'connections[0]: there is no shape called "Nowhere".', true)
      say('I could not connect them.')
      done()
      break
    case 'wordless':
      toolUse('t1', tool('get_diagram'), { id: diagram })
      toolResult('t1', 'One shape.')
      toolUse('t2', tool('apply_ops'), { id: diagram, dryRun: true, ops: [{ op: 'addShape', concept: 'service', label: 'Orders' }] })
      toolResult('t2', 'Nothing was changed: 1 operation would be applied.')
      for (const [index, to] of ['Nowhere', 'Elsewhere', 'Nobody'].entries()) {
        toolUse(`r${index}`, tool('connect_shapes'), { id: diagram, connections: [{ from: 'API', to }] })
        toolResult(`r${index}`, `connections[0]: there is no shape called "${to}".`, true)
      }
      if (/fake:wordless\s+changed\b/.test(message)) {
        toolUse('t3', tool('add_shapes'), { id: diagram, shapes: [{ concept: 'service', label: 'Orders' }] })
        toolResult('t3', 'Added 1 shape.')
      }
      done()
      break
    case 'subagent':
      toolUse('t1', 'Task', { description: 'Draw inside Orders', prompt: 'Draw the inner diagram g1' })
      task('task_started', 't1', { description: 'Draw inside Orders', is_backgrounded: false })
      toolUse('s1', tool('add_shapes'), { id: diagram, diagram: 'g1', shapes: [{}, {}] }, 't1')
      toolResult('s1', 'added', false, 't1')
      out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'sub-agent chatter' } }, parent_tool_use_id: 't1' })
      task('task_notification', 't1', { status: 'completed', summary: 'The inner diagram is drawn.' })
      toolResult('t1', 'The inner diagram is drawn.')
      say('The sub-agent drew inside Orders.')
      done()
      break
    case 'background':
      // Started in the background: the call returns at once, the sub-agent works on, its end is announced later.
      toolUse('t1', 'Agent', { description: 'Draw inside Orders', prompt: 'Draw the inner diagram g1', run_in_background: true })
      task('task_started', 't1', { description: 'Draw inside Orders', is_backgrounded: true })
      toolResult('t1', 'Async agent launched successfully. agentId: task-t1')
      say('It is working in the background.')
      await pause(150)
      toolUse('s1', tool('add_shapes'), { id: diagram, diagram: 'g1', shapes: [{}, {}, {}] }, 't1')
      toolResult('s1', 'added', false, 't1')
      task('task_notification', 't1', { status: 'completed', summary: 'The inner diagram is drawn.' })
      say('The sub-agent drew inside Orders.')
      done()
      break
    case 'hang':
    case 'stubborn':
      await stayAtWork(() => say('Working on it'))
      break
    case 'flood':
      for (let index = 0; index < 400; index++) delta('x'.repeat(1000))
      await pause(200)
      done()
      break
    default:
      say('Hello ', 'from the ', 'fake agent.')
      done()
  }
}

if (plain) await playPlain()
else await play()
