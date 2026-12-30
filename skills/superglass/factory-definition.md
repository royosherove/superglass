# A factory definition

What each place of a software factory needs, with no product chosen, drawn and saved as a file.

## A factory definition: slots and what they need

A factory definition says what each place of a software factory needs, with no product chosen for it yet.
You draw it with the shapes of the pack Abstract bindings: the card `abstract-definition`, seven stations
(`abstract-station-intake`, `abstract-station-specify`, `abstract-station-build`, `abstract-station-verify`,
`abstract-station-accept`, `abstract-station-release`, `abstract-station-learn`), five gates
(`abstract-gate-spec`, `abstract-gate-merge`, `abstract-gate-deploy`, `abstract-gate-production-action`,
`abstract-gate-binding-change`), eleven forms of intake (`abstract-intake-issue-tracker`,
`abstract-intake-production-signal`, `abstract-intake-customer-voice`, `abstract-intake-product-owner`,
`abstract-intake-test-finding`, `abstract-intake-schedule`, `abstract-intake-review-comment`,
`abstract-intake-dependency-feed`, `abstract-intake-agent-handoff`, `abstract-intake-direct-request`,
`abstract-intake-outside-change`), eight forms of verify (`abstract-verify-build-and-unit`,
`abstract-verify-acceptance-scenarios`, `abstract-verify-preview-run`,
`abstract-verify-standards-review`, `abstract-verify-security-scan`, `abstract-verify-eval-suite`,
`abstract-verify-compatibility`, `abstract-verify-load-check`), six forms of learn
(`abstract-learn-release-watch`, `abstract-learn-incident-review`, `abstract-learn-eval-harvest`,
`abstract-learn-memory-write`, `abstract-learn-outcome-signal`, `abstract-learn-lane-scorecard`), six
forms of release (`abstract-release-service-rollout`,
`abstract-release-schema-change`, `abstract-release-client-build`, `abstract-release-package-publish`,
`abstract-release-docs-publish`, `abstract-release-infrastructure-apply`), seven further parts of the line
(`abstract-line-admission`, `abstract-line-hydration`, `abstract-line-reply-in-place`,
`abstract-line-change-evidence`, `abstract-line-mid-run-stop`, `abstract-line-standards-checkpoint`,
`abstract-line-risk-router`), six parts of a platform (`abstract-platform-orchestration`,
`abstract-platform-context-memory`, `abstract-platform-isolated-runtime`,
`abstract-platform-models-tools-identity`, `abstract-platform-policy-governance`,
`abstract-platform-observability-cost`), fourteen tools of delivery and of testing
(`abstract-source-control`, `abstract-ci-build`, `abstract-artifact-registry`,
`abstract-iac-provisioning`, `abstract-preview-envs`, `abstract-feature-flags-delivery`,
`abstract-deploy-orchestration`, `abstract-schema-migration`, `abstract-code-transformation`,
`abstract-app-distribution`, `abstract-api-contracts`, `abstract-docs-publishing`,
`abstract-code-review`, `abstract-test-execution`), ten services that keep or move data
(`abstract-object-store`, `abstract-kv-cache`, `abstract-document-nosql`, `abstract-search-vector`,
`abstract-analytical-database`, `abstract-data-pipelines`, `abstract-realtime-sync`,
`abstract-backup-recovery`, `abstract-data-catalog-quality`, `abstract-file-volume`), sixteen services that
run code or serve models (`abstract-compute`, `abstract-sandbox-service`, `abstract-browser-sandbox`,
`abstract-jobs-and-workflows`, `abstract-media-processing`, `abstract-gpu-capacity`,
`abstract-dev-environments`, `abstract-model-service`, `abstract-model-gateway`, `abstract-agent-memory`,
`abstract-agent-evaluation`, `abstract-code-writing-agent`, `abstract-agent-framework`,
`abstract-company-knowledge`, `abstract-web-search`, `abstract-document-parsing`), thirty services of
network, trust and operations (`abstract-messaging`, `abstract-api-ingress`, `abstract-cdn-and-dns`,
`abstract-outbound-comms`, `abstract-tool-connectivity`, `abstract-private-networking`,
`abstract-auth-identity`, `abstract-workload-agent-identity`, `abstract-secrets-config`,
`abstract-policy-as-code`, `abstract-app-authorization`, `abstract-ai-guardrails`,
`abstract-security-scanning`, `abstract-supply-chain-attestation`, `abstract-workforce-identity`,
`abstract-encryption-key-service`, `abstract-audit-evidence`, `abstract-sensitive-data`,
`abstract-runtime-security`, `abstract-observability`, `abstract-cost-finops`, `abstract-human-channels`,
`abstract-work-tracking`, `abstract-payments-billing`, `abstract-spec-store`, `abstract-software-catalog`,
`abstract-incident-response`, `abstract-product-analytics`, `abstract-agent-payments`,
`abstract-support-desk`), 27 things that a product promises (`abstract-recoverable-database`,
`abstract-low-latency-read-model`, `abstract-retrieval-corpus`, `abstract-analytics-sink`,
`abstract-stateful-worker`, `abstract-saga-transaction`, `abstract-event-backbone`,
`abstract-slo-guarded-endpoint`, `abstract-guarded-entry-point`, `abstract-client-release-train`,
`abstract-signed-in-session`, `abstract-tenant-cell`, `abstract-personal-data-request`,
`abstract-metered-api`, `abstract-upload-pipeline`, `abstract-plan-entitlement`,
`abstract-in-product-assistant`, `abstract-customer-webhooks`, `abstract-operator-console`,
`abstract-tuned-model-release`, `abstract-interface-contract`, `abstract-standby-binding`,
`abstract-human-approval-gate`, `abstract-cost-capped-inference`, `abstract-budget-envelope`,
`abstract-scoped-credential-lease`, `abstract-tool-access`), 26 ways in which a team and its agents work
(`abstract-agent-workspace`, `abstract-leased-worker`, `abstract-eval-gated-model-slot`,
`abstract-promotion-pipeline`, `abstract-guarded-rollout`, `abstract-reversible-cutover`,
`abstract-shared-memory`, `abstract-decision-ledger`, `abstract-drift-sentinel`, `abstract-incident-loop`,
`abstract-agent-roster`, `abstract-untrusted-input-screen`, `abstract-emergency-stop`, `abstract-run-record`,
`abstract-dependency-twin`, `abstract-masked-data-copy`, `abstract-staffed-role`, `abstract-agent-pack`,
`abstract-target-onboarding`, `abstract-run-console`, `abstract-standing-agent`, `abstract-agent-team`,
`abstract-cited-web-research`, `abstract-release-dossier`, `abstract-provider-watch`,
`abstract-landing-zone`), `abstract-durable-store`, `abstract-invariant` for a standing check and
`abstract-slot` for every other slot.

**What is what.** The card is the shape `abstract-definition`, and its label names the factory. A slot is any
other shape of the pack, or any shape that says `is`. A shape that says `check` is a standing check and no slot.

**What a shape says.** A shape says things as facts: `"factory": { "facts": { "is": "relational-db" } }` in
`addShape` and `updateShape`, each value a text. A slot's facts go by these names: `is`, `kind`, `about`,
`arity`, `per`, `prefer`, `holds`, `without`, `admit`, `key`. `is` says what the slot stands for by an id of
the app's map of slots, as `relational-db`; a station, a gate, a form of a station, a further part of the
line, a part of a platform, a tool, a service of the pack or its store says it by its shape. A need is a fact
named `needs.`
and the key of the need: `needs.max-wait`. On the card the facts are `factory`, `revision`, `prefer` and,
for a need that holds for every slot, `constraints.` and its key: `constraints.max-duration`. `facts` in
`updateShape` replaces the whole map of the shape: send the facts that stay with the one that you change.

**How a value is written.** Write a flag as `true` or `false`, a count as a whole number (`4`), an amount as a
number and its unit (`2 h`), a word as it stands (`in-repo`) and a list in square brackets
(`[linux-x64, macos]`).

**The room of a shape.** A shape holds 24 facts at the most; the name of a fact has 40 letters at the most and
its value 200.

**Which connector says what.** A `connect` from a station to a gate or to the next station says the order of
the line. A `connect` from a form's slot into its station says that the station takes that form of work. A
`connect` with `"factory": { "role": "uses" }` says that the slot it leaves uses the slot it enters. A slot
that is no station, gate or form belongs to the platform on a layer named Platform, else where the map puts
what it is, else to the product.

**Who decides at a gate.** A gate says who decides in `needs.mode`: `human-approves`, `human-on-exception` or
`automated`. A gate that does not say it is left out of the file. Each condition for asking a person is a fact
by its number, from 1: `needs.exception-rule.1` with a value such as `{ when: change-size, above: 400 lines }`.
A condition that the map does not list for that gate, or that says other keys than the list gives it, is left out
of the file, and a sentence says which.

**The file.** A person saves it in the app with the command "Save the definition as a file", and its name ends
`.definition.yaml`. `export <drawing> --what definition --out <file.yaml|.yml>` writes the same file, and so
do `POST /api/diagrams/<id>/export` with the format `yaml` and `"what": "definition"` in the options and the
tool `export_diagram` with `"format": "yaml"` and `"what": "definition"`. Each says how much the file holds
and what of the drawing is not in it; the app says it under the rows of the slot that it is about. The tool
gives a path the ending `.definition.yaml` and never writes over a file that stands there. A saved file opens
as a drawing again: see `new --from <file>` in the row of `new` in `run-and-commands.md` and `fromFile` in the
row of `create_diagram` in `mcp-tools.md`. Two examples come with the app, `abstract-one-station` and
`abstract-factory`: `create_diagram` takes each as `example`.

**A small definition to copy.** These operations draw a made-up factory whole: the card, three stations and a
gate along the line, one form, one slot of the platform that Build uses and one slot of the product; the app
saves it as a file of 6 slots and 1 form with nothing left out.

```json
[
  { "op": "addShape", "id": "card", "concept": "abstract-definition", "label": "Seed library", "position": { "x": 0, "z": -300 } },
  { "op": "addShape", "id": "intake", "concept": "abstract-station-intake", "label": "Intake", "position": { "x": 0, "z": 0 }, "factory": { "facts": { "needs.max-wait": "2 h" } } },
  { "op": "addShape", "id": "specify", "concept": "abstract-station-specify", "label": "Specify", "position": { "x": 300, "z": 0 }, "factory": { "facts": { "needs.spec-location": "in-repo", "needs.questions-max": "4" } } },
  { "op": "addShape", "id": "merge", "concept": "abstract-gate-merge", "label": "Merge gate", "position": { "x": 600, "z": 0 }, "factory": { "facts": { "needs.mode": "human-approves", "needs.audit-trail": "true" } } },
  { "op": "addShape", "id": "build", "concept": "abstract-station-build", "label": "Build", "position": { "x": 900, "z": 0 }, "factory": { "facts": { "needs.max-attempts": "2" } } },
  { "op": "addShape", "id": "requests", "concept": "abstract-slot", "label": "Requests", "position": { "x": 0, "z": 300 }, "factory": { "facts": { "is": "intake-direct-request" } } },
  { "op": "addShape", "id": "runtime", "concept": "abstract-slot", "label": "Runtime", "position": { "x": 900, "z": 300 }, "factory": { "facts": { "is": "platform-isolated-runtime", "needs.platforms": "[linux-x64, macos]" } } },
  { "op": "addShape", "id": "photos", "concept": "abstract-slot", "label": "Seed photos", "position": { "x": 450, "z": 300 }, "factory": { "facts": { "is": "file-storage", "needs.file-locking": "true" } } },
  { "op": "connect", "from": "intake", "to": "specify" },
  { "op": "connect", "from": "specify", "to": "merge" },
  { "op": "connect", "from": "merge", "to": "build" },
  { "op": "connect", "from": "requests", "to": "intake" },
  { "op": "connect", "from": "build", "to": "runtime", "factory": { "role": "uses" } }
]
```
