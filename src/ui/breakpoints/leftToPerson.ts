import { toast } from '../../commands/context'
import { clearedSetByAgent } from '../../runDebug/words'
import { useDoc } from '../../store/docStore'
import { clearBreakpointsSetByAgent } from '../../store/runDebug'

/**
 * A recorded run pauses only where the person asked. As one is opened, the breakpoints that an agent set on the
 * drawing are cleared and those of the person stay; one message says how many went, and none where there was none.
 */
export function leaveBreakpointsToPerson(): void {
  const count = clearBreakpointsSetByAgent(useDoc.getState().doc)
  if (count > 0) toast(clearedSetByAgent(count))
}
