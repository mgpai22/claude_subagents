# oh-my-pi (omp) Subagents

The [oh-my-pi](https://github.com/can1357/oh-my-pi) (`omp`) counterpart to [CLAUDE_SUBAGENTS.md](CLAUDE_SUBAGENTS.md) — the same playground, expressed in omp's harness.

`omp` is a terminal coding agent (*"a coding agent with the IDE wired in"*), a fork of [Pi](https://github.com/badlogic/pi-mono). Its subagent model covers everything Claude Code does — clean context, nested chains, worktree isolation — and adds a few things Claude Code doesn't: **live inter-agent messaging (IRC), configurable recursion depth, async background jobs, per-spawn roles, and granular spawn allowlists.**

---

## The problem (same as Claude Code)

Without subagents, the main agent handles everything in a single context window.
Every `grep`, `find`, `ls`, and `read` stays there — after 30 minutes you have 80k tokens of noise.

```
Main agent context
├── grep → result
├── glob → result
├── grep → result   ← all this stays forever
├── read → result
└── read → result
```

Subagents fix this: they work in their own window and return only the result. omp's mechanism is the **`task` tool**.

---

## Built-in agents vs custom agents

omp ships with **bundled agents** (embedded at build time):

| Bundled | What it does |
|---|---|
| `explore` | Read-only codebase search (no edit/exec tools); returns verbatim reads |
| `plan` | Reads, understands architecture, returns an implementation plan |
| `librarian` | Read-only docs/reference lookup |
| `designer` | Investigates **and** edits — UI/design work |
| `reviewer` | Reviews changes |
| `oracle` | Heavy reasoning / hard-thinking delegate |
| `task` / `quick_task` | Generic worker / minimal-effort mechanical worker |

**Custom agents** (`.omp/agents/*.md`) are project-specific agents you define yourself — your domain, your file structure, your conventions.

### How agents invoke other agents

An agent spawns another via the **`task` tool** — an explicit tool call. Whether an agent *may* spawn children is controlled by the **`spawns`** frontmatter field, not by listing a tool:

```markdown
---
name: my-orchestrator
description: Orchestrates the full audit
spawns: structure-checker        ← which children it may spawn (CSV, or *)
tools: read, search, task        ← `task` present = it can call the task tool
model: claude-sonnet-4-6
---
```

`spawns` values:
- `*` — may spawn any agent
- `structure-checker,reviewer` — explicit allowlist
- missing / empty — cannot spawn children

**Backward-compat:** if `tools` includes `task` but `spawns` is absent, `spawns` defaults to `*`. (This is the closest analog to Claude Code's "is `Agent` in `tools`?" — but omp's `spawns` is finer-grained: it restricts *which* children, not just whether.)

> This is the key porting difference from [CLAUDE_SUBAGENTS.md](CLAUDE_SUBAGENTS.md): Claude's `tools: …, Agent` becomes omp's `spawns:` field. omp deliberately does **not** read `.claude/agents/` — the frontmatter contract differs — so agents must live in `.omp/agents/`.

---

## Scenario 1 — Main agent (noisy context)

Ask the main agent directly, without delegating:

```
trace which components depend on formatNumber in utils.js
```

Watch grep/search/read pile up in your context. Every tool call stays permanently.

---

## Scenario 2 — Clean subagent (blank context)

Delegate to a custom agent. It fires all tool calls in its own window and returns only the result:

```
use the dependency-tracer to find what depends on formatNumber
```

```
use the ui-auditor to check index.html and main.css for accessibility issues
```

Your main context receives one clean summary — not 20 tool calls.

**What subagents inherit automatically:** the full system prompt, including `AGENTS.md`, context files, and skills. **What they do NOT have:** your conversation history. Restating any `AGENTS.md` rule in the `context` parameter is treated as a bug — they already have it.

---

## Scenario 3 — Batch fan-out (one call, many specialists)

Where Claude Code spawns one subagent per `Agent` call, omp's `task` tool takes a **`tasks[]` batch** — one subagent per item, all in parallel, sharing `context` once:

```
task(
  agent: "reviewer",
  context: "# Goal: audit the auth module\n# Constraints: don't run project-wide lint",
  tasks: [
    { role: "Auth-flow security reviewer", assignment: "Review login.js for auth bugs" },
    { role: "Rate-limit specialist",       assignment: "Check throttling in api.js" },
  ]
)
```

- **`context`** — shared background, prepended to every assignment (session-specific only; pass large payloads via `local://<path>` URIs, not inline).
- **`role`** — a specialist persona per spawn; sets the subagent's system-prompt identity and roster name. Tailor every spawn instead of cloning a generic worker.
- **`assignment`** — complete, self-contained instructions (one-liners are prohibited).

In practice you just say *"review the auth module across security and rate-limiting in parallel"* and omp builds the batch.

### Passing parent context on demand

There's no `CLAUDE_CODE_FORK_SUBAGENT` equivalent. Instead, a subagent can **grep the parent conversation** via a searchable context file (`getCompactContext()` / `contextFile`, system prompts and tool results excluded). It's a lazy, searchable middle ground between Claude Code's *clean* and *fork* — no full inheritance, no shared prompt cache, but the subagent can pull supplementary details when it needs them.

---

## Scenario 4 — Async, isolation & live coordination (beyond Claude Code)

Three modes Claude Code's `Agent` tool doesn't expose as first-class:

**Async / background jobs** (`async.enabled`): spawns return immediately with `jobId`s; results arrive when each agent yields. Poll with `job poll`, abort with `job cancel`, detach the UI with `/background` (`/bg`).

**Isolated worktrees** (`isolated: true`): each spawn runs in its own `git worktree` and returns a patch instead of mutating your checkout — manage with `/wt`. (Claude Code's `isolation:"worktree"` is the rough equivalent.)

**IRC — live inter-agent messaging**: subagents can DM each other *and* the parent in real time. An `ircPeers` roster is injected into each spawn, so a sequenced follow-up can just ask the agent that holds the prerequisite instead of waterfalling. This is omp's standout — peer coordination baked into ordinary `task` spawns.

---

## Scenario 5 — Nested chain + configurable depth limit

omp allows agents to spawn their own subagents, gated by **`task.maxRecursionDepth`** (env: `PI_TASK_MAX_RECURSION_DEPTH`). Unlike Claude Code's **fixed depth-5** limit, omp's is **configurable — default 2, `-1` = unlimited.** At max depth the `task` tool is removed from the child's toolset and its `spawns` is cleared, so it can't go further.

The same chain as [CLAUDE_SUBAGENTS.md](CLAUDE_SUBAGENTS.md), ported to `.omp/agents/` with `spawns:`:

```
main agent
  └── project-auditor      (depth 1)  spawns: structure-checker
        └── structure-checker  (depth 2)  spawns: import-validator
              └── import-validator   (depth 3)  spawns: dependency-tracer
                    └── dependency-tracer  (depth 4)  spawns: style-sync
                          └── style-sync         (depth 5)  spawns: depth-limit-tester
                                └── depth-limit-tester (depth 6) — blocked by depth cap
```

**To run the full chain past the default**, raise the cap first:

```bash
export PI_TASK_MAX_RECURSION_DEPTH=6   # default is 2; -1 for unlimited
omp
```

```
use the project-auditor to run a full audit of the project
```

The `depth-limit-tester` lets you observe what happens at the cap: omp strips the `task` tool and empties `spawns`, so the chain stops cleanly rather than erroring.

---

## Agents in this repo (omp port)

These live in `.omp/agents/*.md`. The `tools: …, Agent` from the Claude version maps to `spawns:` here.

### Standalone agents

| Agent | tools | spawns | What it does |
|---|---|---|---|
| `dependency-tracer` | read, search, find, task | style-sync | Traces which files import/call a function from `utils.js` |
| `ui-auditor` | read, find | — | Checks `index.html` + `main.css` for a11y issues |
| `style-sync` | read, task | — | Verifies every CSS token in `:root` has a `body.dark` override |

### Nested chain agents (Scenario 5)

| Agent | Depth | spawns |
|---|---|---|
| `project-auditor` | 1 | `structure-checker` |
| `structure-checker` | 2 | `import-validator` |
| `import-validator` | 3 | `dependency-tracer` |
| `dependency-tracer` | 4 | `style-sync` |
| `style-sync` | 5 | attempts `depth-limit-tester` |
| `depth-limit-tester` | 6 | depth cap reached |

---

## Where agents live

```
Priority (high → low):

1. .omp/agents/          ← this repo (shared with team, version controlled)
2. ~/.omp/agent/agents/  ← personal, available in every project
3. Claude plugin roots   ← agents/ dirs from installed Claude plugins
4. bundled agents        ← explore, plan, designer, reviewer, librarian, oracle
```

First-wins dedup by exact name: project `.omp` overrides user `.omp`, and any custom agent overrides a bundled one with the same name. Note omp reads Claude **plugin** roots but intentionally **skips** `.claude/agents/`, `.codex/agents/`, and `.gemini/agents/` — their frontmatter schema isn't the omp task-agent contract.

---

## Demo project structure

Identical to the Claude version — the same `src/` is the shared target across all the harnesses:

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

## Install omp

```sh
bun install -g @oh-my-pi/pi-coding-agent     # recommended (bun ≥ 1.3.14)
# or
curl -fsSL https://omp.sh/install | sh        # macOS / Linux
```

---

## Creating your own agent

```markdown
---
name: my-agent
description: What this agent does and when to invoke it. omp matches tasks to agents via this description.
tools: read, search, find, bash
spawns: ""                ← cannot spawn children; set to `*` or a CSV list to allow
model: claude-sonnet-4-6  ← any of omp's 40+ providers
# optional: thinkingLevel, output (structured-output schema),
#           read-summarize (false = verbatim reads), blocking, autoloadSkills
---

You are a specialized assistant. When invoked:
1. Do X
2. Do Y
3. Return only the result, not everything you read
```

Set `spawns` to `*` or a CSV allowlist (and include `task` in `tools`) if you want this agent to spawn its own children.

---

## How omp compares to Claude Code

| | Claude Code | oh-my-pi |
|---|---|---|
| Spawn mechanism | `Agent` tool | `task` tool (single + `tasks[]` batch) |
| Enable child spawning | `Agent` in `tools` | `spawns` field (`*` / CSV / empty) |
| Default context | Clean (blank) | Clean (blank) |
| Inherit parent context | `/fork`, `CLAUDE_CODE_FORK_SUBAGENT` (full + shared cache) | Searchable `contextFile` (lazy grep, no shared cache) |
| Depth limit | Fixed 5 | Configurable `task.maxRecursionDepth` (default 2, `-1` = ∞) |
| Worktree isolation | `isolation:"worktree"` | `isolated: true` → returns patches |
| Async/background | — (foreground delegation) | First-class jobs (`job poll`, `/bg`) |
| Inter-agent messaging | Agent teams (separate feature) | IRC, built into `task` spawns |
| Per-spawn persona | — | `role` |

**Bottom line:** omp is a feature-superset harness for subagents. It matches Claude Code's clean/nested/isolated model and adds live IRC coordination, configurable depth, async jobs, per-spawn roles, and granular spawn allowlists — at the cost of being a separate ecosystem (`.claude/agents` don't carry over unchanged, and there's no exact cache-sharing fork).
