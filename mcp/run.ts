import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { NAME } from '../src/name.mjs'
import { Backend } from './backend'
import type { BackendOptions } from './backend'
import { refuseUnknownTools } from './chat'
import { createMcpServer } from './server'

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
  const transport = new StdioServerTransport()

  let finish: () => void = () => undefined
  const done = new Promise<void>((resolve) => {
    finish = resolve
  })
  let stopping = false
  const stop = (): void => {
    if (stopping) return
    stopping = true
    // The server this process may have started, and its headless browser, go with it.
    Promise.allSettled([server.close(), backend.close()]).then(finish, finish)
  }
  // The client ends the session by closing our standard input; the transport itself does not watch for that.
  process.stdin.once('end', stop)
  process.stdin.once('close', stop)
  // Heard every time: a signal that comes again while this closes must find a listener, or it ends the process there.
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  // A closed terminal window or a dropped SSH session: unheard, it would leave the server this process started.
  process.on('SIGHUP', stop)
  transport.onclose = stop

  await server.connect(transport)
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
  await done
}
