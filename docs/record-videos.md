# Record: make a video of what you do on the canvas

## Turn Record on

Record is part of the Basic interface. In the simple UI, click the tab "Record" after "Basic". In the
advanced UI, click the third part of the switch in the top bar. Record has no keyboard shortcut, but the
list of commands finds it by name.

## Make a recording and watch it

With Record on, you see one button at the top right of the canvas: "Record". Press it, and it changes to
"Stop" while it records. When recording stops, it changes to "Play", with "Save…" and "Discard" beside it,
and "Close" if the recording is kept.

A recording captures what the drawing, the view and the data flow did, for up to 10 minutes. Press "Play"
to watch it again on the canvas. Your drawing stays as it was. Press a key or click to end the replay.

## Save it as MP4, GIF or WebM

Press "Save…" to open the Export window with "The recording" selected. You can save as MP4, GIF or WebM,
and MP4 is selected first. There are two sizes. "As recorded" keeps the shape of the canvas, up to 1920
pixels on its longest side. "Full HD" is 1920 by 1080 pixels, with the whole canvas inside.

A video has 30 frames per second, and a GIF has 15. A GIF can be up to 1 minute long. A longer recording
is not cut short: the window points you to MP4 instead. Before you save, the window shows the length, the
pixels and the frames per second. The video has no sound.

## Choose what the video shows

Use the checkboxes under the sizes. The app calls them ticks, and says under them: "The video shows the
canvas. Ticks add what you did on it." You only see the ones that your recording has something for. "Hover"
is on and the others are off until you change them. Each tick stays as you last saved it.

- "Hover" shows the highlight, the moving dots, the card and, in 3D, the small model of what you pointed at.
  A loop that lit up while the pointer rested on its line is drawn lit. Turn it off to leave these out.
- "Pointer" draws an arrow where the pointer was, with a ring at each press.
- "Grid", "Handles", "Handles and grid", "View cube" or "View cube and layer" draws those tools as in the
  recording and, in 3D, the wide frame of the layer you were on. "Handles" draws the highlight and handles of
  what you selected, the four connection dots and, in 3D, the move arrows and height handle.
- "Phase name", "Commands" or "Phase name and commands" draws the phase you were on and your commands.

No video shows the box that you drag to select several shapes, a connector while you pull it, a name while
you type it, or the bars and menus of the app. "Play" shows what you pointed at too, if "Hover" is on.

## Where recordings are kept

When Superglass runs from its own server on your computer, it keeps each recording when you press "Stop",
in the folder `.recordings` of the workspace. The folder holds up to 100 recordings and 500 MB, and one
recording can be up to 50 MB. The app never deletes a recording by itself. If a recording could not be
kept, the app tells you why, and you can still play and save it from the corner of the canvas.

"Discard" also deletes the kept copy. "Close" leaves it kept, and so does leaving Record. A recording that you
open from the list has no "Discard". Without that server you can record, play and save, but there is no list.

## Play an earlier recording

With Record on and recordings kept, the command "Recordings…" opens their list. Find it under "More" in
the simple UI, or in the list of commands. Each row shows the name of the drawing, the day and the length
of the recording, and three buttons: "Play", "Save again…" and "Forget". "Forget" asks you to confirm
first. A kept recording plays and saves on the drawing it was recorded on.

## Use Record from an agent or a script

Agents and scripts use Record through the command line or the MCP server. They can:

- Start, stop, play and discard a recording on a tab that you have open in Basic:
  `superglass view pizza-oven record start`. They cannot discard a recording that you started.
- List the kept recordings of a drawing: `superglass export pizza-oven --what recording --format md --out -`
- Save a kept recording as a video, with a server running on your computer, the app built and Chromium:
  `superglass export pizza-oven --what recording --out oven-tour.mp4` (`--option hover=false` for no hover)
- Make a video from a script of timed steps, with nobody at the screen and no tab open. The video cuts from
  step to step. The drawing is not changed and nothing is kept. The video can be up to 120 seconds long, or
  60 as a GIF. The script can be up to 2 MB. The size is 1600 by 1000 pixels unless the command asks for
  another: `superglass export pizza-oven --what recording --script oven-steps.json --out oven-tour.mp4`

See [cli.md](cli.md) for every command and its options, and [mcp.md](mcp.md) for the tools of the MCP server.
