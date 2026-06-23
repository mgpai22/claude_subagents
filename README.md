# Subagents Playground

A hands-on playground for testing **subagent** workflows — clean context, nested chains, isolation, and depth limits — across four coding-agent harnesses. The same demo app in [`src/`](src/) is the shared target; each harness gets its own guide.

<img width="868" height="458" alt="Subagents" src="https://github.com/user-attachments/assets/05cd7d25-1e24-41f5-853f-1bd0001257c2" />

---

## The idea

Without subagents, the main agent does everything in one context window — every `grep`, `find`, and `read` stays there forever, turning into noise. Subagents work in their own window and return only the result, keeping the main context clean. All four harnesses below implement this; they differ in how you wire it up and how far it goes.

---

## Guides

| Harness | Guide | Spawn mechanism | Depth limit | Standout |
|---|---|---|---|---|
| **Claude Code** | [CLAUDE_SUBAGENTS.md](CLAUDE_SUBAGENTS.md) | `Agent` tool (`Agent` in `tools`) | Fixed 5 | `/fork` inherited + cache-shared context |
| **oh-my-pi (`omp`)** | [OMP_SUBAGENTS.md](OMP_SUBAGENTS.md) | `task` tool (`spawns` field) | Configurable (default 2, `-1` = ∞) | IRC live inter-agent messaging, async jobs |
| **OpenAI Codex** | [CODEX_SUBAGENTS.md](CODEX_SUBAGENTS.md) | NL → `spawn_agent` tool | Configurable (default 1) | Leanest surface; `fork_context`, `/agent` switcher |
| **OpenCode** | [OPENCODE_SUBAGENTS.md](OPENCODE_SUBAGENTS.md) | `Task` tool + `@`-mention | None (gate via `permission.task`) | primary/subagent kinds; glob `permission.task`; `task_id` resume |

- **New to subagents, or on Claude Code?** Start with [CLAUDE_SUBAGENTS.md](CLAUDE_SUBAGENTS.md). Agents live in [`.claude/agents/`](.claude/agents/). Companion to the article *[Keep your Claude Code context clean with Subagents](https://x.com/dani_avila7/status/2048486242321662189)* by [@dani_avila7](https://x.com/dani_avila7).
- **On oh-my-pi?** See [OMP_SUBAGENTS.md](OMP_SUBAGENTS.md). Agents live in `.omp/agents/`. Same scenarios, plus batch fan-out, isolated worktrees, async/background jobs, and live agent-to-agent IRC.
- **On Codex?** See [CODEX_SUBAGENTS.md](CODEX_SUBAGENTS.md). Agents live in `.codex/agents/*.toml`. You delegate by asking in plain language (the model calls a built-in `spawn_agent`); depth is capped by one global `agents.max_depth`.
- **On OpenCode?** See [OPENCODE_SUBAGENTS.md](OPENCODE_SUBAGENTS.md). Agents live in `.opencode/agents/*.md` (or `opencode.json`). Split into primary/subagent kinds, invoked via the `Task` tool or `@`-mention, gated by a glob `permission.task` map, with resumable subagents via `task_id`.

Each guide walks the same progression: noisy main agent → clean subagent → context passing → isolation/coordination → nested chain at the depth limit.

---

## Demo project structure

The source is split across folders on purpose, so subagents have real cross-folder work to do.

```
src/
├── index.html              ← open directly in the browser, no build step
├── styles/
│   └── main.css            ← dark/light theme, CSS custom properties
├── scripts/
│   ├── app.js              ← entry point, mounts components
│   └── utils.js            ← formatNumber, clamp, debounce  ← subagents target these
└── components/
    ├── counter.js          ← imports formatNumber + clamp from ../scripts/utils.js
    └── theme-toggle.js     ← imports formatNumber from ../scripts/utils.js
```

`formatNumber` is intentionally imported in two components — a concrete cross-folder target for the `dependency-tracer` to chase, end-to-end, in any of the four harnesses.

```bash
open src/index.html        # macOS
xdg-open src/index.html    # Linux
start src/index.html       # Windows
```

---

## At a glance: how the four harnesses differ

| | Claude Code | oh-my-pi | Codex | OpenCode |
|---|---|---|---|---|
| Agent definition | `.claude/agents/*.md` | `.omp/agents/*.md` | `.codex/agents/*.toml` | `.opencode/agents/*.md` / `opencode.json` |
| Spawn mechanism | `Agent` tool | `task` tool (single + batch) | NL → `spawn_agent` tool | `Task` tool + `@`-mention |
| Enable / gate spawning | `Agent` in `tools` | `spawns` field (`*` / CSV / empty) | Global `agents.max_depth` | `permission.task` glob (`allow`/`ask`/`deny`) |
| Default subagent context | Clean (blank) | Clean (blank) | Clean (`fork_context: false`) | Clean (only `prompt` passed) |
| Inherit / continue context | `/fork` — full + shared cache | Searchable `contextFile` — lazy grep | `fork_context: true` — filtered history | self-contained prompt + `task_id` resume |
| Depth limit | Fixed 5 | Configurable (default 2, `-1` = ∞) | Configurable (default 1) | None (gate via `permission.task`) |
| Parallel fan-out | Multiple `Agent` calls | `tasks[]` batch | Ask in NL; `agents.max_threads` (6) | Multiple `Task` calls |
| Worktree isolation | `isolation:"worktree"` | `isolated: true` → patches | — (per-agent `sandbox_mode`) | — (per-agent `permission`) |
| Async / background | Foreground delegation | First-class jobs (`job poll`, `/bg`) | Threads (`/agent` switcher) | Background tasks (recursive cancel) |
| Inter-agent messaging | Agent teams (separate) | IRC, built into `task` spawns | parent→child `send_input` | — |

Full breakdowns in [OMP_SUBAGENTS.md](OMP_SUBAGENTS.md#how-omp-compares-to-claude-code), [CODEX_SUBAGENTS.md](CODEX_SUBAGENTS.md#how-codex-compares-to-claude-code-and-omp), and [OPENCODE_SUBAGENTS.md](OPENCODE_SUBAGENTS.md#how-opencode-compares-to-the-others).
