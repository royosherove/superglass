import type { CommandDef } from '../../commands/meta'
import { openHearing } from './hearing/open'
import { sendWay } from './sendWay'
import { turnsOff } from './store'
import { voice } from './voice'
import { noBoxHere } from './where'
import { HEARING_HINT, HEARING_KEYWORDS, HEARING_TITLE, LISTEN_KEYWORDS, LISTEN_TITLE, listenHint } from './words'

/**
 * The command of the microphone: "Talk to the agent", a toggle, in the list of commands and the Agent menu.
 * It is ticked exactly where running it turns the microphone off: while the app listens, and while the list of
 * commands holds a listening that goes on when the list closes.
 * Greyed, with the Agent tab's own reason, where there is no message box to talk into. No key yet: a chord a
 * Mac reaches is not chosen yet.
 *
 * "How the app hears…" opens the dialog with the steps that start Whisper, "Try it" and the row "Send"; never
 * greyed: the dialog says where things stand.
 *
 * Both are in the list and the menu on a plain diagram as in AI factory: the microphone stands wherever the
 * message box of a diagram stands.
 */

export const LISTEN = 'voice.listen'

const listen: CommandDef = {
  id: LISTEN,
  title: LISTEN_TITLE,
  group: 'Agent',
  keywords: LISTEN_KEYWORDS,
  run: () => void voice.toggle(),
  checked: () => turnsOff(voice.store.getState()),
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

export function voiceCommands(): CommandDef[] {
  return [listen, hearing]
}
