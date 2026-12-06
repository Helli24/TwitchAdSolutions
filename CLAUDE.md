# TwitchAdSolutions

Fork of pixeltris/TwitchAdSolutions (archived). Script code imported from ryanbr/TwitchAdSolutions at v68.5.7 (history preserved). Remote `origin` = Helli24/TwitchAdSolutions; ryanbr is an optional upstream for cherry-picking later fixes (`git remote add ryanbr https://github.com/ryanbr/TwitchAdSolutions.git`).

All userscript `@namespace` / `@updateURL` / `@downloadURL` headers, README links and the release workflow's permalink rewrite must point to `Helli24/TwitchAdSolutions`. When pulling changes from ryanbr, keep these headers on Helli24.

## Worker Blob Serialization (CRITICAL)

Functions serialized via `.toString()` into the Web Worker blob CANNOT reference outer-scope variables. This includes: `processM3U8`, `stripAdSegments`, `hookWorkerFetch`, `getAccessToken`, `gqlRequest`, `hasAdTags`, `getMatchedAdSignifiers`, `notifyAdComplete`, `getStreamUrlForResolution`, `parseAttributes`, `getServerTimeFromM3u8`, `replaceServerTimeInM3u8`, `pruneStreamInfos`, `createStreamInfo`, `getWasmWorkerJs`, `videoCodecFamily`, `getBackupSequenceOffset`, `shiftMediaSequence`, `describeRequestUrl`, `noteUntrackedPlaylist`, `planUntrackedAdReload`, `warmBackupSession`, `parseBackupCandidate`, `shouldKeepAdLadenSession`.

- Declare variables in `declareOptions()` (also serialized) or in the inline blob template literal
- To pass window-scope values to the worker, inject after `declareOptions(self)`: e.g. `ReloadPlayerAfterAd = ${ReloadPlayerAfterAd};`
- Regex hoisting or referencing outer-scope variables from these functions causes `ReferenceError`

## Files

Synced pairs (same logic, different format):
- `vaft/vaft.user.js` + `vaft/vaft-ublock-origin.js`
- `vaft/twitch-brave-fix.user.js` + `vaft/twitch-brave-fix-ublock-origin.js` (Brave companion; the uBlock variant cannot retry via GM_xmlHttpRequest)

`video-swap-new` and `strip` were removed in Dec 2026 (unmaintained here, a few downloads); they remain available from ryanbr.

uBlock files have `twitch-videoad.js text/javascript` as line 1 (not valid JS — uBlock resource header).

## Versions

Bump `@version` (userscript header), `ourTwitchAdSolutionsVersion` and `vaft/version.json` together for functional changes (a test checks they match). Current: vaft 68.18.0/121, twitch-brave-fix 1.3.1/5.

## localStorage Config

All read at init, injected into worker blob:
- `twitchAdSolutions_reloadPlayerAfterAd` — `true`/`false`, default `true`
- `twitchAdSolutions_playerType` — string, default `popout`
- `twitchAdSolutions_pinBackupPlayerType` — `true`/`false`, default `false` (vaft default `true`)
- `twitchAdSolutions_hideAdOverlay` — `true` to hide the internal `.tas-adblock-overlay` banner (SDA wrapper hide always runs), default not set
- `twitchAdSolutions_reloadCooldownSeconds` — number, default `30` (0 to disable)
- `twitchAdSolutions_disableReloadCap` — `true` to revert to unlimited reloads
- `twitchAdSolutions_driftCorrectionRate` — number, default `1.1` (0 to disable)
- `twitchAdSolutions_earlyReloadPollThreshold` — number, default `3` (0 to disable; thin cache overrides to 1)
- `twitchAdSolutions_preferLowQualityBackup` — hybrid mode (sticky escape hatch + autoplay last-resort backup), default `true`; set to `false` to disable (vaft only)
- `twitchAdSolutions_backupSwapFirst` — on ad detect, immediately swap to backup player-type m3u8 (TTV-AB-style) instead of sticky CSAI strip. Default `true` as of v63.0.0; set to `false` for legacy strip-first path (vaft only)
- `twitchAdSolutions_lowQualityFirst` — fork default `true`. Moves `autoplay` (360p) to position 0 of `playerTypesToTry` on every break (after pin and fast-autoplay reorders, before the contamination reorder) and starts the post-reload minimal-requests window at 0. Set to `'false'` to probe Source types first (vaft only)
- `twitchAdSolutions_alignBackupSequence` — fork default `true`. At each backup switch, `processM3U8` stores `getBackupSequenceOffset(native, backup).offset` = (native last seq − backup last seq) − floor(PDT difference of the newest segments / segment duration) in `streamInfo.BackupSequenceOffset` and applies `shiftMediaSequence` (MEDIA-SEQUENCE + TWITCH-LIVE-SEQUENCE) to every backup poll; reset at end of break. Sequence numbers never go below 0: at a preroll (native `0..2`, backup 14 segments) the oldest backup segments that would land below 0 are dropped instead. Set to `'false'` to disable (vaft only)
- `twitchAdSolutions_untrackedReload` — fork default `true`. When a live playlist that is not in `StreamInfosByUrl` carries ad markers, `planUntrackedAdReload()` makes `processM3U8` post `ReloadPlayer` with kind `untracked-ads` (max one per 30s, two per 10 minutes, then one `giving up` log). Set to `'false'` to disable (vaft only)
- `twitchAdSolutions_pictureByPictureBackup` — fork default `true`. `'picture-by-picture'` (Twitch's mini player, 360p) is appended after `autoplay` in `playerTypesToTry` (only with PreferLowQualityBackup or LowQualityFirst), so it is requested only when every other type is ad-laden. Never pinned, does not touch the fast-autoplay state, and never the last-resort commit (`lastResortPlayerType` = the last other ad-laden type, committed after the loop). Set to `'false'` to disable (vaft only)
- `twitchAdSolutions_keepBackupSessions` — fork default `true`. An ad-laden backup session (cached encodings = access token) is kept instead of being refetched on every poll (a new session starts with its own preroll); replaced only after it has carried ads for `BackupSessionMaxAdAgeMs` (60s, `BackupSessionAdSince[type]`; `BackupSessionStartedAt[type]` = token time, for logs). Diagnostic logs (68.15.2): `Backup session (type) replaced after …`, `New backup session (type) after the replacement: …` (`BackupSessionReplacedAt[type]`, cleared by the new session's first playlist and at break end) and `Backup session (type) became clean after …`. Set to `'false'` to disable (vaft only)
- `twitchAdSolutions_staggeredBackupSessions` — fork default `true` (68.16.0). `shouldKeepAdLadenSession(streamInfo, type, now)` (worker-serialized) decides the KeepBackupSessions keep: under `BackupSessionMaxAdAgeMs` always; beyond it only on a midroll outside `ColdStartWindowMs`, for `WholeBreakSessionTypes` (`autoplay`, `picture-by-picture`) whose ads started in this break (`BackupSessionAdSince >= AdBreakStartedAt`). Field log #36: replacing all six every 60s only produced new sessions with their own ad. Logged once per break (`LoggedWholeBreakKeepThisBreak`). 68.18.0: past 60s of ads only one session per `FreshProbeIntervalMs` (15s, `LastFreshProbeAt`, set by every replacement) gets a new token; a session whose ads started before the current break (`BackupSessionAdSince < AdBreakStartedAt`) is replaced at once, and break end drops every ad-laden session (cache + `BackupSessionAdSince`). Set to `'false'` to disable (vaft only; restores every session replaced after 60s)
- `twitchAdSolutions_warmBackup` — fork, opt-in test (default `false`). `warmBackupSession()` (worker-serialized, called un-awaited from clean native polls) keeps one autoplay session in `BackupEncodingsM3U8Cache['autoplay']`, polling its media playlist every `WarmBackupPollMs` (30s); a non-200 playlist drops it. The probe loop logs `Warm backup worked` / `Warm backup did not help (yet)` once per break. Set to `'true'` to enable (vaft only)
- `twitchAdSolutions_sitePs4Backup` — fork default `true` (ported from ryanbr v68.5.21-v68.5.23). On a preroll, or an ad within `ColdStartWindowMs` (90s) of `streamInfo.CreatedAt` (Twitch often labels the stream-start ad MIDROLL), `processM3U8` unshifts `'site-PS4'` to the front of `playerTypesToTry` (before the contamination reorder; not in the minimal-requests window). `parseBackupCandidate()` (worker-serialized) splits it into playerType `site` + platform `ps4` for `getAccessToken`, the usher URL gets `player_type=site`, and `getStreamUrlForResolution(…, sameCodecOnly=true)` skips other codec families and matches the `VIDEO` group. Never pinned, no fast-autoplay state change. Set to `'false'` to disable (vaft only)
- `twitchAdSolutions_androidBackups` — fork default `true`, test (68.17.0; idea and measurements: Purple AdBlock 2.8.1 F-35, credited in CHANGELOG and README). `processM3U8` inserts `'site-android'` right after autoplay (after picture-by-picture when the fast path moved it there) and appends `'picture-by-picture-android'` (with PictureByPictureBackup), only with PreferLowQualityBackup/LowQualityFirst and not in the minimal-requests window; logged once per break (`LoggedAndroidBackupsThisBreak`). Both go through `parseBackupCandidate()` (platform android, usher `player_type` = plain type, `sameCodecOnly`). Never pinned (pin skips every platform-suffixed type), `picture-by-picture-android` is never the last resort. Set to `'false'` to disable (vaft only)
- `twitchAdSolutions_errorRecovery` — fork default on. Set to `'false'` to disable the player reload when Twitch shows error #1000-#4000 after a vaft reload or during an ad break (read on the main thread only) (vaft only)
- `twitchAdSolutions_fastAutoplayFirstTry` — opt-out (default `true` as of v67.1.0). Prepend autoplay (360p) to position 0 of the iteration when the prior break committed autoplay via PreferLowQualityBackup escape hatch. Saves ~1.5-2s of probe-loop buffering. Auto-resets when a Source-tier type wins (channel recovered) so quality returns to full automatically. Set to `'false'` to force full Source-tier probe on every break (vaft only). Fork (68.16.2): the same flag gates the picture-by-picture fast path: when picture-by-picture was the clean commit of the last break (`LastBreakPictureByPictureWon`, set/cleared by every clean commit except site-PS4) it is moved right after autoplay, before site-PS4 is prepended
- `twitchAdSolutions_recoverFromSilentMute` — opt-out (default `true`). On hard reload, if the element is already muted but vaft has successfully unmuted at any point earlier this session, recover via the 5500ms backstop (Twitch's silent re-mute pattern — issue #200). Disable via `'false'` if you deliberately mute mid-session and want that preserved across reloads. Users muted from session start are always respected (vaftEverUnmuted=false short-circuits the recovery check). vaft only.
- `twitchAdSolutions_updateCheck` — fork default on (68.16.1, main thread only). `checkForUpdate()` (not awaited, errors ignored) fetches `vaft/version.json` from raw master at most once per 24h (`UpdateCheckCacheKey` cache, `credentials: 'omit'`) and logs `updateNoticeFor()` (`Update available: vaft vN …` + link to README#updating-the-ublock-origin-version) when `internal` is newer. Mainly for uBlock Origin users, whose resource is reloaded rarely. Set to `'false'` to disable
- `twitchAdSolutions_disableAdSpoofing` — opt-in via `'false'` (default `'true'` — spoofing is OFF). When enabled, on ad detect vaft fires the GQL ad-tracking beacons (`video_ad_impression`, `video_ad_quartile_complete` × 4, `video_ad_pod_complete`) that Twitch's player would have sent if the ad had played normally. Originally intended to mimic the ad-completion signal Twitch expects and may reduce detection escalation — but the always-100%-watched + audible + visible beacon pattern may itself fingerprint as anomalous (silently, without GQL rejection) and trigger detection escalation in the other direction (observed correlation with CSAI ads reaching committed backups + TTV-AB maintainer hypothesis). Default flipped from on→off after v68.2.0. Set to `'false'` to re-enable (for A/B testing whether spoofing affects ad break duration / CSAI escalation on your channels). Failures swallowed (never blocks ad-block flow). vaft only.
- `twitchAdSolutions_disablePostBreakWedge` — opt-out via `'true'` (default off = feature on). Disables the post-break video-wedge recovery (v667/v68.5.0, TTV-AB _checkPostBreakWedge mirror) for A/B isolation.

## CSAI vs SSAI

- **SSAI** (Server-Side Ad Insertion) — ads embedded in m3u8 segments. Blockable by stripping.
- **CSAI** (Client-Side Ad Insertion) — ads delivered via `edge.ads.twitch.tv`, outside m3u8. Not blockable at m3u8 level. Detected via fetch/XHR hooks for logging only.
- When `hadStrippedSegments === false` (CSAI-only), skip reload entirely to prevent cascade.

## Key Architecture (vaft)

- **Buffer monitor** (`monitorPlayerBuffering`) — polls player state every 0.6s (`PlayerBufferingDelay`), 1.8s in a hidden tab outside an ad break and PiP. Detects stalls, fires pause/play or reload. Scheduling only through `scheduleMonitorTick(delay)`, which replaces the single pending tick (never call `setTimeout(monitorPlayerBuffering, …)` or `monitorPlayerBuffering()` from elsewhere: upstream that started an extra chain on every tab return, ryanbr#267). Each tick schedules its successor first (survives exceptions) and replaces it with the visibility-aware delay at the end; `hookMonitorVisibility()` moves the pending tick to 100ms when the tab becomes visible.
- **Reload cooldown** — 30s default, auto-escalates to 90s if 3+ reloads in 5 minutes.
- **Reload cap** — buffer monitor reloads at most once per recovery window (`recoveryReloadUsed`).
- **Grace periods** — 15s after reload, 10s after backup switch. Buffer monitor skips fixes during these.
- **Drift correction** — `startDriftCorrection(videoElement)` shared function. 1.1× playback rate, 30s safety timeout. Restarts fresh on re-entry (clears stale timers). Used by post-reload drift and buffer gap seek.
- **Reload routing** — worker → main `ReloadPlayer` messages carry a `kind` field. `doTwitchPlayerTask(isPausePlay, isReload, reloadKind)` picks `setSrc` params: `kind === 'early'` → hard reload (`isNewMediaPlayerInstance: true, refreshAccessToken: true`, new session); otherwise soft reload. The two flags are **not** coupled: on Apple touch devices `iosSoftReload` downgrades `isNewMediaPlayerInstance` to false while `refreshAccessToken` stays true (v68.5.5 — not yet validated on a device). Early reload sites (both sticky + normal paths) send `kind: 'early'`; post-ad reload sites send `'post-ad'` when `SoftReloadNoStrip` is on and the break stripped nothing (v68.5.0), `'early'` otherwise. HEVC force reload stays soft (codec change, no strip involved). Hard reload flushes the MediaSource buffer — required after strip activity (BLANK_MP4 injection, recovery replay) to avoid audio/video desync from accumulated timestamp drift.
- **Early reload** — fires during prolonged all-stripped freeze. Threshold: 3 polls (~6s), or 1 poll when recovery cache <3 segments (thin-cache fast path). Budget: `max(1, PodLength)` or `max(2, PodLength)` when thin. `EarlyReloadTriggered` resets on "still ads" (both sticky + normal paths) to allow budget-based re-fire. Override via `twitchAdSolutions_earlyReloadPollThreshold`.
- **Sticky CSAI fast path** — once a break enters CSAI fast path (all segments live), stays on it for the whole break. Has its own early-reload trigger + `EarlyReloadAwaitingResult` check (normal-path check unreachable due to early return).
- **Latency-aware reload health check** — measures `seekable.end - currentTime` before skipping post-ad reload. If >7s behind live or seekable unavailable/garbage, proceeds with reload. Guards against 2^30 sentinel values via `Number.isFinite` + 3600s cap.
- **User pause intent** — tracks video pause/play events to distinguish user vs script pauses. `weJustPaused` only resets when player wasn't paused (guards against clearing intent during stall recovery).
- **Stream registration** — `processM3U8` only filters playlists whose URL is in `StreamInfosByUrl` (filled when the master playlist passes `hookWorkerFetch`); anything else is passed through unfiltered. `pruneStreamInfos()` (every 5 min) drops a stream not polled for 30 min only while another stream in the worker is being polled, because a paused player polls nothing but resumes with the same variant URLs. Unknown live playlists are logged by `noteUntrackedPlaylist()`; if they carry ad markers, `planUntrackedAdReload()` requests a player reload.
- **Recovery reload kinds** — `isRecoveryReloadKind()`: `'worker-recovery'`, `'untracked-ads'` and `'error-recovery'` skip the healthy-player check in `doTwitchPlayerTask` and are hard reloads with token refresh (the new media player instance constructs a new worker and requests the master playlist again). `'error-recovery'` is the only kind that also acts on a paused player; every other reload request for a paused player is dropped (logged as `Reload request (...) ignored`).
- **Player error recovery** — `checkPlayerErrorRecovery()` (buffer monitor) reads Twitch's error overlay text (`PlayerErrorPattern`, codes 1000-4000) from the player root. `planPlayerErrorRecovery()` asks for an `error-recovery` reload when the error has been up 2s and vaft reloaded within 60s or an ad break is active (15s between attempts, two per 10 minutes). Field case: the soft `codec-swap` reload on an HEVC stream failed with IVS `ErrorNotSupported - No playable format` → Error #4000. Opt-out `twitchAdSolutions_errorRecovery=false` (main thread only, not injected into the worker).
- **Codec swap** — when the current variant is HEVC/AV1 and `ModifiedM3U8` exists, `processM3U8` posts `ReloadPlayer` kind `codec-swap` at ad detect (soft reload, upstream behaviour) so the player re-requests the master and gets the AVC variant list.
- **Unhooked-worker recovery** — `checkUnhookedPlayerWorker()` (called from the buffer monitor) compares `player.core.worker` against the `hookedTwitchWorkers` WeakSet. A worker created before vaft loaded triggers `doTwitchPlayerTask(false, true, 'worker-recovery')` (hard reload, skips the healthy-player check), max 1 per page load; if the worker is still unhooked afterwards, `tryUnhookedPageReload()` reloads the page once per 10 min per tab (sessionStorage `twitchAdSolutions_unhookedPageReloadAt`; opt-out localStorage `twitchAdSolutions_unhookedPageReload=false`).
- **Ad watchdog (diagnostic)** — `checkAdWatchdog(player)` (called from the buffer monitor) looks for Twitch's visible ad UI with non-empty text (`AdWatchdogSelectors`, text fallback `AdWatchdogTextPattern` inside the player). Once per appearance (re-armed after 10s without it) it logs `Ad watchdog —` lines: vaft break state, element/text, worker hook state, `<video>`/`<iframe>` sources, main-thread requests of the last 30s (`PerformanceObserver` → `recentMainRequests`) and worker requests (`GetRecentRequests` sent to `player.core.worker` when hooked → `RecentWorkerRequests`, filled by `hookWorkerFetch`), both grouped by host via `summarizeRecentRequests()`. URLs pass through `describeRequestUrl()` (host + path, no query). Read-only.
- **User mute intent** — `trackUserMuteIntent()` (document capture listeners) sets `playerBufferState.userMuteIntent` when the player `<video>` is muted/unmuted within 1.5s of input aimed at the player (pointerdown/pointerup/drag/wheel inside `.video-player`, keydown outside text fields). Chat typing and vaft's own hard-reload pre-mute (`lastOwnMuteAt`) do not count. Silent re-mute recovery on hard reload (`shouldRecover`) is skipped while it is true.
- **All backups ad-laden** — when no probed type is clean, the post-loop last resort keeps the active backup type (`activeResortM3u8`) or takes the last other ad-laden type, never picture-by-picture; an ad-laden commit is never pinned and logs `Ad-laden backup committed`. `streamInfo.AllBackupsAdLaden` (cleared by a clean commit and at break end) skips the worker's early reload and, via `allBackupsAdLaden` on `UpdateAdBlockBanner` → `playerBufferState.allBackupsAdLaden`, the main thread's loading-circle reload; `adblockBannerText()` then shows `Twitch has ads on every stream right now` instead of the backup type. In the post-reload minimal-requests window an unchecked ad-laden playlist is only committed when no backup is active yet. A clean active backup (`ActiveBackupWasClean`) is moved to the front of `playerTypesToTry` (after all other reorders) so it is kept while clean.
- **Recovery segments** — `stripAdSegments` caches the last 6 live segments (`RecoverySegments`, `RecoveryStartSeq`, fill time `RecoverySegmentsAt`) and appends them when a poll is all-stripped. The cache is emptied at break end, and a cache older than `RecoverySegmentsMaxAgeMs` (30s) is dropped instead of replayed: field log v110 replayed segments from a break 4.7 h earlier → HTTP 403 → Error #2000. While `AllBackupsAdLaden` the cache is dropped instead of replayed (68.18.0: the same seconds looped with sound; logged once per break, `LoggedNoRecoveryReplayThisBreak`).
- **Quality across reloads** — `doTwitchPlayerTask` saves the playing rendition as `video-quality` before a reload only when `isFixedQualityPreference()` says the saved preference is a fixed quality (68.18.0, from ryanbr#342); under Auto it stays Auto.
- **Stale player ref** — `playerForMonitoringBuffering = null` on reload to force re-acquisition.
- **StreamInfo factory** — `createStreamInfo()` declares all fields up-front (66 fields). Serialized into worker blob.

## Debug Logging

All logs use `[AD DEBUG]` prefix. Logs in `.toString()` functions must use `console.log` directly. Some logs are deduped (once per ad break or once per page load) to prevent console spam.

## Releases

`.github/workflows/release.yml` runs on every push to master that touches `vaft/` (and manually). If vaft's `@version` has no tag yet it rewrites the README permalinks, commits `vX.Y.Z`, tags it (commit and tag in one atomic push) and publishes a GitHub release via the `gh` CLI with the scripts, a ZIP and `SHA256SUMS` as assets and only that version's CHANGELOG section as notes. Already tagged versions are skipped (a manual run re-attaches assets). So: bump `@version` and add a `## vX.Y.Z (date)` CHANGELOG section in the same PR. The README install link uses `releases/latest/download/vaft.user.js` (counted by the downloads badge); `@updateURL` stays on raw master.

## Issue logs

`.github/workflows/collapse-logs.yml` runs on new issues and new issue comments (not on edits, not on PRs, not for the repository owner or bots) that contain `[AD DEBUG]`. `.github/scripts/collapse-logs.js` (`collapseLogs()`, tested in `tests/test.js`) wraps every log of 30+ lines in `<details>` with the summary `[AD DEBUG] log, N lines (collapsed automatically by GitHub Actions)`; plain-text logs get a code fence, text around the log is unchanged, a body with that summary is never touched again. The body is only read via `gh api` into a file, never interpolated into the shell. The bug report form requires the console log field (`.github/ISSUE_TEMPLATE/config.yml` disables blank issues).

## Docs

- `README.md` — install, scripts, a thematic "What's different in this fork" list (no per-version rows: add or extend a bullet only for a new user-visible feature), troubleshooting. Version details belong in `CHANGELOG.md`.
- `CONFIGURATION.md` — every localStorage option users may set (common + advanced tables). A new or changed option gets its row there, not in the README.

## Validation

`npm ci` once, then:
- `npm test` — unit tests. `tests/scripts.js` parses `vaft/vaft.user.js` and `vaft/vaft-ublock-origin.js` with acorn, extracts declarations from the IIFE body by name and evaluates them in a `vm` context (worker functions after `declareOptions(globalThis)`, like the blob; main-thread functions with mocked globals). Every suite runs against both formats. Never copy script functions into tests; add the name to the `loadWorker`/`loadMain` call instead. New fork logic should live in a named function so it can be tested this way.
- `npm run syntax` — `tests/syntax.js` parses all four shipped scripts with acorn (uBlock files without their header line). Add new script files to its lists.
- `npm test` also compares the code tokens of `vaft.user.js` and `vaft-ublock-origin.js` (`findPairDifferences()` in `tests/scripts.js`): a change made to only one of the two fails. Known upstream differences (host check line, comments, two log strings) are listed there.

GitHub Actions (`validate.yml`) runs both on every push/PR touching `.js` or `package*.json`; the release workflow runs them before tagging.

## Backup Player Types

- `BackupPlayerTypes` (in this order): `site`, `popout`, `mobile_web`, `embed`. `processM3U8` appends `autoplay` (360p) and `picture-by-picture` (PreferLowQualityBackup / LowQualityFirst, see the localStorage options for the reorders) prepends `site-PS4` on prerolls and cold-start ads (SitePs4Backup), and inserts `site-android` after autoplay plus `picture-by-picture-android` at the end (AndroidBackups).

## Ad Overlay Hiding

`hideTwitchAdOverlays()` hides one overlay type during ad blocking:
- **Stream display ads (SDA)** — via exact `[data-test-selector="sda-wrapper"]` selector, no parent walking

Called on every buffer monitor tick. Guards via `dataset.tasHidden` to skip already-hidden elements.

**Previously removed:**
- Turbo promo / "allow ads" overlay hide (PR #143) — used `.player-overlay-background` which is Twitch's generic modal scrim (also used for content gates, error dialogs, subscription warnings). Too broad to use safely.
- Ad-break-card text match (PR #141) — scanned `span/p/h1/h2/h3` text for "taking an ad break" phrases then walked up via fuzzy `[class*="overlay"]` + `parentElement` fallback. Could hide player controls on false matches. TTV-AB doesn't attempt this either.

Only keep overlay hides that use exact attribute selectors with no parent walking.
