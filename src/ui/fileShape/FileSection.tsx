import { entryOf } from '../../files/table'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { PART, PART_MARK, PART_TITLE } from '../inspector/partNames'
import { Button, Section } from '../kit'
import { DOWNLOAD, downloadFileOf } from './download'
import { factsSaid } from './fileShape'

/**
 * The panel's section of a shape that names a file of the drawing: the file's own name, its kind and its size,
 * and the button that gives the file back as it came. Nothing for a shape that names no file.
 */
export function FileSection({ node }: { node: NodeItem }) {
  if (!useFileOf(node)) return null
  return (
    <Section title={PART_TITLE.file} collapsible>
      <div data-part={PART.file} style={PART_MARK}>
        <FileFacts node={node} />
      </div>
    </Section>
  )
}

/** The file a shape names, as the drawing keeps it; undefined for a shape that names none. */
function useFileOf(node: NodeItem) {
  return useDoc((s) => entryOf(s.doc, node.file))
}

/** The section's line and its button with no frame round them: a part of what a shape has (inspector/shapeParts.tsx). */
export function FileFacts({ node }: { node: NodeItem }) {
  const file = useFileOf(node)
  if (!file) return null
  return (
    <>
      <p className="insp-note" data-testid="file-facts">{factsSaid(file)}</p>
      <Button size="sm" onClick={() => void downloadFileOf(node.id)} data-testid="file-download">
        {DOWNLOAD}
      </Button>
    </>
  )
}
