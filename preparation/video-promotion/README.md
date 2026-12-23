# Gamay Sales & Services: video announcement candidate
Prepared 2026-12-23, Philippine time. **Not a live update. Do not merge or execute the SQL until approved and pilot-tested.**
This directory is inert: production index.html and service-worker.js at the repository root are unmodified.
Base blobs: index.html 171d0147066e0b48f5c75afd6abb269201c051d2; service-worker.js 9bc3650c09f1c984becf98286c5f9d688fd821e8.
Before testing, apply the patch to a separate isolated checkout at the matching base:
```sh
git apply --check preparation/video-promotion/video-promotion.patch
git apply preparation/video-promotion/video-promotion.patch
node preparation/video-promotion/test-video-promotion.js index.html
```
The proposed SQL was prepared against read-only production schema metadata; it was **not executed**. It creates a dedicated private storage bucket, adds a video reference to the existing announcement settings row, and grants column-level admin-only update via existing RLS. Storage writes are shop-admin only; anonymous readers may sign only the currently active clip within its Philippine-time schedule. Signed links last 10 minutes; previously issued links can remain usable until expiry. No schema, records, payment receipts or other businesses are changed.

Existing image support and 300 KB image limit are unchanged. Admin selects an MP4, previews it and saves a draft or publishes. Client validates 5–15 seconds, MP4 type/signature and 5 MB maximum. Storage enforces MIME/size, but no server-side transcoding or duration analysis is included; recommend H.264/AAC MP4, 480p, fast-start, ideally well under 5 MB. Public playback is muted on-screen; uses native playback/sound controls, stops when off-screen and skips autoplay for data saver/reduced-motion preferences. A poster stays available when the video cannot load. No auto-repeat. Video URL sign/read only when required; service worker bypasses video URLs and retains prior public app shell behavior. Replaced/de-selected clips are cleaned up after successful save, but failures can leave unused objects requiring admin cleanup through the Storage API.

## Verified
- Main/index and SW base hashes match the downloaded files.
- Candidate JavaScript and service worker syntax checks passed.
- Ten isolated Node mock tests passed: poster-only; file type/size/container/duration; draft; on-screen muted playback and off-screen pause; hide; remove + cleanup; expiry; data-saver and retry; old-schema fallback; unauthorized admin client rejection.
- No live SQL writes or live-site publication. Mock tests do not prove real browser media support or backend permission behavior. Browser binary could not launch in the test environment.

## Before any public release
1. Ensure GitHub main has not changed; rebase or reapply patch carefully, update version cache name if needed.
2. Confirm storage/egress quotas and an isolated pilot environment. No new paid resources without owner's approval.
3. Apply SQL only to the pilot with a copy of relevant schema, not customer records; verify RLS for anonymous/non-admin/admin, active/date-expired/scheduled draft, size/MIME rejection, cleanup protects current video, signed URL playback/range requests and advisory checks.
4. Use Android and desktop/second phone to test actual MP4 upload (5-15 sec), sound toggle, page speed on mobile data, image-only/draft/hide/expiry, and existing search, rotating banner, categories and inventory. Test old installed PWA cache update.
5. Obtain owner's approval for live deployment. Backup current source and announcement settings, apply reviewed additive SQL, then publish frontend together with the updated SW. Verify, with a rollback to old frontend available. Do not execute the SQL supplied here as-is on production without approval and pilot verification.
