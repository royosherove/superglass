type Shipped = typeof import('../shipped')
type Door = (folder: string) => string | undefined

/** The folder of builtin/ that holds the pack of AWS. */
export const AWS_FOLDER = 'aws'

/** The names of the doors of a module that take the name of a folder. */
export function folderDoors(shipped: object): string[] {
  return Object.entries(shipped)
    .filter(([, door]) => typeof door === 'function' && door.length > 0)
    .map(([name]) => name)
}

/**
 * The doors of the packs (`../shipped.ts`) as a copy of the app has them whose folder builtin/aws is not there:
 * every door that takes a folder has nothing for that one, the list of packs leaves it out, and all else is as
 * it is. A row that shows both copies hands in `isAway`, which is asked at each call. For the factory of a
 * `vi.mock`, which is lifted over the imports of its file and so loads this file itself:
 *
 *   vi.mock('../packs/shipped', async (original) => (await import('../packs/testing/withoutAws')).withoutAws(await original()))
 */
export function withoutAws(real: Shipped, isAway: () => boolean = () => true): Shipped {
  const doors = real as unknown as Record<string, Door>
  const shut = folderDoors(real).map((name): [string, Door] => [name, (folder) => (folder === AWS_FOLDER && isAway() ? undefined : doors[name](folder))])
  return {
    ...real,
    ...Object.fromEntries(shut),
    shippedPacks: () => real.shippedPacks().filter((pack) => pack.id !== AWS_FOLDER || !isAway()),
  }
}
