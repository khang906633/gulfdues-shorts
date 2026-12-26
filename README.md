# GulfDues Shorts

This repo renders the short videos for the [GulfDues YouTube channel](https://www.youtube.com/channel/UCrjDQFqiMnqdoyaXuRjadCw) and uploads them.

GulfDues ([gulfdues.com](https://gulfdues.com)) is a free, independent website with calculators and guides on Gulf labour law: end-of-service gratuity, final settlement, leave and overtime. Every number in a Short comes from a page on the site, and every page is checked against the official law text.

- `gulf/videos/*.json`: one file per Short (scenes, voice lines, caption).
- `gulf/videos/TRACKER.csv`: the upload list, with the YouTube link once a Short is up.
- `gulf/tools/make_video.js`: renders a Short (headless Chromium, ffmpeg and a Kokoro voice).
- `gulf/tools/youtube.cjs`: uploads it with the YouTube Data API.
- `.github/workflows/shorts.yml`: runs it on a schedule.

GulfDues is not part of any government body. The videos are general information, not legal advice.
