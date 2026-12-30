# What can be drawn: kinds, concepts, and a shape of your own

The sizes of the kinds, the ids of the concepts, and a figure made of parts that stands in 3D.

## Shapes: kinds

A kind is a bare shape. Sizes are width (x) by depth (z) by height (how tall it stands in 3D).

| Kind | Size | For |
| --- | --- | --- |
| `roundedBox` | 160 x 80 x 28 | A step, service or any generic thing |
| `box` | 160 x 80 x 28 | A sharp-cornered block |
| `diamond` | 150 x 110 x 28 | A decision or branch point |
| `ellipse` | 130 x 90 x 28 | A start, end or state |
| `hexagon` | 150 x 100 x 28 | A gateway or boundary component |
| `parallelogram` | 170 x 80 x 28 | An input, output or result |
| `cloud` | 160 x 110 x 32 | An agent or an external system |
| `cylinder` | 120 x 120 x 90 | A database or other store |
| `pipe` | 190 x 64 x 64 | A queue, topic or stream |
| `person` | 64 x 72 x 10 | A person, shown as a flat icon |
| `actor` | 56 x 56 x 120 | A person or role, standing on the layer |
| `note` | 150 x 150 x 6 | A note to self or to the reader |
| `text` | 200 x 44 x 0 | Free text on the layer |
| `zone` | 440 x 300 x 2 | A boundary that groups things: a system, team, network or context |
| `image` | 220 x 150 x 6 | A picture, logo or screenshot (needs `image`: a `data:image/…;base64,` URL) |

## Shapes: the concept catalogue

A concept is a ready-made shape: a kind with a colour, a size, a label and data-flow behaviour. Use the id as
`"concept"`. `superglass catalogue --group <section>` or `get_catalogue {group}` says what each one is.
A concept that the catalogue marks `zone` after its id (`sandbox`, `boundary`, `agent-runtime` and others) is drawn
as a zone, a region that holds other shapes; `"kind": "roundedBox"` beside the concept draws it as a plain shape.

<!-- concepts:start -->
- **Agents**: `ephemeral-agent`, `always-on-agent`, `orchestrator`
- **Agent processes**: `agent-loop`, `planning`, `tool-call`, `reflection`, `self-learning-loop`, `dreaming`, `memory-consolidation`, `context-compaction`, `spawn-sub-agents`, `handoff`
- **People**: `developer`, `product-person`, `person`, `user`, `reviewer`, `on-call`, `human-in-the-loop`
- **Channels**: `slack`, `teams`, `discord`, `telegram`, `whatsapp`, `email`, `sms`, `web-chat`, `voice`
- **Triggers**: `trigger`, `webhook`, `schedule`, `chat-message`, `new-ticket`, `pr-event`, `code-push`, `failed-build`, `alarm`, `incoming-email`, `event-message`, `file-change`, `api-call`, `manual-run`, `agent-handoff`
- **Workflows**: `agent-step`, `code-step`, `wait`, `join`, `batch`, `durable-workflow`
- **Harnesses**: `kiro-ide`, `kiro-cli`, `kiro-web`, `claude-code`, `claude-desktop`, `chatgpt-desktop`, `codex-cli`, `deepseek-harness`, `gemini-cli`, `cursor`, `vscode-copilot`, `windsurf`, `opencode`, `ide`, `terminal-agent`, `cloud-session`
- **Models**: `llm-inference`, `bedrock`, `openrouter`, `llm-gateway`, `inference-endpoint`, `sagemaker-endpoint`, `embedding-model`
- **Decisions**: `decision-model`, `evaluator`, `guardrail`, `approval-gate`
- **Context**: `short-term-memory`, `long-term-memory`, `rag-db`, `aws-context`, `file-context`, `spec`
- **Extensions**: `skill`, `plugin`, `kiro-power`, `mcp-server`, `hook`, `steering`, `saved-command`, `custom-agent`
- **Tools**: `work-queue`, `traces`, `sandbox`, `factory-stage`
- **Work and code**: `production-issue`, `customer-need`, `task-item`, `pull-request`, `code-review`, `source-control`, `github`, `gitlab`, `azure-devops`, `repo`, `artifact`
- **CI/CD**: `cicd-system`, `github-actions`, `gitlab-ci`, `jenkins`, `azure-pipelines`, `codepipeline`, `ci-pipeline`, `cd-pipeline`, `build`, `lint`, `security-scan`, `package`, `artifact-registry`, `deploy`, `release`, `rollback`, `feature-flag`, `monitoring`
- **Tests**: `unit-tests`, `integration-tests`, `e2e-tests`, `smoke-tests`, `regression-tests`, `contract-tests`, `performance-tests`, `security-tests`, `acceptance-tests`, `evals`
- **Environments**: `dev-environment`, `preview-environment`, `staging`, `production`
- **Access and safety**: `identity`, `access-policy`, `secret`, `credential-vault`, `egress-gateway`, `audit-log`, `budget`, `kill-switch`
- **Flow**: `step`, `human-step`, `system-step`, `automation`, `decision`, `agent`, `result`
- **Architecture**: `client`, `gateway`, `service`, `function`, `database`, `table`, `cache`, `queue`, `storage`, `model`, `external`, `gauge`, `metric`, `counter`, `rate`, `threshold`, `boundary`
<!-- concepts:end -->

The list is a selection: the catalogue has every concept of each section, and more shapes come in packs (C4, a threat
model, Azure, Google Cloud and others): `superglass catalogue --packs` / `get_catalogue {"packs": true}`
lists them, `--pack c4` / `{"pack": "c4"}` says one. When an id is refused, the message suggests the nearest one.

What runs on one machine and the files it reads and writes is the pack Files and programs: `programs-script`, `programs-system-service`, `programs-process`, `programs-cli-tool`, `programs-timer`, `programs-terminal-session`, `programs-config-file`, `programs-data-file`, `programs-log-file`, `programs-environment-variable`. The parts of stored data are the pack Data parts: `data-parts-record` (also found by item, row, entry), `data-parts-key` (key family, primary key, pk), `data-parts-pointer` (flag, marker, current), `data-parts-column` (attribute, field), `data-parts-index` (lookup), `data-parts-schema` (structure, definition), `data-parts-query` (sql, scan), `data-parts-expiry` (ttl, expires), `data-parts-ledger` (journal) and `data-parts-change-stream` (cdc, changes, feed).
Who may do what is the pack Identity parts: `identity-parts-role` (also found by assume), `identity-parts-token` (pass, temporary credentials, session), `identity-parts-permission` (grant, allowed) and `identity-parts-group` (members); a policy is `access-policy`.
A title is `text-blocks-title` of the pack Text blocks (also found by heading, headline): one large line in the monospace font with your words as its `label`. It is a text shape and stays letters in every icon set.
Lines of code are `text-blocks-code-block` (also found by snippet) and the lines of a shell `text-blocks-terminal` (also found by console), of the same pack: a note in the monospace font on a pale or a dark ground with your lines as its `label`, `\n` between two lines. Every space is kept (write spaces, not tabs: a letter outside the font puts the whole label into the usual font), and each stays a note in every icon set.

To say which kinds of threat (STRIDE) are named at a shape of a threat model, `addShape` a mark with the concept
`threat-stride` and the kinds as its `label` (letters with blanks between, as `S E`, or names with commas between, as
`Tampering, Denial of service`), then `groupShapes` the mark with that shape. A label of more than 200 letters names
no kind. `get_threat_model` and `superglass threats` then say which kinds are named at which shapes and which have a
response: a mark of that kind grouped with an Incident (`incident-case`) in the same document.

**AWS's services** and their parts are concepts too: 346 in AWS's 24 categories, each drawn with AWS's own icon in
every shape theme that has pictures (100 by 100 there; its basic shape in `classic`), but the zone AWS account,
which is a region: the stage, a picture of it, an SVG, a PDF, a deck and the 3D model file draw AWS's icon
of an account before its title. Their ids begin `aws-`;
Amazon Bedrock is `bedrock`. Such a shape is not turned (an operation that asks for a `rotation` other than 0 is
refused: "AWS's icons are not turned.") and a `fill` is kept and paints nothing (a warning says so). The ones an AI
factory on AWS is drawn with:

<!-- aws:start -->
- **Amazon Bedrock**: `bedrock` (models, called through it), `aws-bedrock-agents` (a managed agent), `aws-bedrock-knowledge-bases` (documents to retrieve), `aws-bedrock-guardrails` (checks prompts and answers), `aws-bedrock-flows` (a prompt workflow), `aws-bedrock-prompt-management` (prompts, kept and versioned), `aws-bedrock-intelligent-prompt-routing` (picks the model), `aws-bedrock-data-automation` (documents into data), `aws-bedrock-custom-model` (your own model)
- **Models Bedrock serves**: `aws-bedrock-anthropic-claude` (Anthropic's Claude models), `aws-bedrock-meta-llama` (Meta's Llama models), `aws-bedrock-mistral-ai` (Mistral AI's models), `aws-bedrock-cohere` (text, embeddings, reranking), `aws-bedrock-ai21-labs` (AI21's Jamba models), `aws-bedrock-deepseek` (DeepSeek's reasoning models), `aws-bedrock-openai` (OpenAI's models), `aws-bedrock-stability-ai` (Stability's image models), `aws-bedrock-titan-text-embeddings` (text into vectors)
- **Amazon Bedrock AgentCore**: `aws-bedrock-agentcore` (where agents run), `aws-bedrock-agentcore-runtime` (an agent's sessions), `aws-bedrock-agentcore-memory` (what an agent remembers), `aws-bedrock-agentcore-gateway` (APIs as tools), `aws-bedrock-agentcore-identity` (credentials for agents), `aws-bedrock-agentcore-code-interpreter` (runs the agent's code), `aws-bedrock-agentcore-browser` (a cloud browser), `aws-bedrock-agentcore-observability` (traces of agents)
- **Amazon Nova**: `aws-nova` (Amazon's own models), `aws-nova-micro` (text, fastest, cheapest), `aws-nova-lite` (fast, low cost), `aws-nova-pro` (the balanced one), `aws-nova-canvas` (makes images), `aws-nova-reel` (makes short videos), `aws-nova-sonic` (speech both ways), `aws-nova-act` (agents in a browser)
- **Amazon Q**: `aws-q` (Amazon's AI assistant), `aws-q-developer` (the assistant for developers)
- **Amazon SageMaker AI**: `aws-sagemaker-ai` (build, train, deploy), `sagemaker-endpoint` (a served model), `aws-sagemaker-ai-training-job` (trains a model), `aws-sagemaker-ai-pipelines` (an ML pipeline), `aws-sagemaker-ai-model-registry` (approved model versions), `aws-sagemaker-ai-feature-store` (features, kept), `aws-sagemaker-ai-jumpstart` (ready-made models), `aws-sagemaker-ground-truth` (labels training data), `aws-sagemaker-studio-lab` (free notebooks)
- **Around them**: `aws-lambda` (runs your code), `aws-simple-storage-service` (S3: files), `aws-simple-queue-service` (SQS: a queue), `aws-dynamodb` (a key-value database), `aws-eventbridge` (carries events), `aws-step-functions` (a workflow of steps), `aws-api-gateway` (the APIs' front door), `aws-cloudwatch` (metrics, logs, alarms)
<!-- aws:end -->

The rest are in the catalogue, which lists them only when asked: `superglass catalogue --group AWS` (or `get_catalogue
{"group": "AWS"}`) gives the ids by category, a category says what each is (`--group "Artificial Intelligence"`,
`--group storage`), and `--search lambda` finds one by what people call it. A search by words also finds AWS's
resource icons, the parts of its services (`--search "s3 bucket"` lists `aws-res-simple-storage-service-bucket`
after the service), forty at the most; `--search "iam policy"` finds IAM's Permissions icon and
`--search "sts token"` its Temporary Security Credential. A search has 200 letters at the most (an
emoji counts as two). A short word is not an id: `"concept":
"S3"` is refused with `Did you mean "aws-simple-storage-service"?`, and so is a guess such as `"aws-s3"`.
A part written as people call it, such as `"IAM policy"`, is refused with the id of its icon first.

## A shape of your own that stands in 3D: `parts`

For a thing that is in no catalogue and should stand in 3D (a lego person, a bicycle): `addShape` with `"parts":
{ "superglass": "shape/1", "parts": [ … ] }`, or the list of parts alone (MCP: `add_shapes`, `apply_ops`; CLI: `superglass apply`).
Send a `"concept"` with it: it says what the shape is, so that a run and a story go through it, and its look stays that of
the parts. A figure that stands: `updateShape` `"concept": "service", "parts": "keep"`. A connector to a shape with no
concept is a relation: dotted, with no heads, and nothing travels. It carries work as soon as the shape has a concept.
A part is `{ "is": "box" | "cylinder" | "cone" | "sphere" | "rod" | "outline", "at": [x, y, z], "size": [ … ],
"colour": "#rrggbb" }`: x is right, y is UP from the base, z is towards the reader, `at` is the part's middle
(of an `outline`: where the 0 0 of its path stands, at its foot).
`box` size `[width, height, depth]`; `cylinder` and `cone` `[across, height]`; `sphere` `[across]`; `rod` has
`from`, `to`, `width` and no `at`; `outline` has `path` (SVG path data seen from above, inner sub-paths are holes) and
`height` (how far it rises from `at`); `"opacity": 0.4` in any part makes it glass (a bottle, a window); `"bevel": 2` rounds the edges of a `box`, a `cylinder` or an `outline`; `turn` is `[degrees about x, y, z]`, about `at`: an outline turned `[90, 0, 0]`
stands up and faces the reader. The figure is centred and fitted by itself: take a path as it is. Of two outlines one
over the other, the one in front needs the greater `height`, or the flat view shows only the first. FOR A LOGO OR ANY
SVG do not trace it: send its text as one part, `{ "is": "svg", "svg": "<svg …>" }`. It stands up in its own colours,
with its holes. From a file, by the command line: `superglass add-shape <diagram> --svg logo.svg --standing` (without
`--standing` it lies flat); by MCP, read the file and send its text. If you need them: `size` `[width, height, how thick]`, `at` (its middle), `turn`, `colour`, `opacity`
and `bevel` (one for all of it). Filled shapes stand, and lines as wide as they are drawn; a warning says what was left out. A logo that lies
flat is `artSvg`. On `updateShape` of a shape that has an `artSvg`, `{ "is": "svg" }` alone stands that picture up. A lego person is
two boxes for the legs, a box for the body, two cylinders for the arms and a cylinder for the head. The answer says
the size it was given (the base the
figure stands on, where connectors end); `"size"` beside `"parts"` makes it smaller or larger; `updateShape` with
`"parts"` changes the figure and keeps the shape's id and connectors. A flat drawing is `artSvg`. Look at it with a
picture in 3D. The whole form: `docs/api.md`, "A shape of parts".

A 3D model file (STL, 3MF, PLY, AMF, GLB, glTF, OBJ) that lies in the folder of the diagram, or in a folder inside
it, stands in a drawing as a 3D shape (MCP: `add_shapes` with `"model": { "path" }` on one shape; CLI:
`superglass files add <path> --diagram <diagram>`). The drawing keeps a small form of the model and not the file;
`addShape` with `"kind": "art"` and, as `file`, the id of the model's file stands the same model again.
