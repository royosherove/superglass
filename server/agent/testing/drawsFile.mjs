// One play of the stand-in agent (server/agent/fake-harness.mjs reads this file when it is asked for), made for
// the tests of a file drawn from the chat: the whole road runs with no model asked.
//   fake:drawfile   where its prompt holds the lines on drawing a file of the message, it makes ONE new diagram
//                   by one call, as the tool create_diagram would: the operations of the recording of
//                   deploy.yml, then the operations it was told to end on, the note's braces filled in.
//                   Where its prompt holds no such lines it makes nothing and says so.
//   fake:drawbare   the same call with the operations of the recording alone: the operations it was told to end
//                   on are left out, so the new diagram has no note.
import { readFileSync } from 'node:fs'
import { AGENT_LABEL } from '../../../src/api/agentLabel.mjs'

/**
 * How the first of those lines begins: the words of CHAT_HEAD_BEGINS (src/fromFile/question.ts), said once more
 * because this file runs as it stands and reads no TypeScript. A row of ../fromFile/chat.turns.test.ts holds the
 * two together.
 */
const HEAD_BEGINS = 'If the message below asks you to draw the file '

/** The one recording this play draws: a fixed file, never one found by a name that the prompt holds. */
const RECORDING = new URL('../fromFile/recordings/deploy.yml.json', import.meta.url)

/**
 * What the app told of drawing a file: the name of the new diagram as JSON wrote it, and the operations to end
 * on, each a line that begins as an operation does. Null where `written` (the prompt before the person's
 * message) holds no such lines.
 */
function toldToDraw(written) {
  const lines = written.split('\n')
  const first = lines.findIndex((line) => line.startsWith(HEAD_BEGINS))
  const told = first < 0 ? [] : lines.slice(first)
  const name = /create_diagram with "name": ("(?:[^"\\]|\\.)*")/.exec(told.find((line) => line.startsWith('2. ')) ?? '')?.[1]
  if (name === undefined) return null
  return { name: JSON.parse(name), tail: told.filter((line) => line.startsWith('{"op":')).map((line) => JSON.parse(line)) }
}

/** The braces of a note filled with what the recording says, as src/fromFile/draft/testing.ts fills them (the same row holds these two together). */
const filled = (ops, said) =>
  ops.map((op) =>
    typeof op.label === 'string'
      ? { ...op, label: op.label.replace('{your one sentence}', said.says).replace(/^(Left out: )\{.*\}$/m, `$1${said.leftOut}`).replace(/^(Could not tell: )\{.*\}$/m, `$1${said.couldNotTell}`) }
      : op,
  )

/** Plays `drawfile`, or `drawbare` where `withTail` is false, with the harness's own ways of naming a tool and of saying a call, its result and the answer. */
export async function playDrawnFile({ written, withTail, server, say, tool, toolUse, toolResult, done }) {
  const told = toldToDraw(written)
  if (told === null) {
    say('The app told me of no file to draw, ', 'so I made nothing.')
    return done()
  }
  const said = JSON.parse(readFileSync(RECORDING, 'utf8'))
  // The operations to end on are this one step: a play that ends without them lays no note.
  const ops = [...said.ops, ...(withTail ? filled(told.tail, said) : [])]
  toolUse('t1', tool('create_diagram'), { name: told.name, ops })
  const answer = await fetch(`${server}/api/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': AGENT_LABEL }, body: JSON.stringify({ name: told.name, ops }) })
  const made = await answer.json()
  // As the tool `create_diagram` answers: the chat's line reads the new diagram's id from these words.
  toolResult('t1', answer.ok ? `Created "${made.id}" (${told.name}): ${said.ops.filter((op) => op.op === 'addShape').length} shapes.` : String(made.error), !answer.ok)
  say(said.says)
  done()
}
