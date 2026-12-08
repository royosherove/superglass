import { variableNames } from '../../src/api/variables.mjs'
import { ownKeyVariables, withoutKeys } from './harnesses'
import type { HarnessRecipe } from './harnesses'

/** The server's address as an environment holds it: under every name of its variable. */
export function addressVariables(serverUrl: string): Record<string, string> {
  return Object.fromEntries(variableNames('SERVER').map((name) => [name, serverUrl]))
}

/**
 * What an agent's program finds in its environment.
 *
 * The server's own environment, as always, MINUS what holds a key and is not this recipe's own (`withoutKeys`):
 * every variable named as a key is, and every one that some recipe lists as the one its key travels in; PLUS
 * what the recipe and the chosen model and effort set, the credential of this run, and the server's address,
 * under every name of its variable and last.
 * So a key meant for one agent is never in another's program. "Some recipe" is every recipe in force AND
 * every built-in one, in force or not: a file that takes a built-in's id (the workspace's own may) takes its
 * place on the list, never its key.
 *
 * Everything else of the server's environment still reaches the program: a login, a proxy or a cloud role that
 * works today goes on working, and a person whose own harness needs a key's variable names it (`keyEnv`).
 */
export function childEnv(server: NodeJS.ProcessEnv, recipe: HarnessRecipe, recipes: HarnessRecipe[], set: Record<string, string>, credential: Record<string, string>, serverUrl: string): NodeJS.ProcessEnv {
  return { ...withoutKeys(server, recipes, ownKeyVariables(recipe)), ...set, ...credential, ...addressVariables(serverUrl) }
}
