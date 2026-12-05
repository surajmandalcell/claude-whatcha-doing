<h1 align="center">Watcha Doing Claude 🥀</h1>

<p align="center">
  <b>See what each Claude Code tab is doing. Right above the prompt.</b><br>
  Your prompts, Claude's tasks, and what passed or failed, in one band.
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> &nbsp;·&nbsp;
  <a href="#how-to-use">How to use</a> &nbsp;·&nbsp;
  <a href="https://github.com/surajmandalcell/claude-whatcha-doing/issues">Report a problem</a>
</p>

<p align="center">
  <a href="https://github.com/surajmandalcell/claude-whatcha-doing"><img src="https://img.shields.io/badge/Claude_Code-mod-d97757" alt="Claude Code mod"></a>
  <a href=".claude-plugin/plugin.json"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fsurajmandalcell%2Fclaude-whatcha-doing%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version&color=blue" alt="version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
</p>

<p align="center">
  <img src="docs/cover-m.png" alt="The whatcha-doing band in size M above the Claude Code prompt: the Now row with the Threads, Summary and Artifacts tabs, then a failed thread with its tasks and an 11 pass, 1 fail test count, and the thread in progress" width="880">
</p>

## Why whatcha-doing

You keep many Claude Code tabs open, and they often do similar jobs. After a while you cannot tell which tab is which.

- **One look.** The band names what you asked this tab and what it did.
- **Your words.** Rows use your prompts, file names, test counts and errors, not generic labels.
- **Out of the way.** One status row by default. Hide it with `▾`.
- **Cheap.** No model runs unless you open Summary.

## Features

---

<img src="docs/settings.png" alt="Settings in the band: Summary tab, Summary uses, Gists use, Keep model loaded and Icons, then the Models table" width="720">

**Settings** (the cog)
- Turn the Summary tab off, and no model runs at all.
- Run Summary on Haiku, on the local model so it costs 0 Claude tokens, or on your own API model (Custom).
- Gists are the short thread names and one-line forms of older prompts. Apple Intelligence writes them on a Mac; Qwen3 0.6B or Gemma 3 270M (run by llama.cpp) work on Linux, Windows and Mac. Custom uses your own API model.
- Custom models: click `⚙` beside Custom. It opens `~/.config/whatcha-doing/models.jsonc` (`%APPDATA%\whatcha-doing\models.jsonc` on Windows) with ready blocks for OpenRouter and Cloudflare Workers AI. Uncomment one, paste your key (or set `keyEnv`), save. The model shows in the Models list; a broken one shows why in red.
- `↓ Get` downloads a local model and `✗ Delete` removes it. Nothing downloads until you click. Click a model's name to use it for gists.
- Keep model loaded: how long the local model stays in memory after its last call.
- Icons: Plain shows `AI`, `Me` and `⚙` when your terminal font has no Nerd Font glyphs.
- Settings are the same in every project.

---

<img src="docs/cover-l.png" alt="The Threads tab in size L: four threads with their tasks, one dim line per turn, test results and times" width="720">

**Threads** (size L here)
- Your prompts form a timeline of threads, newest at the bottom. After each reply, one dim line says what the turn did.
- `↻` sums up that prompt again.
- The robot button swaps the gists for your prompts as you typed them (then it shows a person).
- `▲ ▼` scroll a page, `⤒ ⤓` jump to the oldest or newest row. The mouse wheel works too.

---

<img src="docs/summary.png" alt="The Summary tab: about 29% done, with Left, Active, Stuck and Done columns" width="720">

**Summary**
- Haiku writes this board only when you open the tab or click `↻`, never on its own. The answer is kept until the session changes.
- Haiku sees a short digest (task names, states, counts, the last test and error line), never your full prompts or files.

---

<img src="docs/artifacts.png" alt="The Artifacts tab in size M: published pages with their links and times" width="720">

**Artifacts**
- Click a name to copy its link.
- Every page this project published, newest first. The list is kept across sessions, one per project folder.

---

<img src="docs/collapsed.png" alt="The band in size S: one status row above the prompt" width="720">

**One status row** (size S, the default)
- Shows what this tab is doing now and how many threads are done (`2/4`).

---

<img src="docs/minimized.png" alt="The band hidden to one small label above the prompt" width="720">

**Hidden**
- Click `▾` and the band shrinks to one small label. Click the label to bring the band back.

---

`/whatcha all` shows every row with no height limit.

## Install

Run this in a terminal:

```sh
claude plugin marketplace add surajmandalcell/claude-whatcha-doing
claude plugin install whatcha-doing@claude-whatcha-doing
```

New sessions show the band at once. In a session that is already open, run `/reload-plugins`.

<details>
<summary>Updates</summary>

<br>

To get new versions on start, run `/plugin`, open Marketplaces, pick `claude-whatcha-doing`, and turn on auto-update. To update by hand:

```sh
claude plugin marketplace update claude-whatcha-doing
claude plugin update whatcha-doing@claude-whatcha-doing
```

</details>

## How to use

Click the tabs and buttons in the band. Your keys still go to the prompt.

| Size | What it shows |
| --- | --- |
| **S** | One status row: `▸ Now (2/4): <your last prompt>` |
| **M** | 7 rows of the open tab |
| **L** | 14 rows, exactly twice M |
| **▾** | Hides the band to `▴ @whatcha-doing` |

In M and L, `▲ ▼` scroll the Threads timeline a page, and `⤒ ⤓` jump to the oldest or newest row. The mouse wheel works too.

The icons are Nerd Font glyphs; pick Icons: Plain in Settings for `AI` / `Me` / `⚙` if your terminal font has none.

**Remember view:** the size, gists or raw prompts, and tab are saved; global by default, per project in `/plugin` → whatcha-doing settings.

<details>
<summary>Slash commands</summary>

<br>

| Command | What it does |
| --- | --- |
| `/whatcha threads` | Open Threads |
| `/whatcha summary` | Open Summary |
| `/whatcha artifacts` | Open Artifacts |
| `/whatcha compact` | Size M |
| `/whatcha close` | Size S |
| `/whatcha min` | Hide the band |
| `/whatcha all` | Show every row, no height limit |
| `/whatcha demo`, `/whatcha live` | Show sample data, or go back to this session |

Set `WHATCHA_DEMO=1` to start in demo mode.

</details>

## How it works

- **Hooks, no model.** Threads and Artifacts are built from Claude Code's own events. Loaded mid-session, the band rebuilds the threads from the transcript.
- **Haiku runs only on Summary.** It runs when you open that tab or click ↻, never on its own. Settings can turn the Summary tab off (no model calls at all) or point it at the local model (experimental). One call is at most 600 tokens in and 250 out, and the answer is cached until the session changes.
- **Haiku sees a short digest.** Thread and task names (cut to 40 characters), their states, file and commit counts, and the last test and error line. No full prompts, replies or file contents.
- **Thread names stay on your computer.** Apple's on-device model or the local llama.cpp model writes them. Nothing is sent.
- **Local models download only on Get.** They live in your cache folder, and one server runs per session, stopped 5 minutes after its last call by default.
- **Artifacts stay local.** The list is kept in the mod's local store, one list per project folder.

## Develop

```sh
claude --plugin-dir /path/to/claude-whatcha-doing   # load a clone for one session
claude plugin validate . && claude plugin test .
zsh scripts/release.zsh                              # checks, bumps the version, commits and pushes
zsh scripts/readme-images.zsh                        # remakes docs/*.png from the captures in docs/src/
```

Installed copies update only when the version in `.claude-plugin/plugin.json` changes. Design notes are in [specs/design.md](specs/design.md).

## License

[MIT](LICENSE)
