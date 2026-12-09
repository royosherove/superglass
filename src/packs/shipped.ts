import type { PackFound } from './take'

/**
 * The packs that come with the app: the folders of builtin/ at the repository's root, compiled in when the app
 * is built, so that they are there with no server and in a built copy, which has no loose folder. Each is handed
 * on as the texts of its files. Nothing is read here and no picture is held: the pictures of an icon set are the
 * artwork registry's to find.
 */
const manifests = import.meta.glob('../../builtin/*/superglass-pack.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const shapes = import.meta.glob('../../builtin/*/shapes/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** Every pack that comes with the app, as it was found, in the order of the folders' names. */
export function shippedPacks(): PackFound[] {
  return Object.keys(manifests)
    .sort()
    .map((path) => {
      const id = path.split('/')[3]
      const folder = `../../builtin/${id}/shapes/`
      const files = Object.keys(shapes).filter((file) => file.startsWith(folder))
      return { id, manifest: manifests[path], shapes: files.map((file) => ({ id: file.slice(folder.length, -'.json'.length), text: shapes[file] })) }
    })
}
