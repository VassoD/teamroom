/**
 * The page an invite link opens. The invite code sits after the #, which
 * browsers never send, so the server cannot write it into the page: the
 * script reads it from the address bar and fills in the exact commands.
 */

export const JOIN_PLACEHOLDER_COMMAND = "teamroom join '<paste the full invite link here>'";

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='6' fill='%23F4C84A'/%3E%3C/svg%3E";

export const JOIN_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Join a teamroom</title>
<link rel="icon" href="${FAVICON}">
<link rel="stylesheet" href="/join.css">
<script src="/join.js" defer></script>
</head>
<body>
<main class="join">
<h1>You're invited to a teamroom</h1>
<p class="lede">Once you join, your coding agents and your teammates' agents see which files each of you is changing, before the work collides.</p>
<ol class="steps">
<li>
<h2>Install teamroom</h2>
<p>Once per computer. It needs Node.js 22 or newer.</p>
<div class="command"><code id="install-command">npm install --global teamroom</code><button type="button" data-copy="install-command">Copy</button></div>
</li>
<li>
<h2>Join from the repo</h2>
<p>Run this in the folder of the git repo you work on.</p>
<div class="command"><code id="join-command">${JOIN_PLACEHOLDER_COMMAND.replace("<", "&lt;").replace(">", "&gt;")}</code><button type="button" data-copy="join-command">Copy</button></div>
<p id="link-incomplete" class="problem" hidden>This link is missing its invite code, the part after the #. Ask whoever invited you to send the whole link again.</p>
</li>
</ol>
<p class="note">Keep this link to yourself: anyone who has it can join the room.</p>
</main>
</body>
</html>
`;

export const JOIN_STYLES = `
:root {
  --paper: #EDF0F3;
  --surface: #FFFFFF;
  --ink: #16233A;
  --muted: #56657A;
  --rule: #CBD3DD;
  --agent: #5B4BD6;
  --overlap: #F4C84A;
  --overlap-ink: #5A4300;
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
    --agent: #9489F2;
  }
}
* { box-sizing: border-box; }
html { background: var(--paper); color: var(--ink); font-family: var(--words); font-size: 16px; line-height: 1.5; }
body { margin: 0; }
.join { max-width: 640px; margin: 0 auto; padding: 56px 20px 64px; }
h1 { font-size: 28px; line-height: 1.2; margin: 0 0 10px; }
.lede { color: var(--muted); margin: 0 0 32px; }
.steps { list-style: none; counter-reset: step; margin: 0; padding: 0; display: grid; gap: 16px; }
.steps > li { counter-increment: step; background: var(--surface); border: 1px solid var(--rule); border-radius: 10px; padding: 18px 20px 20px; }
.steps h2 { font-size: 17px; margin: 0 0 2px; }
.steps h2::before { content: counter(step) ". "; color: var(--muted); }
.steps p { margin: 0 0 12px; color: var(--muted); }
.command { display: flex; align-items: flex-start; gap: 8px; }
.command code { flex: 1; min-width: 0; font-family: var(--code); font-size: 13.5px; background: var(--paper); border: 1px solid var(--rule); border-radius: 4px; padding: 10px 12px; overflow-wrap: anywhere; user-select: all; }
.command button { flex: none; font: inherit; font-weight: 600; font-size: 14px; color: #FFFFFF; background: var(--agent); border: 0; border-radius: 4px; padding: 10px 16px; line-height: 1.5; cursor: pointer; }
.command button:focus-visible { outline: 3px solid var(--overlap); outline-offset: 2px; }
.steps p.problem { margin: 12px 0 0; padding: 10px 12px; border-radius: 4px; background: var(--overlap); color: var(--overlap-ink); }
.note { margin: 24px 0 0; color: var(--muted); font-size: 14px; }
@media (max-width: 480px) {
  .command { flex-direction: column; align-items: stretch; }
}
`;

// ES5 on purpose, like the dashboard script: it runs in whatever browser the teammate opens the link in.
// Only ids and codes of the expected shape are written into the command, so it is always safe to paste into a shell.
export const JOIN_SCRIPT = `(function () {
  var ROOM_ID = /^room_[A-Za-z0-9_-]{16}$/;
  var INVITE_CODE = /^tri_[A-Za-z0-9_-]{16,128}$/;
  var COPIED_FOR_MS = 2000;

  var roomId = location.pathname.split("/").pop();
  var inviteCode = location.hash.slice(1);
  var joinCommand = document.getElementById("join-command");
  var incomplete = document.getElementById("link-incomplete");

  if (ROOM_ID.test(roomId) && INVITE_CODE.test(inviteCode)) {
    joinCommand.textContent = "teamroom join '" + location.origin + location.pathname + "#" + inviteCode + "'";
  } else {
    incomplete.hidden = false;
  }

  var buttons = document.querySelectorAll("button[data-copy]");
  for (var index = 0; index < buttons.length; index++) {
    buttons[index].addEventListener("click", copyCommand);
  }

  function copyCommand(event) {
    var button = event.currentTarget;
    var text = document.getElementById(button.getAttribute("data-copy")).textContent;
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(function () {
      button.textContent = "Copied";
      setTimeout(function () { button.textContent = "Copy"; }, COPIED_FOR_MS);
    });
  }
})();
`;
