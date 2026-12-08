import { parseArgs } from 'node:util'
import { runningAt } from '../src/api/runningAt.mjs'
import { setTwiceSaid, variableWritten } from '../src/api/variables.mjs'
import { NAME, TECH } from '../src/name.mjs'
import { DEFAULT_HOST, DEFAULT_MAX_BODY, DEFAULT_PORT, startServer } from './app'

/**
 * `npm run serve` / `node dist-server/server.js`: Superglass hosted locally.
 * One address for people (the app) and for agents (the API under /api). See docs/api.md.
 */

const HELP = `${NAME.display} server: the web app and its API on this machine.

Usage: node dist-server/server.js [options]

  -p, --port <number>   port to listen on (default ${DEFAULT_PORT}, or ${variableWritten('PORT')}; 0 picks a free one)
      --host <address>  address to listen on (default ${DEFAULT_HOST})
  -d, --dir <folder>    workspace folder of ${TECH.drawing.written} files (default ./diagrams, or ${variableWritten('DIR')})
      --app <folder>    built web app to serve (default: dist next to the server)
      --max-body <MB>   largest request body, in megabytes (default ${DEFAULT_MAX_BODY / 1024 / 1024})
      --max-files <MB>  how much the workspace's store of files may hold, in megabytes (default 2048, or ${variableWritten('MAX_FILES')})
      --agent-config <file>
                        harnesses for the agent chat (default: ${variableWritten('AGENT_CONFIG')}, else agent.json in the workspace)
  -h, --help            show this help
`

function fail(message: string): never {
  process.stderr.write(`${message}\n`)
  process.exit(2)
}

function numberOption(name: string, value: string | undefined, min: number, max: number): number | undefined {
  if (value === undefined) return undefined
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) fail(`--${name} must be a number between ${min} and ${max}, not "${value}".`)
  return n
}

async function main(): Promise<void> {
  let values
  try {
    ;({ values } = parseArgs({
      options: {
        port: { type: 'string', short: 'p' },
        host: { type: 'string' },
        dir: { type: 'string', short: 'd' },
        app: { type: 'string' },
        'max-body': { type: 'string' },
        'max-files': { type: 'string' },
        'agent-config': { type: 'string' },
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
  const megabytes = numberOption('max-body', values['max-body'], 1, 4096)
  const storeMegabytes = numberOption('max-files', values['max-files'], 1, 1048576)
  const twice = setTwiceSaid(process.env)
  if (twice !== undefined) process.stderr.write(`${twice}\n`)
  const running = await startServer({
    port: numberOption('port', values.port, 0, 65535),
    host: values.host,
    dir: values.dir,
    appDir: values.app,
    maxBody: megabytes === undefined ? undefined : megabytes * 1024 * 1024,
    maxFiles: storeMegabytes === undefined ? undefined : storeMegabytes * 1024 * 1024,
    agentConfig: values['agent-config'],
  })
  process.stdout.write(
    `${runningAt(running.url)}\n` +
      `  API        ${running.url}/api  (docs/api.md)\n` +
      `  Workspace  ${running.workspace.dir}\n` +
      `  Open a diagram at ${running.url}/?doc=<id>\n`,
  )
  const stop = (): void => {
    running.close().then(
      () => process.exit(0),
      () => process.exit(1),
    )
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  // A closed terminal window or a dropped SSH session: unheard, it would end the server with nothing closed.
  process.on('SIGHUP', stop)
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error))
})
