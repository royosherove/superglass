import { NAME } from '../src/name.mjs'
import { sayTheNewCommand } from './host/earlierCommand'
import { processIo } from './io'
import { run } from './run'

/**
 * The `superglass` command, as a program: `node dist-server/cli.js …`, which is what `cli/bin.js` (the `superglass`
 * bin of package.json) starts. docs/cli.md is the reference.
 */
sayTheNewCommand(process.argv, (line) => process.stderr.write(line))
run(process.argv.slice(2), processIo()).then(
  (code) => {
    // Commands that started a server or a headless browser have closed them by now; whatever is still open
    // (keep-alive sockets, timers) must not keep the command from ending. Output is flushed first: a pipe
    // may not have taken everything yet.
    const leave = (): void => process.exit(code)
    process.stdout.write('', () => process.stderr.write('', leave))
  },
  (error: unknown) => {
    process.stderr.write(`${NAME.failure}${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
    process.exit(1)
  },
)
