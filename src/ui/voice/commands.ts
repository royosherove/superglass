import type { CommandDef } from '../../commands/meta'
import { splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { openHearing } from './hearing/open'
import { sendWay } from './sendWay'
import { voice } from './voice'
import { micIsLit, noBoxHere, offeredIn } from './where'
import { HEARING_HINT, HEARING_KEYWORDS, HEARING_TITLE, LISTEN_KEYWORDS, LISTEN_TITLE, listenHint } from './words'

/**
 * The command of the microphone: "Talk to the agent", a toggle, in the list of commands and the Agent menu.
 * Greyed, with the Agent tab's own reason, where there is no message box to talk into. No key yet: a chord a
 * Mac reaches is not chosen yet.
 *
 * "How the app hears…" opens the dialog with the steps that start Whisper, "Try it" and the row "Send"; never
 * greyed: the dialog says where things stand.
 *
 * Both are registered where the microphone is offered (`offeredIn`) and nowhere else, so that the list and the
 * menu of an interface that has no microphone are word for word what they were.
 */

export const LISTEN = 'voice.listen'

const listen: CommandDef = {
  id: LISTEN,
  title: LISTEN_TITLE,
  group: 'Agent',
  keywords: LISTEN_KEYWORDS,
  run: () => void voice.toggle(),
  checked: () => micIsLit(voice.store.getState()),
  enabled: () => noBoxHere() === null,
  meta: { hint: () => listenHint(sendWay.getState().way), unavailable: () => noBoxHere() ?? undefined },
}

const hearing: CommandDef = {
  id: 'voice.hearing',
  title: HEARING_TITLE,
  group: 'Agent',
  keywords: HEARING_KEYWORDS,
  run: openHearing,
  meta: { hint: HEARING_HINT },
}

const COMMANDS = [listen, hearing]

export function voiceCommands(): CommandDef[] {
  return offeredIn(useUI.getState()) ? COMMANDS : []
}

// The interface changes while the page is open: the commands come and go with it, and a microphone that was
// on goes off where it is no longer offered.
useUI.subscribe((ui, before) => {
  if (offeredIn(ui) === offeredIn(before)) return
  if (offeredIn(ui)) return registerCommands(splitDefs(COMMANDS))
  voice.off()
  unregisterCommands(COMMANDS.map((command) => command.id))
})
