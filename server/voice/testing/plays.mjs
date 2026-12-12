// Two plays of the stand-in agent (server/agent/fake-harness.mjs reads this file when one of them is asked for),
// made for these tests: what talking promises of "undo" and of a new diagram is MEASURED on them, under
// the lock, with no model asked. Each call goes through the server's own route, as an agent's tool would.
//   fake:several   two changes in one turn, by two calls: a shape "Fake gate", then a shape "Fake store"
//   fake:diagram   a diagram made in the workspace, "Review team": the stage and the chat stay where they are
import { AGENT_LABEL } from '../../../src/api/agentLabel.mjs'

const NEW_DIAGRAM = 'Review team'
const SEVERAL = ['Fake gate', 'Fake store']

/** Plays `several` or `diagram` with the harness's own ways of naming a tool and of saying a call, its result and the answer. */
export async function playVoice({ script, diagram, server, say, tool, toolUse, toolResult, done }) {
  const post = (path, body) => fetch(`${server}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': AGENT_LABEL }, body: JSON.stringify(body) })

  if (script === 'diagram') {
    toolUse('t1', tool('create_diagram'), { name: NEW_DIAGRAM })
    const made = await post('/api/diagrams', { name: NEW_DIAGRAM, ops: [{ op: 'addShape', concept: 'developer', label: 'Reviewer' }] })
    // As the tool `create_diagram` answers: the chat's line reads the new diagram's id from these words.
    toolResult('t1', `Created "${(await made.json()).id}" (${NEW_DIAGRAM}): 1 shape.`)
    say('Made a new diagram ', `called ${NEW_DIAGRAM}.`)
    return done()
  }

  for (const [index, label] of SEVERAL.entries()) {
    const id = `t${index + 1}`
    const shapes = [{ concept: 'queue', label }]
    toolUse(id, tool('add_shapes'), { id: diagram, shapes })
    const applied = await post(`/api/diagrams/${diagram}/ops`, { ops: shapes.map((shape) => ({ op: 'addShape', ...shape })) })
    toolResult(id, `added ${applied.status}`)
  }
  say('Added two shapes, ', `${SEVERAL.join(' and ')}.`)
  done()
}
