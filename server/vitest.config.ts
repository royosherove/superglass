import { existsSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { variableWritten } from '../src/api/variables.mjs'
import { SLOW_RUNNER } from './testing/slowRunner'

/**
 * Tests of the Node side (`npm run test:server`): the server, and the CLI and MCP server next to it.
 * The app's own unit tests (src/) run with the root config, as before.
 */
export default defineConfig({
  root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  test: {
    environment: 'node',
    // No test asks npm's registry for a newer version.
    env: { [variableWritten('NO_UPDATE_CHECK')]: '1' },
    include: ['server/**/*.test.ts', 'cli/**/*.test.ts', 'mcp/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    expect: { poll: SLOW_RUNNER },
    // Two workers, or one for every twelve cores, while a wave of engineers shares the machine (see
    // `sharedMachine` in ../vite.config.ts).
    ...(existsSync(new URL('../tmp/.wave', import.meta.url))
      ? { maxWorkers: Math.max(2, Math.floor(availableParallelism() / 12)), globalSetup: [fileURLToPath(new URL('../scripts/lib/slot-tests.mjs', import.meta.url))] }
      : {}),
  },
})
