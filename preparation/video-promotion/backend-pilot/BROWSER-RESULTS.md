# Browser pilot results — 23 December 2026
Prepared candidate: actual announcement module and announcement/admin markup, extracted without rewriting the production functions. Browser: Chrome, isolated local preview. Existing live shop and Supabase database were not modified. No new hosted resources.

**11 browser checks passed; 0 failed.** Actual browser MP4 decoding/playback; storage/REST responses were simulated using a test-only adapter (not a real Supabase service).
1. Existing poster displayed.
2. Unsupported type and file over 5 MB rejected.
3. Actual 2-second MP4 rejected from decoded metadata.
4. Actual 6-second H.264/AAC MP4 accepted, preview decoded and played.
5. Draft transmitted exact original MP4 bytes to the mock service; draft hidden.
6. Actual customer video autoplay played muted and replaced poster.
7. Off-screen pause and on-screen resume succeeded.
8. Hide retained the saved clip but cleared customer media source.
9. Expired announcement stayed hidden.
10. Simulated signing failure showed poster; removal preserved poster.
11. Existing image-only schema continued working without video column.

Backend test still required on real, isolated Supabase API (not production). Mobile two-phone acceptance and complete shop regression test remain necessary before release.
