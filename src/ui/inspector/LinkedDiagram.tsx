import { useEffect, useMemo, useState } from 'react'
import { fileOfDiagram, linkAsKept, linkLine, placeOfLink } from '../../model/linkedDiagram'
import type { WorkspaceNames } from '../../model/linkedDiagram'
import type { ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { linkedAs } from '../docTabs/taken'
import { Button, Field, Select, TextField } from '../kit'
import { useMetCopies } from '../linked/opened'
import { copyLine } from '../linked/words'
import type { SelectOption } from '../kit'
import { readWorkspaceNames, useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { chordOf } from './bind'
import { DiagramGlyph } from './glyphs'
import { commandAllows, quick } from './quickActions'

/**
 * The "Linked diagram" section, shown for one selected Diagram shape: which diagram the shape links to
 * (src/model/linkedDiagram.ts). The workspace's diagrams are offered by their names, and a path or a web
 * address that begins with https:// may be typed. A path that leaves the workspace's folder and an address that
 * is not taken are refused where they are typed, each in its own words: nothing is kept, read or asked of them.
 *
 * Under the field the section says what the page knows of the copy that the workspace keeps of a web address.
 * It asks nobody for it: the section is drawn for a shape that a program selected too, and the server is asked
 * about a linked diagram at a person's own press on the shape alone (src/ui/linked).
 */

/** What stands in the empty field: how a link is written. */
const EXAMPLE = fileOfDiagram('payments')

/** The workspace's diagrams as the section offers them, by name: each stands for its file. Not the one on the stage, `here`: a shape of it links elsewhere. */
function offered(names: WorkspaceNames, here: string | null): Array<SelectOption<string>> {
  return [...(names ?? [])]
    .filter(([id]) => id !== here)
    .map(([id, name]) => ({ value: fileOfDiagram(id), label: name, icon: <DiagramGlyph /> }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value))
}

/** The offer of the diagram that a link names by its id, whatever the letters of the link; null where it names none of the offers. */
function chosenOf(link: string | undefined, options: Array<SelectOption<string>>): string | null {
  const place = link === undefined ? undefined : placeOfLink(link)
  if (place?.kind !== 'file' || place.id === undefined) return null
  const value = fileOfDiagram(place.id)
  return options.some((option) => option.value === value) ? value : null
}

/** What the field holds while a person types: the text, the link it was typed over, and why it was refused where it was. */
interface Draft {
  over: string | undefined
  text: string
  refused: string | null
}

/** The field as it shows a link nobody has typed over. */
const untouched = (link: string | undefined): Draft => ({ over: link, text: link ?? '', refused: null })

/** The shape links to `file` from here on (a path, or an address as it is kept), or to nothing: one undo step. */
function setLink(nodeId: ID, file: string | undefined): void {
  useDoc.getState().apply((draft) => {
    const node = draft.nodes[nodeId]
    if (!node) return
    if (file === undefined) delete node.linkedDiagram
    else node.linkedDiagram = file
  })
}

export function LinkedDiagram({ node }: { node: NodeItem }) {
  const names = useWorkspaceNames((s) => s.names)
  // The offer is the workspace as it is when the section is opened.
  useEffect(() => {
    void readWorkspaceNames()
  }, [])
  const link = node.linkedDiagram
  const [draft, setDraft] = useState<Draft>(() => untouched(link))
  // What was typed over another link is no longer what the field holds: the offer or Undo changed the link since.
  const { text, refused } = draft.over === link ? draft : untouched(link)
  const here = useDoc(linkedAs)
  // A link may be a name that every object answers to, such as `constructor`: only what the page noted itself is a copy.
  const copy = useMetCopies((s) => (link !== undefined && Object.hasOwn(s.met, link) ? s.met[link] : undefined))
  // When the section was first drawn: "today" in what it says of a download is said as of then.
  const [drawnAt] = useState(Date.now)
  const options = useMemo(() => offered(names, here), [names, here])
  const take = (typed: string): void => {
    const place = typed.trim() === '' ? undefined : placeOfLink(typed)
    if (place?.kind === 'refused') {
      setDraft({ over: link, text: typed, refused: place.why })
      return
    }
    const kept = place && linkAsKept(place)
    setDraft(untouched(kept))
    setLink(node.id, kept)
  }
  return (
    <>
      {options.length > 0 && (
        <Field label="Links to" stack>
          <Select value={chosenOf(link, options)} options={options} placeholder="Choose a diagram" onChange={take} />
        </Field>
      )}
      <Field label="Its file in the workspace, or a web address" stack>
        <TextField value={text} onChange={(typed) => setDraft({ over: link, text: typed, refused })} onCommit={take} placeholder={EXAMPLE} spellCheck={false} invalid={refused !== null} data-link-file />
      </Field>
      <p className="insp-note" role="status" data-link-says>
        {refused ?? linkLine(node, names)}
      </p>
      {copy && (
        <p className="insp-note" data-link-copy>
          {copyLine(copy, drawnAt)}
        </p>
      )}
      <Button icon={<DiagramGlyph />} shortcut={chordOf('diagram.open')} disabled={link === undefined || !commandAllows('diagram.open')} onClick={quick.openDiagram}>
        Open it in a tab
      </Button>
    </>
  )
}
