import { noAnswerWords } from '../../src/api/agentAnswer'
import type { TurnCounts } from '../../src/api/agentAnswer'
import { TECH } from '../../src/name.mjs'
import { brief, describedByAnswer, describeFailure, describeToolCall, diagramMade, lookOf, makesDiagram } from './activity'
import type { Activity, ActivityKind, Look } from './activity'
import { TOOLS_NOT_STARTED } from './causes'
import { stripAnsi } from './harnesses'
import type { OutputStyle } from './harnesses'

/**
 * Reading what a harness writes, as it writes it, into what the chat shows: text, one line per thing done,
 * and how the turn ended. Nothing here is trusted as markup or as instructions: it is text for a person.
 */

export interface Sink {
  /** More of the agent's answer. */
  text: (delta: string) => void
  /**
   * One thing the agent did. `diagram`: the id of the diagram it made, where it made one. `look`: which message's
   * pictures it was shown, where the agent itself asked for a message's pictures and the call went well.
   */
  activity: (line: string, kind: ActivityKind, diagram?: string, look?: Look) => void
  /** The harness said which session this is: the id to resume the chat with. */
  session: (id: string) => void
  /** The harness said the turn is over. `message` says what went wrong when it did not go well. */
  result: (ok: boolean, message?: string) => void
}

export interface StreamParser {
  push: (chunk: string) => void
  /** No more output is coming. */
  end: () => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The words of a tool result: its text blocks joined, or the string it is. */
function resultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((block) => (isRecord(block) && typeof block.text === 'string' ? block.text : ''))
    .filter(Boolean)
    .join(' ')
}

/**
 * The line for the end of a sub-agent, from the line that said it started: "The sub-agent finished: Draw
 * inside Orders". One that a sub-agent started ("A sub-agent: started a sub-agent: …") ends as "A sub-agent:
 * its sub-agent finished: …". `how` is "finished", "was stopped" or "did not finish".
 */
function subAgentEnded(started: Activity, how: string): string {
  return started.line.replace(/^(A sub-agent: )?started a sub-agent(?: in the background)?/i, (_match, nested: string | undefined) => (nested ? `${nested}its sub-agent ${how}` : `The sub-agent ${how}`))
}

/** Whether a text holds anything that a person can read: blanks, line breaks and marks of no width are not. */
function canBeRead(text: string): boolean {
  return /[^\s\p{Z}\p{C}]/u.test(text)
}

/**
 * Claude Code's `--output-format stream-json` (one JSON object per line):
 * `system/init` carries the session id; `stream_event` the answer as it is written (with
 * `--include-partial-messages`); `assistant` each finished message, tool calls included; `user` the tool
 * results; `result` the end of the turn. What a sub-agent says is not the answer: only its tool calls show,
 * as activity.
 *
 * A sub-agent is a call of the sub-agent tool, and normally over when that call returns. One started in the
 * background is different: its call returns at once ("launched") while it works on, and its end comes later
 * as `system/task_notification` with the id of the call. Which kind it is shows in the call's input
 * (`run_in_background`) and in `system/task_started` (`is_backgrounded`).
 *
 * A turn that ends well without a word that a person can read is answered by the app's own sentence of what it
 * did: the lines this parser gave the chat, counted, and nothing of their words. Where the turn changed nothing
 * the sentence is the reason it did not finish; where it changed something the sentence is its answer.
 */
function claudeParser(sink: Sink): StreamParser {
  let buffer = ''
  let partial = false
  let wrote = false
  let answered = false
  let endsLine = true
  let pendingBreak = false
  const calls = new Map<string, Activity>()
  /** The line of each call once its answer is there, by id: a line may count what the answer says. */
  const answeredAs = new Map<string, (answer: string) => Activity>()
  /** The calls that started a sub-agent in the background, by id: over when the harness says so, not when they return. */
  const background = new Set<string>()
  /** The calls that make a diagram, by id: the answer of each names the diagram it made. */
  const creating = new Set<string>()
  /** The calls for a message's pictures, the agent's own and a sub-agent's, by id: which message each asked for. */
  const looks = new Map<string, Look>()
  const counts: TurnCounts = { steps: 0, failed: 0, changed: false }

  /** One line for the chat, counted: a line that says a thing did not work changes nothing. */
  const step = (line: string, kind: ActivityKind, worked: boolean, diagram?: string, look?: Look): void => {
    counts.steps += 1
    if (!worked) counts.failed += 1
    else if (kind === 'add' || kind === 'change' || kind === 'remove') counts.changed = true
    sink.activity(line, kind, diagram, look)
  }

  const write = (text: string): void => {
    if (text === '') return
    // A new block of text after a tool call starts a new paragraph.
    const lead = pendingBreak && wrote && !endsLine ? '\n\n' : ''
    pendingBreak = false
    wrote = true
    answered ||= canBeRead(text)
    endsLine = text.endsWith('\n')
    sink.text(lead + text)
  }

  const onMessage = (message: unknown, fromSubAgent: boolean): void => {
    const content = isRecord(message) && Array.isArray(message.content) ? message.content : []
    for (const block of content) {
      if (!isRecord(block)) continue
      if (block.type === 'text' && typeof block.text === 'string' && !partial && !fromSubAgent) {
        pendingBreak = true
        write(block.text)
      } else if (block.type === 'tool_use' && typeof block.name === 'string') {
        const { name, input } = block
        const described = describeToolCall(name, input)
        const byWhom = (said: Activity): Activity => (fromSubAgent ? { line: `A sub-agent: ${said.line[0].toLowerCase()}${said.line.slice(1)}`, kind: said.kind } : said)
        const call = byWhom(described)
        if (typeof block.id === 'string') {
          calls.set(block.id, call)
          const byAnswer = describedByAnswer(name, input)
          if (byAnswer) answeredAs.set(block.id, (answer) => byWhom(byAnswer(answer)))
          if (makesDiagram(block.name)) creating.add(block.id)
          const look = lookOf(block.name, block.input)
          if (look !== undefined) looks.set(block.id, look)
          if (described.kind === 'agent' && isRecord(block.input) && block.input.run_in_background === true) background.add(block.id)
        }
        // A sub-agent takes a while: say that it started. Everything else is said once it is done.
        if (described.kind === 'agent') step(call.line, call.kind, true)
      } else if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
        const call = calls.get(block.tool_use_id)
        if (!call) continue
        // A sub-agent in the background has only been launched when its call returns: it is still at work.
        if (call.kind === 'agent' && background.has(block.tool_use_id) && block.is_error !== true) continue
        calls.delete(block.tool_use_id)
        const answered = answeredAs.get(block.tool_use_id)
        answeredAs.delete(block.tool_use_id)
        background.delete(block.tool_use_id)
        const look = looks.get(block.tool_use_id)
        looks.delete(block.tool_use_id)
        const made = creating.delete(block.tool_use_id) && block.is_error !== true ? diagramMade(resultText(block.content)) : undefined
        if (block.is_error === true && call.kind === 'agent') {
          // The chat already has this sub-agent's "started" line, so its failing is said as its end is said
          // everywhere else, with the reason it gave: "The sub-agent did not finish: … (…)".
          const why = brief(resultText(block.content), 200)
          step(`${subAgentEnded(call, 'did not finish')}${why ? ` (${why})` : ''}`, 'agent', false)
        } else if (block.is_error === true) {
          const failed = describeFailure(call, resultText(block.content))
          step(failed.line, failed.kind, false, undefined, look)
        } else if (call.kind === 'agent') {
          step(subAgentEnded(call, 'finished'), 'agent', true)
        } else {
          const said = answered ? answered(resultText(block.content)) : call
          step(said.line, said.kind, true, made, look)
        }
      }
    }
  }

  const onLine = (line: string): void => {
    let event: unknown
    try {
      event = JSON.parse(line)
    } catch {
      return
    }
    if (!isRecord(event)) return
    const fromSubAgent = typeof event.parent_tool_use_id === 'string'
    if (event.type === 'system' && event.subtype === 'init') {
      if (typeof event.session_id === 'string') sink.session(event.session_id)
      const servers = Array.isArray(event.mcp_servers) ? event.mcp_servers.filter(isRecord) : []
      const tools = servers.find((server) => typeof server.name === 'string' && TECH.mcpKey.read.includes(server.name))
      if (tools && tools.status !== 'connected') step(`${TOOLS_NOT_STARTED} (${brief(tools.status, 30)})`, 'other', false)
    } else if (event.type === 'system' && event.subtype === 'task_started' && typeof event.tool_use_id === 'string') {
      if (event.is_backgrounded === true) background.add(event.tool_use_id)
    } else if (event.type === 'system' && event.subtype === 'task_notification' && typeof event.tool_use_id === 'string') {
      // The end of a sub-agent. One in the foreground is over when its call returns, which says so just after.
      const call = calls.get(event.tool_use_id)
      if (!call || !background.has(event.tool_use_id)) return
      calls.delete(event.tool_use_id)
      background.delete(event.tool_use_id)
      step(subAgentEnded(call, event.status === 'completed' ? 'finished' : event.status === 'stopped' ? 'was stopped' : 'did not finish'), 'agent', event.status === 'completed')
    } else if (event.type === 'stream_event' && isRecord(event.event)) {
      partial = true
      if (fromSubAgent) return
      const inner = event.event
      if (inner.type === 'content_block_start' && isRecord(inner.content_block) && inner.content_block.type === 'text') pendingBreak = true
      else if (inner.type === 'content_block_delta' && isRecord(inner.delta) && inner.delta.type === 'text_delta' && typeof inner.delta.text === 'string') write(inner.delta.text)
    } else if (event.type === 'assistant' || event.type === 'user') {
      onMessage(event.message, fromSubAgent)
    } else if (event.type === 'result') {
      const said = typeof event.result === 'string' ? event.result.trim() : ''
      const failed = event.is_error === true || (typeof event.subtype === 'string' && event.subtype !== 'success')
      if (!failed) {
        if (!wrote && said) write(said)
        // Where nothing was changed the person can ask again; where something was, asking again would do it twice.
        const unanswered = !answered && !canBeRead(said)
        if (unanswered && counts.changed) write(noAnswerWords(counts))
        if (unanswered && !counts.changed) sink.result(false, noAnswerWords(counts))
        else sink.result(true)
        return
      }
      const reason = event.subtype === 'error_max_turns' ? 'it took more steps than it is allowed in one turn' : said || (typeof event.subtype === 'string' ? event.subtype.replace(/_/g, ' ') : 'it did not say why')
      sink.result(false, `The agent could not finish: ${brief(reason, 400)}`)
    }
  }

  return {
    push(chunk) {
      buffer += chunk
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const line = buffer.slice(0, end).trim()
        buffer = buffer.slice(end + 1)
        if (line) onLine(line)
      }
    },
    end() {
      const line = buffer.trim()
      buffer = ''
      if (line) onLine(line)
    },
  }
}

/** Plain text: everything the harness prints is the answer, without the terminal's colour and cursor codes. */
function textParser(sink: Sink): StreamParser {
  let held = ''
  const flush = (final: boolean): void => {
    // An escape sequence or a line ending cut in two by a chunk boundary waits for its other half.
    const cut = final ? -1 : held.lastIndexOf('\u001b')
    const unfinished = cut >= 0 && held.length - cut < 64 && stripAnsi(held.slice(cut)) === held.slice(cut)
    let ready = unfinished ? held.slice(0, cut) : held
    if (!final && ready.endsWith('\r')) ready = ready.slice(0, -1)
    held = held.slice(ready.length)
    const text = stripAnsi(ready).replace(/\r\n?/g, '\n')
    if (text) sink.text(text)
  }
  return {
    push(chunk) {
      held += chunk
      flush(false)
    },
    end() {
      flush(true)
    },
  }
}

export function createParser(style: OutputStyle, sink: Sink): StreamParser {
  return style === 'claude-stream-json' ? claudeParser(sink) : textParser(sink)
}
