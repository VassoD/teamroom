# Team mode

Local mode covers every worktree on one machine. To include teammates and their agents on other machines, put the repo in a room on a server everyone can reach. By default that is the public teamroom server, so there is nothing to host.

## The public server

`teamroom create` uses https://teamroom.fly.dev unless you pass `--server` or set `TEAMROOM_SERVER`.

- **What it keeps:** member names, branch names, commit ids, file paths and short notes. Never file contents. Tokens and invite codes are stored as SHA-256 hashes.
- **For how long:** a room nobody has used for 30 days is deleted.
- **Limits:** each room keeps its most recent activity, up to 512 KB. When the server holds as many rooms as it can, creating one fails with a clear message until space frees up.

If file paths and branch names should stay inside your company, run your own server: [hosting.md](hosting.md) covers Fly.io and Docker. Then pass `--server https://your-server` to `teamroom create`.

## Create and join a room

In your repo, one person creates the room:

```sh
teamroom create
```

It names the room after the repo folder and you after your git `user.name` (override with `--room-name` and `--name`), sets up the repo like `init`, and prints an invite link. Anyone who has the link can join, so share it privately. Teammates run, inside their clone:

```sh
teamroom join 'https://teamroom.example.com/join/room_...#tri_...'
```

Membership is saved to `.git/teamroom.json` (mode `600`, never committed) and every worktree shares it. The invite code sits after the `#`, which browsers never send, so it stays out of server logs. Without a scheme, `--server` defaults to `https://` (and `http://` for localhost).

`teamroom leave` removes you from the room and returns the repo to local mode.

## A view link for people who do not code

Teammates who code run `teamroom ui` in their clone and see the whole room in their browser. For everyone else, such as a product manager, a designer or a lead, the owner makes a read-only link:

```sh
teamroom view-link                # owner only; prints https://teamroom.example.com/view#room=...&key=...
teamroom view-link off            # the link stops working for everyone
```

Whoever opens it sees the same page as `teamroom ui`: who is working where, the files changed in more than one place, and each person's plan. Nothing to install, no account.

- **Read only.** The key opens the dashboard and nothing else: it cannot post, join or see invite codes.
- **Same data as members see:** names, branches, file names and notes. Never file contents.
- **Kept out of logs.** The room id and key sit after the `#`, which browsers never send. The server stores only a hash of the key.
- **Easy to cut.** Running `teamroom view-link` again makes a new link and the old one stops working at once.
- Lockfiles are left out, as everywhere. A repo's own `.teamroomignore` is not, since the server never sees it.

## Room admin

```sh
teamroom view-link [off]          # owner only; read-only browser link, see above
teamroom invite rotate            # owner only; the old invite stops working
teamroom member remove bo         # owner only, or yourself; revokes the token
teamroom token rotate             # replace your own token, for example after a leak
```
