import { nameInMarksWhole } from '../../api/labelSaid'
import { variableWritten } from '../../api/variables.mjs'
import { NAME } from '../../name.mjs'
import type { HearingAbout } from '../../voice/about'
import type { Dropped, HearingFault, NoPause } from '../../voice/recogniser'
import type { SpokenAct } from '../../voice/spoken'
import type { SendWay } from './sendWay'

/** Every sentence a person reads of talking to the agent, in one place; the part "How the app hears" of Settings has its own (./hearing/words.ts). */

export const LISTEN_TITLE = 'Talk to the agent'
export const LISTEN_KEYWORDS = 'microphone speak dictate hands free speech say'
/** When a spoken message goes, as the command's hint and the microphone's help say it: they follow the row "Send". */
const SENT_WHEN: Record<SendWay, string> = { pause: 'when you pause', say: 'when you say “send it”' }
export function listenHint(way: SendWay): string {
  return `What you say is written in the message box and sent ${SENT_WHEN[way]}`
}

/** The command that opens "How the app hears", and the button that does where nothing can hear. */
export const HEARING_TITLE = 'How the app hears…'
export const HEARING_KEYWORDS = 'whisper recogniser set up install steps try it voice hearing speech sound listen microphone settings send it when i stop talking'
export const HEARING_HINT = 'Start Whisper on your Mac, try it, choose when your words are sent'

/** The command that has the agent's answers read aloud; the reason it is greyed where the browser has no voice made on this computer. */
export const ALOUD_TITLE = 'Read the agent’s answers aloud'
export const ALOUD_KEYWORDS = 'out loud narrate'
export const ALOUD_HINT = 'A voice of this computer reads each answer; nothing is sent'

/** The command that opens Settings at the part where the voice that reads the answers is chosen. */
export const CHOOSE_VOICE_TITLE = 'Choose a voice…'
export const CHOOSE_VOICE_KEYWORDS = 'voices narrator pick'
export const CHOOSE_VOICE_HINT = 'The voice that reads to you: Settings opens at that part'
/**
 * The speech services that the app knows, in the order in which a server lists them: the id that the server
 * names each by, the name that a person reads, the variable that hands it to a server, and the everyday words
 * that find its row beside its name. The list of commands holds one row for each, and a press of a row asks
 * its service and no other.
 */
export const SPEECH_SERVICES = [
  { id: 'elevenlabs', name: 'ElevenLabs', variable: 'ELEVENLABS_API_KEY', words: 'eleven labs' },
  { id: 'cartesia', name: 'Cartesia', variable: 'CARTESIA_API_KEY', words: '' },
] as const
export type SpeechService = (typeof SPEECH_SERVICES)[number]
export type SpeechServiceId = SpeechService['id']
/** The row that has the last answer read once by a speech service of the person's own server: its title, the words that find it, and its second line: what a press sends. */
export const answerOnceTitle = (service: SpeechService): string => `Have ${service.name} read the last answer`
export const answerOnceKeywords = (service: SpeechService): string => `${service.words} once`.trim()
export const answerOnceHint = (service: SpeechService): string => `Sends the first lines of the answer to ${service.name}`
/** The title and the second line of the row of the first service. */
export const ANSWER_ONCE_TITLE = answerOnceTitle(SPEECH_SERVICES[0])
export const ANSWER_ONCE_HINT = answerOnceHint(SPEECH_SERVICES[0])
/** The reason of a row whose service the server was not handed: the variable by its name, never a value. Short, so that the wide letters of the name stand whole in the row. */
export const notHanded = (service: SpeechService): string => `Needs ${variableWritten(service.variable)}.`
/** Said in place of the sentence of a line that failed, where the line bore the voice that a person chose and the server answered that the service has no such voice: what is so, and where one is chosen. */
export const chosenVoiceGone = (service: SpeechService): string => `${service.name} does not have the voice you chose. Choose one in Settings, Connections.`
/** Why the last answer is not sent to the speech service: the row's reason, and of `noWords` also the message where a press finds no words in its first lines. */
export const ANSWER_NOT_SENT = {
  none: 'The agent has not answered in this chat yet.',
  working: 'The agent is still working on its answer.',
  stopped: 'The last answer was stopped.',
  noWords: 'The last answer has no words to say.',
  presenting: 'Not while a talk is presented.',
  recording: 'Not while a take is recorded.',
  notAsked: 'Only for an answer that you asked for on this page.',
} as const
/** The message where the server does not have the service of a press: the variable of each service by its name, never a value. */
export const NO_SERVICE = `No speech service is ready: start the server with ${SPEECH_SERVICES.map((service) => variableWritten(service.variable)).join(' or ')} set.`
export const NO_VOICE_HERE = 'This browser has no voice on this computer to read aloud with'
/** Said in its place where the browser lists voices of this computer and an online voice bears the name of each. */
export const EVERY_VOICE_SHARES_ITS_NAME = 'Every voice of this computer shares its name with an online voice, so none is offered'

export const LISTENING = 'Listening'
/** The sign's head while an answer is read aloud, and the same in the short sign's one word. */
export const READING_BRIEF = 'Reading'
export const READING_ALOUD = `${READING_BRIEF} aloud`
/** The sign's button while an answer is read aloud, and beside it the way to silence it with no pointer. */
export const QUIET = 'Quiet'
export const SAY_QUIET = 'or say “quiet”'
/** What became of “quiet” or “stop” that silenced an answer; what the sign says of “quiet” while nothing is read. */
export const READING_STOPPED = 'reading stopped.'
export const NOTHING_READ = 'Nothing is being read aloud.'
/** What the sign says of words heard while an answer was read aloud, also where they began before it: the loudspeaker is heard too, so they are not taken. */
export const NOT_HEARD_ALOUD = 'Not heard while the answer was read aloud: say it again.'
/** The message, once for an answer, where the browser did not speak it or its voice failed: the answer stays in the chat. */
export const NOT_READ = {
  refused: 'Your browser did not read the answer aloud.',
  failed: 'The answer could not be read aloud.',
} as const
/** The same in the short sign, whose head has room for a word: what the microphone is doing, never a sentence. */
export const OPENING_BRIEF = 'Waiting'
export const OPENING = `${OPENING_BRIEF} for your browser to allow the microphone`
export const WRITING = 'Writing it down…'
export const STOP_LISTENING = 'Stop listening'
export const STOP_AGENT = 'Stop the agent'
export const GO_ON = 'Go on'
export const CLOSE = 'Close'
export const WORKING = 'Working'
export const NOT_NOW = 'Not now'
/** The sign's head after a fault ended listening. */
export const MIC_OFF = 'The microphone is off'
export const MIC_OFF_BRIEF = 'Mic off'
/** Beside the sign's button: the way to turn it off with no pointer. */
export const SAY_STOP = 'or say “stop listening”'
/** Beside the sign's button "How the app hears…": the way to it with no pointer, by the key of the list of commands. */
export function orInTheList(chord: string | undefined): string {
  return chord === undefined ? '' : `or press ${chord} and type “how the app hears”`
}
/** The microphone button's help card: it names the way to the choice of when a message goes, which has no button while Whisper answers. */
export function micHelp(way: SendWay): string {
  return `Talk to the agent: what you say is written here and sent ${SENT_WHEN[way]}. Press again, or say “stop listening”, to turn the microphone off. To choose when it is sent, find “${HEARING_TITLE}” in the list of commands.`
}

/** Under the message box while the microphone is on. */
export const LISTENING_HINT = {
  pause: 'Listening. Say “scratch that” or “stop listening”.',
  say: 'Listening. Say “send it”, “scratch that” or “stop listening”.',
} as const
/** In the sign while heard words wait for "send it": nothing goes by itself. */
export const SAY_SEND_IT = 'Say “send it” to send.'
/** The sign's button where a room is too loud to hear a pause: it turns the row "Send". */
export const SEND_ONLY_ON_SAY = 'Send only when I say “send it”'

/** While no pause comes, on a line of the sign's own until one does. */
export const NO_PAUSE: Record<NoPause, string> = {
  cut: 'Still listening: writing down the first part.',
  'too-loud': 'Too loud to hear a pause.',
}
export const DIALOG_OPEN = 'A dialog is open: not sent.'
export const DRAWING_CHANGED = 'The drawing changed: say it again.'
export const AGENT_WORKING = 'The agent is working: your words wait.'
/** The sign's head when the page was hidden and the browser did not let the microphone go on by itself. */
export const PAUSED_BRIEF = 'Paused'
export const PAUSED = `${PAUSED_BRIEF}: press the microphone to go on`
/** Under that head, once, where a dialog that opened paused the microphone. */
export const PAUSED_BY_DIALOG = 'It paused: a dialog opened.'
/** Under the head "Paused", once, while the list of commands holds a listening. */
export const GOES_ON_AFTER_LIST = 'It goes on when the list closes.'
export const NOTHING_TO_SEND = 'Nothing to send.'
export const SCRATCHED = 'taken out of the message.'
export const NOTHING_TO_SCRATCH = 'nothing heard to take out.'

/** Why words that waited for the agent are not sent by themselves, by how its turn ended. */
export const NOT_SENT_AFTER = {
  asked: 'The agent asked something: say “send it” or “scratch that”.',
  failed: 'The agent could not finish: say “send it” or “scratch that”.',
  stopped: 'The agent was stopped: say “send it” or “scratch that”.',
} as const

/** The sign's line for a spoken turn that the person stopped. */
export const AGENT_STOPPED = 'The agent was stopped.'
/** While a heard message is held. */
export const HOLDING = 'Sends in a moment.'
/** After the words in the short sign's one line, once they have gone to the agent. */
export const SENT = 'Sent'

/** What the sign says of a stretch that was never written down; nothing of one that was too short to be speech. */
export const DROPPED: Record<Dropped, string | null> = {
  'too-short': null,
  'too-many': 'Too much at once: say it again.',
  refused: 'That could not be written down: say it again.',
}

/** What the sign says when one of the app's own words could not run and its command gives no reason. */
export const CANNOT: Partial<Record<SpokenAct, string>> = {
  undo: 'Nothing to undo.',
  redo: 'Nothing to redo.',
}

/**
 * How the chat's line of a diagram the agent made begins (server/agent/activity.ts writes it; the page cannot
 * read the server's file), and what the sign says of it where the server named no diagram to bring onto the
 * stage: it is made in the workspace and not shown.
 */
export const MADE_A_DIAGRAM = 'Created the diagram '
export function madeNotShown(line: string): string {
  return `${line}. Open it from the list of diagrams.`
}
/** The diagram a spoken turn made has come onto the stage: it has a chat of its own, so the talk starts fresh there. */
export function nowOn(name: string): string {
  return `Now on ${nameInMarksWhole(name)}: a new chat.`
}

/** "Heard “undo”: Undo": one of the app's own words, and what became of it. */
export function heardSays(phrase: string, became: string): string {
  return `Heard “${phrase}”: ${became}`
}

/** A turn's answer as the sign carries it: its first line, cut with "…" where there is more. */
export function oneLine(text: string): string {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  if (lines.length === 0) return ''
  return lines.length > 1 ? `${lines[0]} …` : lines[0]
}

/**
 * Where the sound goes with Whisper through the app's server, by where the server says its Whisper program
 * stands. Each ends "Superglass keeps none of it.": the app does not speak for a program it does not run.
 */
export function soundGoesWords(about: HearingAbout): string {
  const kept = `${NAME.display} keeps none of it.`
  if (about.where === 'this machine') return `The sound goes to Whisper on this machine; ${kept}`
  if (about.where === 'the server') return `The sound goes to the server that serves this app; ${kept}`
  return `The sound is passed by this app's server to ${about.host}; ${kept}`
}

/** The one sentence before the browser's own question. */
export function beforeTheQuestion(about: HearingAbout): string {
  return `Your browser will ask to use the microphone. ${NAME.display} listens only while its sign is on the page. ${soundGoesWords(about)}`
}

/** Why nothing can be heard, one sentence each. */
export const FAULT: Record<HearingFault, string> = {
  'not-available-here': 'This browser gives a page no microphone it can read. Chrome, Edge, Safari and Firefox on a Mac do.',
  'no-secure-address': 'A browser gives the microphone only to a page on a secure address: https, localhost or 127.0.0.1. This page is on neither.',
  'no-leave': 'The browser did not allow the microphone. Allow it for this page in the browser’s own settings for the site (the mark beside the address), then press the microphone again.',
  'no-microphone': 'The browser found no microphone on this machine.',
  'nothing-answers': 'Nothing can hear yet: no Whisper program answers this app’s server.',
  failed: 'The microphone could not be read.',
}

/** Why there is no message box to talk into: the Agent tab's states, in the tab's own words. */
export const NO_BOX = {
  unavailable: 'The agent chat is not available on this server yet',
  localOnly: 'This diagram lives only in this browser',
  practice: 'This is a tutorial’s practice drawing',
} as const
