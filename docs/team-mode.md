# Team mode

Local mode covers every worktree on one machine. To include teammates and their agents on other machines, put the repo in a room on a server everyone can reach. By default that is the public teamroom server, so there is nothing to host.

## The public server

`teamroom create` uses https://teamroom.fly.dev unless you pass `--server` or set `TEAMROOM_SERVER`.

- **What it keeps:** member names, branch names, commit ids, file paths and short notes. Never file contents. Tokens and invite codes are stored as SHA-256 hashes.
- **For how long:** a room nobody has used for 30 days is deleted at the next cleanup after that, which can be later when the server has been stopped. Fly.io's daily volume snapshots can keep it for up to 5 more days.
- **Limits:** each room keeps its most recent activity, up to 512 KB. When the server holds as many rooms as it can, creating one fails with a clear message until space frees up.

### Privacy notice and deletion

The public server is run by Vasiliki Doropoulou, who decides why and how this data is processed.

- **Why it is kept:** only to show your teammates and their agents who is changing which files, so the room works.
- **What identifies you:** the member name you chose (by default your git `user.name`). Branch names, commit ids and file paths can also point to you or your project.
- **Who sees it:** members of the room and holders of its view link. It is not sold or shared with anyone else. The server is hosted on Fly.io, which stores it for us.
- **Legal basis:** legitimate interests (GDPR Article 6(1)(f)): running a coordination service you chose to use. Nothing is collected for advertising or profiling.
- **Leaving a room:** `teamroom member remove <your-name>` (or `teamroom leave`, which also returns you to local mode) removes you from the member list and revokes your token. It does not erase past activity: entries that name you stay in the room until the room expires after 30 days without use, or newer activity pushes them out of the most recent 1000 entries or 512 KB the room keeps. Fly.io's daily volume snapshots can keep a deleted or expired room for up to 5 more days.
- **Owners cannot remove themselves.** If you created the room, `teamroom leave` and `member remove` cannot delete your name from it. Ask for deletion as described below and the whole room is deleted. Owners should email privacy@vassi.fyi for deletion before running `teamroom leave`, because leaving discards the token they need to post the phrase. If the owner has already left, the room is deleted by hand once a current member posts the phrase and confirms the request. With no members left, it is deleted at the next cleanup after 30 days without use.
- **Ask for deletion or a copy of your data:** email privacy@vassi.fyi with the room id (the `room_...` part of your invite link, before the `#`) and say whether you want deletion or a copy. Do not send the part after the `#`, your tokens or the view link. Requests are answered within one month.
- **What can be asked:** the owner can have the whole room deleted, or get a copy of all of it. Any other member can have their own entries deleted, or get a copy of them. Names can be reused after someone leaves, so entries are matched to you with your help.
- **How a request is verified:** the room id alone proves nothing, so the maintainer replies by email with a one-time phrase. A current member posts it from their clone with `teamroom note "<phrase>"`, and the maintainer checks that it was posted under the requester's own member name in the room's activity before acting. Only a phrase posted under the owner's name deletes the room or gets a copy of all of it. Any other member's phrase covers only their own entries. If you have left or been removed, the room owner or a current member posts the phrase for you. Copies are sent privately by email after verification, never posted publicly.
- **How requests are handled:** by hand, by the maintainer. There is no admin tool or API: each room is a JSON file (`/data/room_<id>.json`) on the server's Fly.io volume, and the maintainer reads, deletes or edits that file through `fly ssh console`. A deleted room can remain in Fly.io's daily volume snapshots for up to 5 more days.
- **Request logs and IP addresses:** the server logs, for each request, its method, path, status code, duration and a random request id. These logs go to Fly.io, and how long they are kept is set by Fly.io. The path contains the room id, and when someone leaves or is removed it also contains their member name. The server does not write IP addresses to its own logs. It reads the address of the caller only in memory, to rate limit creating and joining rooms and the dashboard. An address stays in memory until its rate limit window has expired and the limiter it was counted in runs its cleanup, or until the server restarts. Creating rooms, joining rooms and the dashboard each have their own limiter, and each runs its cleanup on its 500th request, so on a quiet server an address can stay until the next restart. The server machine also stops when it is idle, which clears all addresses from memory. Fly.io, which hosts the server, may log IP addresses under its own policy.
- **Complaints:** you can complain to the data protection authority of your country. In the EU, find yours at https://www.edpb.europa.eu/about-edpb/about-edpb/members_en.

If file paths and branch names should stay inside your company, run your own server: [hosting.md](hosting.md) covers Fly.io and Docker. Then pass `--server https://your-server` to `teamroom create`.

## Create and join a room

In your repo, one person creates the room:

```sh
teamroom create
```

It names the room after the repo folder and you after your git `user.name` (override with `--room-name` and `--name`), sets up the repo like `init`, and prints an invite link. Anyone who has the link can join, so share it privately. Teammates run, inside their clone:

```sh
teamroom join 'https://teamroom.fly.dev/join/room_...#tri_...'
```

Membership is saved to `.git/teamroom.json` (mode `600`, never committed) and every worktree shares it. The invite code sits after the `#`, which browsers never send, so it stays out of server logs. Without a scheme, `--server` defaults to `https://` (and `http://` for localhost).

`teamroom leave` removes you from the room and returns the repo to local mode.

## A view link for people who do not code

Teammates who code run `teamroom ui` in their clone and see the whole room in their browser. For everyone else, such as a product manager, a designer or a lead, the owner makes a read-only link:

```sh
teamroom view-link                # owner only; prints https://teamroom.fly.dev/view#room=...&key=...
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
