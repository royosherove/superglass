import type { Readable, Writable } from 'node:stream'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { NAME } from '../src/name.mjs'
import { Backend } from './backend'
import type { BackendOptions } from './backend'
import { refuseUnknownTools } from './chat'
import { createMcpServer } from './server'

/** The most bytes of one message of the client, its line end counted. */
export const MOST_MESSAGE_BYTES = 10 * 1024 * 1024

/** What a session says that a longer message ended. Fixed: nothing of the message and nothing the transport said. */
export const MESSAGE_TOO_LONG = `The session ended because a message was longer than ${MOST_MESSAGE_BYTES / (1024 * 1024)} MB. Send a large text as the path of a file instead.`

export interface Session {
  transport: StdioServerTransport
  /** Ends the session. The client does so by closing the input. */
  stop: () => void
  /** Settles once everything has closed. Rejects with `MESSAGE_TOO_LONG` where a message passed the bound. */
  over: () => Promise<void>
}

/**
 * A session on two streams, whose messages have a bound. `close` closes whatever the session holds, the
 * transport with it.
 *
 * The transport closes by itself only where a message passes the bound; every other close is asked through
 * `stop`. So a close that comes before `stop` says that the transport broke off.
 */
export function sessionOn(input: Readable, output: Writable, close: () => Promise<unknown>): Session {
  const transport = new StdioServerTransport(input, output, { maxBufferSize: MOST_MESSAGE_BYTES })
  let finish: () => void = () => undefined
  const done = new Promise<void>((resolve) => {
    finish = resolve
  })
  let stopping = false
  let brokeOff = false
  const stop = (): void => {
    if (stopping) return
    stopping = true
    close().then(finish, finish)
  }
  // The client ends the session by closing our input; the transport itself does not watch for that.
  input.once('end', stop)
  input.once('close', stop)
  transport.onclose = () => {
    if (!stopping) brokeOff = true
    stop()
  }
  const over = async (): Promise<void> => {
    await done
    if (brokeOff) throw new Error(MESSAGE_TOO_LONG)
  }
  return { transport, stop, over }
}

/**
 * Runs the MCP server on standard input and output until the client goes away.
 *
 * Standard output belongs to the protocol: nothing else may be written to it, so anything this process has to
 * say goes to standard error (MCP clients show it in their logs).
 *
 * `chat` makes it the server the app's own chat is handed (mcp/chat.ts): only the tools it names. A name that
 * is no tool is refused before anything is said to the client. `chatId` makes it the process of that one chat:
 * the server starts it so for a chat's agent, and only such a process shows the pictures of a message.
 */
export async function runMcpServer({ chat, chatId, ...where }: BackendOptions & { chat?: readonly string[]; chatId?: string } = {}): Promise<void> {
  const backend = new Backend(where)
  const server = createMcpServer(backend, { chat, chatId })
  refuseUnknownTools(server)
  // The server this process may have started, and its headless browser, go with it.
  const session = sessionOn(process.stdin, process.stdout, () => Promise.allSettled([server.close(), backend.close()]))
  // Heard every time: a signal that comes again while this closes must find a listener, or it ends the process there.
  process.on('SIGINT', session.stop)
  process.on('SIGTERM', session.stop)
  // A closed terminal window or a dropped SSH session: unheard, it would leave the server this process started.
  process.on('SIGHUP', session.stop)

  await server.connect(session.transport)
  // Finding or starting the Superglass server now, rather than on the first tool call, makes that call quick and
  // lets a person open the app while the agent is still thinking. A failure here is not fatal: the tools try
  // again and report what is wrong.
  backend.connect().then(
    (connection) => {
      process.stderr.write(
        `${NAME.command} mcp: using ${connection.mode === 'embedded' ? 'its own server' : 'the running server'} at ${connection.client.url} (workspace ${connection.workspace})\n`,
      )
    },
    (error: unknown) => {
      process.stderr.write(`${NAME.command} mcp: ${error instanceof Error ? error.message : String(error)}\n`)
    },
  )
  await session.over()
}
