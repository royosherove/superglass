import type { SignInWay } from '../../src/api/agentSetup'
import { variableValue } from '../../src/api/variables.mjs'
import type { HarnessRecipe } from './harnesses'

/**
 * THE ONE FUNCTION that answers "the credential for this recipe, for this run" (docs/agent.md, "Adding a
 * harness"): the program's own login (nothing is handed over), a key in the variable the recipe names, or
 * Amazon Bedrock by the server's own role.
 *
 * Which one is in use needs no stored choice: a key where the server's own environment holds one in the
 * variable the recipe names, else Bedrock where the server was started with `SUPERGLASS_AGENT_THROUGH=bedrock` and
 * the recipe has it, else the login.
 */

export interface Credential {
  by: SignInWay
  /** What the program's environment gains for it. Empty for a login. */
  env: Record<string, string>
}

/** The ways a recipe has: the ones it names, else its own login and whatever its `keyEnv` and `bedrock` add. */
export function waysOf(recipe: HarnessRecipe): SignInWay[] {
  return recipe.signIn ?? ['login', ...(recipe.keyEnv !== undefined ? (['key'] as const) : []), ...(recipe.bedrock !== undefined ? (['bedrock'] as const) : [])]
}

/** The credential of a run of `recipe` on a server whose own environment is `env`. */
export function credentialFor(recipe: HarnessRecipe, env: NodeJS.ProcessEnv): Credential {
  const ways = waysOf(recipe)
  const key = recipe.keyEnv !== undefined && ways.includes('key') ? env[recipe.keyEnv] : undefined
  if (recipe.keyEnv !== undefined && key) return { by: 'key', env: { [recipe.keyEnv]: key } }
  if (variableValue(env, 'AGENT_THROUGH') === 'bedrock' && recipe.bedrock !== undefined && ways.includes('bedrock')) return { by: 'bedrock', env: { ...recipe.bedrock } }
  return { by: 'login', env: {} }
}
