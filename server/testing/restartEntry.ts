import { processIo } from '../../cli/io'
import { run } from '../../cli/run'

/**
 * The command line with one thing more, for the browser test of a restart (e2e/update-handover.spec.ts): the
 * server that it runs hands its port over when its process is sent the signal SIGUSR2. No command and no route
 * of the app begins a restart. The test asks no registry, and a process that it leaves behind ends by itself.
 */
const ENDS_AFTER_MS = 5 * 60_000

setTimeout(() => process.exit(1), ENDS_AFTER_MS).unref()
run(process.argv.slice(2), { ...processIo(), serving: (running) => void process.on('SIGUSR2', () => void running.handOver()) }).then(
  (code) => process.stdout.write('', () => process.exit(code)),
  (error: unknown) => {
    console.error(error)
    process.exit(1)
  },
)
