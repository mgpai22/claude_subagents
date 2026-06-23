# OpenCode Subagents

The [OpenCode](https://github.com/anomalyco/opencode) counterpart to [CLAUDE_SUBAGENTS.md](CLAUDE_SUBAGENTS.md), [OMP_SUBAGENTS.md](OMP_SUBAGENTS.md), and [CODEX_SUBAGENTS.md](CODEX_SUBAGENTS.md) — the same playground, expressed in OpenCode's harness.

OpenCode is an open-source terminal coding agent. Its model is built around **two agent kinds** — *primary* (the assistant you talk to, switched with Tab) and *subagent* (invoked to do focused work). Delegation goes through a **`Task` tool**, child-spawning is gated by a **`permission.task` glob map** (allow / ask / deny), and — unusually — subagents are **resumable** by `task_id`. There's **no fixed depth limit**. Official docs: <https://opencode.ai/docs/agents>.

---

## The problem (same as the others)

Without subagents, the main agent does everything in one context window — every search and read stays there forever as noise. Subagents work in their own session and return a single result message. In OpenCode that result *is not even shown to the user* — it goes back to the parent agent, which decides what to surface.

---

## Two agent kinds + built-ins

Every OpenCode agent has a **`mode`**:

| `mode` | Role |
|---|---|
| `primary` | A main assistant you talk to directly; switch with **Tab** (`switch_agent`) |
| `subagent` | A specialist invoked *by* a primary agent (or by `@`-mention) |
| `all` | Can act as either |

**Built-in agents:**

| Agent | Mode | Permissions |
|---|---|---|
| `Build` | primary | All tools enabled |
| `Plan` | primary | `edit: ask`, `bash: ask` (read-first planning) |
| `General` | subagent | Full access (minus `todo`) |
| `Explore` | subagent | Read-only |
| `Scout` | subagent | Read-only, external docs |
| `Compaction` / `Title` / `Summary` | system | Auto-run housekeeping |

Only `mode: subagent` (and `all`) agents can be spawned through the Task tool — a `primary` agent is never a spawn target.

### How a primary agent invokes a subagent

Two paths:

1. **The `Task` tool** — the model invokes a subagent by natural language, matching the task to an agent's `description` (e.g. *"use the dependency-tracer to find what depends on formatNumber"*).
2. **`@`-mention** — you invoke one manually: `@explore find every import of utils.js`. A user `@`-mention **always works**, even for agents that `permission.task` would deny.

Which agents a given caller may spawn is controlled by **`permission.task`** (next section), not by listing a tool in frontmatter.

---

## Subagent definition

Two equivalent ways. **Markdown files** (one per agent):

```
~/.config/opencode/agents/    ← global (all projects)
.opencode/agents/             ← project scope (this repo)
```

```markdown
---
description: Traces which files import/call a function from utils.js. Use before renaming a utility.
mode: subagent
model: anthropic/claude-sonnet-4-6   # optional — see model inheritance below
temperature: 0.1                     # optional
steps: 20                            # optional — max agentic iterations
permission:
  read: allow
  edit: deny
  bash: deny
color: "#4ea1ff"                     # optional
hidden: false                        # optional — true hides it from @ autocomplete
---

You trace dependencies. When invoked:
1. Find every file that imports/calls the target function.
2. Report file path + line + how it's used.
3. Return only the result in your single final message.
```

Or inline in **`opencode.json`**:

```json
{
  "agent": {
    "dependency-tracer": {
      "mode": "subagent",
      "description": "Traces what depends on a utility function",
      "model": "anthropic/claude-sonnet-4-6",
      "prompt": "{file:./prompts/dependency-tracer.txt}",
      "permission": { "read": "allow", "edit": "deny", "bash": "deny" }
    }
  }
}
```

| Field | Notes |
|---|---|
| `description` | **Required** — how the Task tool decides when to use this agent |
| `mode` | `primary` / `subagent` / `all` |
| `model` | `provider/model-id`; omit to inherit (see below) |
| `temperature`, `steps` | Sampling + max agentic iterations |
| `permission` | `read` / `edit` / `bash` / `task` / `webfetch` / `skill` / `external_directory` → `allow` \| `ask` \| `deny` (bash/task also take glob maps) |
| `color`, `hidden` | UI label; `hidden: true` keeps it out of `@` autocomplete (still programmatically invokable) |

**Model inheritance:** if `model` is omitted, a **primary** agent uses your globally-configured model, while a **subagent** uses the model of the **primary that invoked it**.

---

## Scenario 1 — Main agent (noisy context)

Ask the `Build` primary directly, without delegating:

```
trace which components depend on formatNumber in utils.js
```

Every search and read piles up in your main session permanently.

---

## Scenario 2 — Clean subagent (fresh session)

Delegate via the Task tool (model picks the agent by description) or `@`-mention:

```
use the dependency-tracer to find what depends on formatNumber
```

```
@explore check index.html and main.css for accessibility issues
```

The subagent runs in its own session and returns **one final message** to the parent — which isn't shown to you directly. Your main session stays clean.

---

## Scenario 3 — Controlling who can spawn what (`permission.task`)

OpenCode's analog to Claude Code's `Agent`-in-`tools` or omp's `spawns` is a **glob permission map** on the *caller*. Give an orchestrator a precise spawn policy:

```json
{
  "agent": {
    "orchestrator": {
      "mode": "primary",
      "permission": {
        "task": {
          "*": "deny",                 // deny everything by default
          "orchestrator-*": "allow",   // allow its own worker family
          "code-reviewer": "ask"       // ask before this one
        }
      }
    }
  }
}
```

- **`deny`** — the agent is **removed from the Task tool description** entirely, so the model won't even try it.
- **`allow`** — spawn without confirmation.
- **`ask`** — prompt you before spawning.
- **Glob matching, last matching rule wins** (`orchestrator-*` matches `orchestrator-planner`).
- **User override:** you can still `@`-mention any subagent directly, regardless of `permission.task`.

Permission inheritance is **selective and restrictive**: a child subagent inherits the parent's **deny** rules and directory boundaries (it can never be *more* permissive than its parent), but the parent's `allow`/`ask` rules do **not** flow down — each agent declares its own.

This is finer-grained than the other harnesses — it's per-caller, glob-based, and supports an `ask` middle ground.

---

## Scenario 4 — Context passing & resumable subagents

OpenCode subagents start with a **fresh, blank context** — they do **not** inherit the parent's conversation history. Only the Task tool's **`prompt`** string is passed. The parent is responsible for writing a **self-contained prompt** that includes all needed context *and* states exactly what the subagent should return in its single final message.

The Task tool's parameters:

| Param | Meaning |
|---|---|
| `subagent_type` | Which agent to spawn |
| `description` | 3–5 word label |
| `prompt` | The full, self-contained task (parent supplies all context here) |
| `task_id` | **Resume a previous subagent** — continues its prior messages and tool outputs |
| `command` | The command that triggered the task (optional) |

The standout is **`task_id`**: unlike a one-shot spawn, you can re-enter the *same* subagent session and it picks up with its previous context. Where Claude Code offers `/fork` and Codex offers `fork_context`, OpenCode's answer to "give the subagent context" is: **write a self-contained prompt, then keep talking to the same subagent via `task_id`.** Child sessions are also navigable in the UI (`session_child_first`, `session_child_cycle`, `session_parent`).

---

## Scenario 5 — Nesting + (no) depth limit

Subagents **can spawn their own subagents** through the same Task tool, provided their own `permission.task` allows it. Crucially, **OpenCode imposes no explicit depth limit** — nesting is bounded only by each agent's spawn permissions (and good sense), not a hard cap.

```
main (Build, primary)
  └── project-auditor    (subagent)  permission.task allows structure-checker
        └── structure-checker  (subagent)  → import-validator
              └── import-validator   (subagent)  → dependency-tracer
                    └── dependency-tracer  (subagent)  → style-sync
                          └── style-sync         (subagent)  → depth-limit-tester
                                └── depth-limit-tester (subagent)  ← still allowed; no hard cap
```

Contrast with the others: Claude Code stops at a fixed **5**, omp defaults to **2** (configurable, `-1` = ∞), Codex defaults to **1**. OpenCode is effectively **unbounded by default** — you constrain depth by withholding `permission.task`, e.g. give the leaf agents `"task": { "*": "deny" }`.

---

## Agents in this repo (OpenCode port)

These live in `.opencode/agents/*.md` (or an `opencode.json` `agent` block), all `mode: subagent`. The Claude `tools:`/omp `spawns:` wiring maps to `permission.task` on the *caller*.

### Standalone agents

| Agent | Key permissions | What it does |
|---|---|---|
| `dependency-tracer` | `read: allow`, `edit/bash: deny` | Traces which files import/call a function from `utils.js` |
| `ui-auditor` | `read: allow`, `edit/bash: deny` | Checks `index.html` + `main.css` for a11y issues |
| `style-sync` | `read: allow`, `edit/bash: deny` | Verifies every CSS token in `:root` has a `body.dark` override |

### Nested chain agents (Scenario 5)

| Agent | Depth | `permission.task` |
|---|---|---|
| `project-auditor` | 1 | allows `structure-checker` |
| `structure-checker` | 2 | allows `import-validator` |
| `import-validator` | 3 | allows `dependency-tracer` |
| `dependency-tracer` | 4 | allows `style-sync` |
| `style-sync` | 5 | allows `depth-limit-tester` |
| `depth-limit-tester` | 6 | no cap — still permitted |

---

## Where agents live

```
Priority (high → low):

1. .opencode/agents/            ← this repo (shared with team, version controlled)
2. ~/.config/opencode/agents/   ← personal, available in every project
3. opencode.json `agent` block  ← inline definitions
4. built-in agents              ← Build, Plan, General, Explore, Scout
```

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

## Install OpenCode

```sh
curl -fsSL https://opencode.ai/install | bash
# or
npm install -g opencode-ai
```

---

## Creating your own agent

```markdown
---
description: What this agent does and when to invoke it. The Task tool matches tasks to agents via this description.
mode: subagent
model: anthropic/claude-sonnet-4-6   # optional — inherits invoking primary's model if omitted
permission:
  read: allow
  edit: deny
  bash: deny
  task:
    "*": deny                        # this agent cannot spawn children...
    "my-worker-*": allow             # ...except its own worker family
---

You are a specialized assistant. When invoked:
1. Do X
2. Do Y
3. Return only the result in your single final message.
```

You can also scaffold one interactively with `opencode agent create`.

---

## How OpenCode compares to the others

| | Claude Code | oh-my-pi | Codex | OpenCode |
|---|---|---|---|---|
| Agent definition | `.claude/agents/*.md` | `.omp/agents/*.md` | `.codex/agents/*.toml` | `.opencode/agents/*.md` or `opencode.json` |
| Agent kinds | (one kind) | (one kind) | roles | **primary / subagent / all** |
| Spawn mechanism | `Agent` tool | `task` tool | NL → `spawn_agent` | `Task` tool + `@`-mention |
| Enable / gate spawning | `Agent` in `tools` | `spawns` field | global `agents.max_depth` | `permission.task` glob (`allow`/`ask`/`deny`) |
| Default subagent context | Clean | Clean | Clean (`fork_context:false`) | Clean (only `prompt` passed) |
| Inherit / continue context | `/fork` (shared cache) | searchable `contextFile` | `fork_context:true` (filtered) | self-contained prompt + **`task_id` resume** |
| Depth limit | Fixed **5** | Configurable (default **2**) | Configurable (default **1**) | **No explicit cap** (gate via `permission.task`) |
| Per-agent model | `model` | `model` | `model` | `model` (subagent inherits invoker's) |
| Per-agent permissions | permission modes | settings | `sandbox_mode` | rich `permission` map (glob bash/task) |

**Bottom line:** OpenCode is the most *permission-centric* of the four. It splits agents into primary vs subagent, routes delegation through a `Task` tool, and replaces "is this tool allowed?" with a fine-grained, glob-based, three-state (`allow`/`ask`/`deny`) `permission.task` map on each caller. It has no hard depth limit — you bound nesting with permissions instead — and instead of a fork it gives you self-contained prompts plus **resumable subagents via `task_id`**, with a user `@`-mention escape hatch that always works.
