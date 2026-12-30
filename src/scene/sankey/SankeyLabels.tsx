import { Suspense, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { Group } from 'three'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { backgroundOf } from '../../model/backgroundOf'
import { sankeyColours } from '../../model/sankeyColours'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import type { Color, ID, NodeStyle } from '../../model/types'
import { selectionDrawn } from '../../store/canvasToolsHidden'
import { useDocApart } from '../../store/shapeOnStage'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { registerSmallName } from '../names'
import { useNameLoad } from '../nodes/nameLoad'
import { FlatText } from '../nodes/NodeLabel'
import { noRaycast } from '../stage/sheets/noRaycast'
import { barHue } from './barHue'
import { barPenIds } from './barPen'
import { useBarPointed } from './barPointed'
import { barWords, type BarWords } from './labelPlace'

const { size: SIZE, platePad: PAD } = SANKEY_PICTURE.words

const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]

/** The plate under words that lie over bands: a piece of the canvas, so that the words read on any band. */
function Plate({ words, canvas }: { words: BarWords; canvas: Color }) {
  const { min, max } = words.box
  return (
    <mesh name={`sankey-plate:${words.id}`} position={[(min.x + max.x) / 2, min.y, (min.z + max.z) / 2]} rotation={FLAT} raycast={noRaycast}>
      <planeGeometry args={[max.x - min.x + PAD * 2, max.z - min.z + PAD * 2]} />
      <meshBasicMaterial color={canvas} toneMapped={false} />
    </mesh>
  )
}

/**
 * The words of one bar, handed over to the readable names (../names) in the place of the name that the bar
 * does not draw: where the words are too small to read on the screen, the name of the bar is drawn once more
 * at a size that reads, and the words step back for it. That copy is by the pen where the words are.
 */
function BarWordsHandedOver({ id, byPen, children }: { id: ID; byPen: boolean; children: ReactNode }) {
  const group = useRef<Group>(null)
  const on = useUI((s) => s.names)
  useLayoutEffect(() => {
    const object = group.current
    if (!object || !on) return
    const takeBack = registerSmallName(id, { object, drawnAt: SIZE, lies: true, strength: 1, besideByPen: byPen })
    return () => {
      object.visible = true
      takeBack()
    }
  }, [id, on, byPen])
  return (
    <group ref={group} name={`sankey-words-of:${id}`}>
      {children}
    </group>
  )
}

/**
 * The words beside the bars of one Sankey, `sankey-words:<id>`: the name of each bar over its amount, lying
 * level where ./labelPlace.ts puts them, the same in the flat and in the tilted view (there each line turns
 * to be read from the far side). They take no press. Words that have no room in a crowded column are drawn
 * while their bar is pointed at or picked, in a capture by what the film laid and never by the person who saves.
 * A bar that is not on the stage ("show only", a phase) has no words; the words of the others lie where they
 * lay. The words of a bar are written by the pen where ./barPen.ts says so.
 */
export function SankeyLabels({ id }: { id: ID }) {
  const doc = useDocApart()
  const in3d = useUI((s) => s.viewMode === '3d')
  const picked = useUI((s) => selectionDrawn(s).nodeIds)
  useUI((s) => s.shownNodeIds)
  const { plan, names } = useNameLoad()
  const laid = sankeyLaid(doc, id)
  const pointed = useBarPointed(laid)
  if (!laid) return null
  const canvas = backgroundOf(doc)
  const drawn = barWords(doc, id).filter((words) => isNodeShown(words.id) && (words.fits || words.id === pointed || picked.includes(words.id)))
  return (
    <group name={`sankey-words:${id}`}>
      <Suspense fallback={null}>
        {drawn.map((words) => {
          const bar = doc.nodes[words.id]
          const color = sankeyColours({ theme: laid.sankey.theme, style: laid.sankey.style, fill: barHue(doc, bar), canvas }).words
          const penIds = barPenIds(plan, names, words)
          return (
            <BarWordsHandedOver key={words.id} id={words.id} byPen={penIds !== null}>
              {words.plate && <Plate words={words} canvas={canvas} />}
              {words.lines.map((line, nth) => {
                // The places are measured in the usual font, so the words are set in it whatever the font of the bar.
                const style: NodeStyle = { ...bar.style, bold: line.bold, italic: false, font: undefined }
                return <FlatText key={nth} position={[line.x, words.box.min.y, line.z]} turn={in3d ? 0 : null} text={line.text} style={style} fontSize={SIZE} color={color} opacity={1} maxWidth={Infinity} anchorX="left" anchorY="middle" pickable={false} penId={penIds?.[nth]} />
              })}
            </BarWordsHandedOver>
          )
        })}
      </Suspense>
    </group>
  )
}
