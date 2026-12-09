/**
 * The browser dashboard: one page, one stylesheet, one script, no build step.
 * The look is described in DESIGN.md. The script never writes HTML from
 * data: notes and file names come from other sessions, so they go in as text.
 */

import { FONT_LICENSES, PAGE_FONTS } from "./fonts.js";

/** Sent with the page, its assets and its data, by `teamroom ui` and by the server. */
export const PAGE_SECURITY_HEADERS = {
  // Notes and file names come from other sessions: the page renders them as text, and this blocks anything else.
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
} as const;

/** Fonts are the same for every page of a release, so browsers may keep them while the page itself is never cached. */
const FONT_CACHE_CONTROL = "public, max-age=86400";
export const FONT_LICENSE_PATH = "/fonts/LICENSE.txt";
const fontFiles = new Map(Object.entries(PAGE_FONTS).map(([path, base64]) => [path, Buffer.from(base64, "base64")]));

/** Answers a request for one of the page's fonts or their license, or returns undefined for any other path. */
export function pageFontResponse(path: string): Response | undefined {
  const headers = { ...PAGE_SECURITY_HEADERS, "Cache-Control": FONT_CACHE_CONTROL };
  if (path === FONT_LICENSE_PATH) {
    return new Response(FONT_LICENSES, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  }
  const font = fontFiles.get(path);
  return font ? new Response(font, { headers: { ...headers, "Content-Type": "font/woff2" } }) : undefined;
}

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect x='1' y='1' width='14' height='14' rx='4' fill='%23262A33'/%3E%3Ccircle cx='8' cy='8' r='3.2' fill='%23F2545B'/%3E%3C/svg%3E";

export const PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>teamroom</title>
<link rel="icon" href="${FAVICON}">
<link rel="preload" href="/fonts/unbounded.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/app.css">
<script src="/app.js" defer></script>
</head>
<body>
<header class="top">
  <p class="brand">teamroom</p>
  <p class="where" id="where">Loading the room…</p>
  <p class="live" id="live"><span class="pulse" aria-hidden="true"></span><span id="updated">Connecting</span></p>
</header>
<p class="problem" id="problem" role="status" hidden></p>
<main>
  <section class="screen calm" id="verdict" aria-live="polite"><h1>Reading the room…</h1></section>
  <section id="overlaps-section" aria-labelledby="overlaps-title" hidden>
    <h2 id="overlaps-title">Overlaps <small id="overlaps-count"></small></h2>
    <div class="pairs" id="overlaps"></div>
  </section>
  <section aria-labelledby="who-title">
    <h2 id="who-title">Who is working <small id="who-count"></small></h2>
    <ul class="roster" id="sessions"></ul>
  </section>
  <section aria-labelledby="log-title">
    <h2 id="log-title">What happened <small>newest first</small></h2>
    <div class="feed">
      <ol class="log" id="log"></ol>
      <button class="more-log" id="log-more" type="button" aria-expanded="false" hidden></button>
    </div>
  </section>
</main>
<footer class="how">
  <details>
    <summary>How this works</summary>
    <p>Every folder where someone works on this project shares the names of the files it is changing, never what is in them.</p>
    <p>When two people change the same file, or one plans to change a file another is already changing, it shows up at the top of this page, and their coding agents are told before they edit it.</p>
    <p id="closing">This page updates on its own. To close it, stop the terminal that opened it.</p>
  </details>
</footer>
</body>
</html>
`;

export const PAGE_STYLES = `
@font-face { font-family: "Unbounded"; src: url("/fonts/unbounded.woff2") format("woff2"); font-weight: 200 900; font-display: swap; }
@font-face { font-family: "Figtree"; src: url("/fonts/figtree.woff2") format("woff2"); font-weight: 300 900; font-display: swap; }
@font-face { font-family: "Martian Mono"; src: url("/fonts/martian-mono.woff2") format("woff2"); font-weight: 100 800; font-display: swap; }

:root {
  --paper: #EBEDF0;
  --panel: #FFFFFF;
  --ink: #16181D;
  --muted: #5B5F68;
  --line: #D5D8DE;
  --screen: #262A33;
  --screen-ink: #F2F0EA;
  --screen-dim: #9EA4B0;
  --screen-tile: rgb(255 255 255 / 0.06);
  --yellow: #FFCF3F;
  --alert: #E2464E;
  --alert-on-screen: #FF6B72;
  --alert-soft: #FDE3E4;
  --calm: #23876F;
  --calm-on-screen: #6FD8BE;
  --calm-soft: #DAF1EB;
  --radius: 18px;
  --radius-small: 12px;
  --display: "Unbounded", ui-sans-serif, system-ui, sans-serif;
  --words: "Figtree", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --code: "Martian Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :root {
    --paper: #0F1013;
    --panel: #181A1F;
    --ink: #ECECEF;
    --muted: #9A9EA8;
    --line: #2A2D35;
    --screen: #1D2028;
    --alert: #FF7076;
    --alert-soft: #3A181B;
    --calm: #5CC9AE;
    --calm-soft: #13302A;
  }
}
* { box-sizing: border-box; }
html { background: var(--paper); color: var(--ink); font: 400 16px/1.5 var(--words); }
body { margin: 0 auto; max-width: 1180px; padding: 22px 24px 64px; }
h1, h2, h3, p, ul, ol { margin: 0; }
ul, ol { padding: 0; list-style: none; }
button { font: inherit; color: inherit; }
:focus-visible { outline: 3px solid var(--calm); outline-offset: 2px; border-radius: 6px; }
.code { font-family: var(--code); font-size: 0.8em; letter-spacing: -0.01em; }

.top { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; margin-bottom: 18px; }
.brand { font: 700 19px var(--display); letter-spacing: -0.02em; }
.where { color: var(--muted); }
.where strong { color: var(--ink); font-weight: 600; }
.live { margin-left: auto; color: var(--muted); font-size: 13px; display: flex; align-items: center; gap: 8px; }
.pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--line); }
.live.ok .pulse { background: var(--calm); }
@media (prefers-reduced-motion: no-preference) {
  .live.ok .pulse { animation: pulse 2.4s ease-out infinite; }
  @keyframes pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--calm) 55%, transparent); } 70%, 100% { box-shadow: 0 0 0 7px transparent; } }
}
.problem { margin-bottom: 16px; padding: 12px 16px; border-radius: var(--radius-small); background: var(--panel); border-left: 4px solid var(--alert); }

.screen { background: var(--screen); color: var(--screen-ink); border-radius: var(--radius); padding: 26px 28px 24px; }
.screen h1 { font: 500 clamp(23px, 2.9vw, 36px)/1.2 var(--display); letter-spacing: -0.03em; max-width: 30ch; text-wrap: balance; }
.screen h1 em { font-style: normal; color: var(--yellow); }
.screen h1 em.alert { color: var(--alert-on-screen); }
.screen h1 em.calm { color: var(--calm-on-screen); }
.screen h1 .code { font-size: 0.78em; }
.screen > p { margin-top: 10px; color: var(--screen-dim); font-size: 17px; max-width: 62ch; }
.screen.calm { padding: 20px 28px; }
.screen.calm h1 { font-size: clamp(20px, 2.2vw, 26px); }
.counters { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 22px; }
.counter { padding: 14px 16px 16px; border-radius: var(--radius-small); background: var(--screen-tile); }
.counter .num { display: block; font: 800 clamp(60px, 8.5vw, 112px)/0.95 var(--display); letter-spacing: -0.05em; color: transparent;
  background: radial-gradient(circle, var(--dots, var(--screen-ink)) 44%, transparent 50%) 0 0 / 6px 6px; -webkit-background-clip: text; background-clip: text; }
.counter.alert { --dots: var(--alert-on-screen); }
.counter.yellow { --dots: var(--yellow); }
.counter.zero { --dots: var(--screen-dim); }
.counter .label { display: block; margin-top: 8px; color: var(--screen-dim); font-size: 14px; }

h2 { font: 600 17px var(--display); letter-spacing: -0.02em; margin: 34px 0 12px; display: flex; align-items: baseline; gap: 10px; }
h2 small { font: 400 14px var(--words); color: var(--muted); letter-spacing: 0; }

.badge { flex: none; display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 8px; color: #fff; font: 700 11px var(--display); background: var(--muted); }
.chip { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 12px var(--code); padding: 2px 9px; border-radius: 999px; background: var(--paper); color: var(--ink); }
.chip .dir { color: var(--muted); }
.chip.shared { background: var(--alert-soft); }
.chip.planned { background: var(--calm-soft); }
.files { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.more { font-size: 13px; color: var(--muted); align-self: center; }
.more-files { margin-top: 14px; font-size: 14px; color: var(--muted); overflow-wrap: anywhere; }

.pairs { display: grid; gap: 16px; }
.pair { background: var(--panel); border-radius: var(--radius); overflow: hidden; border-top: 5px solid var(--alert); }
.pair.own { border-top-color: var(--muted); }
.pair.coming { border-top-color: var(--calm); }
.pair header { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; padding: 14px 18px 4px; }
.pair h3 { font: 600 15.5px var(--display); letter-spacing: -0.02em; }
.pair header .files { margin-top: 0; }
.pair.own .chip { background: var(--paper); }
.pair.coming .chip { background: var(--calm-soft); }
.sides { display: grid; }
.sides.two { grid-template-columns: minmax(0, 1fr) 40px minmax(0, 1fr); }
.sides.many { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.join { display: grid; place-items: center; color: var(--muted); font-size: 18px; }
.side { padding: 12px 18px 16px; min-width: 0; }
.side .who { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.side .name { font-weight: 600; }
.side .meta { color: var(--muted); font-size: 13.5px; margin-top: 2px; }
.side .text { margin-top: 10px; }
.side .text.no-plan { color: var(--muted); }
.pair footer { padding: 4px 18px 14px; color: var(--muted); font-size: 14px; }

.roster { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
.row { background: var(--panel); border-radius: 14px; padding: 13px 15px; display: grid; grid-template-columns: 26px minmax(0, 1fr); align-content: start; gap: 2px 10px; border: 1.5px solid transparent; }
.row .badge { grid-row: span 2; }
.row.hit { border-color: var(--alert); }
.row.waiting { border-color: var(--calm); }
.row.quiet { background: transparent; border: 1.5px dashed var(--line); }
.row .head { display: flex; flex-wrap: wrap; gap: 0 8px; align-items: baseline; min-width: 0; }
.row .name { font-weight: 600; }
.row .head .code { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.row .meta { color: var(--muted); font-size: 13px; }
.row .body { grid-column: 1 / -1; margin-top: 8px; font-size: 15px; }
.status { display: inline-flex; align-items: center; gap: 6px; }
.status::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--line); }
.status.on::before { background: var(--calm); }
.status.wait::before { background: var(--yellow); }

.clamp { overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.clamp.two { -webkit-line-clamp: 2; }
.clamp.open { display: block; }
.toggle { margin-top: 2px; padding: 0; border: 0; background: none; color: var(--calm); font-size: 14px; font-weight: 600; cursor: pointer; }
.none { color: var(--muted); border: 1.5px dashed var(--line); border-radius: 14px; padding: 18px; }

.feed { background: var(--panel); border-radius: 14px; overflow: hidden; }
.log li { display: grid; grid-template-columns: 70px 26px minmax(0, 1fr); gap: 10px; align-items: start; padding: 11px 16px; border-top: 1px solid var(--line); }
.log li:first-child { border-top: 0; }
.log .when { color: var(--muted); font-size: 13px; padding-top: 3px; }
.log .what { overflow-wrap: anywhere; min-width: 0; }
.log .what strong { font-weight: 600; }
.log .with, .log .times { color: var(--muted); font-size: 14px; }
.log .times { margin-left: 6px; }
.log .quote { margin-top: 2px; color: var(--muted); font-size: 15px; }
.log .files { margin-top: 6px; }
.log .empty { display: block; color: var(--muted); }
.more-log { display: block; width: 100%; padding: 11px; border: 0; border-top: 1px solid var(--line); background: none; color: var(--muted); cursor: pointer; }
.more-log:hover { color: var(--ink); }

.how { margin-top: 48px; color: var(--muted); max-width: 68ch; }
.how summary { cursor: pointer; font: 600 15px var(--display); letter-spacing: -0.01em; color: var(--ink); }
.how p { margin-top: 8px; }

@media (max-width: 720px) {
  body { padding: 14px 12px 48px; }
  .live { margin-left: 0; width: 100%; }
  .screen { padding: 20px 16px 16px; }
  .screen.calm { padding: 16px; }
  .counters { gap: 8px; }
  .counter { padding: 10px; }
  .counter .label { font-size: 13px; }
  .sides.two { grid-template-columns: minmax(0, 1fr); }
  .join { height: 8px; overflow: hidden; color: transparent; }
  .log li { grid-template-columns: 26px minmax(0, 1fr); }
  .log .when { grid-column: 2; grid-row: 2; padding: 0; }
}
`;

export const PAGE_SCRIPT = `"use strict";
(function () {
  var POLL_MS = 3000;
  var MAX_BACKOFF_MS = 30000;
  var REQUEST_TIMEOUT_MS = 10000;
  var FILES_SHOWN = 4;
  var LOG_FILES_SHOWN = 3;
  var PAIR_FILES_SHOWN = 4;
  var PAIRS_SHOWN = 6;
  var LOG_SHOWN = 5;
  var DIRS_KEPT = 2;
  // Badge colours for people, picked by name so each person keeps theirs. All carry white text.
  var PERSON_COLORS = ["#C2410C", "#0F766E", "#7C3AED", "#B45309", "#2563EB", "#BE185D", "#15803D", "#475569"];

  // A view link carries the room and a read-only key after the #, which the browser never sends to the server.
  var linkParams = new URLSearchParams(location.hash.slice(1));
  var viewRoom = linkParams.get("room");
  var viewKey = linkParams.get("key");
  var hosted = location.pathname === "/view";
  var STOP_POLLING = -1;

  var failures = 0;
  var nextPoll = null;
  var polling = false;
  var lastData = null;
  var lastVerdict = "";
  var opened = {};
  var logOpen = false;

  function el(tag, className, children) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    (function add(items) {
      [].concat(items === undefined ? [] : items).forEach(function (child) {
        if (child === null || child === undefined || child === false || child === "") return;
        if (Array.isArray(child)) add(child);
        else node.append(child);
      });
    })(children);
    return node;
  }

  function plural(count, word, many) {
    return count + " " + (count === 1 ? word : many || word + "s");
  }

  function unique(items) {
    return items.filter(function (item, index) { return items.indexOf(item) === index; });
  }

  function ago(iso, now) {
    var seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
    if (seconds < 60) return "just now";
    var minutes = Math.round(seconds / 60);
    if (minutes < 60) return minutes + " min ago";
    var hours = Math.round(minutes / 60);
    if (hours < 48) return plural(hours, "hour") + " ago";
    return plural(Math.round(hours / 24), "day") + " ago";
  }

  function shortAgo(iso, now) {
    var minutes = Math.round(Math.max(0, now - Date.parse(iso)) / 60000);
    if (minutes < 1) return "now";
    if (minutes < 60) return minutes + " min";
    var hours = Math.round(minutes / 60);
    return hours < 48 ? hours + " h" : Math.round(hours / 24) + " d";
  }

  function personName(data, member) {
    return member === data.me ? "You" : member;
  }

  function badge(member) {
    var letter = (member || "?").trim().charAt(0).toUpperCase() || "?";
    var hash = 0;
    for (var index = 0; index < member.length; index++) hash = (hash * 31 + member.charCodeAt(index)) >>> 0;
    var node = el("span", "badge", letter);
    node.style.background = PERSON_COLORS[hash % PERSON_COLORS.length];
    node.setAttribute("aria-hidden", "true");
    return node;
  }

  // "You are", "Ada and Bo are", "Ada is".
  function verb(subject, one, many) {
    return subject === "You" || subject.indexOf(" and ") !== -1 ? many : one;
  }

  function baseName(path) {
    return path.split("/").pop();
  }

  function joinNames(names) {
    if (names.length <= 1) return names.join("");
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }

  // The last folders and the file name: enough to recognise a file, short enough for one line.
  function fileChip(path, className, short) {
    var parts = path.split("/");
    var base = parts.pop();
    var dirs = short ? [] : parts.slice(-DIRS_KEPT);
    var prefix = dirs.length ? (parts.length > DIRS_KEPT ? "…/" : "") + dirs.join("/") + "/" : "";
    var chip = el("span", "chip" + (className ? " " + className : ""), [prefix ? el("span", "dir", prefix) : null, base]);
    chip.setAttribute("title", path);
    return chip;
  }

  function fileList(paths, limit, classFor, short) {
    var shown = paths.slice(0, limit).map(function (path) { return fileChip(path, classFor ? classFor(path) : "", short); });
    if (paths.length > limit) shown.push(el("span", "more", "+" + (paths.length - limit) + " more"));
    return el("div", "files", shown);
  }

  // Long text shows a few lines and a button that opens the rest; what is open stays open across refreshes.
  function clamped(id, text, className) {
    var body = el("p", "clamp " + (className || "") + (opened[id] ? " open" : ""), text);
    var wrap = el("div", "", body);
    requestAnimationFrame(function () {
      if (!opened[id] && body.scrollHeight <= body.clientHeight + 1) return;
      var button = el("button", "toggle", opened[id] ? "Show less" : "Show more");
      button.type = "button";
      button.setAttribute("aria-expanded", opened[id] ? "true" : "false");
      button.addEventListener("click", function () {
        opened[id] = !opened[id];
        body.classList.toggle("open", opened[id]);
        button.textContent = opened[id] ? "Show less" : "Show more";
        button.setAttribute("aria-expanded", opened[id] ? "true" : "false");
      });
      wrap.append(button);
    });
    return wrap;
  }

  function renderTop(data) {
    var where = document.getElementById("where");
    var scope = data.room.mode === "local"
      ? "only on this computer"
      : "shared with " + plural(data.room.people, "person", "people");
    where.replaceChildren(el("strong", "", data.room.name), ", " + scope);
  }

  function sessionName(data, session) {
    return personName(data, session.member) + (session.place ? " in " + session.place : "");
  }

  // The same name in the middle of a sentence: "which you are changing".
  function midSentence(name) {
    return name.indexOf("You") === 0 ? "you" + name.slice(3) : name;
  }

  // Sessions changing the same files, one group per set of sessions: two people sharing
  // three files are one conversation, not three. Groups between people come first.
  function overlapGroups(data, byKey) {
    var groups = {};
    var list = [];
    data.sharedFiles.forEach(function (file) {
      var keys = file.sessionKeys.filter(function (key) { return byKey[key]; }).sort();
      if (keys.length < 2) return;
      var id = keys.join("|");
      if (!groups[id]) {
        groups[id] = { id: id, files: [], sessions: keys.map(function (key) { return byKey[key]; }) };
        list.push(groups[id]);
      }
      groups[id].files.push(file.path);
    });
    list.forEach(function (group) {
      group.sessions.sort(function (first, second) { return Number(second.isMine) - Number(first.isMine); });
      group.people = unique(group.sessions.map(function (session) { return session.member; }));
      group.betweenPeople = group.people.length > 1;
      group.mine = group.people.indexOf(data.me) !== -1;
    });
    return list.sort(function (first, second) {
      return Number(second.betweenPeople) - Number(first.betweenPeople)
        || Number(second.mine) - Number(first.mine)
        || second.files.length - first.files.length
        || (first.id < second.id ? -1 : 1);
    });
  }

  function filesIn(groups) {
    return unique([].concat.apply([], groups.map(function (group) { return group.files; })));
  }

  function verdictMessage(data, byKey, groups) {
    var names = function (keys) {
      return joinNames(keys.map(function (key) { return byKey[key] ? sessionName(data, byKey[key]) : "someone"; }));
    };
    var people = groups.filter(function (group) { return group.betweenPeople; });
    var coming = data.plannedFiles || [];

    if (data.sessions.length === 0) {
      return {
        calm: true,
        heading: ["Nobody is working right now."],
        detail: hosted
          ? "This page fills in as soon as someone starts, and it refreshes on its own."
          : "Start a coding agent in a project folder, or make a commit, and it shows up here."
      };
    }

    if (people.length > 0) {
      var mine = people.filter(function (group) { return group.mine; });
      if (mine.length > 0) {
        var others = unique([].concat.apply([], mine.map(function (group) { return group.people; })))
          .filter(function (member) { return member !== data.me; });
        return {
          heading: ["You need a word with ", { em: joinNames(others), tone: "alert" }, "."],
          detail: "You and " + joinNames(others) + " are changing the same " + plural(filesIn(mine).length, "file") + ". Agree on who goes first."
        };
      }
      var first = people[0];
      var who = joinNames(first.people.map(function (member) { return personName(data, member); }));
      return {
        heading: [{ em: who, tone: "alert" }, " are changing the same " + plural(first.files.length, "file") + "."],
        detail: people.length > 1
          ? "Agree on who goes first. " + plural(people.length - 1, "more overlap") + " between people below."
          : "Agree on who goes first before both continue."
      };
    }

    if (coming.length > 0) {
      var next = coming[0];
      var planners = names(next.plannedBy);
      return {
        heading: next.changingBy.length > 0
          ? [{ em: planners }, " " + verb(planners, "wants", "want") + " to change ", { em: baseName(next.path), code: true, title: next.path }, ", which " + midSentence(names(next.changingBy)) + " " + verb(names(next.changingBy), "is", "are") + " changing now."]
          : [{ em: planners }, " both plan to change ", { em: baseName(next.path), code: true, title: next.path }, "."],
        detail: "Caught before both edited it, so nothing clashes yet. Agree on who goes first."
      };
    }

    if (groups.length > 0) {
      var owner = groups[0].people[0];
      return {
        heading: owner === data.me
          ? ["Only ", { em: "your own folders" }, " share " + plural(filesIn(groups).length, "file") + "."]
          : [{ em: owner + "'s own folders" }, " share " + plural(filesIn(groups).length, "file") + "."],
        detail: "Nobody else to talk to. Let one finish before the other continues, or they will clash when you merge."
      };
    }

    var fileCount = data.sessions.reduce(function (total, session) { return total + session.files.length; }, 0);
    var activePeople = unique(data.sessions.filter(function (session) { return session.active; }).map(function (session) { return session.member; }));
    var inProgress = fileCount > 0 ? plural(fileCount, "file") + " in progress" : "No files in progress";
    if (activePeople.length === 0) {
      return { calm: true, heading: ["Nobody is working right now."], detail: inProgress + ". This page refreshes on its own." };
    }
    if (activePeople.length === 1) {
      var only = personName(data, activePeople[0]);
      return {
        calm: true,
        heading: [{ em: "All clear.", tone: "calm" }, only === "You" ? " Only you are working right now." : " Only " + only + " is working right now."],
        detail: inProgress + "."
      };
    }
    return {
      calm: true,
      heading: [{ em: "All clear.", tone: "calm" }, " Everyone is on different files."],
      detail: plural(activePeople.length, "person", "people") + " working, " + inProgress.charAt(0).toLowerCase() + inProgress.slice(1) + ", none of them shared."
    };
  }

  function counter(count, one, many, tone) {
    return el("div", "counter " + (count === 0 ? "zero" : tone), [
      el("span", "num", String(count)),
      el("span", "label", count === 1 ? one : many)
    ]);
  }

  function side(data, session, role) {
    var now = Date.now();
    return el("div", "side", [
      el("p", "who", [badge(session.member), el("span", "name", sessionName(data, session)), session.branch ? el("span", "code", session.branch) : null]),
      el("p", "meta", [role ? role + ", " : "", (session.agent || "no agent") + ", " + (session.active ? "working now" : "quiet, " + ago(session.lastSeen, now))]),
      session.plan
        ? el("div", "text", clamped("side:" + session.key, session.plan))
        : el("div", "text no-plan", clamped("side:" + session.key, "No plan shared. " + session.doing))
    ]);
  }

  function sides(data, sessions, roleFor, joiner) {
    var cards = sessions.map(function (session) { return side(data, session, roleFor ? roleFor(session) : ""); });
    if (cards.length !== 2) return el("div", "sides many", cards);
    var join = el("span", "join", joiner);
    join.setAttribute("aria-hidden", "true");
    return el("div", "sides two", [cards[0], join, cards[1]]);
  }

  function pairCard(data, group) {
    var count = plural(group.files.length, "file");
    var title = group.betweenPeople
      ? joinNames(group.people.map(function (member) { return personName(data, member); })) + ", " + count
      : (group.people[0] === data.me ? "Your own folders" : group.people[0] + "'s own folders") + ", " + count;
    return el("article", "pair" + (group.betweenPeople ? "" : " own"), [
      el("header", "", [el("h3", "", title), fileList(group.files, PAIR_FILES_SHOWN, null, true)]),
      sides(data, group.sessions, null, "&"),
      el("footer", "", group.betweenPeople
        ? "Agree on who goes first, then the other rebases."
        : "Nobody else to talk to. Let one finish before the other continues.")
    ]);
  }

  function comingCard(data, byKey, file) {
    var planners = file.plannedBy.map(function (key) { return byKey[key]; }).filter(Boolean);
    var changers = file.changingBy.map(function (key) { return byKey[key]; }).filter(Boolean);
    var plannerNames = joinNames(planners.map(function (session) { return sessionName(data, session); }));
    var changerNames = joinNames(changers.map(function (session) { return sessionName(data, session); }));
    var title = changers.length > 0
      ? plannerNames + " " + verb(plannerNames, "wants", "want") + " a file " + midSentence(changerNames) + " " + verb(changerNames, "is", "are") + " changing"
      : plannerNames + " both plan to change it";
    return el("article", "pair coming", [
      el("header", "", [el("h3", "", title), fileList([file.path], 1, function () { return "planned"; }, true)]),
      sides(data, planners.concat(changers), function (session) {
        return file.changingBy.indexOf(session.key) !== -1 ? "Changing it" : "Wants to change it";
      }, "→"),
      el("footer", "", "Nothing clashes yet. A word now saves a merge later.")
    ]);
  }

  function renderVerdict(data) {
    var byKey = {};
    data.sessions.forEach(function (session) { byKey[session.key] = session; });
    var signature = JSON.stringify([data.me, data.sessions.map(function (session) {
      return [session.key, session.doing, session.plan, session.agent, session.files.length, session.active];
    }), data.sharedFiles, data.plannedFiles, Math.floor(Date.now() / 60000)]);
    if (signature === lastVerdict) return;
    lastVerdict = signature;

    var groups = overlapGroups(data, byKey);
    var coming = data.plannedFiles || [];
    var message = verdictMessage(data, byKey, groups);
    var heading = el("h1", "", message.heading.map(function (part) {
      if (typeof part === "string") return part;
      var mark = el("em", part.tone || "", part.code ? el("span", "code", part.em) : part.em);
      if (part.title) mark.setAttribute("title", part.title);
      return mark;
    }));
    var screen = document.getElementById("verdict");
    screen.className = "screen" + (message.calm ? " calm" : "");
    var working = data.sessions.filter(function (session) { return session.active; }).length;
    var parts = [heading, el("p", "", message.detail)];
    if (!message.calm) parts.push(el("div", "counters", [
      counter(data.sharedFiles.length, "file changed in two places", "files changed in two places",
        groups.some(function (group) { return group.betweenPeople; }) ? "alert" : ""),
      counter(coming.length, "file about to overlap", "files about to overlap", "yellow"),
      counter(working, "session working now", "sessions working now", "")
    ]));
    screen.replaceChildren.apply(screen, parts);

    var cards = groups.slice(0, PAIRS_SHOWN).map(function (group) { return pairCard(data, group); })
      .concat(coming.slice(0, PAIRS_SHOWN).map(function (file) { return comingCard(data, byKey, file); }));
    var hiddenGroups = groups.slice(PAIRS_SHOWN);
    if (hiddenGroups.length > 0) {
      var listed = filesIn(hiddenGroups).map(baseName).join(", ");
      cards.push(el("p", "more-files", "And " + plural(hiddenGroups.length, "more overlap") + ", in " + listed + "."));
    }
    document.getElementById("overlaps-section").hidden = cards.length === 0;
    document.getElementById("overlaps-count").textContent = cards.length > 1 ? "one card per set of people" : "";
    var overlaps = document.getElementById("overlaps");
    overlaps.replaceChildren.apply(overlaps, cards);
  }

  function renderSessions(data, now) {
    var list = document.getElementById("sessions");
    var notStarted = data.notStarted || [];
    document.getElementById("who-count").textContent = data.sessions.length > 0 ? plural(data.sessions.length, "session") : "";
    if (data.sessions.length === 0 && notStarted.length === 0) {
      list.replaceChildren(el("li", "none", hosted
        ? "No one has worked here in the last 3 days. People show up as soon as they start."
        : "No one has worked here in the last 3 days."));
      return;
    }
    var waiting = {};
    (data.plannedFiles || []).forEach(function (file) {
      if (file.changingBy.length > 0) file.plannedBy.forEach(function (key) { waiting[key] = true; });
    });
    var planned = {};
    (data.plannedFiles || []).forEach(function (file) { planned[file.path] = true; });
    var byKey = {};
    data.sessions.forEach(function (session) { byKey[session.key] = session; });
    var withPeople = {};
    overlapGroups(data, byKey).forEach(function (group) {
      if (group.betweenPeople) group.sessions.forEach(function (session) { withPeople[session.key] = true; });
    });

    var cards = data.sessions.map(function (session) {
      var status = waiting[session.key]
        ? el("span", "status wait", "Waiting on a file")
        : el("span", "status" + (session.active ? " on" : ""), session.active ? "Working now" : "Quiet, " + ago(session.lastSeen, now));
      var filePaths = session.files.map(function (file) { return file.path; });
      var shared = {};
      session.files.forEach(function (file) { if (file.shared) shared[file.path] = true; });
      var sharedFirst = filePaths.slice().sort(function (first, second) { return Number(!!shared[second]) - Number(!!shared[first]); });
      var wanted = session.plannedFiles.filter(function (path) { return filePaths.indexOf(path) === -1; });

      return el("li", "row" + (withPeople[session.key] ? " hit" : waiting[session.key] ? " waiting" : ""), [
        badge(session.member),
        el("p", "head", [
          el("span", "name", personName(data, session.member)),
          el("span", "code", session.branch || session.label)
        ]),
        el("p", "meta", [
          status,
          ", " + (session.agent || "no agent") + (session.place ? " in " + session.place + (session.isHere ? ", this folder" : "") : "")
        ]),
        el("div", "body", [
          clamped("person:" + session.key, session.plan || session.doing, "two"),
          filePaths.length > 0 ? fileList(sharedFirst, FILES_SHOWN, function (path) {
            return shared[path] ? "shared" : planned[path] ? "planned" : "";
          }) : null,
          wanted.length > 0 && waiting[session.key] ? fileList(wanted, FILES_SHOWN, function () { return "planned"; }) : null
        ])
      ]);
    });
    list.replaceChildren.apply(list, cards.concat(notStarted.map(function (quiet) {
      return quietCard(data, quiet, now);
    })));
  }

  function quietCard(data, quiet, now) {
    var you = quiet.member === data.me;
    return el("li", "row quiet", [
      badge(quiet.member),
      el("p", "head", el("span", "name", personName(data, quiet.member))),
      el("p", "meta", "Joined " + ago(quiet.joinedAt, now)),
      el("p", "body", you
        ? "Nothing shared yet. You show up here once you change a file or share a plan."
        : "Nothing shared yet. They show up here once they change a file or share a plan.")
    ]);
  }

  function logLine(data, entry, now) {
    var who = el("strong", "", personName(data, entry.member) + (entry.place ? " in " + entry.place : ""));
    var with_ = entry.agent ? el("span", "with", " with " + entry.agent) : null;
    var times = entry.count > 1 ? el("span", "times", entry.count + " times") : null;
    var what;
    if (entry.kind === "note") {
      what = [el("p", "", [who, " shared a plan", with_, times]), el("div", "quote", clamped("log:" + entry.id, entry.text, "two"))];
    } else if (entry.kind === "edit" && entry.files.length > 0) {
      what = [el("p", "", [who, " edited", with_, times]), fileList(entry.files, LOG_FILES_SHOWN)];
    } else if (entry.kind === "wip") {
      var subject = personName(data, entry.member);
      what = [el("p", "", [who, " " + verb(subject, "is", "are") + " working on " + plural(entry.files.length, "file"), times]), fileList(entry.files, LOG_FILES_SHOWN)];
    } else if (entry.kind === "commit") {
      what = [el("p", "", [who, " committed", times]), el("div", "quote", clamped("log:" + entry.id, entry.text, "two"))];
    } else {
      what = [el("p", "", [who, ": " + entry.text, times])];
    }
    var when = el("time", "when", shortAgo(entry.at, now));
    when.setAttribute("datetime", entry.at);
    when.setAttribute("title", ago(entry.at, now));
    return el("li", entry.kind, [when, badge(entry.member), el("div", "what", what)]);
  }

  function renderLog(data, now) {
    var log = document.getElementById("log");
    var more = document.getElementById("log-more");
    if (data.recent.length === 0) {
      log.replaceChildren(el("li", "empty", "Nothing yet."));
      more.hidden = true;
      return;
    }
    var shown = logOpen ? data.recent : data.recent.slice(0, LOG_SHOWN);
    log.replaceChildren.apply(log, shown.map(function (entry) { return logLine(data, entry, now); }));
    more.hidden = data.recent.length <= LOG_SHOWN;
    more.textContent = logOpen ? "Show less" : "Show " + (data.recent.length - LOG_SHOWN) + " more";
    more.setAttribute("aria-expanded", logOpen ? "true" : "false");
  }

  // Rebuilding a list only when what it shows changed keeps clicks, focus and text selection intact between refreshes.
  var lastLists = "";
  var MINUTE_MS = 60000;

  function render(data) {
    var now = Date.now();
    renderTop(data);
    renderVerdict(data);
    var lists = JSON.stringify([data.me, data.sessions, data.plannedFiles, data.recent, logOpen, Math.floor(now / MINUTE_MS)]);
    if (lists === lastLists) return;
    lastLists = lists;
    renderSessions(data, now);
    renderLog(data, now);
  }

  function setLive(ok) {
    document.getElementById("live").classList.toggle("ok", ok);
  }

  function showProblem(message, retryMs) {
    var problem = document.getElementById("problem");
    var shownSince = lastData ? " Showing what was there " + ago(lastData.updatedAt, Date.now()) + "." : "";
    problem.textContent = "Can't reach the room: " + message + shownSince + " Trying again in " + Math.round(retryMs / 1000) + " s.";
    problem.hidden = false;
    setLive(false);
  }

  function showUpdated() {
    document.getElementById("updated").textContent = lastData
      ? (failures === 0 ? "Live, updated " + ago(lastData.updatedAt, Date.now()) : "Updated " + ago(lastData.updatedAt, Date.now()))
      : "Connecting";
  }

  function request(signal) {
    if (!hosted) return fetch("/api/dashboard", { signal: signal, cache: "no-store" });
    return fetch("/v1/rooms/" + encodeURIComponent(viewRoom) + "/dashboard", {
      signal: signal,
      cache: "no-store",
      headers: { Authorization: "Bearer " + viewKey }
    });
  }

  function stopWith(message) {
    var problem = document.getElementById("problem");
    problem.textContent = message;
    problem.hidden = false;
    document.getElementById("where").textContent = "";
    document.querySelector("main").hidden = true;
    setLive(false);
  }

  // Every request wakes a hosted server that sleeps when idle, so a tab nobody is looking at does not poll.
  function poll() {
    nextPoll = null;
    if (document.hidden) return;
    polling = true;
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
    request(controller.signal)
      .then(function (response) {
        if (response.status === 401 || response.status === 404) {
          var refused = new Error("refused");
          refused.name = "Refused";
          throw refused;
        }
        return response.json().then(function (body) {
          if (!response.ok || !body.data) throw new Error((body.error && body.error.message) || "the dashboard stopped answering.");
          return body.data;
        });
      })
      .then(function (data) {
        failures = 0;
        lastData = data;
        document.getElementById("problem").hidden = true;
        setLive(true);
        render(data);
      })
      .catch(function (error) {
        if (error && error.name === "Refused") {
          failures = STOP_POLLING;
          stopWith("This link no longer opens the room. The owner may have turned it off or made a new one: ask them for the current link.");
          return;
        }
        failures += 1;
        var message = error && error.name === "AbortError"
          ? "it took too long to answer."
          : error && error.name === "TypeError"
            ? (hosted ? "the server did not answer." : "the terminal that opened this page was closed.")
            : (error && error.message) || "unknown error.";
        showProblem(message, Math.min(POLL_MS * Math.pow(2, failures), MAX_BACKOFF_MS));
      })
      .finally(function () {
        polling = false;
        clearTimeout(timeout);
        showUpdated();
        if (failures === STOP_POLLING) return;
        nextPoll = setTimeout(poll, Math.min(POLL_MS * Math.pow(2, failures), MAX_BACKOFF_MS));
      });
  }

  function pollWhenShown() {
    if (document.hidden || polling || failures === STOP_POLLING) return;
    clearTimeout(nextPoll);
    poll();
  }

  document.getElementById("log-more").addEventListener("click", function () {
    logOpen = !logOpen;
    if (lastData) render(lastData);
  });
  if (hosted) {
    document.getElementById("closing").textContent = "This page updates on its own. It can only look: nothing you do here changes the room.";
  }
  if (hosted && (!viewRoom || !viewKey)) {
    stopWith("This link is missing its key. Ask the room owner for the full view link: it ends with #room=...&key=...");
  } else {
    document.addEventListener("visibilitychange", pollWhenShown);
    poll();
  }
})();
`;
