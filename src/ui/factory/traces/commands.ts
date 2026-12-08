import { onlyIn } from '../../../commands/interface'
import type { CommandDef } from '../../../commands/meta'
import { openRecordedRun } from './open'

/**
 * "Open a recorded run…" (docs/traces.md): a trace file from a real system, read in this browser and shown in
 * Observe. A command of the AI factory interface that runs from every view of it, so it is no command of
 * Observe's own list (those run only while Observe is open). In Basic it is greyed with the app's one sentence
 * for that. What leaves with the diagram is said where the file is chosen, in whole sentences: the hint promises
 * no more than that the file is read here.
 */

export const RUN_OPEN = 'run.open'
export const RUN_OPEN_TITLE = 'Open a recorded run…'

export function traceCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: RUN_OPEN,
      title: RUN_OPEN_TITLE,
      group: 'Factory',
      keywords: 'import trace opentelemetry otel otlp x-ray agentcore cloudwatch real recorded file',
      run: () => {
        void openRecordedRun()
      },
      meta: { hint: 'A trace file from a real system, read on this machine' },
    },
  ])
}
