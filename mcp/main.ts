import { parseArgs } from 'node:util'
import { show } from '../src/api/fields'
import { variableWritten } from '../src/api/variables.mjs'
import { NAME } from '../src/name.mjs'
import { runMcpServer } from './run'

/**
 * `node dist-server/mcp.js`: the Superglass MCP server on its own, for MCP clients that are given a script to run.
 * `superglass mcp` starts the same thing. docs/mcp.md is the reference.
 */

const HELP = `${NAME.display} MCP server: tools for an agent to draw, read and export diagrams, over stdio.

Usage: node dist-server/mcp.js [options]

      --server <url>    use this ${NAME.display} server, which must be running (or ${variableWritten('SERVER')})
  -d, --dir <folder>    workspace folder for the server this process starts when none is running
                        (or ${variableWritten('DIR')}; default ./diagrams)
  -p, --port <number>   port for that server (default 4317 when it is free, else any free port)
      --chat <names>    be the server the app's own chat is handed: offer only these tools (a list
                        with commas: apply_ops,get_diagram), send no instructions, and leave out of the
                        descriptions what tells an agent outside the app to read first and to check
      --chat-id <id>    be the server of that one chat of the app's own agent: only then is the tool
                        offered that shows the pictures of a message (get_message_pictures), and it shows
                        those of that chat alone. Without it this process offers no tool that reaches a chat
  -h, --help            show this help

With no options it uses the ${NAME.display} server someone has running on http://127.0.0.1:4317, or starts one.
`

function fail(message: string): never {
  process.stderr.write(`${message}\n`)
  process.exit(2)
}

async function main(): Promise<void> {
  let values
  try {
    ;({ values } = parseArgs({
      options: {
        server: { type: 'string' },
        dir: { type: 'string', short: 'd' },
        port: { type: 'string', short: 'p' },
        chat: { type: 'string' },
        'chat-id': { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }))
  } catch (error) {
    fail(`${error instanceof Error ? error.message : String(error)}\n\n${HELP}`)
  }
  if (values.help) {
    process.stdout.write(HELP)
    return
  }
  let port: number | undefined
  if (values.port !== undefined) {
    port = Number(values.port)
    if (!Number.isInteger(port) || port < 0 || port > 65535) fail(`--port must be a whole number between 0 and 65535, not ${show(values.port)}.`)
  }
  const chat = values.chat?.split(',').map((name) => name.trim())
  await runMcpServer({ server: values.server, dir: values.dir, port, chat, chatId: values['chat-id'] })
  // The embedded server's watcher and keep-alive timers must not hold the process open once the client is gone.
  process.exit(0)
}

main().catch((error: unknown) => {
  fail(`${NAME.command} mcp: ${error instanceof Error ? error.message : String(error)}`)
})
