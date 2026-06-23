# OpenAI Codex Subagents

The [Codex](https://github.com/openai/codex) counterpart to [CLAUDE_SUBAGENTS.md](CLAUDE_SUBAGENTS.md) and [OMP_SUBAGENTS.md](OMP_SUBAGENTS.md) — the same playground, expressed in Codex's harness.

Codex is OpenAI's coding agent (Rust core, `codex-rs`). From your side, delegation is the most *minimal* of the three: **no special syntax — you ask in plain language** and Codex spawns a thread. Under the hood the model invokes a built-in **`spawn_agent`** tool (the `multi_agent_v1` namespace), but you never wire that tool per-agent the way you list `Agent`/`task` in Claude Code or omp — it's always available and gated by a single global **`agents.max_depth`** (default `1`). Official docs: <https://developers.openai.com/codex/subagents>.

---

## The problem (same as the others)

Without subagents, the main agent does everything in one context window — every search and read stays there forever as noise. Subagents work in their own thread and return only the result. In Codex, a subagent is a **separate thread** running its own model and tools; only its summary comes back.

> Because each subagent does its own model and tool work, subagent workflows consume **more** tokens than a comparable single-agent run. Delegate when the isolation is worth it.

---

## Built-in agents vs custom agents

Codex ships with three **built-in agents**:

| Built-in | What it does |
|---|---|
| `default` | General-purpose fallback |
| `worker` | Execution-focused (does the work) |
| `explorer` | Read-heavy codebase exploration |

**Custom agents** are TOML files you define yourself. A custom agent whose `name` matches a built-in **takes precedence** over it.

### How the main agent invokes a subagent

You ask **in plain language** — Codex is instructed *not* to spawn unless you explicitly request delegation:

```
Spawn one agent per point, wait for all of them, and summarize the result.
```

```
use the dependency-tracer agent to find what depends on formatNumber
```

Mechanically, the model then calls the built-in **`spawn_agent`** tool, whose parameters are the per-spawn overrides:

| `spawn_agent` arg | Meaning |
|---|---|
| `message` / `items` | The task for the new agent (plain text, or structured items) |
| `agent_type` | Role to use — `default`, `worker`, `explorer`, or a custom agent name |
| `model`, `reasoning_effort`, `service_tier` | Per-spawn overrides; omit to inherit the parent's current model |
| `fork_context` | `false` (default) = clean context · `true` = inherit parent conversation (see Scenario 4) |

It returns `{ agent_id, nickname }`. Whether an agent *can* delegate further is governed globally by `agents.max_depth` (below), not by a per-agent tool list or `spawns` allowlist. In the CLI, **`/agent`** switches between active threads so you can inspect, steer, stop, or close them; the parent can also push input into a running subagent (`send_input`), and approval requests from a subagent are **routed up to the parent session** for your decision.

---

## Subagent definition

Custom subagents are **TOML files**, one per agent:

```
~/.codex/agents/      ← personal scope
.codex/agents/        ← project scope (this repo)
```

```toml
# .codex/agents/dependency-tracer.toml
name = "dependency-tracer"
description = "Traces which files import/call a function from utils.js. Use before renaming or removing a utility."

# --- optional; inherit from the parent session if omitted ---
model = "gpt-5.3-codex-spark"
model_reasoning_effort = "medium"
sandbox_mode = "read-only"        # read-only | workspace-write | danger-full-access
# mcp_servers = [...]             # per-agent MCP connections
# nickname_candidates = ["Trace", "Dep"]   # presentation-only display names

developer_instructions = """
You trace dependencies. When invoked:
1. Find every file that imports/calls the target function.
2. Report file path + line + how it's used.
3. Return only the result, not everything you read.
"""
```

| Field | Required | Notes |
|---|---|---|
| `name` | ✅ | Source of truth for spawning (filename is just convention) |
| `description` | ✅ | Tells Codex when to use this agent |
| `developer_instructions` | ✅ | Core behavioral directives (injected as developer role) |
| `model`, `model_reasoning_effort` | — | Per-agent model + effort override |
| `sandbox_mode` | — | Per-agent sandbox policy override |
| `mcp_servers`, `skills.config` | — | Per-agent tool/skill wiring |
| `nickname_candidates` | — | Readable labels for repeated spawns of the same agent |

Omitted optional fields **inherit from the parent session**.

---

## Scenario 1 — Main agent (noisy context)

Ask the main agent directly, without delegating:

```
trace which components depend on formatNumber in utils.js
```

Every search and read stays in your main thread permanently.

---

## Scenario 2 — Clean subagent (separate thread)

Delegate to a custom agent. It runs in its own thread and returns only the result:

```
use the dependency-tracer agent to find what depends on formatNumber
```

```
use the ui-auditor agent to check index.html and main.css for accessibility issues
```

Your main thread receives one clean summary. Use `/agent` to peek at the subagent's thread while it runs.

---

## Scenario 3 — Parallel fan-out

Codex's headline delegation pattern is fan-out — you describe it in plain language and Codex opens one thread per unit of work:

```
Spawn one explorer agent per component in src/components/, have each report what it
imports from ../scripts/utils.js, wait for all of them, then summarize.
```

Concurrency and lifetime are bounded by global config:

| Setting | Default | Purpose |
|---|---|---|
| `agents.max_threads` | `6` | Max concurrent open threads |
| `agents.job_max_runtime_seconds` | `1800` | Per-worker runtime cap |

---

## Scenario 4 — Context passing: clean (default) vs fork

Codex subagents have **two context modes**, chosen by the `spawn_agent` arg `fork_context`:

**Clean — `fork_context: false` (default).** The subagent starts fresh with only its new task. It still inherits the *runtime* — auth, model/provider, environment selections, exec policy, MCP/plugins — but **not** the conversation history, prior turns, or the parent's tool outputs. This is the everyday mode and matches Claude Code's / omp's clean default.

**Fork — `fork_context: true`.** The subagent inherits the parent's conversation, but **filtered**: only `system` / `developer` / `user` messages and the assistant's *final answers* are carried over — intermediate tool calls, reasoning, and inter-agent chatter are dropped. Use it when a subagent must build on context established earlier in the session. (This is Codex's analog to Claude Code's `/fork`, minus the shared prompt cache.)

Either way, Codex **reapplies the parent turn's live runtime overrides** to the child — notably the **sandbox and approval choices** you set interactively. Per-agent/per-spawn overrides let you tighten each spawn:
- `model` / `model_reasoning_effort` — cheaper/faster for mechanical agents, heavier for reasoning.
- `sandbox_mode` — mark an exploration agent `read-only` so it physically cannot edit.

Approval requests from a subagent surface in your main session even from inactive threads — press **`o`** to inspect a thread before approving.

---

## Scenario 5 — Nesting + the depth limit

Subagents *can* spawn their own subagents, but nesting is capped by a single global setting:

```toml
# config.toml
[agents]
max_depth = 1     # default: direct children only. Root session is depth 0.
```

- **Default `max_depth = 1`** — the main agent (depth 0) may spawn children (depth 1), but those children **cannot** spawn further. This is much shallower than Claude Code's fixed **5** or omp's default **2**.
- To run a deeper chain you must **raise the cap**. The docs warn: raising it "can turn broad delegation instructions into repeated fan-out, which increases token usage, latency, and local resource consumption."

The same chain as the other guides, ported to `.codex/agents/`, needs `max_depth` raised to run end-to-end:

```
main agent              (depth 0)
  └── project-auditor    (depth 1)  ← reachable at default max_depth = 1
        └── structure-checker  (depth 2)  ← needs max_depth ≥ 2
              └── import-validator   (depth 3)  ← needs max_depth ≥ 3
                    └── dependency-tracer  (depth 4)
                          └── style-sync         (depth 5)
                                └── depth-limit-tester (depth 6)
```

At the configured `max_depth`, a child still *has* the `spawn_agent` tool, but calling it returns an error straight back to the model — literally **`"Agent depth limit reached. Solve the task yourself."`** — so the chain stops cleanly (depth is tracked per thread with a saturating increment, `next_thread_spawn_depth`).

---

## Agents in this repo (Codex port)

These live in `.codex/agents/*.toml`. The Claude `tools:`/omp `spawns:` wiring has no per-agent equivalent here — delegation depth is global (`agents.max_depth`).

### Standalone agents

| Agent | `sandbox_mode` | What it does |
|---|---|---|
| `dependency-tracer` | read-only | Traces which files import/call a function from `utils.js` |
| `ui-auditor` | read-only | Checks `index.html` + `main.css` for a11y issues |
| `style-sync` | read-only | Verifies every CSS token in `:root` has a `body.dark` override |

### Nested chain agents (Scenario 5)

| Agent | Depth | Reachable at |
|---|---|---|
| `project-auditor` | 1 | default `max_depth = 1` |
| `structure-checker` | 2 | `max_depth ≥ 2` |
| `import-validator` | 3 | `max_depth ≥ 3` |
| `dependency-tracer` | 4 | `max_depth ≥ 4` |
| `style-sync` | 5 | `max_depth ≥ 5` |
| `depth-limit-tester` | 6 | `max_depth ≥ 6` |

---

## Where agents live

```
Priority (high → low):

1. .codex/agents/      ← this repo (shared with team, version controlled)
2. ~/.codex/agents/    ← personal, available in every project
3. built-in agents     ← default, worker, explorer
```

A custom agent overrides a built-in of the same `name`.

---

## Demo project structure

Identical to the other guides — the same `src/` is the shared target:

```
src/
├── index.html              ← open directly in the browser, no build step
├── styles/
│   └── main.css            ← dark/light theme, CSS custom properties
├── scripts/
│   ├── app.js              ← entry point, mounts components
│   └── utils.js            ← formatNumber, clamp, debounce  ← agents target these
└── components/
    ├── counter.js          ← imports formatNumber + clamp from ../scripts/utils.js
    └── theme-toggle.js     ← imports formatNumber from ../scripts/utils.js
```

`formatNumber` is intentionally imported in two components — a concrete cross-folder target for `dependency-tracer`.

---

## Install Codex

```sh
npm install -g @openai/codex
# or
brew install codex
```

---

## Creating your own agent

```toml
# .codex/agents/my-agent.toml
name = "my-agent"
description = "What this agent does and when to invoke it. Codex matches tasks to agents via this description."
model = "gpt-5.3-codex-spark"      # optional — inherits parent session if omitted
model_reasoning_effort = "medium"  # optional
sandbox_mode = "read-only"         # optional

developer_instructions = """
You are a specialized assistant. When invoked:
1. Do X
2. Do Y
3. Return only the result, not everything you read.
"""
```

Then invoke it in plain language (`use my-agent to …`). To let it delegate further, raise `agents.max_depth` in config.

---

## How Codex compares to Claude Code and omp

| | Claude Code | oh-my-pi | Codex |
|---|---|---|---|
| Agent definition | `.claude/agents/*.md` (frontmatter) | `.omp/agents/*.md` (frontmatter) | `.codex/agents/*.toml` |
| Spawn mechanism | `Agent` tool | `task` tool (single + batch) | NL → `spawn_agent` tool |
| Enable child spawning | `Agent` in `tools` | `spawns` field | Global `agents.max_depth` |
| Built-in agents | `Explore`, `Plan` | `explore`, `plan`, `designer`, `reviewer`, `librarian`, `oracle` | `default`, `worker`, `explorer` |
| Default subagent context | Clean (blank) | Clean (blank) | Clean (`fork_context: false`); inherits runtime not chat history |
| Inherit parent context | `/fork` (full + shared cache) | Searchable `contextFile` | `fork_context: true` (filtered history, no shared cache) |
| Depth limit | Fixed **5** | Configurable (default **2**, `-1` = ∞) | Configurable (default **1**) |
| Parallel fan-out | Multiple `Agent` calls | `tasks[]` batch | Ask in NL; `agents.max_threads` (6) |
| Per-agent model | `model` | `model`, `thinkingLevel` | `model`, `model_reasoning_effort` |
| Per-agent sandbox | (permission modes) | (settings) | `sandbox_mode` per agent |
| Inspect/steer running agents | subagent panel | agent hub / IRC | `/agent` thread switcher |

**Bottom line:** Codex is the leanest *surface* of the three — you delegate by asking in plain language, with no per-agent tool wiring or `spawns` allowlist; the model calls a built-in `spawn_agent` under the hood, capped by one global `max_depth` (default `1`, the shallowest default). It skips omp's IRC/async machinery, but it does have a clean-vs-`fork_context` choice (a filtered analog to Claude Code's fork), per-spawn model/sandbox overrides, parent→child `send_input`, approval routed up to the parent, and a `/agent` thread switcher for live inspection.
