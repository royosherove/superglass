import { useMemo } from 'react'
import { shapeThemeOf } from '../../model/themes'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { Button } from '../kit'
import { familyLayout } from '../rail/families'
import { isBasic, offered } from '../wrap/chooser'
import { KindChooser } from '../wrap/KindChooser'
import { LIST_NAME, MEANING_HINT, TAKE_BACK } from './figureMeaningWords'

/** The list of the row "It is a": every ready-made shape that is no zone, open on the one that the figure is, and a way to say nothing again. */
export default function FigureMeaningBody({ node, onDone }: { node: NodeItem; onDone: () => void }) {
  const theme = useDoc((s) => shapeThemeOf(s.doc))
  const entries = useMemo(() => offered(theme, false).filter((entry) => !isBasic(entry)), [theme])
  const say = (concept: string | null): void => {
    onDone()
    useDoc.getState().sayWhatItIs([node.id], concept)
  }
  return (
    <>
      <p className="insp-note">{MEANING_HINT}</p>
      <KindChooser
        entries={entries}
        theme={theme}
        chosen={node.concept === undefined ? null : { concept: node.concept }}
        inItsSection
        grid={familyLayout(theme) === 'grid'}
        label={LIST_NAME}
        onChoose={(choice) => {
          if ('concept' in choice && choice.concept !== undefined) say(choice.concept)
        }}
      />
      {node.concept !== undefined && <Button onClick={() => say(null)}>{TAKE_BACK}</Button>}
    </>
  )
}
