# Worked example: a 25-part AI software factory, with zones and a diagram inside a shape

The request: *"People and triggers (Slack, a webhook, a nightly schedule, task items) feed an always-on
orchestrator. It hands tasks to ephemeral agents in a sandbox, which use skills and an MCP server. Everything
calls models through an LLM gateway and keeps short-term and long-term memory. The agents open pull requests;
CI builds and tests; then staging and production. Show what happens inside the orchestrator too."*

This is past the size where "add everything and lay out" is enough. What makes it work:

| Decision | Why |
| --- | --- |
| Four layers by concern: People and triggers / Agents / Models and memory / Delivery | each becomes a band in 2D and a sheet in 3D |
| All four inputs on the top layer | shapes that feed the same shape, on one layer, are set side by side with one bracket into it |
| The agents, skills and MCP server `"in": "Sandbox"`; build and tests `"in": "CI"` | a zone holds its shapes, and `layout` keeps them together |
| The orchestrator's inner loop in a sub-diagram | five more shapes would crowd the Agents layer |
| One connector skips a layer (agent to pull request) | unavoidable here: expect the check to mention it |

## 1. Build it in one batch

[`ai-software-factory.ops.json`](ai-software-factory.ops.json): 4 `addLayer`, 25 `addShape` (two of them zones,
seven with `"in"`), 22 `connect`, `createSubDiagram` and ten operations inside it (`"diagram": "g1"`), two `layout`.

```bash
superglass start --no-open # the app on one workspace in your home, wherever the shell is
superglass new "AI software factory" --from-ops ai-software-factory.ops.json
# Created "ai-software-factory" … (4 layers, 25 shapes, 22 connectors, 1 sub-diagram, 5 shapes inside them)
# Warning: ops[63] (layout): the arrangement leaves 2 things to fix by hand (1 connector label lies on a shape,
#   1 connector runs through a shape):
# Warning: ops[63] (layout): The label "work arrives" of connector e6 lies on "Coding agent" (n9): …
# Warning: ops[63] (layout): Connector e16 "opens" ("Coding agent" (n9) to "Pull requests" (n18)) runs through
#   "Short-term memory" (n15) (in the 2D view and the flat exports, where the layers are overlaid). Move a shape, or …
```

What `layout` did by itself: the inputs in a row above the orchestrator, the Sandbox around its four shapes, the
CI zone around build and tests, the return connector "not yet" of the inner loop taken round the row.
What it left is said in words. (The exact finding depends on the shape theme's sizes; the method does not.)

## 2. Fix what the check lists, one move at a time

```bash
superglass check ai-software-factory                                       # what is left now (the label has settled)
# 1 thing to look at: 1 connector runs through a shape.
# - Connector e16 "opens" … runs through "Short-term memory" (n15) …
superglass outline ai-software-factory | grep -E 'Short-term memory|RAG DB'   # where are they? is there a gap?
#   n15 "Short-term memory" [short-term-memory, art] at 280,380
#   n17 "RAG DB" [rag-db, art] at 460,380
# The connector skips the layer in between, so no choice of sides clears it: take it through the gap between the two.
superglass update-connector ai-software-factory opens --to-side e --waypoints "380,380"
superglass check ai-software-factory
# Nothing to fix: no shapes overlap, no connector runs through a shape, along another or round on itself, no shown layer is left empty, every label has room on its shape at the size the document draws it. Judged in the flat view. In 3D: look at a picture.
# Checked … diagrams: (then a line for the main diagram and one for each diagram inside a shape, with what was found in it)
```

A move that makes it worse shows at once in `check` (it names the new crossings): `superglass undo
ai-software-factory`, and try another. The other tools for a stubborn connector: moving a shape out of the way
(`updateShape` `position`; try it with `superglass apply … --dry-run` first), and sides:

```bash
superglass update-connector ai-software-factory opens --from-side w --to-side w
```

Do **not** run `layout` again now: it would be left alone while the check is clean, but with one fault left it
arranges everything afresh. (`--dry-run` shows what a layout would do; `--force` insists.)

## 3. Look, a layer at a time

```bash
superglass screenshot ai-software-factory --view 2d --out whole.png            # the composition; labels are small
superglass screenshot ai-software-factory --view 2d --layer Agents --out agents.png      # one layer, readable
superglass screenshot ai-software-factory --view 2d --shapes "Build,Unit tests,Staging" --out ci.png
superglass screenshot ai-software-factory --view 2d --in g1 --out inside.png   # the orchestrator's own diagram
superglass screenshot ai-software-factory --out 3d.png                         # 3D, labels facing the camera
```

Read each picture. Check: every label reads, the bands are in order, each connector says what you mean.

## 4. Hand over

```bash
superglass start --no-open && superglass open ai-software-factory --print
superglass export ai-software-factory --out ai-software-factory.pptx
```

With the MCP tools the same steps are `create_diagram {name, ops}`, `check_diagram`, `apply_ops` (with `dryRun`
to try), `undo_change`, `screenshot_diagram {layer | shapes}`, `open_in_browser`, `export_diagram`.
