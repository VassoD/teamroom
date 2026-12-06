/**
 * The browser dashboard: one page, one stylesheet, one script, no build step.
 * Colors and type follow site/index.html. The script never writes HTML from
 * data: notes and file names come from other sessions, so they go in as text.
 */

/** Sent with the page, its assets and its data, by `teamroom ui` and by the server. */
export const PAGE_SECURITY_HEADERS = {
  // Notes and file names come from other sessions: the page renders them as text, and this blocks anything else.
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
} as const;

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='6' fill='%23F4C84A'/%3E%3C/svg%3E";

export const PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>teamroom</title>
<link rel="icon" href="${FAVICON}">
<link rel="stylesheet" href="/app.css">
<script src="/app.js" defer></script>
</head>
<body>
<header class="top">
  <p class="brand"><span class="dot" aria-hidden="true"></span>teamroom</p>
  <p class="where" id="where">Loading the room…</p>
  <p class="live" id="live"><span class="pulse" aria-hidden="true"></span><span id="updated">Connecting</span></p>
</header>
<p class="problem" id="problem" role="status" hidden></p>
<main>
  <section class="verdict" id="verdict" aria-live="polite"></section>
  <div class="columns">
    <section aria-labelledby="who-title">
      <h2 id="who-title">Who is working</h2>
      <ul class="people" id="sessions"></ul>
    </section>
    <section aria-labelledby="log-title">
      <h2 id="log-title">What happened</h2>
      <ol class="log" id="log"></ol>
    </section>
  </div>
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
:root {
  --paper: #EDF0F3;
  --surface: #FFFFFF;
  --ink: #16233A;
  --muted: #56657A;
  --rule: #CBD3DD;
  --working: #1F8A7A;
  --agent: #5B4BD6;
  --overlap: #F4C84A;
  --overlap-ink: #5A4300;
  --mark-band: var(--overlap);
  --radius-panel: 10px;
  --radius-chip: 4px;
  --words: "Schibsted Grotesk", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --code: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :root {
    --paper: #121A28;
    --surface: #1A2436;
    --ink: #E6ECF3;
    --muted: #9AA8BB;
    --rule: #2C3A50;
    --working: #3DBFA9;
    --agent: #9489F2;
    --overlap-ink: #2A1F00;
    --mark-band: color-mix(in srgb, var(--overlap) 40%, var(--paper));
  }
}
* { box-sizing: border-box; }
html { background: var(--paper); color: var(--ink); font-family: var(--words); font-size: 16px; line-height: 1.5; }
body { margin: 0 auto; max-width: 1120px; padding: 24px 28px 64px; }
h1, h2, p, ul, ol { margin: 0; }
ul, ol { padding: 0; list-style: none; }
button { font: inherit; }
:focus-visible { outline: 3px solid var(--overlap); outline-offset: 2px; border-radius: var(--radius-chip); }

.top { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 20px; padding-bottom: 18px; border-bottom: 1px solid var(--rule); }
.brand { font-weight: 800; letter-spacing: -0.02em; font-size: 18px; display: flex; align-items: center; gap: 8px; }
.brand .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--overlap); box-shadow: 0 0 0 3px color-mix(in srgb, var(--overlap) 35%, transparent); }
.where { color: var(--muted); }
.where strong { color: var(--ink); font-weight: 700; }
.live { margin-left: auto; color: var(--muted); font-size: 13px; display: flex; align-items: center; gap: 8px; }
.pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--rule); }
.live.ok .pulse { background: var(--working); }
@media (prefers-reduced-motion: no-preference) {
  .live.ok .pulse { animation: pulse 2.4s ease-out infinite; }
  @keyframes pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--working) 55%, transparent); } 70%, 100% { box-shadow: 0 0 0 7px transparent; } }
}

.problem { margin-top: 16px; padding: 10px 14px; border-radius: var(--radius-chip); background: var(--surface); border: 1px solid var(--rule); border-left: 3px solid var(--overlap); }

.verdict { padding: 52px 0 44px; }
.verdict h1 { max-width: 26ch; font-size: clamp(30px, 4.4vw, 50px); font-weight: 800; letter-spacing: -0.035em; line-height: 1.06; text-wrap: balance; }
.verdict h1 .file { font-family: var(--code); font-size: 0.8em; font-weight: 700; letter-spacing: -0.02em; }
.verdict > p { margin-top: 16px; color: var(--muted); font-size: 18px; max-width: 58ch; }
mark { color: inherit; background: linear-gradient(transparent 60%, var(--mark-band) 60%, var(--mark-band) 92%, transparent 92%) no-repeat; background-size: 100% 100%; }
mark.coming { background: none; text-decoration: underline 0.14em dashed var(--overlap); text-underline-offset: 0.16em; }
@media (prefers-reduced-motion: no-preference) {
  mark.arrive { animation: band 700ms cubic-bezier(.2,.7,.2,1) both; }
  @keyframes band { from { background-size: 0% 100%; } to { background-size: 100% 100%; } }
}

.meets { margin-top: 34px; display: grid; gap: 22px; max-width: 940px; }
.meet { position: relative; display: grid; gap: 16px; align-items: stretch; }
.meet.two { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); }
.meet.two .shared-file { align-self: center; }
.meet.two::before { content: ""; position: absolute; left: 12%; right: 12%; top: 50%; border-top: 2px solid var(--overlap); }
.meet.two.coming::before { border-top-style: dashed; }
.meet.many { grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.meet.many .shared-file { grid-column: 1 / -1; justify-self: start; }
.shared-file .dir { opacity: 0.7; font-weight: 500; }
.shared-file { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; position: relative; font-family: var(--code); font-size: 14px; font-weight: 600; padding: 6px 12px; border-radius: var(--radius-chip); background: var(--overlap); color: var(--overlap-ink); }
.coming .shared-file { background: var(--surface); color: var(--ink); border: 2px dashed var(--overlap); }
.touch { position: relative; background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius-panel); padding: 14px 16px; }
.touch .head { display: flex; align-items: center; gap: 10px; }
.touch .name { font-weight: 700; font-size: 17px; }
.touch .role { color: var(--muted); font-size: 14px; }
.touch .text { margin-top: 10px; }

.columns { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 44px; padding-top: 32px; border-top: 1px solid var(--rule); }
.columns h2 { font-size: 15px; font-weight: 700; margin-bottom: 14px; }

.avatar { flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: 15px; background: var(--ink); color: var(--paper); }
.avatar.small { width: 26px; height: 26px; font-size: 12px; }

.people { display: grid; gap: 12px; }
.person { background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius-panel); padding: 16px 18px; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 14px; }
.person.waiting { border-color: var(--overlap); box-shadow: inset 3px 0 0 var(--overlap); }
.person.quiet { border-style: dashed; }
.person .avatar { grid-row: span 2; align-self: start; }
.person .head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
.person .name { font-weight: 700; font-size: 17px; }
.person .place { color: var(--muted); font-size: 14px; }
.status { margin-left: auto; font-size: 13px; color: var(--muted); display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.status::before { content: ""; width: 8px; height: 8px; border-radius: 50%; border: 2px solid var(--rule); }
.status.on::before { background: var(--working); border-color: var(--working); }
.status.wait::before { background: var(--overlap); border-color: var(--overlap); }
.person .meta { color: var(--muted); font-size: 14px; }
.person .meta .branch { font-family: var(--code); font-size: 13px; }
.person .body { grid-column: 1 / -1; margin-top: 10px; }
.agent { color: var(--agent); font-weight: 600; }

.clamp { overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.clamp.two { -webkit-line-clamp: 2; }
.clamp.open { display: block; }
.toggle { margin-top: 2px; padding: 0; border: 0; background: none; color: var(--agent); font-size: 14px; font-weight: 600; cursor: pointer; }

.files { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.chip { font-family: var(--code); font-size: 12.5px; padding: 2px 8px; border-radius: var(--radius-chip); border: 1px solid var(--rule); background: var(--paper); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip .dir { color: var(--muted); }
.chip.shared { background: var(--overlap); border-color: var(--overlap); color: var(--overlap-ink); }
.chip.shared .dir { color: inherit; opacity: 0.75; }
.chip.planned { border-style: dashed; border-color: var(--overlap); }
.more { font-size: 13px; color: var(--muted); align-self: center; }
.more-files { margin-top: 18px; font-size: 14px; color: var(--muted); max-width: 68ch; overflow-wrap: anywhere; }
.none { color: var(--muted); background: var(--surface); border: 1px dashed var(--rule); border-radius: var(--radius-panel); padding: 18px; }

.log li { display: grid; grid-template-columns: 54px minmax(0, 1fr); gap: 2px 10px; padding: 10px 0; border-top: 1px solid var(--rule); }
.log li:first-child { border-top: 0; padding-top: 0; }
.log .when { color: var(--muted); font-size: 13px; padding-top: 2px; }
.log .what { overflow-wrap: anywhere; }
.log .what strong { font-weight: 700; }
.log .with { color: var(--muted); font-size: 14px; }
.log .quote { margin-top: 4px; color: var(--muted); }
.log .files { margin-top: 6px; }
.log .times { color: var(--muted); font-size: 13px; margin-left: 6px; }
.log .empty { display: block; color: var(--muted); border: 0; }

.how { margin-top: 56px; padding-top: 20px; border-top: 1px solid var(--rule); color: var(--muted); max-width: 68ch; }
.how summary { cursor: pointer; font-weight: 700; color: var(--ink); font-size: 15px; }
.how p { margin-top: 8px; }

@media (max-width: 760px) {
  body { padding: 18px 16px 48px; }
  .columns { grid-template-columns: 1fr; }
  .meet.two { grid-template-columns: 1fr; justify-items: stretch; }
  .meet.two .shared-file { justify-self: center; }
  .meet.two::before { left: 50%; right: auto; top: 10%; bottom: 10%; border-top: 0; border-left: 2px solid var(--overlap); }
  .meet.two.coming::before { border-left-style: dashed; }
  .live { margin-left: 0; width: 100%; }
}
`;

export const PAGE_SCRIPT = `"use strict";
(function () {
  var POLL_MS = 3000;
  var MAX_BACKOFF_MS = 30000;
  var REQUEST_TIMEOUT_MS = 10000;
  var FILES_SHOWN = 6;
  var LOG_FILES_SHOWN = 3;
  var SHARED_FILES_SHOWN = 4;
  var DIRS_KEPT = 2;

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
  var hadCollisions = false;
  var opened = {};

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

  function plural(count, word) {
    return count + " " + word + (count === 1 ? "" : "s");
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

  function initial(name) {
    var letter = (name || "?").trim().charAt(0);
    return letter ? letter.toUpperCase() : "?";
  }

  function avatar(name, small) {
    var node = el("span", "avatar" + (small ? " small" : ""), initial(name));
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
  function fileChip(path, className) {
    var parts = path.split("/");
    var base = parts.pop();
    var dirs = parts.slice(-DIRS_KEPT);
    var prefix = dirs.length ? (parts.length > DIRS_KEPT ? "…/" : "") + dirs.join("/") + "/" : "";
    var chip = el("span", "chip" + (className ? " " + className : ""), [prefix ? el("span", "dir", prefix) : null, base]);
    chip.setAttribute("title", path);
    return chip;
  }

  function fileList(paths, limit, classFor) {
    var shown = paths.slice(0, limit).map(function (path) { return fileChip(path, classFor ? classFor(path) : ""); });
    if (paths.length > limit) shown.push(el("span", "more", "and " + (paths.length - limit) + " more"));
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

  function sharedChip(path) {
    var chip = fileChip(path);
    chip.className = "shared-file";
    return chip;
  }

  function renderTop(data) {
    var where = document.getElementById("where");
    var scope = data.room.mode === "local"
      ? "only on this computer"
      : "shared with " + (data.room.people === 1 ? "1 person" : data.room.people + " people");
    where.replaceChildren(el("strong", "", data.room.name), ", " + scope);
  }

  function sessionName(data, session) {
    return personName(data, session.member) + (session.place ? " in " + session.place : "");
  }

  function touchCard(data, session, role) {
    return el("div", "touch", [
      el("div", "head", [avatar(session.member), el("div", "", [
        el("p", "name", sessionName(data, session)),
        el("p", "role", [role, session.agent ? el("span", "agent", ", with " + session.agent) : null])
      ])]),
      el("div", "text", clamped("touch:" + session.key, session.plan || session.doing))
    ]);
  }

  function verdictMessage(data, byKey) {
    var collisions = sortedCollisions(data, byKey);
    var coming = data.plannedFiles || [];
    var names = function (keys) {
      return joinNames(keys.map(function (key) { return byKey[key] ? sessionName(data, byKey[key]) : "someone"; }));
    };

    if (data.sessions.length === 0) {
      return {
        heading: ["Nobody is working right now."],
        detail: hosted
          ? "This page fills in as soon as someone starts, and it refreshes on its own."
          : "Start a coding agent in a project folder, or make a commit, and it shows up here."
      };
    }

    if (collisions.length > 0) {
      var first = collisions[0];
      var allMine = collisions.every(function (file) {
        return file.sessionKeys.every(function (key) { return byKey[key] && byKey[key].isMine; });
      });
      var betweenPeople = collisions.filter(function (file) { return isBetweenPeople(file, byKey); }).length;
      var detail = allMine
        ? "These are all your own folders. Let one finish before the other continues, or they will clash when you merge."
        : betweenPeople === 0
          ? (collisions.length === 1 ? "It is" : "Each one is") + " one person in several of their own folders. Let one finish before the other continues."
          : betweenPeople < collisions.length
            ? "Agree on who goes first where two people meet; the rest are one person in their own folders. What each one is doing is below."
            : "Agree on who goes first before everyone continues. What each one is doing is below.";
      return {
        collision: true,
        heading: collisions.length === 1
          ? [{ mark: baseName(first.path), title: first.path, file: true }, " is being changed by " + names(first.sessionKeys) + "."]
          : [{ mark: plural(collisions.length, "file") }, " are being changed in more than one place."],
        detail: detail
      };
    }

    if (coming.length > 0) {
      var next = coming[0];
      var heading = coming.length > 1
        ? [{ mark: plural(coming.length, "file"), coming: true }, " are about to be changed in two places."]
        : next.changingBy.length > 0
          ? [names(next.plannedBy) + " " + verb(names(next.plannedBy), "wants", "want") + " to change ", { mark: baseName(next.path), title: next.path, file: true, coming: true }, ", which " + names(next.changingBy) + " " + verb(names(next.changingBy), "is", "are") + " changing now."]
          : [names(next.plannedBy) + " both plan to change ", { mark: baseName(next.path), title: next.path, file: true, coming: true }, "."];
      return {
        coming: true,
        heading: heading,
        detail: "Caught before both edited it, so nothing clashes yet. Agree on who goes first."
      };
    }

    var fileCount = data.sessions.reduce(function (total, session) { return total + session.files.length; }, 0);
    var activePeople = [];
    data.sessions.forEach(function (session) {
      if (session.active && activePeople.indexOf(session.member) === -1) activePeople.push(session.member);
    });
    var inProgress = fileCount > 0 ? plural(fileCount, "file") + " in progress" : "No files in progress";
    if (activePeople.length === 0) {
      return { heading: ["Nobody is working right now."], detail: inProgress + ". This page refreshes on its own." };
    }
    if (activePeople.length === 1) {
      var only = personName(data, activePeople[0]);
      return {
        heading: [only === "You" ? "Only you are working right now." : "Only " + only + " is working right now."],
        detail: inProgress + "."
      };
    }
    return {
      heading: ["Everyone is on different files."],
      detail: plural(activePeople.length, "person").replace("persons", "people") + " working, " + inProgress.charAt(0).toLowerCase() + inProgress.slice(1) + ", none of them shared."
    };
  }

  function isBetweenPeople(file, byKey) {
    var members = {};
    file.sessionKeys.forEach(function (key) { members[byKey[key] ? byKey[key].member : key] = true; });
    return Object.keys(members).length > 1;
  }

  /** Files two people are changing come first: they need a conversation, one person's folders do not. */
  function sortedCollisions(data, byKey) {
    return data.sharedFiles.slice().sort(function (first, second) {
      return Number(isBetweenPeople(second, byKey)) - Number(isBetweenPeople(first, byKey));
    });
  }

  function moreLine(files, shown, kind) {
    var hidden = files.slice(shown);
    if (hidden.length === 0) return null;
    var listed = hidden.map(function (file) { return baseName(file.path); }).join(", ");
    return el("p", "more-files", "And " + plural(hidden.length, "more file") + " " + kind + ": " + listed + ".");
  }

  function renderVerdict(data) {
    var byKey = {};
    data.sessions.forEach(function (session) { byKey[session.key] = session; });
    var signature = JSON.stringify([data.sessions.map(function (session) {
      return [session.key, session.doing, session.plan, session.agent, session.files.length, session.active];
    }), data.sharedFiles, data.plannedFiles]);
    if (signature === lastVerdict) return;
    lastVerdict = signature;

    var message = verdictMessage(data, byKey);
    var arriving = !!message.collision && !hadCollisions;
    hadCollisions = !!message.collision;

    var heading = el("h1", "", message.heading.map(function (part) {
      if (typeof part === "string") return part;
      var label = part.file ? el("span", "file", part.mark) : part.mark;
      var marked = el("mark", (part.coming ? "coming" : "") + (arriving ? " arrive" : ""), label);
      if (part.title) marked.setAttribute("title", part.title);
      return marked;
    }));
    var parts = [heading, el("p", "", message.detail)];

    if (message.collision) {
      var collisions = sortedCollisions(data, byKey);
      parts.push(el("div", "meets", collisions.slice(0, SHARED_FILES_SHOWN).map(function (file) {
        var touching = file.sessionKeys.map(function (key) { return byKey[key]; }).filter(Boolean);
        var chip = sharedChip(file.path);
        var cards = touching.map(function (session) { return touchCard(data, session, "Changing it"); });
        return touching.length === 2
          ? el("div", "meet two", [cards[0], chip, cards[1]])
          : el("div", "meet many", [chip].concat(cards));
      })));
      var moreShared = moreLine(collisions, SHARED_FILES_SHOWN, "in more than one place");
      if (moreShared) parts.push(moreShared);
    } else if (message.coming) {
      parts.push(el("div", "meets", data.plannedFiles.slice(0, SHARED_FILES_SHOWN).map(function (file) {
        var cards = file.changingBy.map(function (key) { return byKey[key] && touchCard(data, byKey[key], "Changing it"); })
          .concat(file.plannedBy.map(function (key) { return byKey[key] && touchCard(data, byKey[key], "Wants to change it"); }))
          .filter(Boolean);
        var chip = sharedChip(file.path);
        return cards.length === 2
          ? el("div", "meet two coming", [cards[0], chip, cards[1]])
          : el("div", "meet many coming", [chip].concat(cards));
      })));
      var moreComing = moreLine(data.plannedFiles, SHARED_FILES_SHOWN, "about to be changed in two places");
      if (moreComing) parts.push(moreComing);
    }
    document.getElementById("verdict").replaceChildren.apply(document.getElementById("verdict"), parts);
  }

  function renderSessions(data, now) {
    var list = document.getElementById("sessions");
    var notStarted = data.notStarted || [];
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

    var cards = data.sessions.map(function (session) {
      var status = waiting[session.key]
        ? el("span", "status wait", "Waiting on a file")
        : el("span", "status" + (session.active ? " on" : ""), session.active ? "Working now" : "Quiet, " + ago(session.lastSeen, now));
      var filePaths = session.files.map(function (file) { return file.path; });
      var shared = {};
      session.files.forEach(function (file) { if (file.shared) shared[file.path] = true; });
      var wanted = session.plannedFiles.filter(function (path) { return filePaths.indexOf(path) === -1; });

      return el("li", "person" + (waiting[session.key] ? " waiting" : ""), [
        avatar(session.member),
        el("p", "head", [
          el("span", "name", personName(data, session.member)),
          session.place ? el("span", "place", "in " + session.place + (session.isHere ? ", this folder" : "")) : null,
          status
        ]),
        el("p", "meta", [
          session.agent ? el("span", "agent", session.agent) : "No agent",
          session.branch ? [" on ", el("span", "branch", session.branch)] : null
        ]),
        el("div", "body", [
          clamped("person:" + session.key, session.plan || session.doing),
          filePaths.length > 0 ? fileList(filePaths, FILES_SHOWN, function (path) {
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
    return el("li", "person quiet", [
      avatar(quiet.member),
      el("p", "head", [
        el("span", "name", personName(data, quiet.member)),
        el("span", "status", "Joined " + ago(quiet.joinedAt, now))
      ]),
      el("p", "meta", you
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
    return el("li", entry.kind, [when, el("div", "what", what)]);
  }

  function renderLog(data, now) {
    var log = document.getElementById("log");
    if (data.recent.length === 0) {
      log.replaceChildren(el("li", "empty", "Nothing yet."));
      return;
    }
    log.replaceChildren.apply(log, data.recent.map(function (entry) { return logLine(data, entry, now); }));
  }

  // Rebuilding a list only when what it shows changed keeps clicks, focus and text selection intact between refreshes.
  var lastLists = "";
  var MINUTE_MS = 60000;

  function render(data) {
    var now = Date.now();
    renderTop(data);
    renderVerdict(data);
    var lists = JSON.stringify([data.me, data.sessions, data.plannedFiles, data.recent, Math.floor(now / MINUTE_MS)]);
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
