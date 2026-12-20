# Productivity Dashboard

A personal dashboard with no build step and no dependencies: just `index.html`, `styles.css`, `app.js` and `data.js`.

## What's on it
- **Now**: what the weekly template says you should be doing right now, how much time is left, and what's next.
- **Countdowns**: days until the next deadlines and competitions.
- **Today**: today's timeline, with the current block highlighted.
- **Todos**: add, check off and delete. Double-click a todo to edit it. Each todo can have a priority, a due date and a `#tag` (click a tag to filter). Press **N** to jump to the input.
- **Up next**: everything coming up in the next 21 days: events, study start and end dates, and todo due dates.
- **Notes**: a scratchpad that autosaves.
- **Things to prepare**: checklists for each event, with progress bars.
- **Self-study tracks**: the XMind tracks plus the AI Engineering plan as a Gantt chart (sub-courses, course links, TBD start dates), with a "today" line. Tick a track when you finish it.
- **Calendar**: a month view. Click a day to see its details or add your own events. Press **T** to jump back to today.
- **Weekly template**: one tab per day, with hours per category.

## How data works
- `data.js` is the base data: events, study tracks, the weekly schedule, starter todos and checklists, and rules. Edit it to change the plan.
- Anything you do in the UI (checks, new todos, notes, events) is saved in your browser's **localStorage**. It does **not** sync between devices.
- Use **Export** to download a JSON backup and **Import** to restore it, for example to move your data to your phone.
- If you add a new todo or checklist (with a new `id`) to `data.js`, it gets merged in automatically, and nothing you've already done is wiped.
- To preview another date, add `?now=2027-02-25T09:15` to the URL.

## Run locally
```bash
python3 -m http.server 8787
```
Then open http://localhost:8787. On localhost the plain `data.js` is used, so there's no sign-in. Add `?lock` to the URL to test the sign-in screen.

## Password and encryption
`data.js` is **not** committed (it's in `.gitignore`). What gets published is `data.enc.json`: `data.js` encrypted with your password (PBKDF2-SHA256, 600k iterations → AES-256-CBC + HMAC-SHA256). The site shows a **Sign in** screen and decrypts the plan in your browser. Without the password, the published files reveal only the app code, not your plan.

After every change to `data.js`:
```bash
python3 tools/encrypt.py
```
Then commit and push `data.enc.json`.

- **Remember on this device** stores the derived key (not the password) in localStorage. **Lock** in the header signs that device out.
- Re-encrypting with the same password keeps remembered devices signed in. A new password signs every device out.
- Keep a copy of `data.js` somewhere safe: it isn't in the repo.
- Your todos, notes and checks still live only in each browser's localStorage, unencrypted on that device.

## Deploy: GitHub Pages
1. Push this folder to a GitHub repo (branch `main`).
2. In the repo, go to **Settings → Pages**, set **Source** to *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. The site goes live at `https://<you>.github.io/<repo>/`. Every push redeploys it within a minute or two.
