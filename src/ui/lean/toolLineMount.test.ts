import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * Where the app mounts the simple UI's (UI-v2's) tool line (four lines of src/App.tsx), and the rail's cell that
 * the simple UI does without, held from the file's text: what a tool line that throws leaves in the cell is ./ToolLine.test.tsx's, by the same boundary, veto
 * and hook.
 */

const app = readFileSync(new URL('../../App.tsx', import.meta.url), 'utf8')

describe('where the app lays the tool line', () => {
  it('mounts it in the status bar’s cell above the status bar’s own boundary, in a boundary of its own that is handed the veto, and only while it has its place and the folder’s lines are handed over; the class that makes the cell taller hangs on the place alone, so that it stands before the line', () => {
    expect(app).toContain('const toolLineStands = useToolLineStands()\n  const ToolLine = toolLineStands ? lines?.ToolLine : undefined')
    expect(app).toMatch(/<footer className="app__status">\s*\{ToolLine && \(\s*<Boundary name="Tool line" onCatch=\{toolLineFailed\}>\s*<ToolLine \/>\s*<\/Boundary>\s*\)\}\s*<Boundary name="Status bar" onCatch=\{footLineFailed\}>/)
    expect(app).toContain("toolLineStands ? 'app--tool-line' : ''")
    // The class and the line are named nowhere else in the file: nothing else of the app hangs on them.
    expect([app.split('app--tool-line').length - 1, app.split('<ToolLine />').length - 1]).toEqual([1, 1])
  })

  it('mounts the rail’s cell unless the rail is away: the answer is asked on the line after the tool line’s two, the class that takes the rail’s width from the window hangs on it and is named once, and the cell’s five lines stand inside the condition as they stood', () => {
    expect(app).toContain('const ToolLine = toolLineStands ? lines?.ToolLine : undefined\n  const railAway = useRailAway()\n')
    expect(app).toContain("railAway ? 'app--no-rail' : ''")
    expect(app.split('app--no-rail').length - 1).toBe(1)
    expect(app).toMatch(/\{!railAway && \(\s*<nav className="app__rail" aria-label="Tools and shapes">\s*<Boundary name="Tools">\s*<ToolRail \/>\s*<\/Boundary>\s*<\/nav>\s*\)\}/)
    expect(app.split('<ToolRail />').length - 1).toBe(1)
  })
})
