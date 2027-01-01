# FieldVoice — MVP v0.1
A small, local-first daily site report tool for commercial cleaning supervisors. No server, login, billing, CRM, analytics, or automatic sending. Uses real TinyASR v10 English recognition in a dedicated browser worker; not browser/cloud speech recognition. A model may mishear tense, names, numbers, or negation, so all transcriptions are editable and PDF export requires explicit review. Raw audio is used in memory only, never persisted or uploaded.

## Hosted version
https://raychowdhury.github.io/fieldvoice/ is published from `main` by `.github/workflows/pages.yml`. Reports stay in the browser that created them; nothing is uploaded.

## Run locally
- Node.js 22.12+ (tested Node 24), npm.
- `npm ci`
- `npm run build`
- `npm run preview -- --host 127.0.0.1` then open the printed local URL.
- Vite dev mode works for editing UI but does **not** install the offline service worker. Use the built preview for offline tests. Microphone recording and Cache Storage need HTTPS or localhost.
- Open Settings, or the Job notes step of a report, and select **Set up voice**; about 35 MiB of pinned model assets are downloaded, verified and cached. Typed reports work without it. After reopening, a downloaded pack loads by itself when you open a report. If browser permissions or storage are unavailable, use typing and backup.
- Use sample job data, not real customer data, until testing and privacy review are complete. On iPhone, initialize the voice pack and test offline after adding to the Home Screen (browser and installed contexts can have separate storage).

## What is built
Visit site/supervisor/date; four field-directed voice or typing sections; post-recording recognition, audio file import, local report history and search, repeat-site blank report, automatic local draft saves, one-tab-at-a-time editing per report, up to 12 resized photos with captions, required-field validation, review confirmation, locally generated PDF (download/share), JSON backup and non-overwriting restore. Recordings limited to 90 seconds. Reports/photos live in IndexedDB; caches hold app and model assets. Clearing site data/OS browser eviction can remove them; export backups. Browser text capture is not live streaming.

## Testing
GitHub Actions (`.github/workflows/ci.yml`) runs the build, unit tests and browser tests on every push to `main` and every pull request.

`npm test` runs unit tests.
Build and start the production preview on loopback, then `npm run test:e2e` with `FIELDVOICE_URL` and optionally `CHROMIUM_PATH` pointing to installed Chromium (default: Playwright's own, from `npx playwright install chromium`). Browser tests use a synthetic audio report fixture, a synthetic photo, local draft reload, actual TinyASR inference, simulated offline reload and inference, reviewed PDF download (requires pdftotext), local backup and duplicate-restore check. No production data, no external network requests expected. On-device microphone testing on real iPhone/Android is still required; test noisy speech, accents, critical-field correction and cold offline relaunch. This is **not** a production release or validated pilot.

## Minimal architecture
- React/TypeScript + Vite, Reports list, three-step report editor, Settings screen, review modal.
- `src/report.ts`: model, validation, safe append, backup schema.
- `src/storage.ts`: IndexedDB and image re-encoding.
- `src/audio.ts` and `src/asr.worker.ts`: capture normalization (16 kHz mono) and TinyASR WASM.
- `src/pdf.ts`: local jsPDF generation (embedded DejaVu fonts).
- `scripts/service-worker.mjs`: generates hashed app-shell cache; explicit checksum-verified voice assets in a separate cache.
- No multi-tenant or integration infrastructure. The next work is actual device testing and prospect interviews, not additional features.

## Third-party attribution
TinyASR source/WASM: https://github.com/dkaraush/tinyasr/tree/82df8aaa266baacd80f54f80459028dd24e55b31 (Apache-2.0). Engine version 10 verified from the WASM export. Compatible model files: https://huggingface.co/TelegramMessenger/TinyASR/tree/688bb321efd4609a4ff1378647faba0a6ce4e48e (Apache-2.0). English pack also includes Russian and Ukrainian but only English is exposed. `public/asr/english-part-0.bin` and `english-part-1.bin` reconstruct original gzipped English model (SHA256 5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53). Parts and VAD are pinned and verified before decompression. Splitting and using binary suffixes avoids large single-asset limits and auto-decompression by static web servers. Included license texts in public/asr and public/licenses; source and model are not modified. Silero voice activity detection is MIT-licensed; DejaVu font license included. React, Vite, jsPDF and Playwright dependencies are recorded in package-lock.json.
