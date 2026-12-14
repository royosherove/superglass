# Worked example: an AI software factory

The request: *"Draw how our software factory works: product asks for things in Slack, a planner agent hands the
work to a coding agent, which opens pull requests; checks decide whether a person reviews or the agent fixes; CI
deploys to production."*

## 1. Pick the parts from the catalogue

```bash
superglass catalogue --group Agents
superglass catalogue --search "pull request"
superglass catalogue --search "knowledge"
```

| Part | Concept | Layer |
| --- | --- | --- |
| Product, Developer, Reviewer | `product-person`, `developer`, `reviewer` | People |
| Slack | `slack` | People |
| Planner | `orchestrator` | Agents |
| Coding agent | `claude-code` | Agents |
| Pull request | `pull-request` | Agents |
| Checks pass? | `evaluator` (a diamond: a decision) | Agents |
| Knowledge base, Bedrock | `rag-db`, `bedrock` | Platform |
| GitHub, CI pipeline, Production | `github`, `ci-pipeline`, `production` | Platform |

Three layers, because there are three kinds of thing: the people, the agents that do the work, and the platform
they stand on. In 3D they stack; in 2D each becomes a band.

## 2. Build it in one batch

[`software-factory.ops.json`](software-factory.ops.json) is the whole diagram: three `addLayer`, thirteen
`addShape` (no positions), thirteen `connect` (by label), one `layout`, one `saveView`.

```bash
superglass new "Software factory" --from-ops software-factory.ops.json
# Created "software-factory" on http://127.0.0.1:4317 (3 layers, 13 shapes, 13 connectors)
# Not opened yet. Open it with: superglass open "software-factory", or give this address: http://127.0.0.1:4317/?doc=software-factory
```

With no server running the same command creates `./diagrams/software-factory.superglass.json`; with
`--file factory.superglass.json` it writes that file. With the MCP tools, pass the same list as `ops` to
`create_diagram`.

Things to notice in the file:

- The layers are added top first: `People`, then `Agents` and `Platform` with `"where": "below"`. The starter
  layer ("Layer 1") is left unused, so it is dropped.
- Dashed connectors are the supporting calls (`looks up`, `model calls`, `pairs with`); solid ones are the main flow.
- The loop back from the decision to the coding agent has `"fromSide": "s", "toSide": "s"`. Without it the
  connector runs back along the row, behind the pull request, and its label is hidden.

## 3. Look at it

```bash
superglass screenshot software-factory --out factory-2d.png --view 2d
superglass screenshot software-factory --out factory-3d.png
```

Open both pictures and check them. What a good result looks like here:

- 2D: three bands. People along the top, the agents' flow left to right in the middle (Planner, Coding agent,
  Pull request, Checks pass?), the platform along the bottom. Slack sits above the Planner, the Knowledge base
  below it; Bedrock below the Coding agent; GitHub below the Pull request. Nothing overlaps.
- 3D: three sheets, with the connectors between layers running down through them.

Read it back as text at any time:

```bash
superglass outline software-factory
```

## 4. Refine

Say the user wants the decision to stand out, and the coding agent's inner loop shown. The loop is detail, so it
goes into a diagram of its own inside the shape rather than onto the main diagram:

```bash
superglass apply software-factory - <<'EOF'
[
  { "op": "updateShape", "shape": "Checks pass?", "style": { "fill": "orange" } },
  { "op": "createSubDiagram", "shape": "Coding agent", "name": "Inside the coding agent" },
  { "op": "addShape", "diagram": "g1", "concept": "planning", "label": "Plan" },
  { "op": "addShape", "diagram": "g1", "concept": "tool-call", "label": "Edit and run" },
  { "op": "addShape", "diagram": "g1", "concept": "reflection", "label": "Check the result" },
  { "op": "connect", "diagram": "g1", "from": "Plan", "to": "Edit and run" },
  { "op": "connect", "diagram": "g1", "from": "Edit and run", "to": "Check the result" },
  { "op": "connect", "diagram": "g1", "from": "Check the result", "to": "Plan", "label": "not yet", "fromSide": "s", "toSide": "s" },
  { "op": "layout" },
  { "op": "layout", "diagram": "g1" }
]
EOF
superglass screenshot software-factory --out factory-2d.png --view 2d      # look again
superglass screenshot software-factory --out inside.png --view 2d --in g1  # and at the diagram inside the shape
```

Look again after every change, not only the first time. A connector added later between the top layer and the
bottom one, for instance, can run straight through a shape of the layer between them in the 2D view: when the
picture shows that, give the connector `fromSide` / `toSide`, or drop it.

## 5. Hand it over

```bash
superglass open software-factory --print          # the address for the user
superglass export software-factory --out software-factory.pptx    # an editable deck, with a section for the sub-diagram
superglass export software-factory --out software-factory.svg
superglass export software-factory --out software-factory.png --camera Overview --width 1920 --height 1080
```

## The same with MCP tools

1. `get_catalogue { "search": "pull request" }`
2. `create_diagram { "name": "Software factory", "layers": ["People", "Agents", "Platform"] }`
3. `add_shapes { "id": "software-factory", "shapes": [ { "concept": "product-person", "label": "Product", "layer": "People" }, … ] }`
4. `connect_shapes { "id": "software-factory", "connections": [ { "from": "Product", "to": "Slack", "label": "asks" }, … ], "layout": true }`
5. `screenshot_diagram { "id": "software-factory", "view": "2d" }`, then `"3d"`: look, and fix with `apply_ops`
6. `open_in_browser { "id": "software-factory" }`, `export_diagram { "id": "software-factory", "format": "pptx" }`
