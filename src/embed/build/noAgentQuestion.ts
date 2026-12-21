/**
 * Stands in the viewer for the questions that the app puts to an agent (src/ui/agent/asking.ts). The road of
 * the stage takes one of them, the question about a tutorial, which a command of the app asks. A still drawing
 * has no chat and no command, and with this file the chat leaves the viewer: every function here says so
 * where it is called. A value that no file on the road of the viewer takes stands empty, and a row holds that
 * none is taken.
 */
import type * as App from '../../ui/agent/asking'
import { stillCannot } from './stillCannot.ts'

const cannot = stillCannot('ask an agent')

export const practising: typeof App.practising = cannot
export const ASK_THE_AGENT = ''
export const COPY_THE_QUESTION = ''
export const QUESTION_NOT_COPIED = ''
export const ASK_THE_AGENT_DOES = ''
export const COPY_THE_QUESTION_DOES = ''
export const tutorialAsks: typeof App.tutorialAsks = cannot
export const canBeAsked: typeof App.canBeAsked = cannot
export const canBeAskedHere: typeof App.canBeAskedHere = cannot
export const agentCanBeAsked: typeof App.agentCanBeAsked = cannot
export const useAgentCanBeAsked: typeof App.useAgentCanBeAsked = cannot
export const onCanBeAskedChanged: typeof App.onCanBeAskedChanged = cannot
export const lookForAgent: typeof App.lookForAgent = cannot
export const questionToCopy: typeof App.questionToCopy = cannot
export const askAboutTutorial: typeof App.askAboutTutorial = cannot
