# Design

How teamroom's web pages look, so changes keep one look instead of starting over. It covers the browser dashboard (`src/web/page.ts`, opened by `teamroom ui` and view links). The terminal dashboard (`teamroom watch`) follows the same order of information in its own medium.

## Product and audience

Developers running several coding agents in parallel, alone or with teammates, plus the occasional manager holding a read-only view link. The page sits open in a tab and gets a glance between tasks. In five seconds it must answer one question: is anyone in my files, and what do I do about it?

## Direction: Signal

A dark status screen at the top says it in one sentence, with three big dotted counters. Below it come one card per overlap, then everyone, then a short history. Overlaps between people are loud. Overlaps between one person's own folders are quiet. A calm room shrinks the screen to one line.

The dotted counters are the one memorable element. Everything else stays plain.

## Tokens

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--paper` | `#EBEDF0` | `#0F1013` | Page background |
| `--panel` | `#FFFFFF` | `#181A1F` | Cards |
| `--ink` / `--muted` | `#16181D` / `#5B5F68` | `#ECECEF` / `#9A9EA8` | Text |
| `--line` | `#D5D8DE` | `#2A2D35` | Dividers, quiet borders |
| `--screen` | `#262A33` | `#1D2028` | Status screen |
| `--alert` | `#E2464E` | `#FF7076` | People changing the same file |
| `--yellow` | `#FFCF3F` | same | Plans about to overlap, highlighted words on the screen |
| `--calm` | `#23876F` | `#5CC9AE` | Working, plans caught early, focus ring |

- Type: Unbounded (headings and counters), Figtree (text), Martian Mono (branches and paths). They are embedded in `src/web/fonts.ts` (regenerate with `scripts/embed-fonts.js`), because the CSP allows fonts only from the page's own server.
- Radius: 18px for the screen and overlap cards, 12 to 14px for smaller cards, pills for file chips.
- Person badges: a rounded square with the first letter, its colour picked from a fixed list by name, so each person keeps theirs.

## Marks

- **Coloured band on top of a card**: red means two people share files, grey means one person's own folders, green means a plan caught before anyone edited.
- **Red outline on a person's card**: that session overlaps with another person.
- **Chips**: red-tinted for a shared file, green-tinted for a planned one.
- **Status dot**: green working, yellow waiting on a file, grey quiet.

## Avoid

- Hard offset shadows, dashed underlines and slanted highlight blocks. They come from the sites that inspired this direction.
- One card per file. Group by the set of sessions involved.
- Writing HTML from room data. Everything goes in as text.
- Fonts or scripts from another host.
