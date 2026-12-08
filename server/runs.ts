import { readRunRequest } from '../src/api'
import type { RunRequest } from '../src/api'

/**
 * A run request as it was sent, read (`readRunRequest`) and then asked as the app's stage asks for a run
 * (docs/design/ai-factory-spec.md, 10.3 and 12.3): a what-if on the stage is compared with "No what-if"
 * unasked, so a run with a what-if is set beside the same run without it unless the request compares it with
 * something else or asks for the factory as drawn. The answer then has the verdict as the card shows it, with
 * what changed and "was" beside every row. The server and the command line both read a request through here,
 * so a run is asked the same way whoever asks for it.
 *
 * @throws FactoryRequestError saying which field and what would have been accepted
 */
export function readRunAsked(input: unknown): RunRequest {
  const request = readRunRequest(input)
  const tried = request.whatIf !== undefined && request.whatIf.trim().toLowerCase() !== 'none'
  if (tried && request.compare === undefined && request.asDrawn !== true) request.compare = 'noWhatIf'
  return request
}
