import { onADisk } from '../../src/extend/packs/packPath'
import { packFacts } from '../../src/model/packFacts'

/** The packs that come with the app, each by the name that a disk holds it under: read when the first id is asked. */
let ofTheApp: Map<string, string> | undefined

/**
 * The id of the pack that comes with the app and that a disk holds under the same name as this id; undefined
 * where the app comes with no such pack. A pack of a workspace and a pack of the app lie in two folders, so a
 * pack that is installed under such an id stands beside the app's own.
 */
export function packOfTheApp(id: string): string | undefined {
  ofTheApp ??= new Map(packFacts().map((pack) => [onADisk(pack.id), pack.id]))
  return ofTheApp.get(onADisk(id))
}
