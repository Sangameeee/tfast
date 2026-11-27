# TOEFL Study Hub

A free, offline-friendly study site for the **updated TOEFL iBT (2026 format, 1–6 bands)**.
Plain HTML, CSS and JavaScript: no build step, no accounts, no tracking.

## What's inside

| Page | What you get |
|---|---|
| **Start** | The test in order, score bands, and study cards for every topic |
| **Reading / Listening / Writing / Speaking** | Steps, notes, common mistakes, examples and practice for every task |
| **Grammar** | The 8 error patterns that cost the most Writing points, plus a 2-minute check |
| **grammar.html** | Full grammar study page: 13 chapters, drills with answer checking, an error notebook |
| **★ Discussion / ★ Repeat / ★ Templates** | Extra practice for Academic Discussion, Listen & Repeat, and ready-made templates |
| **Mistakes / Cheat sheet / Test day** | Quick review before the exam (the cheat sheet prints on one page) |

Progress, checklists and the error notebook are saved in your own browser (`localStorage`) only.
The speaking recorder uses your microphone; recordings never leave your device.

## Use it online

Once GitHub Pages is on (see below), the site is at
`https://<your-username>.github.io/<repo-name>/`.

Tip: you can link straight to a tab, e.g. `index.html#reading/r-ctw` (Complete the Words)
or `index.html#grammar/g-check`.

## Run it on your computer

```bash
python3 -m http.server 8000
```

Run it from this folder.

Then open <http://localhost:8000>. On a Mac you can also double-click `Start TOEFL Site.command`.

## Publish with GitHub Pages

1. Push this repository to GitHub (branch `main`).
2. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, then pick **main** and **/ (root)**.
3. After a minute the site is live. Every push updates it.

## Sources

Built from personal study notes, Magoosh lessons, and the ETS descriptions of the updated test.
TOEFL and TOEFL iBT are registered trademarks of ETS. This project is not affiliated with or endorsed by ETS.
