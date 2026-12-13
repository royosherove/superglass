import { NAME } from '../../../name.mjs'
import type { HearingAbout } from '../../../voice/about'
import { HOLD_MS, TRIAL_AT_MOST_MS } from '../../../voice/pause'
import type { HearingFault } from '../../../voice/recogniser'
import { FAULT, PAUSED } from '../words'
import { MODEL_SIZE } from './steps'

/** Every sentence of the dialog "How the app hears" but the steps' own (./steps.ts). */

export const DIALOG_TITLE = 'How the app hears'
export const KEYS = 'The arrow keys choose under “Send”.'

export const WAY = 'This app’s server passes what you say to Whisper, which writes it down.'
export const LOOKING = 'Asking this app’s server whether anything can hear…'
export const ANSWERS = 'A Whisper program answers: the microphone can be used.'
export const NO_ANSWER = 'No Whisper program answers yet.'
export const CHECK_AGAIN = 'Check again'
export const CHECKING = 'Checking…'

/** Where the server is not the person's own machine there are no steps: the server hears, or its operator sets it up. */
export const SERVER_HEARS = 'This app’s server hears for you: there is nothing to set up.'
export const SERVER_CANNOT = `This server has no recogniser: its operator starts one (see “Running ${NAME.display} on your own computer”).`

export const STEPS_HEAD = 'Start Whisper on this computer'
/** Over the script: what to do with it, and that it is read before it is run, because nobody has run it yet. */
export const SCRIPT_LEAD = `One script does it all: copy it, paste it into the Terminal and run it. Read it first: nobody at ${NAME.display} has run it yet.`
export const COPY_SCRIPT = 'Copy the script for a Mac or Linux'
export const SCRIPT_DOES = `It puts whisper.cpp into the folder whisper.cpp in your home folder, downloads the model (${MODEL_SIZE}), builds it and starts it. It asks for no password and removes nothing. Whisper runs in that window: leave it open.`
/** On Windows, in the place of the script and of the line over the prompt: there is no script for Windows. */
export const ON_WINDOWS = 'On Windows, give the prompt below to a coding agent on your own computer.'
export const PROMPT_LEAD = 'Or give this to a coding agent on your own computer:'
export const COPY_PROMPT = 'Copy the prompt for a coding agent'
/** True of every agent that the app starts: it says what the app gives the agent, and nothing of an agent's own tools. */
export const CHAT_AGENT_CANNOT = `The agent in the Agent tab cannot do this for you: ${NAME.display} gives it tools that change diagrams, and none that installs a program on your computer.`
export const STEP_BY_STEP = 'Or step by step, on a Mac:'
export const STEPS_LEAD = 'Run each line in the Terminal, in this order. “Copy” takes a line; under it is the line that checks it and what you should see.'
/** Said plainly: the steps are written from the programs' own pages and were run by nobody here. */
export const NOBODY_RAN = `Nobody at ${NAME.display} has run these steps on a Mac: they are written from the pages named under each step. If a step does not do what it says here, the page it names is right.`
export const CHECK_IT = 'Check it'
export const IF_MISSING = 'If it is missing'
export const YOU_SEE = 'When it worked the Terminal prints'
export const FROM = 'From'
export const AFTER_STEPS = [
  'Started this way Whisper hears English. For another language add “-l” and its code to the last line (“-l de”), or “-l auto”.',
  'For a noisy room whisper.cpp can leave out what is not speech (“--vad” with a second model file, “-vm”). Nobody here has tried it.',
] as const

export const TRY_HEAD = 'Try it'
export const TRY_LEAD = 'Say one sentence and read what was heard and how long it took. Nothing is put in the message box and nothing is sent to the agent.'
export const TRY_IT = 'Try it'
export const TRY_AGAIN = 'Try again'
export const TRY_LISTENING = 'Listening: say a sentence'
/** The head of a sign of the microphone that stands behind the dialog, for as long as the trial holds a track. */
export const TRY_IS_LISTENING = `“${TRY_IT}” is listening`
export const TRY_CANCEL = 'Cancel'
export const TRY_NOTHING = 'Nothing was made out. Say a whole sentence, a little louder.'
/** What "Try it" says where the microphone opened and no sentence came back. */
const TRY_MISS = {
  refused: 'That could not be written down. Try again.',
  silent: `Nothing was heard in ${TRIAL_AT_MOST_MS / 1000} seconds: check which microphone your browser uses, then try again.`,
} as const
export type TrialMiss = keyof typeof TRY_MISS
export function trialFaultWords(fault: HearingFault | TrialMiss): string {
  return fault === 'refused' || fault === 'silent' ? TRY_MISS[fault] : FAULT[fault]
}
export function tookWords(ms: number): string {
  return ms < 1000 ? `Written down in ${ms} ms.` : `Written down in ${(ms / 1000).toFixed(1)} s (${ms} ms).`
}

export const SEND_HEAD = 'Send'
export const SEND_LABEL = 'When a spoken message is sent'
export const SEND_OPTIONS = { pause: 'When I stop talking', say: 'Only when I say “send it”' } as const
export const SEND_SAYS = {
  pause: `Your words go ${HOLD_MS / 1000} seconds after you stop talking. Say “scratch that” in that time to take them back.`,
  say: 'Nothing goes by itself: your words wait in the message box until you say “send it”. Best before a room, where a cough or a neighbour may be written down.',
} as const

export const GOOD_TO_KNOW = 'Good to know'
export const KNOW = [
  `While this page is hidden (another tab, a window in front of it) the microphone pauses: nothing is heard, written down or sent. Shown again it listens again, or the sign says “${PAUSED}”.`,
  `The microphone is on only while the sign “Listening” is on the page. ${NAME.display} keeps nothing you say.`,
  'Saying “undo” takes back the agent’s last answer; say it again for the one before. “Redo” puts it back.',
  'Browsers: Chrome, Edge, Safari and Firefox on a Mac, with the page on https, localhost or 127.0.0.1.',
] as const

/** Whether this server's Whisper is the person's own to start: only then are there steps. */
export function stepsAreYours(about: HearingAbout): boolean {
  return about.where === 'this machine'
}
