# Gamay Admin – Secure Owner Quick Login pilot (v1.2.13)
**Status:** candidate only, disabled by default. No production configuration, auth records, or transactions changed. Source baseline: production v1.2.12.

## Behavior
- Owner entry (`?admin=1`) retains the existing email/password form. A passkey button is available only on a secure, WebAuthn-capable browser and when the **separate** pilot project URL is configured.
- The official Supabase SDK performs the real WebAuthn registration and verification. Android may prompt for fingerprint, screen PIN or another supported authenticator. The app does not receive fingerprint data, save passwords, or introduce persistent SDK auth storage.
- Every new session must pass the original server-backed `mas_admins` owner-role check; password fallback and session/log-out behavior remain unchanged.
- Enrollment from the interface requires an authorized owner and a password sign-in within five minutes, plus enough session lifetime for the ceremony. This is a **client-side enrollment UX guard**, not a new enforcement rule on Supabase's Auth API. The server itself must validate registration/session and retain owner-only access policies.
- The public shop, compact catalog gradient, inventory data, payment services, and database schema are untouched. The app cache label is changed only in this candidate.

## Setup for a real isolated pilot (not yet performed)
1. Obtain a separate development Supabase backend with **test data only**, after any resource cost approval. Configure a confirmed test identity with the minimal owner membership/RLS necessary for test sign-in; do not reuse production credentials or data.
2. Enable Auth → Passkeys on the isolated project. Configure a dedicated HTTPS test origin and matching bare relying-party domain. Do **not** change the production SATCO/shared backend passkey settings or create passkeys there.
3. Replace the copied shop's SB_URL and public client key with test project values, then set OWNER_PASSKEY_PILOT_PROJECT_URL to that exact test URL. The empty default cannot activate the feature. Serve the candidate at the registered secure test origin (never the public shop's live service-worker scope).
4. On Allan's OPPO phone: open the separate admin pilot in Chrome, log in as the test owner with the test email/password, choose SET UP FINGERPRINT / PASSKEY and approve the OS prompt. Sign out. Open again and select SIGN IN WITH FINGERPRINT / PASSKEY. Test password sign-in separately, cancellation, no registered passkey, revoked credential, non-owner denial, session expiry/logout, Android installation and reopening. Verify no actual shop data is visible or writable.
5. Confirm that a lost-device credential can be revoked from the isolated backend and password fallback works. Passkeys can be synced by the operating system credential provider; they are not guaranteed to be phone-bound, and fingerprint is not the only possible OS verification method.
6. Before production publication, review the experimental Supabase feature, project-wide shared backend implications (SATCO), exact RP/origin configuration, authorization/RLS protections, recovery and revocation, and obtain approval. Roll back by keeping the production branch/configuration unchanged; never remove password access.

## Automated verification
Run from the repository root:
```bash
npm ci --ignore-scripts
node owner-admin-access.test.mjs
node owner-admin-install.test.mjs
node owner-passkey-pilot.test.mjs
```
The tests use simulated authentication, authorization and passkey responses; they do not perform a real biometric enrollment. They test original password access, PWA manifest identities, disabled/insecure/public entry, SDK integrity, passkey denial/cancel, verified owner access, non-owner and mismatched identity denial, fresh password enrollment, duplicated clicks, late result rejection, per-tab session, and sign-out.

The old PWA installation test expected a fixed admin-install cache suffix, which had become outdated before this pilot (latest production suffix was catalog-gradient). It now checks the versioned cache identifier and retains existing manifest/cache safeguards.

The pinned official SDK bundle is copied from `node_modules/@supabase/supabase-js/dist/umd/supabase.js`, and loaded only on an explicit owner passkey action. Its SHA-384 SRI is checked in the test. Use the included package lock and vendor license notices. Update the integrity value and test expectations only when deliberately upgrading/rebuilding the bundle.

Official docs: https://supabase.com/docs/guides/auth/passkeys (experimental); https://supabase.com/changelog/46458-passkeys-for-supabase-auth-beta.
