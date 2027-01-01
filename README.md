# m7skills

Accessibility skills for coding agents. Each skill is a folder with a `SKILL.md` in the open [Agent Skills](https://agentskills.io) format, so the same files work in Claude Code, GitHub Copilot, Cursor, Codex, Gemini CLI, Windsurf, OpenCode and any other harness that reads skills.

## Skills

| Skill | What it does |
| --- | --- |
| [`announcer`](skills/announcer/SKILL.md) | Gives a web codebase one shared screen reader announcer: a polite and an assertive live region with a queue, routed into open modal dialogs. Then it finds every live region, toast and announce call, decides whether each one should be replaced, kept, converted or removed, migrates them, and records in a browser what reaches screen readers. |
| [`design-nudges`](skills/design-nudges/SKILL.md) | Reviews a screenshot or mockup of a design, with its goal when you have one. Gives at most seven points: what's visible, who could get stuck and what it costs them, and a question that makes the designer rethink. Marks each as a barrier or a nudge, and leaves out what an image can't show. Suggests fixes, or writes a message to the designer, when you ask. |
| [`forced-colors`](skills/forced-colors/SKILL.md) | Reviews and fixes a web UI for forced colors (Windows contrast themes). Takes screenshots in normal, forced-dark and forced-light modes, finds controls and states that disappear or merge, fixes them with system colors following Fluent UI and Spectrum conventions, and writes a before/after HTML report. |
| [`link-text`](skills/link-text/SKILL.md) | Reviews the names of every link on a site or in a codebase. Shows each page's links list as a screen reader user sees it, checks where each link goes, and finds vague names ("Read more"), the same name for different destinations, `aria-label` and `aria-labelledby` that drop the visible text, missing spaces before visually hidden text, image links without a name, URLs as names, and files and new windows that aren't announced. Proposes better names and fixes them at the source. Works on a codebase or on a live URL. |
| [`plain-language`](skills/plain-language/SKILL.md) | Finds texts on a site or in a codebase that are probably too hard for their readers. Ranks the running text in Dutch and English by signals such as long sentences, stacked conditions and formal words, then reads the hardest ones and says why, for a named audience. Suggests an easier text, with the site's own explanations first, and lists what an expert has to check. Never gives a score or a level such as B1. |
| [`reflow`](skills/reflow/SKILL.md) | Opens each page at every zoom level up to 400% (320 CSS pixels wide, WCAG 1.4.10). Names the element that sticks out and the one that causes it, and finds text cut off by hidden overflow, fields too narrow to check what you typed, words that break in the middle, content that disappears, ordinary text in scroll boxes, captions that scroll away, scroll boxes the keyboard can't scroll, and sticky parts that fill the window. Searches CSS and Tailwind for the causes and fixes them at the source. Works on a codebase or on a live URL. |
| [`screen-reader-modes`](skills/screen-reader-modes/SKILL.md) | Finds what puts screen readers into focus, forms or application mode. Lists every role, native control, focusable element and key handler in a codebase, predicts per screen reader (JAWS, NVDA, Narrator, Orca; VoiceOver and TalkBack have no modes) what happens when focus lands there, presses each widget's keys in a browser, and decides per component whether the switch is needed, needless, missing or broken. Writes a report and a screenshot map of the modes. |
| [`skip-links`](skills/skip-links/SKILL.md) | Tests skip links by pressing Tab and Enter in a browser: does the link become visible, does its target exist, and where does the focus go next. Finds pages without one, links that stay hidden or sit under a sticky header, scripts that only scroll, long blocks such as filters that deserve their own skip link, and too many skip links. Keeps WCAG failures apart from preferences, and fixes the shared layout and each template. Works on a codebase or on a live URL. |

## Install

### Any agent: the `skills` CLI

```sh
npx skills add bremmdev/m7skills
```

It asks which skills and which agents to install for, then puts the skills where each agent looks. Useful flags:

```sh
npx skills add bremmdev/m7skills --list                         # show the skills
npx skills add bremmdev/m7skills -s forced-colors -a cursor     # one skill, one agent
npx skills add bremmdev/m7skills -g                             # for your user, not this project
```

### Claude Code: plugin marketplace

```
/plugin marketplace add bremmdev/m7skills
/plugin install bremmdev-a11y@m7skills
```

Skills then show up as `bremmdev-a11y:<skill>` and update with `/plugin marketplace update`.

### By hand

Copy a folder from `skills/` into the folder your agent reads:

| Agent | Project | User |
| --- | --- | --- |
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| GitHub Copilot | `.agents/skills/` or `.github/skills/` | `~/.copilot/skills/` |
| Cursor | `.agents/skills/` | `~/.cursor/skills/` |
| Codex | `.agents/skills/` | `~/.codex/skills/` |
| Gemini CLI | `.agents/skills/` | `~/.gemini/skills/` |

Keep the whole folder: `SKILL.md` links to the `references/`, `scripts/` and `assets/` next to it.

## Requirements

`announcer` runs its inventory with Node, and records announcements in a browser with Node and Playwright or Puppeteer. Without them it runs `recorder.js` through the browser tools your agent has, or says in its report that the browser check is missing. See [`testing.md`](skills/announcer/references/testing.md).

`forced-colors` captures screenshots with Node and Playwright or Puppeteer. Without them it falls back to the browser tools your agent has, or to a static review. See [`capture.md`](skills/forced-colors/references/capture.md).

`link-text` runs its inventory with Node, and scans rendered pages with Node and Playwright or Puppeteer in Chromium. Without them it runs `links.js` through the browser tools your agent has, or reviews the code alone and says in its report that the browser check is missing. See [`testing.md`](skills/link-text/references/testing.md).

`plain-language` ranks the texts of rendered pages with Node and Playwright or Puppeteer in Chromium. Without them it runs `texts.js` through the browser tools your agent has, or reads the texts in the code and says in its report that the pages weren't checked. See [`testing.md`](skills/plain-language/references/testing.md).

`reflow` searches the code with Node, and checks the zoom levels with Node and Playwright or Puppeteer in Chromium. Without them it runs `reflow.js` through the browser tools your agent has, or reviews the code alone and says so in its report. See [`testing.md`](skills/reflow/references/testing.md).

`screen-reader-modes` runs its inventory with Node, and maps the modes of rendered pages with Node and Playwright or Puppeteer. Without them it runs `modes.js` through the browser tools your agent has, or predicts from the inventory and says in its report that the browser check is missing. See [`testing.md`](skills/screen-reader-modes/references/testing.md).

`skip-links` runs its inventory with Node, and presses the keys with Node and Playwright or Puppeteer in Chromium. Without them it uses a browser tool that sends real keys, or reviews the code alone and says so in its report. See [`testing.md`](skills/skip-links/references/testing.md).

## Adding a skill

1. Create `skills/<name>/SKILL.md`. The frontmatter `name` must equal the folder name, and `description` says what the skill does and when to use it.
2. Write it for any harness: no tool names or paths specific to one agent, and paths relative to the skill folder.
3. Add `./skills/<name>` to `skills` in [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json) and a row to the table above.

## License

[MIT](LICENSE)
