import { CLOSE, KEEP_OPEN, KEEPING_SAYS, SHEET_NAMES } from '../../factory/words/leanLines'
import { useUI } from '../../store/uiStore'
import type { SidePanelTab } from '../../store/uiStore'
import { CommandButton } from '../chrome/CommandButton'
import { sheetPage } from '../sidePanel/away'
import { SIDE_PANEL } from '../sidePanel/words'
import { AgentConnects } from './AgentConnects'
import { useKeepsPage } from './placesKeep'

/**
 * THE SHEET'S HEAD of the simple UI (UI-v2). What is asked for at the right of the drawing is one page, and this
 * line stands over it in the place of the classic row of tabs: the page's name, "Keep open", which is lit while
 * the open place keeps this page (it then opens with the place after a reload too), and "Close". The side panel
 * draws it (src/ui/SidePanel.tsx) and hands it the tab that shows and the open view's name as its tab had it.
 *
 * The name carries the id the panel that shows is named by (`side-tab-<tab>`), so every panel keeps its name
 * for speech, and it can take the keyboard by a script: the side panel puts the keyboard there when a view's
 * page goes from under it. Over the chat, which no place keeps, the head says in the place of "Keep open"
 * whether an agent of the person's own can connect.
 */
export function SheetHead({ tab, viewName }: { tab: SidePanelTab; viewName: string }) {
  // Read anew whenever the side panel draws the head: the tab it hands in follows what the open view registered, which no store tells.
  const page = useUI((ui) => sheetPage(ui))
  const name = page === null ? '' : page === 'view' ? viewName : SHEET_NAMES[page]
  const kept = useKeepsPage(page)
  return (
    <div className="lean-sheet" data-testid="lean-sheet" data-page={page ?? undefined}>
      <span id={`side-tab-${tab}`} tabIndex={-1} className="lean-sheet__name">
        {name}
      </span>
      {page === 'agent' ? (
        <AgentConnects />
      ) : (
        <span className="lean-sheet__keep">
          <CommandButton command="view.shell.keepSide" label={KEEPING_SAYS} size="sm" tooltipSide="bottom" pressed={kept} className="chrome-agent">
            {KEEP_OPEN}
          </CommandButton>
        </span>
      )}
      <span className="lean-sheet__close">
        <CommandButton command={SIDE_PANEL.command} label={SIDE_PANEL.hide} size="sm" tooltipSide="bottom">
          {CLOSE}
        </CommandButton>
      </span>
    </div>
  )
}
