import { Copy } from 'lucide-react'
import { useState } from 'react'
import { toast } from '../../commands/context'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { Button, Dialog, Kbd } from '../kit'
import { copyRoadmap } from './copy'
import { useRoadmapNumbers } from './numbers'
import { PhaseLists } from './PhaseLists'
import './roadmap.css'
import { RoadmapTable } from './RoadmapTable'
import { phaseToOpenOn, showPhaseOnStage } from './show'
import { CLOSE, COPIED, COPY_BUTTON, KEYS_LINE, SHEET_TITLE, showOnStage } from './words'

const close = (): void => useUI.getState().openDialog(null)

/** The sheet "Roadmap". Mounted only while it is open. */
export function RoadmapSheet() {
  const open = useUI((s) => s.dialog === 'roadmap')
  return open ? <Sheet /> : null
}

/**
 * The roadmap's table (./RoadmapTable.tsx, rows whole) and under it the lists of the row in hand
 * (./PhaseLists.tsx). THE KEYBOARD: it opens on the row of the phase on the stage; the arrows, Home and End walk
 * the rows; Enter (or a press on a row) shows that phase on the stage and closes; Esc closes.
 */
function Sheet() {
  const roadmap = useRoadmapNumbers((s) => s.roadmap)
  const working = useRoadmapNumbers((s) => s.working)
  const [picked, setPicked] = useState<ID | null>(phaseToOpenOn)
  const rows = roadmap?.rows ?? []
  const inHand = rows.find((row) => row.phase.id === picked) ?? rows[0]

  const copy = async (): Promise<void> => {
    if (roadmap && (await copyRoadmap(roadmap))) toast(COPIED, 'success')
  }

  return (
    <Dialog
      open
      onClose={close}
      title={SHEET_TITLE}
      width={960}
      className="roadmap"
      footer={
        <div className="roadmap__foot">
          <span className="roadmap__keys">
            <span>
              <Kbd chord="ArrowUp" />
              <Kbd chord="ArrowDown" />
              {KEYS_LINE.walk}
            </span>
            <span>
              <Kbd chord="Enter" />
              {KEYS_LINE.show}
            </span>
            <span>
              <Kbd chord="Escape" />
              {KEYS_LINE.close}
            </span>
          </span>
          <Button icon={<Copy size={14} aria-hidden />} onClick={() => void copy()} disabled={!roadmap || working} data-roadmap="copy">
            {COPY_BUTTON}
          </Button>
          {inHand && (
            <Button variant="primary" onClick={() => showPhaseOnStage(inHand.phase.id)} data-roadmap="show">
              {showOnStage(inHand.phase.name)}
            </Button>
          )}
          <Button onClick={close}>{CLOSE}</Button>
        </div>
      }
    >
      <RoadmapTable inHand={inHand?.phase.id ?? null} form="whole" keyboard onPick={setPicked} onShow={showPhaseOnStage} />
      {inHand && <PhaseLists row={inHand} />}
    </Dialog>
  )
}
