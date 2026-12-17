/**
 * What a drag says of the files it carries, for every place of the app that takes files: the drawing, the Trace
 * dock and the Agent tab. Nothing here reads what a file holds. A browser that does not say which dropped thing
 * is a folder hands every one over as a file.
 */

export function carriesFiles(e: DragEvent): boolean {
  return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')
}

/** The files of a drop without its folders (a folder is no file, and reading one fails), and how many folders came. */
export function droppedFiles(transfer: DataTransfer | null): { files: File[]; folders: number } {
  const items = Array.from(transfer?.items ?? []).filter((item) => item.kind === 'file')
  const all = Array.from(transfer?.files ?? [])
  const files = all.filter((_, index) => items[index]?.webkitGetAsEntry?.()?.isDirectory !== true)
  return { files, folders: all.length - files.length }
}
