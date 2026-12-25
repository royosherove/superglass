import type { CommandDef } from '../../commands/meta'
import { AGENT_VOICE_PART_ID } from '../settings/agentVoiceWords'
import { openSettingsAt } from '../settings/openAt'
import { aloudWay, setAloud } from './aloudWay'
import { openHearing } from './hearing/open'
import { sendWay } from './sendWay'
import { turnsOff } from './store'
import { canReadAloud, voice, whyNoVoice } from './voice'
import { noBoxHere } from './where'
import { ALOUD_HINT, ALOUD_KEYWORDS, ALOUD_TITLE, ANSWER_ONCE_HINT, ANSWER_ONCE_KEYWORDS, ANSWER_ONCE_TITLE, CHOOSE_VOICE_HINT, CHOOSE_VOICE_KEYWORDS, CHOOSE_VOICE_TITLE, HEARING_HINT, HEARING_KEYWORDS, HEARING_TITLE, LISTEN_KEYWORDS, LISTEN_TITLE, listenHint } from './words'

/**
 * The command of the microphone: "Talk to the agent", a toggle, in the list of commands and the Agent menu.
 * It is ticked exactly where running it turns the microphone off: while the app listens, and while the list of
 * commands holds a listening that goes on when the list closes.
 * Greyed, with the Agent tab's own reason, where there is no message box to talk into. No key yet: a chord a
 * Mac reaches is not chosen yet.
 *
 * "How the app hears…" opens Settings at the part with the steps that start Whisper, "Try it" and the row "Send";
 * never greyed: the part says where things stand.
 *
 * "Read the agent's answers aloud" is a switch, ticked while it is on and kept in this browser: a voice made on
 * the person's own computer reads each answer, and nothing is sent anywhere. Greyed where the browser has no such voice.
 *
 * "Choose a voice…" opens Settings at the part of that switch, where the voice is chosen and
 * heard. It is a row of the list of commands alone, never greyed: the part says where things stand.
 *
 * "Have ElevenLabs read the last answer" sends the first lines of the last answer of the chat to the speech
 * service of the person's own server, once, at this press: its second line says so. A row of the list of
 * commands alone. Greyed, with one reason each, where the chat has no last answer to say, where a talk is
 * presented or a take recorded, and where the person did not ask for that answer on this page. While such a
 * line is read, the same row silences it.
 *
 * The first three are in the list and the menu on a plain diagram as in AI factory: the microphone stands
 * wherever the message box of a diagram stands.
 */

export const LISTEN = 'voice.listen'
export const ALOUD = 'voice.aloud'
export const CHOOSE_VOICE = 'voice.choose'
export const ANSWER_ONCE = 'voice.answerOnce'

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

const aloud: CommandDef = {
  id: ALOUD,
  title: ALOUD_TITLE,
  group: 'Agent',
  keywords: ALOUD_KEYWORDS,
  run: () => setAloud(!aloudWay.getState().on),
  checked: () => aloudWay.getState().on,
  enabled: canReadAloud,
  meta: { hint: ALOUD_HINT, unavailable: () => (canReadAloud() ? undefined : whyNoVoice()) },
}

const chooseVoice: CommandDef = {
  id: CHOOSE_VOICE,
  title: CHOOSE_VOICE_TITLE,
  group: 'Agent',
  keywords: CHOOSE_VOICE_KEYWORDS,
  run: () => openSettingsAt(AGENT_VOICE_PART_ID),
  meta: { hint: CHOOSE_VOICE_HINT },
}

const answerOnce: CommandDef = {
  id: ANSWER_ONCE,
  title: ANSWER_ONCE_TITLE,
  group: 'Agent',
  keywords: ANSWER_ONCE_KEYWORDS,
  run: () => void voice.speakAnswer(),
  enabled: () => voice.whyNotSpoken() === null,
  meta: { hint: ANSWER_ONCE_HINT, unavailable: () => voice.whyNotSpoken() ?? undefined },
}

export function voiceCommands(): CommandDef[] {
  return [listen, hearing, aloud, chooseVoice, answerOnce]
}
