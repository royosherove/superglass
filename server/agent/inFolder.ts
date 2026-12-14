import type { HarnessRecipe } from './harnesses'

/** Why the program of a recipe is not started in a folder that a turn names. */
export type NotInFolder = 'own-shell' | 'needs-files'

/**
 * Whether the program of a recipe is started in a folder that a turn names: null where it is, else why not.
 * It has a shell of its own, which no folder holds in (the recipe's own word, `inFolder: false`), or it finds
 * its tools through files written beside it, and this server writes nothing into a person's folder. This is
 * the one place that decides it: the check of a turn's folder (./folder.ts) and the list of agents ask here.
 */
export function notInFolder(recipe: Pick<HarnessRecipe, 'files' | 'inFolder'>): NotInFolder | null {
  if (recipe.inFolder === false) return 'own-shell'
  if (recipe.files !== undefined && recipe.files.length > 0) return 'needs-files'
  return null
}

/**
 * What the list of agents says of a recipe as `inFolder`: true where a turn that names a folder is started in it.
 * A server that other computers can reach refuses every folder, so it says false of every agent, as every
 * server does of an agent whose recipe is not found.
 */
export function listedInFolder(recipe: Pick<HarnessRecipe, 'files' | 'inFolder'> | undefined, thisComputerOnly: boolean): boolean {
  return thisComputerOnly && recipe !== undefined && notInFolder(recipe) === null
}
