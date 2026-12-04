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
  <p class="updated" id="updated"></p>
</header>
<p class="problem" id="problem" role="status" hidden></p>
<main>
  <section class="verdict" id="verdict" aria-live="polite"></section>
  <div class="columns">
    <section aria-labelledby="who-title">
      <h2 id="who-title">Who is working</h2>
      <ul class="sessions" id="sessions"></ul>
    </section>
    <section aria-labelledby="log-title">
      <h2 id="log-title">What happened</h2>
      <ol class="log" id="log"></ol>
    </section>
  </div>
</main>
<footer class="how">
  <h2>How this works</h2>
  <p>Every folder where someone works on this project shares the names of the files it is changing, never what is in them.</p>
  <p>When two places change the same file, it shows up at the top of this page, and coding agents get a heads-up before they edit it.</p>
  <p id="closing">This page updates on its own. To close it, stop the terminal that opened it.</p>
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
.mono { font-family: var(--code); font-size: 0.86em; }

.top { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 20px; padding-bottom: 18px; border-bottom: 1px solid var(--rule); }
.brand { font-weight: 800; letter-spacing: -0.02em; font-size: 18px; display: flex; align-items: center; gap: 8px; }
.brand .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--overlap); box-shadow: 0 0 0 3px color-mix(in srgb, var(--overlap) 35%, transparent); }
.where { color: var(--muted); }
.where strong { color: var(--ink); font-weight: 700; }
.updated { margin-left: auto; color: var(--muted); font-size: 13px; }

.problem { margin-top: 16px; padding: 10px 14px; border-radius: var(--radius-chip); background: var(--surface); border: 1px solid var(--rule); border-left: 3px solid var(--overlap); }

.verdict { padding: 48px 0 40px; }
.verdict h1 { max-width: 24ch; font-size: clamp(30px, 4.4vw, 48px); font-weight: 800; letter-spacing: -0.035em; line-height: 1.04; }
.verdict h1 .mono { font-size: 0.82em; font-weight: 700; letter-spacing: -0.02em; }
.verdict > p { margin-top: 14px; color: var(--muted); font-size: 18px; max-width: 60ch; }
mark { color: inherit; background: linear-gradient(transparent 60%, var(--mark-band) 60%, var(--mark-band) 92%, transparent 92%) no-repeat; background-size: 100% 100%; }
@media (prefers-reduced-motion: no-preference) {
  mark.arrive { animation: band 700ms cubic-bezier(.2,.7,.2,1) both; }
  @keyframes band { from { background-size: 0% 100%; } to { background-size: 100% 100%; } }
}

.meets { margin-top: 32px; display: grid; gap: 20px; max-width: 920px; }
.meet { position: relative; display: grid; gap: 16px; align-items: stretch; }
.meet.two { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); }
.meet.two .file { align-self: center; }
.meet.two::before { content: ""; position: absolute; left: 12%; right: 12%; top: 50%; border-top: 2px solid var(--overlap); }
.meet.many { grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.meet.many .file { grid-column: 1 / -1; justify-self: start; }
.meet .file { position: relative; font-family: var(--code); font-size: 14px; font-weight: 600; padding: 6px 12px; border-radius: var(--radius-chip); background: var(--overlap); color: var(--overlap-ink); }
.touch { position: relative; background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius-panel); padding: 14px 16px; }
.touch .name { font-weight: 700; font-size: 17px; }
.touch .who { color: var(--muted); font-size: 14px; }
.touch .plan { margin-top: 10px; overflow-wrap: anywhere; }

.columns { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 40px; padding-top: 32px; border-top: 1px solid var(--rule); }
.columns h2, .how h2 { font-size: 15px; font-weight: 700; margin-bottom: 14px; }

.sessions { background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius-panel); }
.session { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto; gap: 4px 12px; padding: 16px 18px; }
.session + .session { border-top: 1px solid var(--rule); }
.state { width: 10px; height: 10px; margin-top: 7px; border-radius: 50%; border: 2px solid var(--rule); }
.state.on { background: var(--working); border-color: var(--working); }
.session .title { font-weight: 700; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.session .here { font-weight: 500; font-size: 13px; color: var(--muted); }
.session .age { color: var(--muted); font-size: 13px; white-space: nowrap; }
.session .meta, .session .doing, .session .files { grid-column: 2 / 4; }
.session .meta { color: var(--muted); font-size: 14px; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
.agent { color: var(--agent); font-weight: 600; }
.files { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chip { font-family: var(--code); font-size: 12.5px; padding: 1px 7px; border-radius: var(--radius-chip); border: 1px solid var(--rule); background: var(--paper); overflow-wrap: anywhere; }
.chip.shared { background: var(--overlap); border-color: var(--overlap); color: var(--overlap-ink); }
.more { font-size: 13px; color: var(--muted); align-self: center; }
.none { color: var(--muted); padding: 16px 18px; }

.log li { padding: 2px 0 2px 14px; border-left: 3px solid var(--rule); margin-bottom: 14px; }
.log li.note { border-left-color: var(--ink); }
.log li.edit { border-left-color: var(--agent); }
.log li.commit { border-left-color: var(--working); }
.log .line1 { font-size: 13px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 2px 8px; }
.log .line1 .kind { color: var(--ink); font-weight: 600; }
.log .text { overflow-wrap: anywhere; }
.log .times { color: var(--muted); font-size: 13px; margin-left: 6px; }

.how { margin-top: 56px; padding-top: 24px; border-top: 1px solid var(--rule); color: var(--muted); max-width: 68ch; }
.how p + p { margin-top: 6px; }

@media (max-width: 760px) {
  body { padding: 18px 16px 48px; }
  .columns { grid-template-columns: 1fr; }
  .meet.two { grid-template-columns: 1fr; justify-items: stretch; }
  .meet.two .file { justify-self: center; }
  .meet.two::before { left: 50%; right: auto; top: 10%; bottom: 10%; border-top: 0; border-left: 2px solid var(--overlap); }
  .updated { margin-left: 0; width: 100%; }
}
`;

export const PAGE_SCRIPT = `"use strict";
(function () {
  var POLL_MS = 3000;
  var MAX_BACKOFF_MS = 30000;
  var REQUEST_TIMEOUT_MS = 10000;
  var FILES_SHOWN = 8;
  var SHARED_FILES_SHOWN = 5;
  var KIND_WORDS = { wip: "Shared changes", note: "Plan", edit: "Agent edit", commit: "Commit" };

  // A view link carries the room and a read-only key after the #, which the browser never sends to the server.
  var linkParams = new URLSearchParams(location.hash.slice(1));
  var viewRoom = linkParams.get("room");
  var viewKey = linkParams.get("key");
  var hosted = location.pathname === "/view";
  var STOP_POLLING = -1;

  var failures = 0;
  var lastData = null;
  var lastVerdict = "";
  var hadSharedFiles = false;

  function el(tag, className, children) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    [].concat(children === undefined ? [] : children).forEach(function (child) {
      if (child === null || child === undefined || child === false || child === "") return;
      node.append(child);
    });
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

  function personName(data, member) {
    return member === data.me ? "You" : member;
  }

  function renderTop(data) {
    var where = document.getElementById("where");
    var scope = data.room.mode === "local"
      ? "only on this computer"
      : "shared with " + (data.room.people === 1 ? "1 person" : data.room.people + " people");
    where.replaceChildren(el("strong", "", data.room.name), ", " + scope);
  }

  function touchCard(data, session) {
    return el("div", "touch", [
      el("p", "name", session.label),
      el("p", "who", [personName(data, session.member), session.agent ? el("span", "agent", ", with " + session.agent) : ", no agent"]),
      el("p", "plan", session.plan || session.doing)
    ]);
  }

  function renderVerdict(data) {
    var byKey = {};
    data.sessions.forEach(function (session) { byKey[session.key] = session; });
    var signature = JSON.stringify([data.sessions.length, data.sharedFiles, data.sharedFiles.map(function (file) {
      return file.sessionKeys.map(function (key) { return byKey[key] && [byKey[key].doing, byKey[key].agent]; });
    })]);
    if (signature === lastVerdict) return;
    lastVerdict = signature;

    var verdict = document.getElementById("verdict");
    var hasShared = data.sharedFiles.length > 0;
    var arriving = hasShared && !hadSharedFiles;
    hadSharedFiles = hasShared;

    if (data.sessions.length === 0) {
      verdict.replaceChildren(
        el("h1", "", "Nobody has shared any work yet."),
        el("p", "", ["Make a commit in a project folder, or run ", el("span", "mono", "teamroom report"), ", and it shows up here."])
      );
      return;
    }

    if (!hasShared) {
      verdict.replaceChildren(
        el("h1", "", "Everyone is working in their own files."),
        el("p", "", "No file is being changed in two places right now.")
      );
      return;
    }

    var first = data.sharedFiles[0];
    var heading = data.sharedFiles.length === 1
      ? el("h1", "", [el("mark", arriving ? "arrive" : "", el("span", "mono", first.path)), " is being changed in " + first.sessionKeys.length + " places."])
      : el("h1", "", [el("mark", arriving ? "arrive" : "", plural(data.sharedFiles.length, "file")), " are being changed in more than one place."]);

    var allMine = data.sharedFiles.every(function (file) {
      return file.sessionKeys.every(function (key) { return byKey[key] && byKey[key].isMine; });
    });
    var advice = allMine
      ? "These are all your own folders. Let one finish before the other continues, or they will clash when you merge."
      : "Agree on who goes first before " + (data.sharedFiles.length === 1 && first.sessionKeys.length === 2 ? "both continue" : "everyone continues") + ". What each one is doing is below.";

    var meets = el("div", "meets", data.sharedFiles.slice(0, SHARED_FILES_SHOWN).map(function (file) {
      var touching = file.sessionKeys.map(function (key) { return byKey[key]; }).filter(Boolean);
      var chip = el("p", "file", file.path);
      if (touching.length === 2) {
        return el("div", "meet two", [touchCard(data, touching[0]), chip, touchCard(data, touching[1])]);
      }
      return el("div", "meet many", [chip].concat(touching.map(function (session) { return touchCard(data, session); })));
    }));

    verdict.replaceChildren(heading, el("p", "", advice), meets);
  }

  function renderSessions(data, now) {
    var list = document.getElementById("sessions");
    if (data.sessions.length === 0) {
      list.replaceChildren(el("li", "none", "No one has worked here in the last 3 days."));
      return;
    }
    list.replaceChildren.apply(list, data.sessions.map(function (session) {
      var state = el("span", "state" + (session.active ? " on" : ""));
      state.setAttribute("title", session.active ? "Working now" : "Quiet");
      state.setAttribute("aria-label", session.active ? "Working now" : "Quiet");
      state.setAttribute("role", "img");

      var shown = session.files.slice(0, FILES_SHOWN);
      var hidden = session.files.length - shown.length;
      var files = shown.map(function (file) {
        var chip = el("span", "chip" + (file.shared ? " shared" : ""), file.path);
        if (file.shared) chip.setAttribute("title", "Also being changed somewhere else");
        return chip;
      });
      if (hidden > 0) files.push(el("span", "more", "and " + hidden + " more"));

      return el("li", "session", [
        state,
        el("p", "title", [session.label, session.isHere ? el("span", "here", "this folder") : null]),
        el("p", "age", ago(session.lastSeen, now)),
        el("p", "meta", [
          el("span", "", personName(data, session.member)),
          session.branch ? el("span", "", ["on ", el("span", "mono", session.branch)]) : null,
          session.agent ? el("span", "agent", session.agent) : el("span", "", "No agent")
        ]),
        el("p", "doing", session.plan || session.doing),
        files.length > 0 ? el("div", "files", files) : null
      ]);
    }));
  }

  function renderLog(data, now) {
    var log = document.getElementById("log");
    if (data.recent.length === 0) {
      log.replaceChildren(el("li", "", "Nothing yet."));
      return;
    }
    log.replaceChildren.apply(log, data.recent.map(function (entry) {
      var who = personName(data, entry.member) + (entry.sessionLabel ? " in " + entry.sessionLabel : "");
      return el("li", entry.kind, [
        el("p", "line1", [
          el("span", "kind", KIND_WORDS[entry.kind] || entry.kind),
          el("span", "", who + (entry.agent ? ", " + entry.agent : "")),
          el("span", "", ago(entry.at, now))
        ]),
        el("p", "text", [entry.text, entry.count > 1 ? el("span", "times", entry.count + " times") : null])
      ]);
    }));
  }

  function render(data) {
    var now = Date.now();
    renderTop(data);
    renderVerdict(data);
    renderSessions(data, now);
    renderLog(data, now);
  }

  function showProblem(message, retryMs) {
    var problem = document.getElementById("problem");
    var shownSince = lastData ? " Showing what was there " + ago(lastData.updatedAt, Date.now()) + "." : "";
    problem.textContent = "Can't reach the room: " + message + shownSince + " Trying again in " + Math.round(retryMs / 1000) + " s.";
    problem.hidden = false;
  }

  function showUpdated() {
    document.getElementById("updated").textContent = lastData ? "Updated " + ago(lastData.updatedAt, Date.now()) : "";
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
  }

  function poll() {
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
        clearTimeout(timeout);
        showUpdated();
        if (failures === STOP_POLLING) return;
        setTimeout(poll, Math.min(POLL_MS * Math.pow(2, failures), MAX_BACKOFF_MS));
      });
  }

  if (hosted) {
    document.getElementById("closing").textContent = "This page updates on its own. It can only look: nothing you do here changes the room.";
  }
  if (hosted && (!viewRoom || !viewKey)) {
    stopWith("This link is missing its key. Ask the room owner for the full view link: it ends with #room=...&key=...");
  } else {
    poll();
  }
})();
`;
