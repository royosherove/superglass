import type { HarnessSetup, HowOnThisComputer, ServerSetup } from '../../src/api/agentSetup'
import { brief } from './activity'
import { childEnv } from './childEnv'
import { credentialFor, waysOf } from './credentials'
import { holdsKey, isVariableName, untestedNote } from './harnesses'
import type { AgentConfig, HarnessRecipe } from './harnesses'
import { linesFor } from './nine'
import { lackSaid, whereFrom } from './place'

/**
 * Setting the agent up (docs/agent.md): what a run of an agent's program is handed, and what the list of
 * harnesses says beside what it always said: how each agent signs in, the lines to copy, and where the server
 * runs. A recipe says where its credential comes from, and its program gets that and no other recipe's.
 */

/** What only the agent service has, lent once. */
export interface SetupDeps {
  /** The recipes and limits in force. */
  config: () => Promise<AgentConfig>
  /** Whether the server answers this computer alone. Where other computers reach it, others read what it says. */
  thisComputerOnly: boolean
}

/** A harness as the list says it before this file adds to it. */
interface ListedHarness {
  id: string
  name: string
  installed: boolean
  note?: string
  signedOut?: boolean
}

export interface Setup {
  /** The environment of one run of a recipe's program, and the keys in it, whatever variable holds one: what the program says is scrubbed of them (scrub.ts). */
  envFor: (recipe: HarnessRecipe, set: Record<string, string>, serverUrl: string) => Promise<{ env: NodeJS.ProcessEnv; keys: string[] }>
  /** The sentence for a program that is not there: on a person's own machine the one it always was. */
  notInstalled: (recipe: HarnessRecipe, note: string | undefined) => string
  /** Why the config file is not used, as this server says it: without the file's path where others read it. */
  configError: (settings: AgentConfig) => string | undefined
  /**
   * The sentence for an id that is no harness of this server. Where the server offers no agent because its
   * named config file was refused (`loadConfig`), that is what is wrong, and the id is beside the point: a
   * person who named no agent is not told of the default of a list this server does not offer.
   */
  noHarness: (settings: AgentConfig, id: string) => string
  /** What the list gains: once for the server, and for each of its harnesses. */
  fields: <Listed extends ListedHarness>(settings: AgentConfig, harnesses: Listed[]) => ServerSetup & { harnesses: Array<Listed & HarnessSetup> }
}

/**
 * The line that sets a variable in the terminal that starts the server, with a place for the key. The name is
 * a text of a config file and the line is pasted into a shell: there is a line only for a name that is a
 * variable's name and nothing else (`isVariableName`), whatever let the recipe in.
 */
const keyLine = (variable: string): string | undefined => (isVariableName(variable) ? `${process.platform === 'win32' ? 'set' : 'export'} ${variable}=<your key>` : undefined)

/**
 * The lines to copy on a person's own machine: the one that sets the recipe's key where it takes one, and,
 * for a recipe of the app's own (`appsOwn`), those of its program. A recipe that a config file wrote under a
 * built-in id is not the app's, also where it starts a program of the same name: the app's lines are not said of it.
 */
function linesToCopy(recipe: HarnessRecipe, appsOwn: boolean): HowOnThisComputer {
  const key = recipe.keyEnv !== undefined && waysOf(recipe).includes('key') ? keyLine(recipe.keyEnv) : undefined
  return { ...(appsOwn ? linesFor(recipe) : {}), ...(key !== undefined ? { key } : {}) }
}

export function createSetup(deps: SetupDeps): Setup {
  const where = whereFrom(process.env)
  /**
   * Whether others than whoever started the server read what it says: it was set up for others, or other
   * computers reach it. They are told no path of the config file, no line to copy and no variable's name.
   */
  const forOthers = where.place === 'hosted' || !deps.thisComputerOnly
  const configError = (settings: AgentConfig): string | undefined => (forOthers ? settings.errorForOthers : settings.error)

  /** A row of the list with what setting the agent up says of it. */
  const withSetup = <Listed extends ListedHarness>(row: Listed, recipe: HarnessRecipe, appsOwn: boolean): Listed & HarnessSetup => {
    const signInBy = credentialFor(recipe, process.env).by
    // Whether somebody is signed in to the program itself matters only where its own login is what would be used.
    const signedOut = row.signedOut === true && signInBy === 'login'
    // The row's note where the login's word is not shown: the one the list had before it asked who is signed in.
    const unasked = row.signedOut === true ? untestedNote(recipe) : row.note
    // On a person's own machine a note is the one it always was; a hosted server says the two lacks its own way.
    const note = !row.installed ? lackSaid(where, 'not-installed', recipe.name, row.note ?? '') : signedOut ? lackSaid(where, 'signed-out', recipe.name, row.note ?? '') : unasked
    const { note: _note, signedOut: _signedOut, ...rest } = row
    const setup: HarnessSetup = {
      signIn: waysOf(recipe),
      signInBy,
      ...(recipe.untested ? { untested: true as const } : {}),
      how: where.place === 'hosted' ? { add: where.add } : forOthers ? {} : linesToCopy(recipe, appsOwn),
    }
    return { ...rest, ...(note ? { note } : {}), ...(signedOut ? { signedOut: true } : {}), ...setup } as Listed & HarnessSetup
  }

  return {
    async envFor(recipe, set, serverUrl) {
      const settings = await deps.config()
      const env = childEnv(process.env, recipe, settings.harnesses, set, credentialFor(recipe, process.env).env, serverUrl)
      const isKey = holdsKey(settings.harnesses)
      return { env, keys: Object.entries(env).flatMap(([variable, value]) => (isKey(variable) && value ? [value] : [])) }
    },

    notInstalled: (recipe, note) => lackSaid(where, 'not-installed', recipe.name, `${recipe.name} is not installed on this machine. ${note ?? ''}`.trim()),

    configError,

    noHarness(settings, id) {
      const error = configError(settings)
      return settings.harnesses.length === 0 && error !== undefined ? error : `There is no harness called "${brief(id, 40)}". GET /api/agent/harnesses lists the ones this server can run.`
    },

    fields: (settings, harnesses) => ({
      // Each row with the recipe in force that it is the row of.
      harnesses: harnesses.flatMap((row) => settings.harnesses.filter((recipe) => recipe.id === row.id).map((recipe) => withSetup(row, recipe, settings.written?.includes(recipe.id) !== true))),
      place: where.place,
      ...(where.place === 'hosted' ? { placeName: where.placeName } : {}),
      keys: false,
    }),
  }
}
