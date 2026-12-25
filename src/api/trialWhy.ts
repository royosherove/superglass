import type { SetupCause } from './agentSetup.ts'

/**
 * Why an agent that was tried does not answer, in everyday words, by the cause that the server names
 * (`SETUP_CAUSES`): each the end of a sentence. Pure: the command line and the page say a cause in these words.
 */
export const TRIAL_WHY: Readonly<Record<SetupCause, string>> = {
  'not-installed': 'it is not installed',
  'signed-out': 'nobody is signed in to it',
  'no-key': 'it has no key',
  'key-refused': 'its key was refused',
  'no-credentials': 'it found no credentials',
  'not-allowed': 'its account is not allowed to use the model',
  'no-model-access': 'its account has no access to the model',
  'needs-profile': 'the model asks for a profile that is not set',
  throttled: 'its service is asked too often right now',
  'denied-by-organization': 'its organization does not allow it',
  'no-network': 'it could not reach its service',
  'tools-not-built': "the app's tools are not built",
  'tools-not-connected': "it could not start the app's tools",
  'would-not-ask': 'it would not go on without asking a person',
  timeout: 'it took longer than it is given',
  stopped: 'it was stopped before it answered',
  unknown: 'the cause is not known',
}

/** The words for a cause, by the table's own rows alone: none for a word that is no cause. */
export const trialWhyOf = (cause: string): string | undefined => (Object.hasOwn(TRIAL_WHY, cause) ? TRIAL_WHY[cause as SetupCause] : undefined)
