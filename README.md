# Folio

Folio runs a private, single-user learning workspace on your computer. There are no billing integrations, ads, course quotas, or paid AI endpoints. The app uses Flask and Waitress, SQLite, a serial Python generation worker, and a TypeScript client with locally served DM Sans and Lucide icons.

## Start on this Mac

```sh
cd "/Users/neerajsharma/Downloads/Course Project"
./start
```

Open [Folio](http://127.0.0.1:8787). Keep the terminal open. Stop the app with Control-C. If the server is already running, just use the link. The launcher starts the bundled local Ollama executable when available and the Ollama port is free. A separately started Ollama service remains independent.

This installation has Qwen 2.5 0.5B selected, the Faster-Whisper base weights cached, and an empty course library. **Set a local password in Settings** before adding sensitive content. Until then, anyone on this computer with access to the port can use the workspace. The password is hashed with Werkzeug scrypt. Sessions expire on server restart. Anyone with filesystem access to the database can still read it. Use disk encryption and keep backups private.

## First course

1. Select New course, give it a name, and enter one URL per line. Use a dedicated YouTube playlist URL for a full list. Watch URLs containing a video ID select that video. Only process authorized materials.
2. Alternatively paste text or attach TXT, Markdown, VTT, SRT, MP3, WAV, MP4, WebM, M4A, MOV or OGG. A pasted transcript takes precedence and attaches to the first source. Use time codes such as `[01:23] Topic` for replay. Untimed text has no replay position. Upload requests must fit within 2 GiB. Browser playback depends on the codec.
3. Watch the status in My courses. Public metadata and captions are best effort. No YouTube video or audio is downloaded. If captions fail, use Resume to attach an authorized transcript for that source. Earlier completed lessons stay saved. A restarted server retries unfinished jobs.
4. Open a course, optionally take Placement test, then start the next lesson. Known lessons remain available manually. The diagnostic samples up to two questions per lesson. Choose Video for the official player or uploaded media. Notes capture the current playback position when available.
5. Use Study assistant to ask a question or generate review resources. Check generated answers against Transcript. Edit quiz lets you fix ambiguity and incorrect options. New questions replaces the current set and retains attempt history. Regenerate replaces both lesson and questions.
6. Set daily minutes in Study planner. Use the calendar icon to move a lesson and the check icon to record a session. The plan is recalculated from remaining work, dates, quiz accuracy and completed sessions. The estimates include five minutes each for quiz and review. Study time counts visible lesson pages in 15-second increments, including idle time.
7. Use Notes to search by tag, course, lesson or text. PDF opens the browser print dialog. Choose Save as PDF. Private roadmap links expose a read-only outline to anyone with the link on this computer until revoked.

## New installation and local models

Use Python 3.13, a POSIX shell and curl. Run `./start` to prepare the virtual environment and install requirements. The compiled client is included. Install [Ollama](https://ollama.com/download) if the project-local runtime is absent. In separate terminals run the following, replacing ollama with .runtime/ollama when using this Mac's bundled runtime.

```sh
OLLAMA_NO_CLOUD=1 ollama serve
ollama pull qwen2.5:0.5b
```

Choose an installed local model in Settings. The small model is fast but can produce shallow, repetitive or incorrect content. Try `ollama pull qwen2.5:3b` or a larger instruction model if memory permits. Never configure an externally relayed model. Inference requests go to the loopback Ollama endpoint on port 11434. A blank model selects extractive source summaries, term-based recall questions and exact matching. Generative assistant features require a model. If the model is missing, change Settings and resume the failed job.

A clean installation needs network access for dependencies, model downloads and the first Whisper base download. Whisper processes speech locally. YouTube URLs, thumbnail requests, video playback and caption lookup contact YouTube. Block network sources in Settings before using an offline library. This setting controls YouTube access, not package or model installation. Notes are never sent to the AI provider. Whole-course answers use local text retrieval or condensed lesson summaries. Additional knowledge labels and citations depend on model accuracy.

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| PORT | 8787 | HTTP port on 127.0.0.1 |
| FOLIO_DATA | data | SQLite and upload directory, relative to the project or absolute |
| OLLAMA_NO_CLOUD | 1 for the bundled launcher | Disable cloud features on the local Ollama service |

## Backup and recovery

Use Settings → Backup with uploaded files. Restore a **trusted** Folio ZIP in Settings to replace learning records and preferences. Existing login credentials stay in place and sharing tokens are cleared. Stop background work before backing up. After restoring an archive with queued jobs, restart the app. Individual course JSON includes lessons, transcripts and quiz banks, excluding uploaded binaries. Export personal data includes records and settings. The SQLite snapshot includes password hashes but no uploaded files. For manual recovery stop the server, preserve the original data directory, then put the snapshot at data/folio.db alongside matching uploads. Use Clean unused uploads to remove unreferenced files after deletion. Backups and exports are unencrypted.

## Implementation and verification

| Milestones | Main files and behavior |
| --- | --- |
| 1 | static/index.html, static/style.css, static/hills.svg, app.ts and app.py provide dashboard, search, theme, profile, course management and activity |
| 2–3 | engine.py and worker.py validate URLs, process transcripts, checkpoint jobs, generate articles and retain segment times |
| 4–5 | app.ts and app.py handle quizzes, free-response grading, answer history, review, placement and mastery |
| 6–9 | app.ts handles scheduling, timestamp notes, private roadmap stages, library filtering and JSON transfers with persistent backend records |
| 10–12 | engine.py and app.py provide local model prompts, evidence, interactive flashcards and assistant history. app.ts renders analytics |
| 13–15 | app.py, 001.sql, 002.sql, start and requirements.txt implement settings, storage, relational tables, JSON projections, migrations, auth, backups and local serving |
| 16 | test_core.py, check_browser.py, check_embed.py and check_inference.py exercise key workflows in temporary databases |

Rebuild the UI after editing TypeScript with Node and npm. The generated file is static/app.js.

```sh
npm ci
./build
.venv/bin/python test_core.py
.venv/bin/python -m pip install playwright
.venv/bin/python -m playwright install chromium --only-shell
.venv/bin/python check_browser.py
.venv/bin/python check_embed.py
.venv/bin/python check_inference.py
```

The embed check needs internet access and uses the YouTube developer player demo with a local timestamp fixture. The inference check requires qwen2.5:0.5b running through Ollama. The playlist recovery test simulates metadata and caption services. It verifies resume behavior independently of upstream access. Live caption availability, 30-hour throughput, exhaustive device coverage and a production security review remain unverified. The app reads the library into browser memory. Very large libraries can slow loading. Keep it loopback-only...
