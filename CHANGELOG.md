## v68.24.2 (2026-12-23)

Only the optional live recording (`liveRecordingBackup`, off by default) changes.

### Fixed
- **The live recording is found when vaft uses signed-in backups.** vaft asked Twitch for the recording with the same kind of token as the backups. In a field log (v140) every signed-out request found it (2 of 2), and none of the five signed-in ones did: the log said "the channel does not record this stream" although the recording was there. In the one break without a clean backup it was therefore found only a minute later, and the picture stood for at least 50 s. vaft now always asks signed out, as TTV-AB does (GosuDRM/TTV-AB). The backups keep their own kind of token.

### Changed
- `Live recording not available — …` now says whether Twitch refused the lookup (with its message), lists no running stream, or the channel does not record.

### Tests
- 2317 checks: the lookup with signed-in backups, with the signed-in fallback and with signed-out backups switched off, and the logged reasons. Each change was checked by reverting it (8 reverts, each fails a test).

## v68.24.1 (2026-12-23)

Only the optional live recording (`liveRecordingBackup`, off by default) changes. Without the option every ad break is handled as before.

### Changed
- **The live recording starts sooner.** The first field log with the option on (v140, a mid-stream ad of about 200 s) shows that the recording was found after 0.7 s but only played after 20 s: the 360p backup was ad-free for about 6 s, then vaft probed every player type with both kinds of token for 13 s, all with ads, and the picture stood for about 10 s. When the recording is ready, a mid-stream search now stops as soon as the likely types (360p, `site-android`, the mini player, and `site-PS4` right after opening a channel) carry ads both signed out and signed in. In that log this would have been about 7 s sooner. The price: an ad-free `site`, `popout`, `mobile_web`, `embed` or `picture-by-picture-android` would be missed. In the field log behind v68.23.4 (19 mid-stream ads) none of the four web types was ad-free in any search. Without a usable recording every type is probed as before.
- **Back to live sooner.** vaft waits for three ad-free playlists before it ends a break. The recording has 10 s segments, and the player seems to ask for it only about every 10 s, so that took about 20 s longer than needed. On the recording, one playlist is now enough when Twitch marks the stream live after the last ad with at least 8 s of live video behind it, otherwise two at least 4 s apart.

### Fixed
- A player that was already paused because its buffer had run empty could miss the switch to the recording, without any log line. It is now started. A player that you paused stays paused.

### Added
- Log lines for the option: `Backup search stopped after … — the likely types carry ads and the live recording is ready`, `Live recording: …` (what happened to the player at the switch), a playback diagnostic for the first 20 s of the recording, and the number of playlist polls at the end.

### Tests
- 2253 checks: which types are probed with and without a recording, one kind of token only, a clean signed-in type, an unreadable recording, prerolls, the end of the break (polls 10 s apart, returning ads, the live marker) and the restart of a running, stuck, paused or hidden player. Each change was checked by reverting it (35 reverts, each fails a test).

## v68.24.0 (2026-12-21)

The second part of the review described under v68.23.4.

### Added
- **Optional: play the stream's own recording when every backup has ads** (`liveRecordingBackup`, **off by default**). Many channels save their broadcasts, and Twitch writes that recording while the channel is live, without the stitched ads. With the option on, vaft plays it when an ad break has no ad-free backup, instead of holding the picture (field log v133: 57-69 s in three breaks). When the ad is over, the player is reloaded at live.
  - Switch it on in the browser console on twitch.tv and reload the page: `localStorage.setItem('twitchAdSolutions_liveRecordingBackup', 'true')`. `localStorage.removeItem('twitchAdSolutions_liveRecordingBackup')` switches it off.
  - Limits: the channel must save its broadcasts publicly (Purple AdBlock could open the recording of 123 of 217 large channels). A recording for subscribers only is not used when Twitch refuses it. It is delayed (Purple AdBlock: about 25 s behind live), so a few seconds may repeat at the start, and at the end the picture jumps to live.
  - Not used when the recording lists ads, has another video format than the stream, is more than 60 s behind or stops growing; vaft then goes on as without the option.
  - Without the option nothing changes: no extra request, and the same handling of every ad break.
  - Log lines: `Live recording found` / `Live recording not available — …`, `Playing the live recording — …`, `Ad break over after …s on the live recording`.
  - Idea and measurements: [Purple AdBlock](https://github.com/arthurbolsoni/Purple-adblock/blob/94d1518/docs/findings/2026-12-10-archive-fallback.md) 2.10.0 (arthurbolsoni/Purple-adblock@94d1518). TTV-AB 42.0.0 (GosuDRM/TTV-AB) does the same; the lookup of the recording follows it. The code is our own.

  Not tested on twitch.tv yet, which is why it has to be switched on.

### Tests
- 2125 checks: the option off (no request, no change), a whole break on the recording (start, numbering, new segments, reload in the break, end), a clean backup (recording not used), 13 reasons not to use a recording, one that stops growing or disappears in the break, slow answers, HEVC streams and the banner. Each change was checked by reverting it (48 reverts, each fails a test).

## v68.23.4 (2026-12-21)

This version and the next one come from a second look at the project's open points and older field logs with a newer AI model (Claude Opus 5.6).

### Fixed
- **The mini-player backup is found right away again on mid-stream ads.** When Twitch's mini player (picture-by-picture) was the clean backup of the previous break, vaft tries it right after the 360p backup (68.16.2). A field log (v133, 19 mid-stream ads on one channel) shows that this did not work when it was needed: the 360p backup kept from the break before is ad-free for the first 2-9 s of a new break, playing it cleared the memory, and once it got its ad vaft tried five other types first. That happened in 14 of 14 such breaks and took 2.9-4.5 s each time. The memory is now set once, at the end of a break, from the clean backup that was played last. The log line `Picture-by-picture probed right after autoplay — it was the clean backup in the previous break` therefore no longer appears in the same break.

### Changed
- **Shorter backup search on mid-stream ads** (`quickMidrollSearch`). In the same log none of the four web player types (`site`, `popout`, `mobile_web`, `embed`) was ad-free in any search, and the signed-in mini player was the clean one in 15 of 19 breaks, but vaft tried every type signed out before any signed-in one: the longest search took 7.5 s and 16 token requests, and the picture stood for about 5 s. Purple AdBlock measured the same pattern on 19 channels ([ad census](https://github.com/arthurbolsoni/Purple-adblock/blob/94d1518/docs/findings/2026-12-11-ad-census.md): signed in, the web types were clean in 0 of 27 mid-stream breaks, the Android types and the mini player in 26). On a mid-stream ad vaft now tries 360p, `site-android` and the mini player first, then every signed-in type, then the remaining signed-out ones. No type is dropped, and the ad when you open a channel is searched as before unless Twitch labels it a mid-stream ad. A backup type that worked before (`pinBackupPlayerType`) or is playing ad-free keeps its place. Set `twitchAdSolutions_quickMidrollSearch` to `false` for the old order.

This does not help when every backup really has ads.

### Tests
- 1795 checks: the probe order (pinned and active types, prerolls, the opt-out), the field log's break replayed twice (clean 360p first, then only the mini player clean), signed-out and signed-in types in one search, a clean type in the last part, every type with ads (each requested once, no new token on the next check), and the search right after a reload. Each change was checked by reverting it (17 reverts, each fails a test).

## v68.23.3 (2026-12-20)

### Added
- **Diagnostic: who turns the sound back on after an ad.** Field report (v137): a stream the viewer had muted played with sound again after the reload at the end of an ad. The log showed vaft keeping the mute through the reload (`Hard reload: player muted by the user — keeping it muted`) and nothing after it. One place in vaft can still unmute there without a log line: the check 3 s after every reload unmutes the player unless Twitch's saved `video-muted` setting says muted (upstream code). Two log lines now show who unmutes:
  - `Post-reload unmute (3s check) — video-muted in localStorage: …, user mute: yes|no` when that check unmutes the player.
  - `Player unmuted without input while the user had muted it — 3.1s after the last vaft reload (hard, early)` when the player gets unmuted while the viewer's own mute stands and nobody pressed anything. Without a vaft unmute line right before it, Twitch did it.

  Log only; it decides the fix.

### Tests
- 1709 checks: the 3 s check's line (no saved value, a saved unmuted value, no line with a saved mute) and the unmute notice (with and without a recent reload, not while no user mute stands, not for a mute). Each change was checked by reverting it (6 reverts, each fails a test).

## v68.23.2 (2026-12-20)

### Fixed
- **No more replayed seconds when the backup stream changes during an ad.** Field log (v135, an ad 36 s after opening a channel): the clean full-quality PlayStation stream (`sitePs4Backup`) was replaced by the 360p stream 57 s into the ad, and about 4 s of video were shown twice. Two causes:
  - site-PS4 is only tried within 90 s of opening a channel. Once that time had passed it was no longer in the list of backups to try, and the rule that keeps a clean active backup (68.14.0) only looked inside that list, so 360p replaced it. A clean active backup is now kept even when it is no longer in the list. Log line: `Keeping the clean site-PS4 backup — it is no longer in the probe list, but it is still served without ads`.
  - At a switch from one backup to another, the new backup was renumbered onto the main stream (`alignBackupSequence`). During an ad the main stream numbers its ad segments too, and every ad ends on a short segment, so it runs ahead of the backup's numbering (here by 2 segments). The player took the 2 segments after the last one it had as new video. A switch between backups now follows the numbering of the previous backup playlist the player got, matched by time to the nearest segment. The first backup of an ad is matched to the main stream as before. The `Aligning backup media sequence` line now names what it was matched to.

### Added
- **Diagnostic: where the player starts after a reload.** At the end of an ad vaft reloads the player, and the new player may start a few seconds before the point the old one had reached, which shows those seconds again. vaft now notes the time of every segment the player requests and logs, for the first segment after a reload: `Reload position (hard) — the new player starts at …, the old player was at about … (…): about 2.4s are shown again` (or `skipped`, or `lines up`). Log only; it decides whether the reload at the end of an ad needs a change.

### Tests
- 1681 checks: the field numbers of the switch (-3964 instead of -3962, also with 20 ms of time jitter), an outdated previous playlist and the first backup of an ad (matched to the main stream), the clean site-PS4 kept past 90 s without a new token, the switch after it served without a numbering jump, the reload position (repeat, skip, unknown buffer, segments of the old player, timeout, size cap) and the hooked worker fetch and main-thread message that feed it. Each change was checked by reverting it (14 reverts, each fails a test).

## v68.23.1 (2026-12-17)

### Fixed
- **Replays keep their best quality** (`replayDvrPlaylists`, #67). Field log (v135): on one replay the swap to the plain replay files found 4 of 5 qualities and left one out (`4 of 5 qualities, 1 without a plain file left out`). Twitch stores the original quality (`IVS-VARIANT-SOURCE="source"`) of a replay in the folder `chunked`, not under its quality name. For that variant vaft now tries `chunked` after its name; other qualities are checked as before.

### Tests
- 1571 checks: a source variant found only under `chunked`, a source variant found under its name (no extra request), and a transcoded variant without a plain file (no `chunked` request, still left out). Each change was checked by reverting it (5 reverts, each fails a test).

## v68.23.0 (2026-12-17)

### Fixed
- **Replay (VOD) ads that are part of the video are skipped** (`replayDvrPlaylists`, #67). Field reports (v134, Chrome, replays of an offline channel): ads still played at the start and in the middle of replays, although the replay ad requests were blocked (68.22.0). The replay master playlist showed why: Twitch serves part of its viewers (a Twitch experiment, `UNITAG_VIDEO_ROLLOUT_5486` in the reporter's requests) replays from a new playlist server (`<region>.playlist.ttvnw.net/v1/vod/…`, `MANIFEST-NODE="elastic-weaver…"`) that stitches the ad into the video itself, while other viewers get the same replay as plain files on Twitch's CDN (`…/<quality>/index-dvr.m3u8`), which carry no ads. When a replay master lists the ad-stitched playlists, vaft now looks up the replay's folder on the CDN (the folder of its seek-preview images, one GQL request per replay), checks each quality's plain file once and hands the player those instead. A quality without a plain file is left out, so the player cannot switch to an ad-stitched one. If no plain file is found, the master stays as Twitch sent it and the log says that the ads are not blocked. Only replay masters (`usher.ttvnw.net/vod/…`) are touched; live streams take exactly the old path. Log line: `Replay <id>: Twitch served ad-stitched playlists (/v1/vod/) — playing the plain replay files instead (5 of 5 qualities, <host>)`. Set `twitchAdSolutions_replayDvrPlaylists` to `false` to turn it off. Reading the replay folder from the seek-preview URL is the approach TwitchNoSub uses for subscriber-only replays.
- Plain replay files (`index-dvr.m3u8`) of a replay that is still being recorded have no end tag; they now count as replays, so they are never logged as an untracked live stream.

### Tests
- 1557 checks: replay and live master URLs (a channel named with digits only included), look-alike hosts, the folder from the seek-preview URL, the master rewrite (swapped, left out, other lines kept), the swap with one GQL request per replay, a refused or segment-less plain file, no seek-preview URL, a failing GQL request, the opt-out, and the hooked worker fetch (the swapped master reaches the player, the opt-out hands over Twitch's own response). Each change was checked by reverting it (14 reverts, each fails a test).

## v68.22.0 (2026-12-17)

### Added
- **Ads in replays (VODs) are blocked** (#65). Field logs (v133, Firefox, a replay): ads played every few minutes. This fork had no replay handling at all: it is based on ryanbr 68.5.7, and replay ad blocking came to ryanbr's vaft in 68.5.20. A replay's playlist never goes through vaft's live-stream path, and the ad is requested by the page from Twitch's ad server (the `CSAI ad request … with NO break detected` lines). On a replay page (`/videos/<id>`, `/<channel>/v/<id>`, or Twitch's embedded player showing a replay, `player.twitch.tv/?video=v<id>`) these requests (`edge.ads.twitch.tv`, `amazon-adsystem.com`) now fail like a network block, and the player continues with the video. Live pages are never touched. Log line: `Blocked replay (VOD) ad request (fetch) #1 — edge.ads.twitch.tv` (the first one, then every 10th). Set `twitchAdSolutions_disableVodAdBlock` to `true` to turn it off. Ported from ryanbr 68.5.20 and 68.5.141 (ryanbr/TwitchAdSolutions#265 by qrospars, embedded replays from ryanbr/TwitchAdSolutions@bae50610be611abb8dea549efe8cb423cf015ca2); TTV-AB blocks these requests too.

### Fixed
- **No more player reload and skip on replays** (#65). A replay playlist of a stream that is still live has no end tag, and in the field logs it carried Twitch's ad markers, so vaft took it for an untracked live stream and reloaded the player (`Untracked playlist carries ads — reloading the player`, 68.11.0). A replay can never be tracked, so the reload only restarted it, and the seek to the live edge after it skipped 6-8 s of the replay. Playlists under a `/vod/` path now count as replays and are left alone, like ended playlists before.

### Tests
- 1465 checks: replay pages (both paths and the embedded player), live and list pages, both ad hosts, look-alike hosts and URLs, a `Request` object, the log rate, the opt-out, both hooks, and a `/vod/` playlist with ad markers that is neither logged as untracked nor reloaded. Each change was checked by reverting it (15 reverts, each fails a test).

## v68.21.4 (2026-12-15)

### Fixed
- **Signed-in and signed-out backups no longer get mixed up when every backup has ads** (`switchBackupLogin`, #36). Field log (v131, midroll, every signed-out and every signed-in backup with ads for about 60s): each backup search took 1-1.9s, so the player's next playlist request started a second search while the first was still running. Both switched the stream between signed-out and signed-in backups, so each undid the other's switch: the log said `Signed-out backups have ads too — staying with signed-in backups` (impossible for one search on its own), and the committed backup changed between a signed-in and a signed-out session on every poll, renumbered each time. Now a stream runs one backup search at a time. A playlist request that arrives during a search waits for it, at most 3s (counted from its own arrival and from that search's start); after that it searches alongside, without switching between signed-out and signed-in backups. A search that has run for 30s is taken as lost (a request that never answered) and the next one takes over. This also halves the token requests while every backup has ads. A request that waited says so: `Blocking … ads (…) — …, after waiting Nms for the previous search`.
- The flag that says the kind won with a backup that was clean at once (68.21.1) is now cleared when a break starts. It was only set at a win, so together with the mix-up above a break could end with the other kind without a win of its own and keep it because an earlier break had won at once.
- **The end-of-break reload is no longer skipped after a long freeze** (#36). The reload that clears out the blank and replayed segments vaft put in during a break is skipped when a switch to another clean backup ended a short freeze (at most 2 fully stripped playlists, no early reload). The check read the number of fully stripped playlists after the break's reset had already set it to 0, so it always passed; the field log above skipped the reload after 34 fully stripped playlists (`Cycle rescue handled the break cleanly — skipping end-of-break reload`). The count is now kept before the reset, so breaks like this one end with a reload again (a short loading circle; in a background tab it waits until the tab is visible, 68.21.2). From ryanbr 68.5.52 (ryanbr/TwitchAdSolutions@6f14e0ae89f17945720fcb3333421cb9e612eccd), including its test that no field of the break reset is read after it was reset.

### Not changed
- The freeze itself in that log: Twitch put the ad into all 16 backup sessions (8 types, signed out and signed in) until its ad break was over; `site-android` was clean after 61s of its own ad. Backups cannot avoid that.

### Tests
- 1417 checks: two and three playlist requests at once while every backup has ads (the field log's inverted line and the change of kind on every poll are reproduced on 68.21.3), a request past the wait limit searching without a switch, the Blocking line after a wait, the search lock on its own (waiting, release, time limit from arrival, an older search ending, taking over a lost search), the flag cleared at break start, the end-of-break reload after 34 and after 2 fully stripped playlists, and no field read after the break reset. Each change was checked by reverting it (10 reverts, each fails a test or hangs the run).

## v68.21.3 (2026-12-15)

### Fixed
- **A stream no longer pauses in a background tab a few seconds after an ad break** (#61). Field log (v131, Chrome, midroll, default settings): the end-of-break reload was postponed as intended (68.21.2) and the stream played on in the background, then `Post-break video wedge … pause/play nudge` fired and the player stayed paused until the tab was shown again. That check looks for "audio running, video frozen" after a break, but Chrome stops decoding video in a background tab on purpose, so every background tab looked like a wedge; the play after the pause does not start a player in a background tab. The check now skips hidden ticks and drops its frame baseline, so the first visible tick does not compare the hidden span against zero new frames; picture-in-picture still counts as visible. The `Position jumped … starting drift correction` check is skipped in a hidden tab as well: stretched background timers made it fire about every minute and play the stream at 1.1x. Its first visible tick only takes a new baseline. Both from ryanbr 68.5.31 (ryanbr/TwitchAdSolutions@c70dc59d03f6d38e0e0c63dcec5891dd44be0373).

### Tests
- 1349 checks: the real buffer monitor tick by tick with a video that decodes frames only while visible: no wedge nudge and no reload in a hidden tab, the watch window and baseline after hidden ticks, no nudge on return, a real wedge still caught in a visible tab and in picture-in-picture, no drift correction in a hidden tab or on the first visible tick, a real jump still caught afterwards. Each change was checked by reverting it (5 reverts, each fails a test).

## v68.21.2 (2026-12-13)

### Fixed
- **A stream no longer stays paused in a background tab after an ad break** (#61). Field log (v130, Chrome, preroll, clean `site-PS4` backup): the tab went to the background during the break, and at its end vaft reloaded the player there. A player reloaded in a background tab does not start by itself, so the stream stayed paused (20s of samples, all paused) until the tab was shown again. The end-of-break reload now waits until the tab is visible again (picture-in-picture counts as visible); until then the stream plays on after the break, renumbered to continue the backup without replaying video (68.20.3). On return vaft first resumes a paused video, then runs the reload 1s later. If another ad break has started by then, the postponed reload is dropped, since that break ends with its own. Log lines: `End-of-break reload (early) postponed — the tab is hidden …`, `Tab visible again — running the end-of-break reload (early) postponed Ns ago`. Set `twitchAdSolutions_deferHiddenReload` to `false` to reload at once, as before.

### Tests
- 1325 checks: both end-of-break reloads carry the mark (in every test that ends a break), postponing only in a hidden tab without picture-in-picture, the hard reload winning over a soft one, the reload running once and 1s after the resume on return, dropped during a new break, main keeping the return renumbering until the reload, the worker message handler and the opt-out. Each change was checked by reverting it (12 reverts, each fails a test).

## v68.21.1 (2026-12-13)

### Fixed
- **A backup kind is only kept when it was clean at once** (`switchBackupLogin`). Field log (v129, midroll, 58s): every signed-out and every signed-in backup carried ads; the signed-in `autoplay` session opened during the break was clean after 45s of its own ad, 3s before the live stream, and 68.21.0 then started every later break of that stream with signed-in backups, the worse kind for that account (each break would first spend a search of up to 8 requests on it). Now a kind that wins with a session that never had ads stays the stream's first choice, as before (the case in 68.21.0's field logs). A session that is clean only after its own ad serves the rest of that break, and the next break starts with the kind the break started with. Logged as `Signed-in backup (…) is clean after Ns of its own ad, before the signed-out ones — used for this break only`.

### Changed
- The loading line shows the release version too: `[AD DEBUG] TwitchAdSolutions vaft v68.21.1 (130) loading` (internal number in brackets). `ourTwitchAdSolutionsVersionName` must match `@version` and `vaft/version.json` (a test checks it).
- Log: when a session of the other kind of token turns clean during a freeze, the line says so (`A signed-in autoplay session (not the active signed-out one) became clean during freeze — natural recovery`) instead of `Same backup type (autoplay) became clean`.
- Log: `Fast-autoplay first-try — prior break exhausted Source-tier` no longer appears on the later polls of the break that set it.

### Tests
- 1271 checks: the field case (signed-in session clean after its own ad: committed, logged as this break only, the next break starts signed out with signed-out tokens only), the recovery line, no fast-autoplay line in the same break, the loading line and its version. Each change was checked by reverting it (8 reverts, each fails a test).

## v68.21.0 (2026-12-13)

### Changed
- **Signed-in backups when every signed-out one has ads** (`switchBackupLogin`, default on; idea: [GosuDRM/TTV-AB](https://github.com/GosuDRM/TTV-AB) 35.0.0, which first tried signed-out streams after the usual ones). Since 68.20.0 backup streams are requested signed out, which helps accounts that Twitch now gives the same ad on every signed-in stream. Two field logs on 2026-12-13 (v128, Firefox + uBlock Origin, midrolls of 58s and 66s) showed the opposite on another account: the signed-out `autoplay` backup was clean on the first poll and had its own ad on the next, so did every other signed-out type, and the picture stood for about 50s of each break. With `backupTokensSignedOut=false` the signed-in `autoplay` backup on the same channel stayed clean for the whole break. Now, when no signed-out backup is clean, the same search tries signed-in backups (and the other way round). A clean one is committed and becomes the stream's first choice for the next breaks, until that kind has ads and the other one is clean. Each kind keeps its own backup sessions, so a switch does not throw away sessions that may still turn clean. When both kinds carry ads, vaft stays with the kind it started with and its active backup. A switch of kind under the same type name counts as a new backup (new sequence alignment, `Blocking ads` line). Not tried in the short window after a player reload. New log lines: `No clean signed-out backup — trying signed-in backups in the same search`, `Signed-in backup (…) is clean where every signed-out one had ads — this stream starts with signed-in backups from now on`, `Signed-in backups have ads too — staying with signed-out backups`, `Backup stream (…, signed in) also has ads`, and the `Blocking ads` line ends `signed-in token (signed-out backups had ads)`. Costs up to one signed-in token per backup type in a break where every signed-out backup has ads. Set `twitchAdSolutions_switchBackupLogin` to `false` to stay with signed-out backups.

### Tests
- 1247 checks: the real `processM3U8` through the field case (signed-out autoplay clean, then every signed-out type with ads, signed-in autoplay clean in the same search, kept for the next break), the way back to signed out, both kinds with ads (the active signed-out backup and its playlist are kept, both kinds keep their sessions, a signed-in session turning clean later is taken), no switch right after a reload, with the opt-out or with signed-out tokens off; `switchBackupLogin` keeps each kind's sessions; every localStorage switch of a worker option is injected into the worker blob. Each change was checked by reverting it (27 reverts, each fails a test).

## v68.20.3 (2026-12-13)

### Fixed
- **No seconds replayed at the end of a blocked ad** — field log (v127, page opened during a preroll, clean `site-PS4` backup): at the end of the break 1-3 seconds played two or three times. Two causes:
  - **Return to the live stream.** At the switch the backup is renumbered onto the live stream's numbering (`alignBackupSequence`). The live stream numbers its ad segments too, and every ad ends on a short segment (0.2-1.2s), so after the ad its live video is numbered `ceil(ad segments − ad seconds / 2)` higher than the same video on the backup (rule from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions)' CLAUDE.md; ryanbr's capture `midroll-pageopen2`: 32 segments for 60.5s of ads, live video at 32 where the backup has it at about 30). For the three polls before the break ends, vaft handed the player the live playlist unchanged, so the player took about two segments it had already shown as new and played them again. The first live playlist after a backup is now renumbered onto the numbering the player got last, matched by `PROGRAM-DATE-TIME` to the nearest segment, and every live playlist after it keeps that until the player is reloaded. Logged as `Back on the main stream after the … backup — player got up to segment N (time), main has M (time): renumbering main by …`. Follows `twitchAdSolutions_alignBackupSequence` (off: as before).
  - **Start after the end-of-break reload.** The reloaded player started 13.2s behind live, and vaft only moved it to the live edge after a fixed 3s, during which it showed video the backup had already shown. A stream opened during a preroll carries `#EXT-X-START:TIME-OFFSET=0` until Twitch releases the held ad block, which tells a new player to start at the front of the playlist; it is now dropped from a playlist that Twitch's live marker shows is past its ad (ryanbr drops it the same way in his early release, 68.5.81). After a hard reload vaft also checks the new video every 250ms and moves it to the live edge as soon as it is more than 5s behind; the 3s check stays as the fallback. The `Post-hard-reload seek to live` line now says how soon after the reload it happened.
- The segment length used to match playlists by time is now the longest segment instead of the first one: a playlist starting with the short last segment of an ad gave a wrong offset.

### Tests
- 1121 checks: the real `processM3U8` through a preroll modeled on ryanbr's capture (backup renumbered by −855 at the switch, main renumbered by −2 on its return so no video is replayed, kept on the following polls, reset by the end-of-break reload, left alone with the opt-out), `#EXT-X-START` dropped, nearest rounding and the segment length, and the real `doTwitchPlayerTask` seeking the new video to the live edge at once while never touching the old one. Each change was checked by reverting it (13 reverts, each fails a test).

## v68.20.2 (2026-12-13)

### Fixed
- **Backup streams work again** — in v68.20.0 and v68.20.1 every backup token request failed with `useSignedOutBackupToken is not defined` (field log, v126): the new functions `useSignedOutBackupToken`, `applyBackupPlaySession`, `noteSignedOutBackupResult` and `backupPlaylistHasAds` were not inserted into the worker blob, which is a separate script. vaft found no backup at all and blanked the ads (black picture for the whole break). They are in the blob now, so signed-out backups (68.20.0) and the live-marker rule for backups (68.20.1) run for the first time.

### Tests
- 1035 checks. New: every script function that a function in the worker blob calls must itself be in the blob, checked for both formats. The unit tests load functions by name and could not see the missing ones; this check fails on v68.20.0/68.20.1.

## v68.20.1 (2026-12-13)

### Changed
- **A backup whose ad is over is used at once** — ported from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) 68.5.118. After an ad, Twitch keeps the ad and its markers at the front of a playlist for about 30 more seconds while live video queues up behind it. Since 68.19.0 vaft ends the break on the main stream as soon as Twitch's live marker follows the last ad, but a backup stream in that state still counted as ad-laden, so vaft kept waiting (black picture) though that backup already had live video. A backup now counts as ad-free once the live marker follows its last ad and 2 live segments follow its held ad block; its leftover ad segments are answered with a blank segment. Logged once per break: `Backup stream (…) is past its ad — marked live with N live segments behind it …`. Follows `twitchAdSolutions_liveMarkerBreakEnd` (off: as before).
- ryanbr's hiding of Twitch's "taking an ad break" card (68.5.119/68.5.120) is not ported: he removed it again in 68.5.122 because the card still showed, and left it to ad-block filter lists.

### Tests
- 1031 checks: the backup rule (2 live segments, no marker, a later ad, the opt-out), and the real `processM3U8` taking a backup past its ad at once as a clean commit, blanking its leftover ad segments, logging once per break, and clearing `AllBackupsAdLaden` mid-break. Each change was checked by reverting it.

## v68.20.0 (2026-12-13)

### Changed
- **Backup streams are requested signed out** (`backupTokensSignedOut`, default on) — ported from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) 68.5.124/68.5.126 (ryanbr/TwitchAdSolutions#370). Since early December many signed-in viewers got ads on every backup stream (#36), which matches Twitch deciding ads per account: every backup token went out with the viewer's login. The backup token requests now go out as a signed-out viewer's would: no `Authorization`, `Client-Integrity` or `Client-Session-Id`, and a separate random device id (kept for the worker's lifetime). ryanbr measured a clean full-quality backup at once on both breaks of a signed-in test with it on, and ads on every backup without it. Your own stream and the ad-tracking requests stay signed in. Each signed-out backup also gets its own `play_session_id` on the usher request instead of the page's (idea: [GosuDRM/TTV-AB](https://github.com/GosuDRM/TTV-AB) 36.0.0). The `Blocking ads (…)` line ends `, signed-out token`. Opt-out: `twitchAdSolutions_backupTokensSignedOut=false`. Twitch can still link the requests by IP, and a signed-in page asking for signed-out streams might stand out (ryanbr/TwitchAdSolutions#338).
- **Signed-in fallback** — idea from [xBandaku/TwitchAdSolutions](https://github.com/xBandaku/TwitchAdSolutions) 68.5.56 (xBandaku/TwitchAdSolutions#90) and TTV-AB 34.0.0: when signed-out backups give nothing usable three times in a row (no token, usher HTTP 4xx, a media playlist without segments; e.g. subscriber-only channels), that stream's backup tokens go back to signed in, logged once as `Signed-out backups gave nothing usable … — backup tokens are requested signed in for this stream`. Timeouts and server errors do not count. A new stream starts signed out again.

### Tests
- 995 checks: the headers of signed-in and signed-out token requests, the separate device id, the backup's own `play_session_id`, the fallback count (reset by a usable backup, the third failure in a row switches, logged once), and the real `processM3U8` requesting signed-out tokens and switching to signed-in ones after three usher 403s in the same search. Each change was checked by reverting it.

## v68.19.2 (2026-12-09)

### Fixed
- **No more Error #4000 at ad breaks on 1440p/4K (HEVC/AV1) streams** — field log (v123, a 1440p HEVC channel): at ad detect vaft reloads the player onto the AVC variant list, because every backup stream is AVC. That reload was a soft one, and it ended in Error #4000 (`No playable format`) — the same as in field log v108 — until the error recovery replaced the player 2.5 s later. On the same channel 18 minutes earlier, a hard reload requested in the same moment replaced the soft one and the player came back cleanly. The codec-swap reload is now a hard reload with a new token, and it is never skipped as "player healthy" (an HEVC player left on the HEVC list would get AVC backup segments). vaft only
- **No extra reload right after the codec swap** — the playlist the player is leaving is stripped completely on that poll, which looked like a frozen picture and requested an early reload at the same moment (in the field log it was dropped as `player is paused`). For 3 s after the codec swap (`CodecSwapSettleMs`) the early reload stays off and logs `Early reload skipped — the player is being reloaded onto the AVC variant list …` once per break. Same idea as ryanbr/TwitchAdSolutions 68.5.97. vaft only

### Tests
- 941 checks: codec-swap as a hard reload with a new token that is never skipped as healthy, the 3 s settle window (inside, outside, logged once, re-armed at break end), and the real `processM3U8` on an HEVC variant posting exactly one codec-swap reload and no early reload. Each change was checked by reverting it: every revert fails the suite.

## v68.19.1 (2026-12-07)

### Fixed
- **A paused video no longer starts playing on a tab switch** (#51) — ported from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) 68.5.25–68.5.27 (ryanbr/TwitchAdSolutions#245). vaft resumes a video that Twitch paused during an ad while the tab was hidden. It read `document.hidden`, which FrankerFaceZ Enhancing overrides and reports as "visible" for a few seconds after the tab is left, and its "was the video playing?" flag started out as `true`, so a VOD or stream paused on purpose started playing again on a tab switch. Now `isDocumentHidden()` reads the real visibility from `Document.prototype` (used everywhere vaft checks visibility: tab-focus resume, buffer monitor, background throttling, missed-worker check), a resume needs vaft to have seen the tab go hidden while the video was playing, and the player's own video element is used instead of the first `<video>` on the page. vaft only

### Tests
- 919 checks: the real visibility past a faked `document.hidden`, a paused video staying paused across a faked tab switch (#51), no resume without a hidden event first, and Twitch's ad pause on a hidden tab still resumed, with and without the faked visibility. Each change was checked by reverting it; the two guards against an unseen hidden event (`sawHidden` and the `false` default) back each other up, so they were reverted together.

## v68.19.0 (2026-12-06)

### Changed
- **An ad break ends when Twitch marks the stream live again** (`liveMarkerBreakEnd`, default on) — ported from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) 68.5.76 (`LiveMarkerBreakEnd`, `getLiveMarkerAdOver`). After the last ad Twitch adds a `twitch-stream-source` DATERANGE with `STREAM-SOURCE="live"` at the moment the ad ends, but keeps the ad block and its markers in the playlist for another 20–30 s, and vaft treated the break as running until they left. Now a poll counts as clean once that live marker follows the last ad and 4 live segments follow the held ad block, so the usual three clean polls end the break ~20–30 s sooner; in a break where every backup carries ads, that is 20–30 s less frozen or black picture. The held ad segments are answered with a blank segment, the leftover markers cannot start a second break, and a new ad supersedes the marker and is detected as usual. Log: `Playlist marked live after the last ad, N live segments behind the held ad block — …`. ryanbr's early release (dropping the held block from the served playlist) is not ported: vaft still reloads the player at the end of a break, where it would save at most one or two polls. Opt-out: `twitchAdSolutions_liveMarkerBreakEnd=false`. vaft only

### Tests
- 907 checks: the return to live (after the last ad, an older marker, a later ad, no marker), the 4-live-segment rule, the held segment URLs, and the real `processM3U8` through a break ending on the marker, leftovers after it, a new ad after the marker, no marker and the opt-out. Each change was checked by reverting it: every revert fails the suite.

## v68.18.0 (2026-12-06)

### Fixed
- **No more looping seconds while every stream has ads** — field logs (v120, two channels): in a break where every backup type carried ads, vaft replayed the last cached seconds of the stream on every poll (3 segments 19 times, 1 segment 16 times), so the same few seconds looped with sound for up to 30 s. While every backup type carries ads the next live segment is minutes away, so these seconds are no longer replayed: the picture holds and the banner explains why. Log: `Not replaying recovery segments — every backup type carries ads …` once per break. With a clean backup type somewhere, the short replay works as before. vaft only
- **Ad-laden backup sessions no longer outlive their break** — field log (v120): the ad-laden backup sessions of a preroll were kept for 19 minutes and replaced only at the next break (`replaced after 1166s of ads`). They are dropped at the end of the break, and a session whose ads started before the current break is replaced at once. vaft only
- **Auto quality stays Auto after a reload** — ported from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) 68.5.103 (ryanbr#342, as TTV-AB does): before a player reload vaft saved the playing rendition so a chosen quality survives it. Under Auto that replaced Auto with whatever Auto had picked, and the stream stayed at that quality (sometimes very low) until changed by hand. The rendition is now saved only when a fixed quality is chosen (`isFixedQualityPreference()`). vaft only

### Changed
- **One fresh backup session every 15 s instead of all of them every 60 s** (`FreshProbeIntervalMs`, part of `staggeredBackupSessions`) — five field logs (#36, v117–v120): in breaks where every backup type carried ads, a newly requested session was clean at the first replacement after Twitch's ad window ended (61 s, 62 s, 66 s, 180 s), never earlier, while kept sessions stayed ad-laden. Replacing every type at once every 60 s found that moment only in 60 s steps and cost up to 18 token requests in 3 minutes. Past the first 60 s of ads, one session now gets a new token every 15 s, in probe order (site-PS4 first at prerolls), so the stream can come back up to ~45 s sooner with fewer requests. autoplay and picture-by-picture still keep their session for a whole midroll. `twitchAdSolutions_staggeredBackupSessions=false` restores the old behaviour (every session replaced after 60 s of ads). vaft only

### Tests
- 873 checks: the 15 s rate (kept within it, next type after it, the opt-out), stale sessions from an earlier break, sessions dropped at break end, no replay while every backup carries ads (and the short replay otherwise), and `isFixedQualityPreference()` plus the reload under Auto and under a fixed quality. Each change was checked by reverting it: every revert fails the suite.

## v68.17.0 (2026-12-05)

### Added
- **Android backups (test)** (`androidBackups`, default on) — idea and measurements from [Purple AdBlock](https://github.com/arthurbolsoni/Purple-adblock) 2.8.1 (F-35, by arthurbolsoni): request `site` and `picture-by-picture` as Twitch's Android app (`platform: android`). In its maintainer's logged-in measurements the Android-platform types had no ad segments at any break measured while every web type had them at prerolls (`site@android` clean in 8 of 10 breaks). vaft now probes `site-android` (full quality) right after autoplay (after picture-by-picture when that one is moved up) and `picture-by-picture-android` (360p) last; the usher request carries the plain player type, as for site-PS4. Neither is ever pinned or taken as the ad-laden last resort, and they are not requested in the post-reload minimal-requests window. Logs: `Android backups probed (test) — …` once per break and `Android backup committed (site-android) — full quality …`. Unconfirmed in vaft's own field logs so far; costs up to two extra token requests in a break where autoplay carries ads. Opt-out: `twitchAdSolutions_androidBackups=false`. vaft only

### Tests
- 827 checks: both candidates parsed, `site-android` probed right after autoplay and committed (usher `player_type=site`, never pinned), `picture-by-picture-android` last and committed, never the last resort, the order with the picture-by-picture fast path, and the opt-out. Each change was checked by reverting it: every revert fails the suite.

## v68.16.2 (2026-12-05)

### Changed
- **Picture-by-picture right after autoplay when it saved the last break** — field log (#36, v117): at a preroll every other backup type carried ads and Twitch's mini-player stream (picture-by-picture, 360p) was ad-free, but as the last type in the order it was found only after 6.6 s and 7 token requests, so the picture froze for 5 s. When picture-by-picture was the clean backup of the last break, it is now probed right after autoplay (`LastBreakPictureByPictureWon`), like the existing autoplay fast path. A clean commit of any other type ends this again; a clean site-PS4 at a preroll leaves it as it is. Log: `Picture-by-picture probed right after autoplay — it was the clean backup in the previous break`. Same opt-out as the autoplay fast path: `twitchAdSolutions_fastAutoplayFirstTry=false`. vaft only

### Tests
- 799 checks: picture-by-picture committed and remembered, probed right after autoplay in the next break (the four Source types skipped), ended by a clean autoplay, kept by a clean site-PS4, and the opt-out. Each change was checked by reverting it: every revert fails the suite.

## v68.16.1 (2026-12-04)

Dedicated to the (as far as we know) one and only person running vaft as a uBlock Origin resource in Firefox. This one's for you. 👋

### Added
- **Update notice** (`updateCheck`, default on) — uBlock Origin reloads its script resource only now and then, so a uBlock user can stay on an old version without noticing (Tampermonkey and Violentmonkey update on their own). At most once a day vaft fetches the tiny `vaft/version.json` from this repository (in the background, without credentials, every error ignored) and caches the result; when a newer version exists the console shows `[AD DEBUG] Update available: vaft v119 (68.17.0) — this is v118.` with a link to the update steps. Nothing is sent but the request itself. Opt-out: `twitchAdSolutions_updateCheck=false`. vaft only
- **README: how to update the uBlock Origin version right away** — append `?v=<number>` to the `userResourcesLocation` URL, apply and restart the browser.

### Tests
- 756 checks: the notice (same, older, newer and broken versions), the daily cache, a failed or non-200 request, the opt-out, the request without credentials, and `vaft/version.json` matching `@version` and `ourTwitchAdSolutionsVersion` in both formats. Each change was checked by reverting it: every revert fails the suite.

## v68.16.0 (2026-12-03)

### Changed
- **Staggered backup sessions on midrolls** (`staggeredBackupSessions`, default on) — field log (#36, v116): on a 130 s midroll where every backup type carried ads, vaft replaced all six sessions every 60 s, and every new session started with an ad of its own; none became ad-free before the break ended. It was unclear whether a session kept longer would have turned clean. Now, on a midroll (not a preroll and not within 90 s of opening the channel), the autoplay (360p) and picture-by-picture sessions are kept for the whole break; the other four types are still replaced after 60 s of ads. One break thus shows both: whether a kept session turns clean (`Backup session (autoplay) became clean after …`) or a new one does. A session whose ads started before the current break is still replaced. Prerolls and stream-start ads are unchanged (there a replacement after 60 s was ad-free). Fewer token requests (4 instead of 6 per minute while every type carries ads). Log: `Backup session (…) kept past 60s of ads — autoplay and picture-by-picture keep their session for the whole midroll`. Opt-out: `twitchAdSolutions_staggeredBackupSessions=false`. vaft only

### Tests
- 717 checks: `shouldKeepAdLadenSession()` for every case (under 60 s, Source type vs autoplay/picture-by-picture, preroll, cold-start window, ads from the previous break, opt-out, KeepBackupSessions off) and the real `processM3U8` through the field case (only the four Source types get a new session, the kept autoplay session turns clean and is committed). Each change was checked by reverting it: every revert fails the suite.

## v68.15.2 (2026-12-03)

### Added
- **Backup session diagnostics** — field log (#36): a midroll where every backup type carried ads stayed black for the whole 142 s break, and the log could not show whether vaft replaced the ad-laden backup sessions after 60 s or whether a new session ever turned clean. New `[AD DEBUG]` lines: `Backup session (type) replaced after Ns of ads (session Ms old) — requesting a new session`, `New backup session (type) after the replacement: clean` / `has ads too (its own preroll)`, and `Backup session (type) became clean after Ns of ads (session Ms old)`. Logging only, no change in behaviour; they will show whether the 60 s replacement time (`BackupSessionMaxAdAgeMs`) fits. vaft only

### Tests
- 685 checks: the three new log lines, the replacement marker cleared by the new session's first playlist and at break end (each checked by reverting it).

## v68.15.1 (2026-12-03)

### Changed
- **The banner explains the black picture** — field log (#36, Brave): at a preroll every backup type including site-PS4 carried ads, so the player stayed black for ~60 s until a fresh site-PS4 session was clean, while the banner only said `Blocking ads (embed)`. While every backup type carries ads, the banner now reads `Blocking ads — Twitch has ads on every stream right now. Waiting for an ad-free one; this can take as long as the ad break.` (`adblockBannerText()`). `twitchAdSolutions_hideAdOverlay=true` still hides it. vaft only

### Tests
- 675 checks: the banner text for a clean backup, for stripping without a backup and for an all-ad-laden break (checked by reverting the change).

## v68.15.0 (2026-12-03)

Since Dec 2, Twitch is again rolling out ads on every web backup stream at the ad that plays when a channel is opened (Purple and TTV-AB users report the same). This release adds a backup that was measured clean on exactly that ad, at full quality.

### Added
- **site-PS4 backup** (`sitePs4Backup`, default on; ported from ryanbr v68.5.21–v68.5.23, measurement by chardido/twizen-adblock) — on a preroll, vaft first requests the stream as Twitch's PlayStation app sees it (player type `site`, platform `ps4`; the usher request carries `player_type=site`). It was clean at full quality on 41 of 41 channels with an active preroll (twizen) and 2 of 2 locally (ryanbr), while every web player type received the ad. It carries ads on midrolls, so it is not requested there. Twitch often labels the ad right after opening a channel as a midroll (field logs: "midroll" 2–5 s after opening), so an ad within 90 s of the stream session's start (`ColdStartWindowMs`) counts as the stream-start ad. If site-PS4 carries ads too, the usual order follows (autoplay 360p first). It is never pinned and does not change the fast-autoplay state, and it is not requested in the post-reload minimal-requests window. Logs: `site-PS4 probed first — preroll` / `— ad within 90s of the stream start` and `site-PS4 backup committed — full quality, clean on a preroll`. Opt-out: `twitchAdSolutions_sitePs4Backup=false`. vaft only

### Changed
- **Variant choice for platform backups** — the master playlist of a platform-suffixed backup can list renditions of another codec. For those, `getStreamUrlForResolution` skips variants of a known different codec family (an HEVC rendition fed to an AVC player is Error #4000) and prefers the same `VIDEO` group (`chunked` = Source) before the closest resolution; with no variant of the same family it falls back to the old choice. Other backup types are unchanged. vaft only

### Tests
- 667 checks: `parseBackupCandidate`, the token request's player type and platform, the strict variant choice (codec filter, `VIDEO` match, fallback), and the real `processM3U8` on a preroll (site-PS4 first and committed, `player_type=site` on usher, never pinned), site-PS4 ad-laden (autoplay next), a midroll (not requested), a midroll within the cold-start window (requested first) and the opt-out. Each change was checked by reverting it: every revert fails the suite.

## v68.14.0 (2026-11-25)

### Added
- **Warm backup (test, opt-in)** (`warmBackup`, default off) — field log (v112): the kept backup sessions did turn clean once their own preroll was over, but at stream start all sessions began together, so the backups were clean only ~8 s before the native stream (63 s frozen). With `twitchAdSolutions_warmBackup=true`, vaft keeps one 360p (autoplay) backup session alive in the background while the stream plays without ads (`warmBackupSession()`, playlist text polled every 30 s, no video; not awaited, so it never delays the player's playlist). At the next midroll the probe loop finds it in the session cache; the log says whether it helped: `Warm backup worked — the autoplay session started Ns before this break is clean` or `Warm backup did not help (yet) — … carries ads too`. Start, the end of its own preroll and a dead session (`playlist HTTP …`, replaced on the next poll) are logged. It cannot help with the ad at stream start. vaft only

### Changed
- **A kept backup session is replaced after 60 s of ads, not 60 s of age** (`BackupSessionAdSince`), so a warm session started long before a break is not thrown away at the first ad-laden poll. vaft only

### Fixed
- **Clean Source backup replaced by autoplay** — field log (v112): a clean `site` backup was committed and replaced by `autoplay` (360p) 2 s later, because autoplay is always probed first. A clean active backup is now probed first and kept while it stays clean (`ActiveBackupWasClean`). vaft only

### Tests
- 609 checks: the field order (all ad-laden, then clean site, then clean autoplay: site stays; site ad-laden again: autoplay takes over), the warm backup off by default, its background start without delaying processM3U8, the 30 s poll interval, session reuse, a midroll using the warm session without a new token (and its log), a warm session with ads kept and logged, a dead session dropped. Each change was checked by reverting it: every revert fails the suite.

## v68.13.0 (2026-11-25)

Since Nov 24, Twitch serves ads on every backup player type vaft can use (autoplay and picture-by-picture included), at least during prerolls; other blockers report the same. Every ad-laden backup playlist was a brand-new session at the start of its own preroll ("3 segs, seq 0..2" on every poll). This release makes vaft calm in that situation and stops it from restarting the backup sessions itself.

### Changed
- **Ad-laden backup sessions are kept** (`keepBackupSessions`, default on) — an ad-laden backup playlist used to throw its access token away, so every poll requested a new token for every type (field log: 66 GQL requests in 30 s) and every new session started its own preroll again. Now an ad-laden session is kept, so its preroll can run out, and is replaced by a new token only after it has carried ads for 60 s (`BackupSessionMaxAdAgeMs`). Opt-out: `twitchAdSolutions_keepBackupSessions=false`. vaft only
- **No switching between ad-laden backups** — when every type carries ads, the active backup type is kept as the last resort instead of the last type in the probe order, and an ad-laden commit is never pinned (field log: embed and mobile_web alternated on every poll, each switch renumbering the playlist). Right after a reload, an unchecked ad-laden playlist no longer replaces an active backup. vaft only
- **No reloads that cannot help** — while every backup type carries ads, the worker's early reload is skipped (`Early reload skipped — every backup type carries ads …`, once per break) and the main thread's loading-circle reload is suppressed (`allBackupsAdLaden` rides on the banner message): each reload only started another preroll. vaft only

### Fixed
- **Misleading success messages** — an ad-laden commit logged `Autoplay backup committed — 360p fallback …`; it now logs `Ad-laden backup committed (type) — no clean backup type right now, its ad segments are stripped`. The picture-by-picture commit message no longer lists picture-by-picture itself among the ad-laden types. vaft only

### Tests
- 563 checks: the real `processM3U8` through an all-ad-laden break — one token per type on the first poll and none on the next polls, the active type kept (no embed/mobile_web switching, not pinned, honest log), no early reload, the banner flag, a kept autoplay session turning clean and committed without a new token, sessions replaced after 60 s, the post-reload window, break end, the opt-out — and the real `monitorPlayerBuffering` skipping the loading-circle reload. Each change was checked by reverting it: every revert fails the suite.

## v68.12.2 (2026-11-25)

### Fixed
- **Stale recovery segments replayed in a later ad break** — field log (v110): in a midroll where every backup type carried ads (autoplay included), `stripAdSegments` replayed its recovery segments, but they had been cached 4.7 h earlier in a previous break (sequence numbers 1846–1856 while the stream was at 10244). Each one failed with HTTP 403, the player stopped with Error #2000, and both error-recovery reloads got the same dead segments. The cache is only refilled while a break still has live segments and was never emptied. Now it is emptied at the end of every break, its fill time is recorded (`RecoverySegmentsAt`), and segments older than 30 s (`RecoverySegmentsMaxAgeMs`) are dropped instead of replayed (`Recovery segments are …s old — not replaying them`). In a break without any clean source the player now waits (loading circle) instead of failing. Inherited from upstream. vaft only

### Added
- **Picture-by-picture as the very last backup type** (`pictureByPictureBackup`, default on) — when every other type carries ads, vaft also requests the `picture-by-picture` player type (Twitch's mini player, 360p) and commits it if its playlist is clean (`Picture-by-picture backup committed`). It is requested only after autoplay and the four Source types have all been ad-laden, so a normal break costs nothing extra; it is never pinned, does not reset the fast-autoplay state, and an ad-laden picture-by-picture is never the last-resort commit (that stays the last other ad-laden type, e.g. embed). Whether Twitch serves it ad-free when all others carry ads is not verified yet; the log will show it. Only together with `preferLowQualityBackup` or `lowQualityFirst`. Opt-out: `twitchAdSolutions_pictureByPictureBackup=false`. vaft only

### Tests
- 509 checks: the real `processM3U8` through ad breaks with mocked token and playlist requests — autoplay clean (picture-by-picture never requested), all others ad-laden (picture-by-picture requested last and committed, not pinned), picture-by-picture ad-laden or its token failing (embed stays the last resort), the opt-out, and the field sequence (break 1 fills the cache, the break ends, break 2 without any clean source replays nothing from break 1). `stripAdSegments` drops a cache older than 30 s. Each change was checked by reverting it: every revert fails the suite.

### Removed
- **Unmaintained testing variants** — `vaft/vaft_testing.user.js`, `vaft/vaft-testing-ublock-origin.js` and `video-swap-new/video-swap-new-ublock-origin-testing.js` were inherited from upstream (last changed in August 2026, before the fork), carried none of the fork's fixes and were neither linked in the README nor shipped in releases. An installed copy keeps running but gets no updates; install the release script from the README instead. The release scripts are unchanged

## v68.12.1 (2026-11-13)

### Fixed
- **One more buffer-monitor polling chain on every return to the tab** — reported upstream in [ryanbr/TwitchAdSolutions#267](https://github.com/ryanbr/TwitchAdSolutions/issues/267) by MATTEO12SA. `monitorPlayerBuffering()` scheduled its next tick at the end of every tick, and the `visibilitychange` handler ran an extra tick 100 ms after the tab became visible, which scheduled its own next tick as well. Every tab return therefore started another chain that never ended (the report measured 110 ticks per 6 s after 10 returns instead of 10). Each chain repeats the full tick (React tree walk, overlay check, the fork's worker/watchdog/error checks), and ticks of parallel chains run milliseconds apart, so the playhead looks frozen between them and the stall counter can reach its threshold far too early (possible needless pause/play on a thin live-edge buffer). New `scheduleMonitorTick()` keeps exactly one tick pending by replacing it; the tab-return handler (`hookMonitorVisibility()`) moves the pending tick to 100 ms instead of adding one. Each tick also schedules its successor first, so an exception inside a tick no longer ends the monitor for the rest of the page session (before, it did). vaft only

### Tests
- 453 checks: the real `monitorPlayerBuffering` with fake timers — one chain, still one pending tick and 10 ticks per 6 s after 10 tab returns, the 100 ms tick on return, the 3× delay in a hidden tab, and a chain that survives an exception. With the upstream scheduling the same simulation showed 6 parallel chains.

## v68.12.0 (2026-11-11)

### Added
- **Player error recovery** — field log (v108, 1440p HEVC stream): at ad start the worker moved the player onto the AVC variant list with a soft reload (`Reloading Twitch player (soft)` at 12:15:51.017). 6 ms later the player itself failed: `Player stopping playback - error Player:2 (ErrorNotSupported code 0 - No playable format)`, and Twitch showed `This video is either unavailable or not supported in this browser. (Error #4000)`. The hard `early` reload the worker requested 390 ms later was dropped without a log because the player was paused, and nothing else acts on a paused player, so it stayed dead until the page was reloaded. `checkPlayerErrorRecovery()` (buffer monitor) now watches for Twitch's error overlay (`#1000`/`#2000`/`#3000`/`#4000`). If it has been up for 2 s and vaft reloaded the player in the last 60 s or is blocking an ad break, it replaces the player once with a hard reload and a new access token (`ReloadPlayer` kind `error-recovery`, which is allowed to act on a paused player). Limits: 15 s between attempts, two per 10 minutes, then one `giving up` line. Errors unrelated to vaft are logged and left alone. Opt-out: `twitchAdSolutions_errorRecovery='false'`. vaft only

### Debug Logging
- The codec reload at ad start had no log line of its own. The worker now logs `Current variant uses an enhanced codec (hevc, 2560x1440) — reloading the player onto the AVC variant list` and sends the reload as kind `codec-swap` (still a soft reload, as upstream).
- `Reloading Twitch player (hard|soft)` is followed by the kind (`— early`, `— codec-swap`, `— error-recovery`, …).
- `Player error #4000 shown — last vaft reload: 0.4s ago (soft, codec-swap), ad break: yes` on the first sighting of an error overlay.
- `Reload request (early) ignored — player is paused` when a reload request is dropped (rate-limited to one per 5 s).

### Not changed
- The cause of `No playable format` on the soft codec reload is not known yet (the placeholder segments were ruled out: the error came 380 ms before any was delivered). The reload stays soft; the new log lines show whether it fails every time on HEVC/AV1 streams.
- ryanbr/TwitchAdSolutions is still at v68.5.7; nothing to port.

### Tests
- 437 checks: error overlay detection, the recovery plan (limits, giving up, opt-out, unrelated errors), the check as the buffer monitor runs it, and the real `doTwitchPlayerTask` with a mocked player (dropped `early` reload on a paused player, `error-recovery` replacing it, `codec-swap` staying soft).

## v68.11.0 (2026-11-10)

### Fixed
- **Ads played after the player had been paused for 30 minutes** — field log (v107): a stream opened at 18:13, the player paused in a background tab, and at 21:02 an ad played on resume with `Untracked media playlist … | ad markers: stitched-ad, twitch-stitched (ADS NOT BLOCKED) | tracked variant URLs: 0` and `Ad watchdog — Twitch ad UI visible, vaft saw NO ad break`. The ad was marked normally; vaft no longer knew the playlist. `pruneStreamInfos()` runs every 5 minutes and dropped every stream that had not been polled for 30 minutes. A paused player polls nothing, but it keeps its variant URLs and resumes with them, so after the prune `processM3U8` passed the playlist through unfiltered for the rest of the page session. A stale stream is now pruned only while another stream in the same worker is being polled (the user moved on to another channel); a paused player keeps its stream registered. vaft only

### Added
- **Player reload when an unknown playlist carries ads** (`UntrackedReload`, fork default on) — safety net for any other way the stream registration can get lost. When a live playlist that vaft does not track carries ad markers, the worker asks for one hard player reload (`ReloadPlayer` kind `untracked-ads`, handled like `worker-recovery`: it replaces a healthy player and refreshes the token). The new media player instance requests the master playlist again through `hookWorkerFetch`, which registers the stream, and the ad is blocked from then on. Limits: one reload per 30 s and two per 10 minutes, then a single `giving up` line. Logs `Untracked playlist carries ads — reloading the player …`. Opt-out: `twitchAdSolutions_untrackedReload='false'`. vaft only

### Tests
- 371 checks: `pruneStreamInfos` (paused stream kept, left streams pruned), `planUntrackedAdReload` (limits, giving up, opt-out), the untracked branch of `processM3U8` end to end, `isRecoveryReloadKind`.
- New check on the worker blob template: every function serialized into it (`${name.toString()}`) is declared and every injected option exists in `declareOptions`. A missing one is a `ReferenceError` when Twitch constructs its worker, which no syntax check sees.

## v68.10.3 (2026-11-09)

Result of a review of all fork changes (68.6.0-68.10.2).

### Fixed
- **Backup playlists numbered below 0 at prerolls** — at a preroll the native playlist is numbered from 0 with 3 segments while the backup carries 14, so `AlignBackupSequence` shifted the backup onto negative numbers (field logs: `backup 957..970 → -11..2`, `backup 13..26 → -11..2`). `#EXT-X-MEDIA-SEQUENCE` is a non-negative integer in HLS; what a player does with `-11` is undefined. `shiftMediaSequence()` now drops the oldest segments that would land below 0 (with their `PROGRAM-DATE-TIME`), which leaves exactly the segments that line up with native (`0..2`), keeps at least one segment and counts a dropped `#EXT-X-DISCONTINUITY` into `#EXT-X-DISCONTINUITY-SEQUENCE`. The log line says how many segments were dropped. vaft only
- **A Twitch re-mute could be taken for the user's mute** — `trackUserMuteIntent()` treated a mute within 1.5 s of any click or keypress as the user's, including typing in chat and vaft's own pre-mute at the start of a hard reload. Either marks the player as "muted by the user" and switches off the silent re-mute recovery, so the stream could stay muted after an ad break. Only input aimed at the player counts now (click, drag or wheel on the player, keys pressed outside text fields), vaft's own pre-mute is ignored, and dragging the volume slider is tracked for the whole drag. vaft only

### Changed
- **Ad watchdog output** — requests are grouped by host (`host ×count: /path , /path (+N more paths)`, most recent host first) instead of listing 25 single URLs, so a busy chat (emote images) or a run of video segments cannot push the interesting hosts out; the main-thread buffer holds 300 entries instead of 100. The worker request list is now asked from the player's own worker (`player.core.worker`) when it is hooked; before, the request went to the most recently constructed worker, which is not necessarily the player's. vaft only
- `noteUntrackedPlaylist()` ignores VOD and ended playlists, which are never tracked and would only use up the 5-URL log budget. vaft only
- Comments that the fork's helper functions had separated from their functions are back in place. No code change.

### Tests and CI
- **The two vaft files are compared in CI** — `tests/scripts.js` tokenizes `vaft.user.js` and `vaft-ublock-origin.js` and fails `npm test` on any code difference beyond the known upstream ones (host check line, comments, two log strings). Until now the pair was only compared by hand. 303 checks.
- New `npm run syntax` (`tests/syntax.js`) parses all ten shipped scripts, including the two `twitch-brave-fix` files that are release assets but were never syntax-checked; both workflows use it instead of two copied shell loops.
- Release workflow: the version commit and the tag are pushed atomically (a failed tag push for v68.10.0 had left a version commit without a tag); the release is published with GitHub's own `gh` CLI instead of a third-party action holding the write token; the version string is validated and passed to the shell through the environment. `validate.yml` runs with a read-only token.

## v68.10.2 (2026-11-09)

### Fixed
- **Ad watchdog used up its log on a false positive** — field log: right at page load, with the player still paused and without a source, the watchdog reported `element [data-a-target="ax-overlay"] ""`. That empty element stays on screen, so the once-per-appearance log was spent and never re-armed, and a real ad later in the session would not have been reported. `ax-overlay` is removed from the selectors, and every selector match now needs visible text (Twitch's ad label and countdown always have some). The main-thread request log also includes loads from before the first check now (`PerformanceObserver` with `buffered: true`). vaft only

## v68.10.1 (2026-11-09)

### Debug Logging
- **Untracked media playlists** — field log: after the preroll at 21:18 vaft logged nothing for four hours while two midrolls with Twitch's ad UI played in the stream's own `<video>` (fed via `srcObject`, i.e. through the player worker). The player worker was hooked (the unhooked-worker check stayed silent) and neither `Possible missed ad` nor a CSAI request was logged. One path in `processM3U8` is completely silent: a media playlist whose URL is not in `StreamInfosByUrl` is passed through unfiltered, ad segments included. That happens when the player got its variant URLs from a master playlist vaft never parsed. New worker-serialized `noteUntrackedPlaylist()` logs `Untracked media playlist — <host/path> … | ad markers: …` on the first sighting of each such URL (max 5 per worker) and `Untracked media playlist carries ads (NOT BLOCKED)` at most every 30 s while it carries ad markers. Query strings are never logged. Logging only. vaft only

## v68.10.0 (2026-11-09)

### Debug Logging
- **Ad watchdog** — field reports: midrolls with Twitch's ad UI (`<channel> is taking an ad break; stick around to support the stream! Ad (0:02)`, stream audio gone) played while vaft logged nothing at all, so the path the ad took could not be reconstructed afterwards. The buffer monitor now checks whether Twitch's ad UI is visible (ad label / countdown attributes, with a text fallback inside the player for `taking an ad break` / `Ad (m:ss)`). Once per appearance it logs three or four `Ad watchdog —` lines: whether vaft saw an ad break, the matched element and its text, whether the player worker is hooked; every `<video>` (source host, or `srcObject` type for MSE-in-worker playback) and visible `<iframe>`; the hosts and paths requested in the last 30 s on the main thread (`PerformanceObserver`) and in the hooked worker (new worker-serialized `describeRequestUrl()`, ring buffer `RecentWorkerRequests`, fetched via a `GetRecentRequests` message). Query strings and fragments are never logged. Read-only: nothing is hidden, reloaded or blocked. vaft only

## v68.9.2 (2026-11-08)

### Tests
- **Unit tests run against the shipped scripts** — `tests/test.js` used hand-copied snapshots of the functions it tested, so it never exercised the real code and had drifted (it still asserted that `twitch-trigger` is not an ad signifier, which upstream changed). New `tests/scripts.js` parses `vaft.user.js` and `vaft-ublock-origin.js` with acorn and evaluates the named declarations in a `vm` context (worker functions after `declareOptions(globalThis)`, like the worker blob). Every suite runs against both formats; a deliberate one-line change in only one file fails only that file's run. 174 checks, including new ones for the fork features: backup sequence alignment with the offsets from the field logs (+11, +14, 0, 0, −968), unhooked-worker recovery (one player reload, then one page reload, the 10-minute guard and the opt-out) and user mute intent.
- `package.json` with acorn as the only dev dependency; CI and the release workflow use `npm ci`, `npx acorn` and `npm test`.

### Changed
- `AlignBackupSequence`: the offset computation and the sequence shift moved from inline code in `processM3U8` into the worker-serialized helpers `getBackupSequenceOffset()` and `shiftMediaSequence()` so they can be tested. Same behaviour and log line. vaft only

## v68.9.1 (2026-11-06)

### Fixed
- **A deliberate mute was undone after ad breaks** — field log: `Hard reload backstop unmute fired — element was still muted at 5500ms (initial: already-muted on entry — recovering from silent Twitch re-mute)` right after a post-ad hard reload, while the user had muted the stream themselves. `RecoverFromSilentMute` treats any mute on entry to a hard reload as Twitch's silent re-mute once vaft has unmuted at least once in the session, which is true after the first ad break. New `trackUserMuteIntent()`: a mute or unmute of the player `<video>` within 1.5 s of a click or keypress (Twitch's mute button, the `m` key) is recorded as the user's choice (`playerBufferState.userMuteIntent`), and the recovery is skipped while the user wants it muted. Mutes without user input (Twitch's own) are still recovered. Logs `User muted the player` / `keeping it muted`. vaft only

## v68.9.0 (2026-11-02)

### Fixed
- **Unhooked worker: fall back to a page reload** — field log: vaft loaded (`vaft v100 loading`) without any `Worker intercepted` line, the unhooked-worker check fired, and both `'worker-recovery'` player reloads left the worker unhooked (`still not hooked after 2 reloads`); a midroll then played. A player reload only helps when Twitch constructs the new worker through `window.Worker`; once Twitch's player code holds the native constructor from before vaft replaced it, every new worker bypasses the hook. Now: one player reload, then `tryUnhookedPageReload()` reloads the page once (guarded by a sessionStorage timestamp: at most once per 10 minutes per tab, so an injection that keeps losing the race cannot loop). Opt-out: `twitchAdSolutions_unhookedPageReload='false'`. vaft only

## v68.8.1 (2026-11-01)

### Debug Logging
- **Missed-ad diagnostics** — field report: a midroll with countdown played mid-stream in the foreground while the worker was hooked (`Worker intercepted` + `hookWorkerFetch` at page load) and vaft logged nothing for it. Two candidates, both silent until now: an SSAI marker `hasAdTags()` does not know, or a client-side (CSAI) ad whose request fell between the first and tenth logged one. (1) `processM3U8` now logs `Possible missed ad` when a native playlist without a known signifier carries segment titles other than `live` (Twitch titles ad segments after the ad source, e.g. `Amazon|<id>`, `DCM|<id>`), with the titles, all DATERANGE classes and the discontinuity count; rate-limited to once per 30 s per stream. (2) Every CSAI ad request is logged now, not just the first and every tenth, so its timestamp can be matched against an ad that played without `Ad detected`. Logging only. vaft only

## v68.8.0 (2026-10-31)

### Fixed
- **10-30 s freeze at ad start when the backup playlist is numbered below the native one** — the v68.7.x diagnostics pinned it down. Switches whose backup carried the same media-sequence numbers as native (`seq 9009..9022` on both) played through without a stall. Switches where the numbering differed (backup `10630..10643` vs native `10640..10654`; backup `11169..11182` vs native `11182..11196`, newest PDTs within 1.4 s) stalled: the player appended nothing after the swap, drained its 1-2 s buffer and sat at `readyState` 2 with 0 decoded frames for the remaining 17-18 s of the 20 s window. The player keys segments by media sequence, so a lower-numbered backup looks already played until its numbers pass native. New option `AlignBackupSequence` (fork default on): at each backup switch the offset between both numberings is fixed by matching the newest segments via `PROGRAM-DATE-TIME` (rounded down, so the first new backup segment overlaps rather than leaving a gap), and `#EXT-X-MEDIA-SEQUENCE` / `#EXT-X-TWITCH-LIVE-SEQUENCE` of every backup poll in that break are shifted by it. Logs `Aligning backup media sequence by +N`. Opt-out: `twitchAdSolutions_alignBackupSequence='false'`. vaft only

## v68.7.3 (2026-10-31)

### Debug Logging
- **Switch diag logs media-sequence ranges; playback diag window 12 s → 20 s** — second field run: at an ad start whose backup playlist ended 0.9 s behind the native one, the player appended no new media after the swap. The buffer drained from 3.5 s to 0 over ~5.5 s, then playback stalled (`readyState` 2, 0 frames) past the end of the 12 s window (`frozen 6.50s`). The earlier break with an aligned backup (`+0.0s`) did not stall. To test whether IVS orders segments by sequence number (a backup numbered below the native playlist would look already played), `Switch diag` now prints `seq first..last` and the discontinuity sequence of both playlists, and the sampler runs 20 s. Logging only. vaft only

## v68.7.2 (2026-10-31)

### Debug Logging
- **Playback diag counts decoded video frames** — first field run of the v68.7.1 diagnostics: the backup playlist was aligned with the native one (`+0.0s`), and the playhead never stopped at ad start (`frozen 0.00s`, readyState 4, ~2.2 s buffered throughout), although a ~5 s freeze is reported at every break start. The playhead follows the audio clock, so a frozen picture with running audio is invisible to it. The sampler now also reads `getVideoPlaybackQuality().totalVideoFrames`: the summary reports how long the picture stood still while the playhead moved, and each trail sample carries the frames decoded since the previous sample (`/fN`). Logging only. vaft only

## v68.7.1 (2026-10-31)

### Debug Logging
- **Ad-start freeze diagnostics** — field report: with `LowQualityFirst` the 360p backup is committed ~0.2 s after `Ad detected` (warm cache), yet playback freezes ~5 s at the start of every break. Two logs to find where the time goes: (1) `Switch diag` (worker, once per backup switch) compares the committed backup playlist with the native one — segment count and newest `PROGRAM-DATE-TIME` of each, plus the offset between them; a backup whose newest segment lies behind the native one forces the player to wait for new segments. (2) `Playback diag` (main thread) samples the player `<video>` every 250 ms for 12 s after each ad-start and ad-end transition and logs total and longest freeze, when the playhead moved again, the smallest buffer ahead, and a compact readyState/buffer trail. Logging only — no behaviour change. vaft only

## v68.7.0 (2026-10-31)

### Changed
- **Ad breaks go straight to 360p (`LowQualityFirst`, default on in this fork)** — field log: all four Source backup types (site, popout, mobile_web, embed) were ad-laden; each was committed, then flagged `also has ads` ~6 s later, so the first break of a page session froze for ~30 s before the autoplay (360p) backup won. `FastAutoplayFirstTry` only helps from the second break on. `LowQualityFirst` moves `autoplay` to the front of the backup order on every break, so playback continues at 360p with sound immediately; Source types remain as fallbacks if autoplay is ad-laden. No periodic Source re-probe in this mode. Opt-out: `twitchAdSolutions_lowQualityFirst='false'`. vaft only

## v68.6.0 (2026-10-31)

### Fixed
- **Ads played unblocked when the player started before vaft loaded** — the userscript manager does not guarantee `document-start`, so on some page loads Twitch constructed its player worker before `hookWindowWorker()` replaced `window.Worker`. That worker never ran `hookWorkerFetch`, so no ad break was ever detected and every SSAI ad played for the rest of the page session; the only symptom in the log was a missing `Worker intercepted` line. The buffer-monitor tick now checks whether the active player's worker (`player.core.worker`) is one vaft hooked (tracked in a `WeakSet`). If it is not and playback has run for 5 s, the player is hard-reloaded once with the new reload kind `'worker-recovery'` (new media player instance + token refresh, bypassing the healthy-player skip), so Twitch constructs a new worker through the hooked constructor. Capped at 2 reloads per page load, skipped while paused, hidden or in PiP. Logs `Player worker was created before vaft loaded` when it fires. Mirrors GosuDRM/TTV-AB 25.0.2. vaft only

### Changed
- **Fork switched to ryanbr/TwitchAdSolutions as code base** — scripts imported at v68.5.7 with full history. Userscript `@namespace`, `@updateURL` and `@downloadURL`, README links and the release workflow now point to `Helli24/TwitchAdSolutions`, so installed scripts update from this repository only. Issue numbers in the entries below refer to ryanbr/TwitchAdSolutions.

## v68.5.7 (2026-08-27)

### Debug Logging
- **CSAI ad requests are now counted, split by whether vaft saw a break** — the `edge.ads.twitch.tv` detection was a once-per-session latch: one line per ad type, then silence for the rest of the session. It told you CSAI *exists*, not how much of it there is, and it could not surface the case that matters — an ad request arriving while the m3u8 carried no ad markers at all, so no break was detected, nothing was stripped, no backup was searched, and nothing else reached the log. Those are ads vaft is structurally blind to, and there was no way to tell how many there were. Requests are now counted per ad type and split on whether a detected break was in progress (`playerBufferState.inAdBreak`, already maintained from the worker's banner messages), logging the first and every tenth with both running totals and the channel on each line, so the ratio is readable from any single line of a session dump. Field-motivated: a `CSAI ad request detected — type: midroll` line was observed on `winton_ow2` with no `Ad detected` following it anywhere. Logging only — no behaviour change on any path. vaft only; video-swap-new and strip carry the same CSAI hooks but have no `playerBufferState`, so they cannot classify in-break vs not and keep the latch.

## v68.5.6 (2026-08-27)

### Added
- **Separate Twitch video ads beside the player and in chat are now hidden** — since ~July 2026 Twitch renders standalone `<video>` ad elements next to the stream and in chat (the "second player with a Play-ad button"). They are delivered *outside* the m3u8, so neither segment stripping nor backup-swapping touches them. The existing `hideTwitchAdOverlays()` tick now also matches `<video>` elements whose source is on the Amazon ad CDN (`media-amazon.com`) and hides, mutes and pauses them — a `display:none` `<video>` still plays audio. Matching is on the ad-CDN host alone, which cannot false-positive on the live stream: MediaSource always gives the primary player a `blob:` URL. The player-owned element is skipped as a second independent guard, and recycled elements are restored when their source is no longer an ad. **Known limitation:** page-context scripts cannot reach cross-origin iframes, so if Twitch renders these ads inside an iframe this guard will not see them — unconfirmed either way. Mirrors GosuDRM/TTV-AB v12.0.1–12.0.8. vaft only (#249)

### Fixed
- **Video lookups no longer resolve to an ad element** — `document.querySelector('video')` returns the *first* `<video>` in the DOM, which since the change above can be a side or chat ad. Five sites relied on it, including the unmute after a hard reload, the silent-re-mute backstop predicate, and both drift-correction paths — so mute and `playbackRate` work could land on an ad element, or be skipped because of one, instead of reaching the real player. All five now go through a `getPlayerVideoElement()` helper that skips elements the ad guard has marked. vaft only (#249)
- **The ad-element marker never registered** — `dataset.tasAdHidden` was assigned `''`, which `dataset` reads back as the empty string and is therefore falsy. The once-only log deduped nothing and fired on every buffer-monitor tick, the restore-recycled-`<video>` branch was unreachable dead code (a recycled element would have stayed hidden and muted permanently), and the guards that consulted the marker never guarded. Assigns `'1'`. vaft only (#249)
- **AV1 streams never reloaded onto the AVC swap playlist** — v68.5.0 added AV1 (`av0*`) to the ModifiedM3U8 build on the *master*-playlist side, but the *media*-playlist reload trigger still matched only `hev`/`hvc`. A native-AV1 stream therefore built the AVC swap and then never switched to it, playing AV1 straight into the strip path — the exact black screen v68.5.0 set out to fix, on the other enhanced family. The trigger now covers both families; `isHevc`/`stripHevc` renamed `isEnhanced`/`stripEnhanced` since the names no longer described what they gate. `SkipPlayerReloadOnHevc` keeps its name and now gates both. vaft only
- **A worker blob already carrying our hooks is no longer re-injected** — the Twitch-worker test accepts any `blob:` URL whose origin is twitch.tv, which includes the blob vaft creates itself. If such a URL re-entered the constructor — most plausibly another `Worker` wrapper delegating through, which happens when more than one Twitch ad blocker is active — the hooks were installed a second time on top of the first: duplicate `hookWorkerFetch`, duplicate m3u8 processing, duplicate `UpdateAdBlockBanner` messages. The already-fetched worker source is now tested for our own marker and passed through untouched when it matches. Prophylactic — no field report behind it. Applies to vaft, video-swap-new and strip. Prior art: GosuDRM/TTV-AB 16.2.3/16.2.4 (GosuDRM/TTV-AB#63)
- **iOS/iPadOS stayed pinned at 360p after an autoplay escape-hatch break** — `setSrc()` took `isNewMediaPlayerInstance` and `refreshAccessToken` from the same flag. On Apple touch devices `iosSoftReload` forces that flag false to keep the media element user-gesture-blessed (the v68.4.0 black-screen fix), which also silently dropped the token refresh. An `'early'` reload after an autoplay commit relies on that refresh to leave the autoplay-scoped 360p variant ladder; since `'early'` is always downgraded on iOS and `'post-ad'` is soft by definition, nothing refreshed the token again. The refresh now follows the requested reload kind, independent of whether the media instance is recreated — so the gesture blessing is preserved and Source quality can still be restored. The `setSrc` teardown-pause filter is armed on the same path, so the swap cannot be misread as user pause intent. **Desktop is bit-for-bit unchanged.** vaft only
- **A master-playlist variant without a `CODECS` attribute no longer throws** — the codec tests dereferenced `element.Codecs.startsWith(...)` directly, and `CODECS` is optional on a `STREAM-INF` line while the entry is recorded whenever `RESOLUTION` is present. All four codec checks now go through the `videoCodecFamily()` classifier already used in the testing scripts, and `Codecs` gained the `|| ''` fallback its `Audio`/`Video`/`Subtitles` neighbours already had. Also corrects two classification bugs that did not throw: the check was case-sensitive and only ever inspected the start of the whole attribute, so an audio-first `CODECS` value classified as non-AVC. Twitch emits video-first, lowercase prefixes and always includes `CODECS`, so this is hygiene and parity with the testing scripts rather than a fix for anything observed in the field. vaft only

## v68.5.1 (2026-07-23)

### Fixed
- **Audio left muted when the hard-reload pre-mute lands on a different `<video>` element** — the pre-mute sets `muted = true` on `document.querySelector('video')`, but `restore()` and the 5500ms backstop **re-query** `document.querySelector('video')` rather than reusing that reference. The re-query is deliberate and necessary (`setSrc({isNewMediaPlayerInstance:true})` replaces the element, so the original reference is dead), but it returns whichever `<video>` is *first in the DOM* — not necessarily the one that was muted. When those diverge, vaft unmutes one element and leaves its mute on another, so the video actually being watched stays silent. Two things make the mismatch likely now: Twitch has started rendering **extra `<video>` elements** for its new separate side/chat video ads (see #249), so `querySelector('video')` can resolve to an ad element; and **Firefox's Picture-in-Picture is browser-native and never sets `document.pictureInPictureElement`**, so the PiP reload-guard in `doTwitchPlayerTask` silently never fires there — Firefox PiP users get the hard reload (and therefore the pre-mute) that Chrome PiP users are shielded from, which is why it surfaced as "randomly muting while in PiP mode". Fix: `restore()` and the backstop now also clear the mute on the element that was *actually* pre-muted, if it is still connected and still muted. Gated on `wasInitiallyUnmuted` so it only ever clears a mute vaft itself set — it can never unmute an ad video — and it is a no-op on the normal hard-reload path, where the old element is disconnected. Emits an explicit `cleared leaked pre-mute` debug line so the leak is visible in field logs. Does **not** attempt to detect Firefox PiP (not reliably possible from page context); this only guarantees audio is never left muted. vaft only (#248, #253)

## v68.5.0 (2026-07-23)

### Added
- **Post-break video-wedge recovery** — detects the "audio running, video frozen after an ad break" wedge (most often noticed after switching tabs and coming back): the playhead keeps *advancing* because the audio clock is alive, while the decoder stops emitting new frames — a signature that the existing `currentTime`-based freeze checks are structurally blind to (they only catch a playhead that *stops*). A bounded watch is armed on the ad→no-ad transition; each buffer-monitor tick where `currentTime` advanced but `getVideoPlaybackQuality().totalVideoFrames` did not counts as evidence, and sustained evidence escalates a pause/play nudge, then a hard reload if it recurs. Reload-boundary frame-counter resets are treated as a re-baseline (not a false wedge), and a few healthy frame ticks disarm the watch. Mirrors GosuDRM/TTV-AB v12.0.0. Default on; disable via `twitchAdSolutions_disablePostBreakWedge='true'`. vaft only (#251)

### Fixed
- **AV1 enhanced-stream ad-break black screen** — the HEVC codec-swap put AV1 (`av0*`) in its *safe* swap-target pool and only triggered when an `hev`/`hvc` variant was present, so a native-AV1 1440p "enhanced" stream never had its codec rewritten and could go black for the entire ad break — and a HEVC stream could even be swapped *to* an equally-undecodable AV1 variant. AV1 is now classed as "enhanced" alongside HEVC: swap targets are AVC-only, and *any* enhanced variant (HEVC or AV1) triggers the swap. Enhanced-only streams (no AVC to swap to) are left untouched, matching the upstream all-enhanced short-circuit. Mirrors GosuDRM/TTV-AB v12.0.9 (`_isEnhancedCodecString` / `_stripHevcBackupVariants`, issue GosuDRM/TTV-AB #47). Pure correctness fix — no new flag; the existing `SkipPlayerReloadOnHevc` opt-out still gates the swap. vaft only (#251)
- **Desktop post-ad black-screen + play-icon stall on no-strip breaks** — issue #129. When an ad break stripped *no* segments (a `BackupSwapFirst` CSAI swap), nothing was injected into the MediaSource, yet the post-ad reload still ran as a *hard* reload — re-instantiating the media element and producing the desktop black frame + native play-icon teardown some users report. The post-ad reload now uses a soft reload (`kind: 'post-ad'`) on no-strip breaks and keeps the hard reload (`kind: 'early'`) only when strip activity (BLANK_MP4 / recovery injection) actually needs the MediaSource flush; mid-break freeze/gap escapes are unaffected (they still hard-reload). Default on; opt out via `twitchAdSolutions_softReloadNoStrip='false'`. vaft only (#251)

## v68.4.0 (2026-06-06)

### Fixed
- **Buffer monitor no longer backs off during an active ad break on a hidden tab** — the visibility-aware backoff polls the buffer monitor 3× slower when the tab is hidden (to save CPU on backgrounded tabs). That backoff now skips while `playerBufferState.inAdBreak` is true, so stall detection stays at full cadence during the recovery-critical window (backup search → reload) even on a backgrounded tab. Motivated by issue #129 (Firefox): a break starting on a hidden tab could leave the stream "stuck loading" until the user refocused the tab, because recovery polling had dropped to 3-9s. **Workaround, not a full fix** — the deeper cause is browser-level hidden-tab timer clamping + media/network deprioritization, which a page-context script can't override; this just removes vaft's own compounding backoff during the window that matters. Negligible cost (faster polling only while hidden *and* mid-break). N=1 field signal — shipping as a low-risk hardening that's also defensible on its own merits (don't throttle stall detection during an ad break). vaft only — video-swap-new has no visibility-aware backoff to gate (#237)
- **Post-ad re-entry stale-snapshot guard** — the all-segments-stripped recovery path serves `LastCleanNativeM3U8` (a <1.5s-old full-playlist snapshot) to prevent a black screen when stripping empties the playlist. On a *consecutive* ad break that re-enters within the 8s post-ad reload window, that snapshot can straddle the end-of-break hard reload and replay stale content from the previous break's clean tail. Now gated behind `!recentReloadReentry` (`streamInfo.LastPlayerReload` within 8s — reusing the same primitive vaft's existing HEVC reload-loop guard keys on): during the re-entry window the snapshot serve is skipped and the path falls through to the per-segment recovery cache, which is rebuilt from the current break's polls. Mirrors GosuDRM/TTV-AB v9.1.3 (`_isRecentPostAdReentry` gate on the cached-native serve). No field signal of the replay in vaft yet — preemptive defense-in-depth; vaft's 1.5s snapshot-freshness gate already bounds exposure far tighter than TTV-AB's 8s continuation window. vaft only — video-swap-new has the identical serve path but never assigns `streamInfo.LastPlayerReload` (its reload timestamp lives in main-thread scope, unreachable from the worker-serialized strip path), so the guard isn't cleanly applicable there without additional worker plumbing (#236)
- **iOS/iPadOS ad black-screen — soft reload instead of hard** — a hard reload re-instantiates the media element (`setSrc isNewMediaPlayerInstance`), which iOS/iPadOS treats as not user-gesture-"blessed" → `play()` is rejected → black frame + native play icon the user must tap, and re-firing it churns the element ("unable to hit play"). Surfaces on iPadOS in particular, where Twitch runs the MSE pipeline vaft hooks. On Apple touch devices, `'early'`/post-ad reloads now downgrade to soft (`hardReload = reloadKind === 'early' && !iosSoftReload`) so the existing blessed element is reused and resumes without a tap. Detection covers iPhone/iPad/iPod and the iPadOS-13+ desktop-UA masquerade (`navigator.platform === 'MacIntel' && maxTouchPoints > 1`; real Macs report 0). **Desktop is unaffected** — `iosSoftReload` is false on every desktop, so the expression collapses to the original `reloadKind === 'early'`. Anti-churn is already inherent in release (the existing `if (wasPaused) return` bails on reload-while-paused). Opt-out / A/B lever: `twitchAdSolutions_iosSoftReload='false'` restores hard reload. Trade-off: soft reload skips the MSE-buffer flush, but on CSAI-only breaks (`stripped 0`, no BLANK_MP4) there's nothing to flush. vaft only (#238)

## v68.3.0 (2026-05-21)

### Detection Evasion
- **Ad spoofing default flipped on → off** — was previously on by default with a localStorage opt-out (`twitchAdSolutions_disableAdSpoofing='true'` to disable); now off by default with a localStorage opt-IN (`twitchAdSolutions_disableAdSpoofing='false'` to re-enable). Rationale: convergent signals that the spoof's always-100%-watched + audible + visible beacon pattern (fires before a human would plausibly have watched the ad) may itself fingerprint as anomalous in Twitch's anti-adblock heuristics — silent fingerprinting that vaft's `GQL response status` surveillance line (which only catches loud rejections) cannot detect. Field signal: a Twitch ad overlay with countdown reached the user during an ad break on `warn` while spoofing was on, despite full vaft pod coverage and 100% Twitch acceptance of the spoof beacons — though the precise mechanism by which the spoof would drive overlay rendering is unverified (Twitch's player UI is driven by local m3u8 ad-cycle tracking, not GQL response — but a server-side coupling is plausible). Convergent with the TTV-AB maintainer's hypothesis. Mechanism retained intact: users who want to A/B test or explicitly opt in can set `twitchAdSolutions_disableAdSpoofing='false'`. vaft only (#NN)

## v68.2.0 (2026-05-21)

### Performance
- **Backup-retry cooldown cut 15s → 5s** — the `FailedBackupPlayerTypes` lockout (`if (failedAt && (Date.now() - failedAt) < 15000)`) kept the backup search off a contaminated player type for 15s. In the universal CSAI-flip reality a type can become clean again within seconds, so the 15s lockout left the search avoiding a now-recovered type far longer than warranted, prolonging ad-break stalling. Reduced to 5s, porting the GosuDRM/TTV-AB v8.0.0 "reduced ad-induced stalling" tuning (`_getBackupPlayerRetryCooldownMs` 15000→5000) to vaft's equivalent lockout. **Deliberate latency/load tradeoff:** a 5s cooldown means an ad-laden type is retried ~3× more often → more token/m3u8 fetches → more pressure on the `ConsecutiveTokenFetchFailures` detection/rate-limit tripwire. Shipped *with* the cold/warm token-fetch instrumentation below specifically so the added cold-fetch load is visible in field logs and the tradeoff can be tuned or reverted against data. vaft-only mechanism (video-swap-new has no equivalent) (#NN)

### Diagnostics
- **Backup-search cold/warm cache cost instrumented** — the `Blocking ads (<type>) — backup found in Nms` log now appends `(cold cache: N token fetch[es])` or `(warm cache)`. A per-search local counter increments on the cold path (`isFreshM3u8` — the GQL `getAccessToken` round-trip is only taken when `BackupEncodingsM3U8Cache[type]` misses; it is skipped when the encodings are cached). This decomposes the ~4s stacked sequential backup-search walk seen in field logs into cold-cache-first-break vs warm steady-state, so the latency can be designed against real data rather than guessed. Pure observability — no behavioral or load change; the entangled backup-search loop is untouched. Companion to the cooldown cut above — makes its cold-fetch-load cost visible in field logs (vaft) (#NN)

## v68.1.0 (2026-05-18)

### Performance
- **Ad-completion spoof deferred off the playlist critical path** — `notifyAdComplete` ran synchronously inside the worker's m3u8 processing on every ad-laden poll. Its `matchAll` over the playlist + per-ad `parseAttributes` loop + 6× `JSON.stringify` delayed returning the modified m3u8 to the player, manifesting as ad-break stutter. Now wrapped in `setTimeout(…, 0)` so the playlist is returned immediately and the spoof runs next tick — the GQL beacons aren't time-critical so the one-tick delay is irrelevant to Twitch. Ported back from the GosuDRM/TTV-AB v8.0.0 field finding (their commit `68fad6c`, "defer ad spoofing beacons to next tick to prevent player stutter") on the same spoof code TwitchAdSolutions contributed upstream. `notifyAdComplete`'s own internal try/catch is unchanged (vaft) (#NN)

## v68.0.0 (2026-05-17)

### Detection Evasion
- **Ad-completion spoofing: full multi-ad pod coverage** — follow-up to the spoofing lift below. The spoof previously fired once at break-start, but Twitch only discloses each ad's `#EXT-X-DATERANGE` when that ad starts playing — so a 6-ad pod surfaced one ad per m3u8 poll and only ad #1 ever got spoofed (`1/6` observed in field logs on peach / hadi_ow). `notifyAdComplete` now runs on every ad-laden poll (not just the break-start transition) and dedups via a new per-streamInfo `SpoofedAdIds` set, so each ad in the pod is spoofed exactly once as its DATERANGE appears — full N/N coverage. `total_ads` now derived from the `X-TV-TWITCH-AD-POD-LENGTH` attribute (true pod size) instead of the per-poll visible-match count. `SpoofedAdIds` cleared at break end. `video_ad_pod_complete` now fires **once per pod** (attached to the ad that completes the true pod size) instead of per-ad — a real player sends one pod_complete; emitting it 6× for a 6-ad pod would itself be a fingerprint, and if the pod never fully surfaces it is correctly never sent. Log reports cumulative progress plus debug context: `Spoofed ad completion for N new ad(s) (M/POD pod) — roll: midroll, src: <primary|backup-player-type>, pod-complete: <yes|no>` — `src` surfaces the stream-swap ad-ID-mixing limitation (a pod spoofed across primary+backup shows src changing mid-pod); `pod-complete` confirms the single pod_complete fired explicitly instead of inferring it from the M/POD ratio. Hot-path optimised since `notifyAdComplete` now runs every ad-laden poll (~hundreds per long multi-ad break): early-return once the dedup set covers the pod (skips the per-match parse loop on every post-completion poll), and a cheap `^ID="..."` pre-extract gates the dedup check before the full `parseAttributes()` so already-spoofed ads aren't re-parsed each poll. Failure-mode + response-status surveillance unchanged (vaft) (#225)
- **Ad completion spoofing lifted from testing → release** — when an ad break is detected, vaft now fires the GQL ad-tracking beacons (`video_ad_impression`, `video_ad_quartile_complete` × 4, `video_ad_pod_complete`) that Twitch's player would have sent if the ad had played normally. Spoof completes the ad-tracking signal Twitch expects, mimicking a "normal viewer" session. RADS-token extracted from the stitched-ad DATERANGE line. Per-pod, fires once per ad break at detection. Failures swallowed (never blocks normal ad-block flow). Default on; set `twitchAdSolutions_disableAdSpoofing=true` to opt out (for A/B testing whether spoofing affects ad break duration or detection behavior). Has been running in testing scripts for months without issues (vaft) (#223)

### Behavior Changes
- **`FastAutoplayFirstTry` now default-on** — previously opt-in via `twitchAdSolutions_fastAutoplayFirstTry=true`. Field surveillance from 2026-05 (memory: `project_all_channels_csai_only_marked`) confirmed every observed channel ends every ad break with `stripped 0` — Twitch migrated to CSAI delivery while keeping SSAI markers, so the "real SSAI" channel class where Source-tier backups occasionally succeed appears to no longer exist. With Source-tier exhaustion on every break, the full probe loop wastes ~1.5-2s of buffering on every break before committing to autoplay 360p via the escape hatch — `FastAutoplayFirstTry` skips that loop when the prior break already exhausted Source-tier. Auto-reset semantics unchanged: if Twitch ever brings back non-ad-laden Source backups and one wins, `LastBreakUsedEscapeHatch` clears and the next break runs the full probe again. Set `twitchAdSolutions_fastAutoplayFirstTry=false` to force the legacy full-probe path on every break (vaft) (#222)

### Robustness
- **Fast-autoplay periodic re-probe** — companion to the default-on flip above. Once a channel hits fast-autoplay, vaft would otherwise never re-test Source-tier for the rest of the session — if Twitch ever reverses universal CSAI delivery mid-session, the user would stay on 360p until they switched channels or refreshed. New `FastAutoplayConsecutive` counter increments on each fast-autoplay win (autoplay committed without testing Source-tier). After 5 consecutive wins, the next break forces a full Source-tier probe to detect channel recovery. If Source-tier still all ad-laden → autoplay wins as last-resort, `LastBreakUsedEscapeHatch` re-asserts, counter resets, fast-autoplay resumes. If Source-tier wins → flag clears, normal iteration resumes. Costs ~1.5-2s of probe-loop once every ~5 breaks (~25-50min interval at typical break density). Logs `[AD DEBUG] Fast-autoplay re-probe — testing Source-tier after N consecutive fast-autoplay breaks (channel-recovery check)` when it fires (vaft) (#222)

## v67.0.0 (2026-05-14)

### Bug Fixes
- **Worker early-reload state wedged after main-thread healthy-skip** — when the main thread skipped a reload because the player was healthy (`Skipping reload — player healthy (readyState=..., playing, latency=...s)` path), it returned silently without notifying the worker. The worker's `EarlyReloadTriggered` / `EarlyReloadAwaitingResult` flags stayed set, blocking subsequent early-reload firings in the same break even if a later poll legitimately called for one. Now sends `postTwitchWorkerMessage('ReloadSkipped')` before returning; worker-side handler clears the flags on receipt and decrements `EarlyReloadCount` so budget is preserved. Mirrors the testing variant's behavior. Logs `[AD DEBUG] Reload skipped by main thread (player healthy) — early reload state cleared, can retry` when the worker clears (vaft) (#NN)

### Diagnostics
- **Hard reload backstop SKIPPED log** — when the 5500ms backstop sees the element still muted but `userPauseIntent` is set, it silently no-ops to preserve user mute intent. Previously this branch produced no log, making it indistinguishable from "backstop never armed" in field traces. Now logs `[AD DEBUG] Hard reload backstop SKIPPED — element muted at 5500ms but userPauseIntent set (likely false-positive pause event during MSE teardown — issue #200 follow-up)` so future stuck-mute reports can be diagnosed conclusively (vaft) (#NN)
- **Backstop unmute fired log includes initial-mute state** — `Hard reload backstop unmute fired — element was still muted at 5500ms` now annotated with `(initial: unmuted, we pre-muted)` vs `(initial: already-muted on entry — recovering from silent Twitch re-mute)` to immediately distinguish the standard pre-mute path from the issue #200 recovery path in logs (vaft) (#NN)

## v66.2.0 (2026-05-14)

### Detection Improvements
- **Offline / channel-ended m3u8 shape detector** — log once per stream when the m3u8 transitions to a final shape (`#EXT-X-ENDLIST` present, no `#EXTINF:` segments). Distinguishes natural broadcast end from possible Twitch detection responses where the access token suddenly returns no segments. Helps disambiguate "is the stream really over?" from "did Twitch revoke our session mid-watch?" in field logs (vaft + video-swap-new) (#209)
- **Consecutive token-fetch failure tracker** — count consecutive failures across the backup player-type fetch loop (HTTP non-200, GQL response missing `streamPlaybackAccessToken`, exception during fetch). When the streak reaches 3+ — meaning none of the configured player types produced a usable Usher m3u8 in a single backup-search cycle — log once with the count. Resets to zero on the next Usher 200. Captures the signal for detection / integrity-rotation / rate-limiting events that previously only surfaced as generic "Found ads, switch to backup" timing anomalies or a silent fallthrough into autoplay (vaft + video-swap-new) (#209)

### Robustness
- **5s timeout on worker → main GQL fetch path** — `handleWorkerFetchRequest` (main-thread bridge for worker GQL requests: `getAccessToken` PlaybackAccessToken queries + ad-spoof beacons) previously had no explicit timeout, relying on the browser's default ~30s. If Twitch's GQL endpoint hangs, the worker's backup-search loop blocks on a single iteration for the full ~30s, manifesting as multi-second player freezes during ad breaks. `AbortController` with 5s timeout: well above normal Twitch GQL response (<1s typical) but bounds the worst-case wait. `AbortError` flows through the existing catch path → returns to the worker as a fetch error → `FailedBackupPlayerTypes` 15s lockout naturally kicks in, backup search continues to next type. Logs `'GQL fetch timeout (5s)'` to disambiguate from generic fetch failures (vaft + video-swap-new) (#217)

### Bug Fixes
- **Recover from silent Twitch re-mute across hard reloads (issue #200)** — field-confirmed via Tgod1991's v637 testing log: after vaft successfully unmutes a hard reload, Twitch can silently re-mute the element between ad breaks (after the existing 5500ms backstop window has expired). Previously, the pre-mute block's `if (v && !v.muted)` guard skipped setup entirely when the element was already muted, leaving AFK users with persistently-muted streams. New `vaftEverUnmuted` session flag tracks whether vaft has ever unmuted this session; combined with `RecoverFromSilentMute=true` default, the pre-mute / restore / backstop pipeline now also engages when `v.muted=true` *and* vaftEverUnmuted is true — strong signal of Twitch's silent re-mute pattern rather than user-initiated mute. First-session-mute users have vaftEverUnmuted=false → backstop never engages → mute respected. `weJustPaused` is set before `setSrc` so the pause-listener filters out the MSE-teardown pause event Twitch dispatches on the old `<video>` (without this, `userPauseIntent` could falsely flip to true during the reload, blocking the backstop's unmute). Disable via `twitchAdSolutions_recoverFromSilentMute=false` for users who deliberately mute mid-session (vaft) (#219)

## v66.1.0 (2026-05-09)

### Bug Fixes
- **Buffer-stall trigger cascading on thin-but-functional buffer at live edge** — field log on v66.0.0 captured a 4-fire cascade of `Attempt to fix buffering` on a heavy SSAI-uniform / autoplay-360p watch session. All four fires had `bufferDuration` legitimately under the 1s `PlayerBufferingDangerZone` (0.866 / 0.798 / 0.924 / 0.290) — PR #199's AND check was correctly identifying real momentary stalls (positionFrozen + thin buffer), but the pause/play "fix" interacts destructively with Twitch's playback-monitor: after the pause/play, Twitch responds with `Play - moving to buffered region 0.04xxx`, snapping the player back to near-zero on the new buffered region. Each cycle's currentTime ends up *lower* than the previous (`17.2 → 15.6 → 13.1 → 7.6` across 4 fires in 38s). Lowered `PlayerBufferingDangerZone` from 1 → 0.5 to restrict firing to truly-drained buffer (<0.5s) where pause/play recovery is unambiguously beneficial. The 0.5-1s "thin but functional" range now self-recovers without our intervention. Three of the four cascade fires above would now be skipped; the remaining 0.290 fire is a single intervention with no follow-up cascade (vaft) (#208)

## v66.0.0 (2026-05-09)

### Bug Fixes
- **Pre-mute restore on hard reload still left users muted on Edge** — followup to PR #201 in v65.4.0. Field reports on issue [#200](https://github.com/ryanbr/TwitchAdSolutions/issues/200) confirmed the regression was *reduced* but not eliminated: Edge's MSE init occasionally exceeded the 2500ms safety net, OR Twitch's own LS-restore at ~3000ms re-muted after our successful canplay-driven unmute. Three-layer fix: (1) listen for `loadeddata` and `playing` alongside `canplay` — Edge dispatches these independently, first-fired wins via the existing idempotent `done` guard; (2) safety setTimeout bumped 2500ms → 4000ms; (3) (vaft only) backstop force-unmute at 5500ms — if the element is *still* muted at that point AND `playerBufferState.userPauseIntent` isn't set, force one more unmute (idempotent, preserves user-mute intent). Logs `[AD DEBUG] Hard reload backstop unmute fired — element was still muted at 5500ms` when the backstop path engages, so future failures can be diagnosed conclusively (vaft + video-swap-new) (#206)

### Detection Improvements
- **`EXT-X-DATERANGE:CLASS="twitch-trigger"` recognized as ad signifier** — the "Potential ad markers seen but not in AdSignifiers" diagnostic logged this DATERANGE class consistently across multiple SSAI-uniform channels (`mande`, `nicewigg`, `thatmartinkidtv`, `fifakillvizualz`, `warn`, `slvm`, `imnio`, `timthetatman`) for several weeks of organic surveillance. Always observed in ad-detected polls, never seen outside an active ad break. Adding it to `AdSignifiers` lets `hasAdTags()` recognize ad m3u8s on the first poll, eliminating a previously-observed false-recovery loop on these channels (site appeared clean on poll 1 because recognized markers hadn't materialized yet, then dirty on poll 2 — the FastAutoplayFirstTry hybrid recovery path was firing falsely as a result). Sibling DATERANGE classes (`twitch-session`, `twitch-stream-source`) are session/source metadata and remain in the candidates list as non-ad markers (vaft + video-swap-new) (#207)

### Robustness
- **Worker prototype manipulation per-link try-catch** — `getCleanWorker()` and `reinsertWorkers()` walk the `Worker` prototype chain calling `Object.setPrototypeOf()` on each link. If a foreign extension or page script has frozen `Worker.prototype` or made `[[Prototype]]` non-configurable, those calls throw `TypeError`, propagate up out of `hookWindowWorker`, and ad blocking silently fails for the session. Per-link try-catch lets the chain walk continue past a single foreign-frozen link instead of aborting entirely. Mirrors TTV-AB v7.0.1's "Worker Hook Crash Resilience" fix (vaft + video-swap-new) (#203)
- **Worker `eval(workerString)` crash guard** — inside the worker blob, `eval(workerString)` executes Twitch's fetched player logic. If the workerString is malformed (Twitch ships a blob format change, network corruption returns partial JS), the throw goes uncaught inside the worker — fires an `error` event but doesn't kill the worker per HTML spec, so vaft's hooks stay alive but Twitch's logic never runs, producing weird init issues with no diagnostic. Wrap the eval in try-catch with `console.error('[AD DEBUG] Worker eval failed — Twitch player logic not loaded:', e)` so the failure mode surfaces. Mirrors TTV-AB v6.8.0's "Worker eval Crash Guard" fix (vaft + video-swap-new) (#204)

## v65.4.0 (2026-05-08)

### Bug Fixes
- **Pre-mute restore listener targeting wrong `<video>` element** — PR #189 (v64.1.0) added a pre-mute through hard reload to hide the MSE-teardown audio click, with the unmute restore wired via `v.addEventListener('canplay', restore, { once: true })` on the current `<video>` element and a 1500ms safety setTimeout backstop. But `setSrc({ isNewMediaPlayerInstance: true })` tears down MSE and Twitch creates a NEW `<video>` element — the canplay listener was on the now-detached original, so the event fired on the new element with no listener attached. Only the safety setTimeout restored unmute, which on slower MSE init (Edge especially) could land before the new element was attached/decoded, leaving the player muted until manually toggled. Field-reported on [#200](https://github.com/ryanbr/TwitchAdSolutions/issues/200) — Edge user on heavy SSAI-uniform channels (`fifakillvizualz`, `imnio`) reported "self-mute every few minutes" as every post-escape hard reload triggered the bug, requiring "unmute and mute and unmute" to recover audio (the classic Twitch-after-setSrc audio-state desync). Listen on `document` (capture phase) so the `canplay` event from any `<video>` element triggers the restore, plus an idempotent guard preventing the safety setTimeout from re-applying unmute if the listener already fired. Safety net bumped 1500ms → 2500ms for Edge/MSE-init slack (vaft + video-swap-new) (#201)

## v65.3.0 (2026-05-03)

### New Features
- **`FastAutoplayFirstTry` (opt-in) — skip Source-tier probe loop on SSAI-uniform channels** — on channels like warn / emongg / mande / slvm where every midroll break ends the same way (all 4 Source-tier types contaminated, autoplay 360p committed via `PreferLowQualityBackup` escape hatch), the probe loop spends ~1.5-2s every break confirming what the prior break already proved. New `streamInfo.LastBreakUsedEscapeHatch` signal: set when a break commits autoplay via the escape hatch with all 4 Source types contaminated, cleared as soon as a Source-tier type wins again. When `FastAutoplayFirstTry=true` and `LastBreakUsedEscapeHatch=true`, the next break's iteration prepends `autoplay` to position 0 of `playerTypesToTry`, trying it first. If autoplay is contaminated this break too, iteration falls through to Source-tier as normal — no behavior change. Self-healing: one break of "wrong choice" is the worst case, then the signal clears. Default off; enable via `localStorage.setItem('twitchAdSolutions_fastAutoplayFirstTry', 'true')`. Addresses [#197](https://github.com/ryanbr/TwitchAdSolutions/issues/197) (vaft) (#198)

### Bug Fixes
- **Buffer-stall detector firing on healthy thin-buffer breathing** — the trigger was `(positionFrozen || bufferDuration < PlayerBufferingDangerZone)`, so a healthy livestream at the live edge with ~1-2s of buffered headroom would fire whenever `state.position` and `video.currentTime` happened to be equal across two consecutive polls (typically a brief ~1s segment-fetch idle). Field log on Firefox 150 showed three consecutive false fires (`bufferDuration` 1.10 / 1.71 / 2.13 — all above the 1s `DangerZone`), each running `pause/play`, which knocked the player back to `readyState=1` / `currentTime=0` / `paused=true` — at which point the trigger then escalated to a real reload, the post-reload thin-buffer state matched again, and the cycle repeated as user-visible 6-8s pauses. Tightened the trigger to AND: real stalls (frozen position AND draining buffer) still fire on the same poll cadence, but healthy thin-buffer feeds where `bufferDuration` stays at or above `DangerZone` no longer trip the detector (vaft) (#199)
- **FFZ video-element-recreate cascading into buffer-stall escalation** — FrankerFaceZ's audio compressor wraps `player.load()` and creates a fresh `<video>` element on every load (`src/sites/shared/player.jsx` `replaceVideoElement`); Twitch's own playback-monitor then snaps the new element to `"buffered region 0.04xxx"` while the buffer rebuilds. During that brief ramp-up window `state.position` and `video.currentTime` plateau together — exactly the `positionFrozen` shape — and `playerBufferState`'s previous-element snapshots still match across polls. Track the `<video>` element identity each tick and clear `numSame`/`fixAttempts`/`recoveryReloadUsed` whenever the element reference changes, so a video-element swap is treated like a fresh reload regardless of whether we initiated it. Generalizes to any non-VAFT video swap (FFZ now, future userscripts later) (vaft) (#199)
- **Orphaned worker blob URLs leaking on every worker replacement** — each time Twitch creates a new Web Worker (channel switch, player reload), `hookWindowWorker` produced a fresh blob via `URL.createObjectURL` and overwrote `injectedBlobUrl` without revoking the previous URL. Twitch's own `revokeObjectURL` ignores our blobs (we mask their entry from its bookkeeping), so each unrevoked blob (~100KB) sat in browser memory until page unload — a multi-hour channel-hopping session could retain 1-5 MB of orphaned blobs. Captured `originalRevokeObjectURL` is now promoted to module scope so the Worker constructor can revoke the prior blob via the original (un-masked) function before creating the new one (vaft + video-swap-new) (#139)

## v65.2.0 (2026-05-02)

### Changed
- **`EarlyReloadPollThreshold` default lowered 5 → 3** — release now matches the testing variant. The threshold gates how many consecutive all-stripped polls (each ~2s) must elapse before firing an early reload during heavy SSAI freezes. Previously `5` (~10s stuck), now `3` (~6s stuck). Field reports indicated testing felt smoother on SSAI-uniform channels (warn / emongg / mande / dafran) where every break exhausts the Source-tier backup search; this brings release in line. Existing safeguards (1-reload-per-recovery cap, 30s cooldown auto-escalating to 90s on 3+ rapid reloads, recent buffer-stall false-positive fixes) bound the downside of more aggressive triggering. Override via `localStorage.setItem('twitchAdSolutions_earlyReloadPollThreshold', '5')` to restore the old default (vaft) (#196)

## v65.1.0 (2026-05-02)

### Bug Fixes
- **Buffer-stall detector reload cascade in post-MSE-init state** — followup to v65.0.0's fix. The previous condition required both `state.position` and `video.currentTime` to be frozen before declaring stalled, but post-reload MSE init has both genuinely frozen at 0 (`currentTime=0` because nothing's decoded yet, `state.position=0` because the player just torn down, `paused=true` because the element isn't trying to advance, `readyState<2` because no current data is available). The detector counted these as same-state polls, escalated to another reload, the new MSE init produced the same 0/0/paused state, and the trigger fired again — reload loop. Added a top-level skip when `videoEl.readyState < 2 || videoEl.paused` — holds counters (neither increments nor resets) so a real stall sequence interrupted by a brief init dip resumes counting on the next active poll. Also catches the IVS-player-wrapper-vs-`<video>`.paused race during reload teardown / autoplay-policy mute toggles (vaft) (#195)

## v65.0.0 (2026-05-02)

### Bug Fixes
- **Buffer-stall detector misfiring every 8s on healthy playback** — the stall trigger compared `playerBufferState.position == position` where `position = player.core.state.position`. Twitch updates `state.position` in batches on reload-heavy / low-latency channels (frozen ~12s at a time while `video.currentTime` advances continuously). After 3 same-state polls, the trigger latched and `Attempt to fix buffering` fired every 8s (= `PlayerBufferingMinRepeatDelay`), each escalation eventually causing a real reload → user-visible pause/skip cascade. Stall trigger now requires BOTH `state.position` AND `video.currentTime` to be unchanged before declaring stalled — `currentTime` is the source of truth for actual playback progress. Real stalls (both frozen) and critical buffer drains (`bufferDuration < 1`) still trigger as before. Field-validated against [#193](https://github.com/ryanbr/TwitchAdSolutions/issues/193) and a second user report (vaft) (#194)
- **`autoplay` getting auto-pinned as backup player type, breaking last-resort fallback** — `PinBackupPlayerType=true` (vaft default) was pinning every committed type including `autoplay`. `PreferLowQualityBackup` keeps autoplay as the LAST entry of `playerTypesToTry` so the iteration-end last-resort branch commits it when all Source types are ad-laden, producing the intended 360p clean fallback. When autoplay got pinned, the next break's pin-reorder moved it to position 0, leaving `mobile_web` (or whichever) at the end position — the last-resort branch then committed THAT ad-marked type instead of autoplay's clean 360p backup, engaging strip+recovery on Source-tier ad-marked content. Single-condition fix: skip pinning when `backupPlayerType === 'autoplay'`. Source-tier types still pin as before (vaft) (#192)
- **Post-ad HEVC reload-loop on stitched-ad transitions** — at end of an ad break, `_resetStreamAdState` clears `IsUsingModifiedM3U8` to false. Post-ad continuation markers arriving within ~8s re-fired the HEVC reload because the `!IsUsingModifiedM3U8` condition was satisfied again — redundant teardown/rebuild a few seconds after the previous reload settled. Added `Date.now() - streamInfo.LastPlayerReload < 8000` guard so the backup-stream path takes over for post-ad-continuation breaks instead (vaft) (#191)
- **`AdSegmentCache` unbounded growth on long sessions** — each entry is a URL string + `Date.now()` timestamp (~200-300 bytes); over a multi-hour session with frequent ad breaks, the Map could reach MB-scale. The existing diagnostic at this site logged `[AD DEBUG] AdSegmentCache crossed 1000 entries — possible cache bloat` but did nothing about it. Converted to a self-healing FIFO bound: when `size > 1000`, evict the oldest 200 entries (Map iteration order is insertion order). Old ad URLs are unlikely to be requested again; if they are, they get re-cached via the strip path normally (vaft) (#191)

## v64.1.0 (2026-05-01)

### Bug Fixes
- **Audio click on hard reload at end of CSAI ad break** — field-observed on warn channel: hard reload to restore Source quality after autoplay (360p) escape-hatch backup produced an audible click/pop as the new MediaSource crossed a discontinuity boundary on first audio frames. Added a pre-mute right before `setSrc()`, restored on the `<video>` element's `canplay` event with a 1500ms safety cap. Trades the click for a brief silence (~100-300ms typical) that ends as soon as audio is decodable. Skipped if user was already muted, so user-mute intent is preserved. The existing 3000ms LS-restore timer remains as a backstop. (vaft hard reload only via `kind: 'early'`; video-swap-new every reload since `setSrc` always tears down MSE) (vaft + video-swap-new) (#189)
- **video-swap-new reload cooldown defeating thin-cache early reload** — worker-triggered early-reload (`UboReloadPlayer`) was passing through the same `reloadTwitchPlayer` cooldown gate as buffer-monitor reloads, so the freeze-recovery fast path got blocked for the remainder of the cooldown window. Added `kind: 'early'` to the worker's postMessage; main-thread message handler threads it through to `reloadTwitchPlayer(isPausePlay, reloadKind)`; cooldown gate now bypasses on `kind === 'early'` while bookkeeping (timestamp, 90s auto-escalation on 3+ rapid reloads) still runs. Mirrors vaft's existing routing pattern (video-swap-new) (#188)
- **video-swap-new misleading CSAI fast-path log** — `[AD DEBUG] CSAI fast path — all segments live, skipping backup search` was emitted once per break and read like a permanent state, but only described the poll on which it fired. When Twitch shifted mid-break from CSAI tracking pixels to SSAI stitched segments, the backup search legitimately fired — making field logs read as a contradiction. Reworded to be poll-scoped, added a new `[AD DEBUG] Playlist now contains stitched ad segments — CSAI fast path no longer applies, falling through to backup search` transition log that fires the first time the SSAI branch is taken in a break where the CSAI fast path log had previously fired. Pre-existing bug fixed: `HasLoggedCsaiFastPath` was never reset at end-of-break in the testing variant; now reset alongside the new `HasLoggedCsaiToSsaiTransition` flag (video-swap-new) (#188)

## v64.0.0 (2026-05-01)

### New Features
- **Bounce-tolerant ad-end detection + slow-path max-wait gate** — adds `PendingAdEndAt` + `AdEndBounceCount` to StreamInfo. The first clean poll of a break sets the timestamp; subsequent ad-marker bounces within a 12s staleness window keep it alive (incrementing the bounce counter) instead of resetting. Independent slow-path escalation: if `>= 12s` has elapsed since first clean poll, the ad cycle ends regardless of `CleanPlaylistCount`. Without this, channels where Twitch flips markers in/out faster than the poll cadence could wedge the player on backup indefinitely. Mirrors TTV-AB v6.6.7 #1/#4. Logs `[AD DEBUG] Slow-path ad-end escalation` with bounce count + elapsed when the gate fires below threshold (vaft + video-swap-new) (#186)
- **Real-time contamination-aware backup reorder** — at start of backup search, if `LoggedBackupAdsByType` has entries from earlier in the same break, move those types to the end of `playerTypesToTry` so untried/clean types get tried first on subsequent polls. Field-validated on `warn` channel where `site` was the first-tried (and contaminated) type (vaft) (#177)
- **Clip editor + visibility de-spoof sync from TTV-AB** — early-return on `clips.twitch.tv` host or `/<channel>/clip/<slug>` path so the clip editor preview isn't frozen by ad-block hooks. Removed the `document.hidden` / `visibilityState` / `hasFocus` getter spoofs and the capture-stage `visibilitychange` swallow listener; replaced with a plain bubble-phase resume-on-focus listener. **BetterTTV's "Mute Invisible Player" works again** along with any other visibility-driven page script (vaft + video-swap-new) (#185)

### Bug Fixes
- **Require 3 consecutive clean polls before declaring ad-end** — was conditional `1 if NumStrippedAdSegments==0 else 2`. On SSAI-uniform channels (warn/pge4/dafran/emongg) where the backup-swap path commonly produces `NumStrippedAdSegments==0`, a single brief clean window mid-break would flip `IsShowingAd` false, then ad markers would re-inject and the worker would re-enter ad blocking 1-3 seconds later. TTV-AB hit the same false-positive at 2 probes and bumped to 3 in v6.6.7 ("Ad-End Re-Entry Stability") (vaft) (#184)
- **HEVC fallback: copy AUDIO/VIDEO/SUBTITLES groups onto rewritten variant** — when 1440p HEVC variants are swapped for the closest non-HEVC URL in `ModifiedM3U8`, only the `CODECS` attribute was being rewritten. The `EXT-X-STREAM-INF` line kept the HEVC variant's `AUDIO`, `VIDEO`, and `SUBTITLES` group identifiers — pointing at media tracks the AVC backup may not actually carry, causing audio mismatch / desync / black screen at the HEVC→AVC handoff. Mirrors TTV-AB v6.7.5's parser fix (vaft) (#187)
- **Lockout backup types that return GQL `server error`** — the `!spat` branch was the only failure mode that didn't mark `FailedBackupPlayerTypes`. Field-observed on `warn`: embed and autoplay returned `server error` ~34 times each per break before. Now the same 15s lockout applies, reducing in-break retries to ~4 per type and saving ~30 GQL round-trips per affected break (vaft) (#178)
- **Reset `ConsecutiveZeroStripBreaks` on any positive signal** — the reset branch only fired on `hadStrippedSegments`, but the increment guard covers both `hadStrippedSegments` and `HasConfirmedAdAttrs`. Asymmetric — a real confirmed ad cleanly blocked via backup-swap (0 stripped + confirmed attrs) didn't reset prior suspicious history, leading to misleading false-positive warnings on subsequent breaks (vaft) (#180)
- **Rate-limit position-jump drift detector to once per 30s** — repeated `[AD DEBUG] Drift correction: catching up at 1.1x` logs were firing on tight intervals during recovery, with each invocation re-arming an interval that overlapped previous ones. Wall-clock guard ensures at most one rearm per 30s (vaft) (#183)
- **Preserve `lowLatencyModeEnabled` and `persistenceEnabled` across reloads** — these localStorage keys were missing from the post-reload preservation snapshot. Reloading reset them to defaults, breaking low-latency mode and persistence preferences for users who had explicitly toggled them (vaft + video-swap-new) (#172)

### Performance
- **Convert SERVER-TIME `.match(string)` and regex to literal** — two perf passes through `getServerTimeFromM3u8` and the SERVER-TIME parsing path. Both use compiled regex literals instead of string-arg `.match()` and `new RegExp(...)`, freeing the regex compiler from re-parsing on each m3u8 fetch (vaft + video-swap-new) (#174, #175)

### Diagnostic Logging
- **Differentiate autoplay pinned vs fallback in commit message** — when autoplay backup commits, the log now distinguishes "autoplay pinned (last-resort fallback)" from "autoplay (PreferLowQualityBackup escape hatch)" so post-mortems on field logs can tell which path engaged (vaft) (#181)

### Tests
- **Sync signifier tests + add benchmark harness** — keeps test fixtures aligned with the runtime AdSignifiers list, and adds a benchmark suite for hot-path m3u8 parsing so future perf changes can be measured (#176)

## v63.0.0 (2026-04-22)

### New Features
- **BackupSwapFirst default-on (architectural shift to TTV-AB-style ad-blocking)** — on ad detect, immediately swap to a backup player-type m3u8 instead of stripping native. Avoids MediaSource mixing from strip + BLANK_MP4 + recovery activity (the root cause of A/V desync and loading-circle symptoms). Field-tested across winton_ow2, warn, aspen, karq, jwantedl, hiimsky, junothemartian — fewer loading circles, faster backup commit times (415-861ms after warm cache). Preserves opt-out via `twitchAdSolutions_backupSwapFirst=false` for anyone who wants the legacy sticky CSAI strip path. Cost: extra token fetches per ad break (bandwidth tradeoff for smoother UX) (vaft) (#168)
- **Log GraphQL errors field in access-token diagnostic** — when `streamPlaybackAccessToken` is missing from a GQL response, log the `errors` field content (truncated to 300 chars) alongside response keys. Enabled field diagnosis of the embed-specific `server error` response confirmed by #171 (vaft + video-swap-new) (#170)

### Bug Fixes
- **Broaden twitch-stitched-* DATERANGE coverage via prefix signifier** — replace exact `EXT-X-DATERANGE:CLASS="twitch-stitched-ad"` with the prefix `twitch-stitched`. Catches `-ad`, `-mid`, `-pod`, and any future `twitch-stitched-*` variant. Twitch-prefixed so no false-positive regression from PR #120's bare-`stitched` substring issue (vaft + video-swap-new) (#166)
- **Unknown-signifier diagnostic substring-match** — the diagnostic was doing exact-string comparison against `AdSignifiers`, so it reported `twitch-stitched-ad` as "unknown" even though the `twitch-stitched` prefix covers it. Match `hasAdTags`'s substring semantics — a candidate is "known" if any AdSignifier appears within it (vaft + video-swap-new) (#167)
- **Accept both `streamPlaybackAccessToken` GQL response shapes** — Twitch returns the token at either `response.data.streamPlaybackAccessToken` (most player types) or `response.streamPlaybackAccessToken` (observed on embed). Only the first shape was handled; embed was silently dropped as a backup option. Accept either shape via optional-chaining fallback (vaft + video-swap-new) (#169)
- **Reorder BackupPlayerTypes (embed last) + change FallbackPlayerType** — embed's GQL access-token consistently returns `"server error"` when requested from `twitch.tv` origin (confirmed via PR #170 diagnostic). Previously embed was first-try, wasting ~200-400ms per break on the failed round-trip. Move embed to end of `BackupPlayerTypes` (site first now), change `FallbackPlayerType` from `'embed'` to `'site'`. Faster backup commit + more reliable last-resort fallback (vaft + video-swap-new) (#171)

## v62.1.0 (2026-04-21)

### Bug Fixes
- **Don't fire loading-circle reload during in-flight reload** — triple-reload scenario observed on aspen: early reload 1/2 fired, then the buffer monitor detected `readyState=0` (the expected transient state during reload teardown) and fired a redundant loading-circle reload, then early reload 2/2 fired. Three hard reloads within seconds. Gate the loading-circle detector on `playerBufferState.lastReloadAt` (set by any reload path, not just loading-circle's own). Also reset `adStallStartAt` in `doTwitchPlayerTask` so stall measurements don't carry stale values across reload boundaries (vaft) (#164)
- **Force reload after ANY committed backup (A/V desync prevention)** — field observation: audio-ahead-of-video desync compounds across escape-hatch breaks. Each escape-hatch break leaves MediaSource with mixed-source segments (backup-fetched via alternate-token access + native-fetched post-flip), causing audio/video decoder tracks to drift, which accumulates across breaks. PR #163 added the post-escape reload for the autoplay (360p) case; this extends it to any committed backup (Source-quality types included). Cost: ~1-2s black screen after every escape-hatch break (tradeoff for clean audio). Pure CSAI-only breaks with no backup commit unchanged (vaft) (#165)

## v62.0.0 (2026-04-21)

### New Features
- **`PreferLowQualityBackup` default-on** — flip the hybrid safety net from opt-in (default `false`) to default on (default `true`). Field-tested across winton_ow2, aspen, junothemartian, august, karq, jwantedl, l0ok_at_me. Clean CSAI-path breaks pass through untouched (no regression); heavy-SSAI 2-ad pods that would otherwise freeze ~36s now recover via escape hatch + backup search. Preserves opt-out via `twitchAdSolutions_preferLowQualityBackup=false`. Also reduces support burden — users hitting SSAI freezes no longer need to discover the flag (vaft) (#159)
- **Worker crash recovery for IVS WASM worker** — IVS WASM worker can fire `RuntimeError: index out of bounds` and die silently. Single crash produces multiple error events; add dedupe flag pattern (borrowed from TTV-AB v6.3.4). On first error, trigger hard reload via the main reload path — Twitch re-spawns the worker as part of the new player instance. Reuses existing reload cooldown for loop prevention (vaft + video-swap-new) (#160)

### Bug Fixes
- **Lower sticky CSAI escape hatch threshold from 6 to 4 polls** — field logs showed 2-ad heavy-SSAI breaks exhausting the early-reload budget then sitting in the recovery loop for 3+ more polls, ending naturally at poll 5 before the old threshold of 6 could fire. Lower to 4 polls (~8s stuck) — budget-exhausted recovery is clearly unproductive by that point, fall through to backup search sooner (vaft) (#158)
- **Full Response shape in worker-bridge fetch** — fabricated Response objects in the worker-bridge FetchResponse path were missing native `url`, `ok`, `redirected`, `type` properties. IVS WASM validates these on Spade/tracking requests and throws internal NetworkError when they're missing, halting playback. Add the four fields to the payload; apply via `Object.defineProperty` on the reconstructed Response. Ported from TTV-AB v6.3.5 (vaft + video-swap-new) (#161)
- **Exempt post-ad reload from CSAI cascade cooldown** — post-ad reload fires once per break at natural break end; the ad break cycle itself rate-limits the path. Field case on karq: loading-circle reload fired mid-break at t=0, break ended at t=27, post-ad reload was blocked by 30s cooldown, player stalled at `readyState=2 paused=true` until buffer monitor seeked. Drop the cooldown check from the post-ad path; cascade-risk paths (buffer monitor auto-reload, in-break retries) still respect it (vaft) (#162)
- **Reload to restore Source quality after autoplay (360p) fallback** — first field observation on l0ok_at_me preroll: all 4 Source types were ad-laden, autoplay committed as last-resort backup, but the end-of-break CSAI-only path cleared the backup flag without triggering a reload. Player's access token stayed autoplay-scoped (variant ladder is 360p-only), so viewer stayed stuck at 360p until a future break forced a reload. Add an autoplay-specific post-break hard reload to refresh the token and restore Source variant ladder (vaft) (#163)

## v61.0.0 (2026-04-21)

### Bug Fixes
- **Narrow AdSignifiers to 4 markers to reduce post-ad residual false positives** — TTV-AB's CHANGELOG flagged that broad ad-marker detection caused false re-entry into ad-blocking state: residual metadata tags briefly persist after ad-end, and any one would trigger a new ad cycle. Dropped 5 signifiers known to linger post-ad (`X-TV-TWITCH-AD`, `SCTE35-OUT`, `twitch-stream-source`, `twitch-trigger`, `twitch-ad-quartile`); kept 4 ad-start markers (`stitched-ad`, `EXT-X-CUE-OUT`, `twitch-stitched-ad`, `twitch-maf-ad`). URL-pattern detection unchanged (vaft + video-swap-new) (#152)
- **Hard-seek to live edge after hard reload when drift > 5s** — post-ad hard reload fires correctly (new MediaSource + token) but drift correction at 1.1x playback would take 5-10 minutes to catch up 30-60s of A/V timestamp desync accumulated from strip+BLANK_MP4+recovery activity. When `liveEdge - currentTime > 5s`, hard-seek `video.currentTime = seekable.end` to instantly re-align audio and video decoder state. Small drift still uses gradual 1.1x catch-up; soft reloads unchanged (vaft) (#154)
- **Always run post-reload recovery (unmute fix)** — the post-reload setTimeout was gated on captured localStorage values; if Twitch hadn't written `video-quality`/`video-muted`/`volume` at reload time (fresh session, private mode, cleared cache), the entire recovery block skipped — including the Chrome-autoplay unmute. Remove the outer guard so recovery always runs; LS restore stays individually guarded inside the callback (vaft + video-swap-new) (#155)
- **Respect user mute intent in post-reload unmute** — the force-unmute (`videos[0].muted = false`) was unconditional. If a user intentionally muted the stream before an ad break, a reload would override their intent and unmute them. Check `currentMutedLS` for Twitch's `'{"default":true}'` marker (written when user mutes via UI); if present, skip the unmute. Chrome autoplay mute still clears because no-LS / `'{"default":false}'` cases don't match the marker (vaft + video-swap-new) (#156)

### Diagnostic Logging
- **Log potential ad markers not in AdSignifiers** — scans playlist during ad-break processing for `EXT-X-DATERANGE:CLASS="twitch-*"` classes and `SCTE35-*`/`EXT-X-CUE-*` tags. Candidates not in the active signifier list are logged once per break as `[AD DEBUG] Potential ad markers seen but not in AdSignifiers: ... (candidates for future inclusion)`. Helps identify new markers Twitch introduces without guessing — add them only after observing real usage. Tracked via `HasLoggedUnknownSignifiers` (mirrors `HasLoggedAdAttributes` once-per-break pattern), reset at end-of-break (vaft + video-swap-new) (#153)

## v60.4.0 (2026-04-20)

### Bug Fixes
- **De-escalate auto-boosted reload cooldown when burst subsides** — auto-escalation from 30s → 90s (triggered by 3+ reloads in 5 minutes) was permanent for the page lifetime; `ReloadCooldownSeconds` never reverted even after `reloadTimestamps` aged out. A transient bad period (e.g. one SSAI-heavy 2-minute window) permanently stiffened the cooldown for the rest of the session, blocking legitimate freeze-recovery reloads on subsequent breaks. Track the pre-escalation value and revert when the sliding-window count drops below 3 (video-swap-new) (#150)
- **Match sticky path's thin-cache early-reload budget on normal path** — PR #134 bumped the sticky CSAI path's early-reload budget to `max(2, PodLength)` when the recovery cache has <3 segments, but the normal backup-search path was left at `max(1, PodLength)` with the same thin-cache threshold. On a 1-ad pod with thin cache, a single misdirected reload would exhaust the budget; now gets a second chance to match sticky-path behavior (vaft) (#151)

## v60.3.0 (2026-04-20)

### New Features
- **`PreferLowQualityBackup` hybrid safety net** — opt-in via `localStorage.twitchAdSolutions_preferLowQualityBackup = 'true'`. Keeps the sticky CSAI fast path (default behavior, no regression on clean breaks), but adds two safety nets for SSAI-heavy freezes: (1) sticky escape hatch — after 6 consecutive all-stripped polls (~12s) inside the sticky path with the early-reload budget exhausted, fall through to backup search instead of staying stuck; (2) autoplay (360p) appended as a last-resort backup player type when all Source types (embed/site/popout/mobile_web) are ad-laden. Autoplay stays last so the 360p quality hit only occurs when no Source backup is available. Includes diagnostic logs for escape hatch firing and post-escape backup commit (vaft) (#149)

### Bug Fixes
- **Loading-circle health check now uses hard reload** — PR #96's health-check reload was still soft after the PR #144 soft-reload switch, meaning a loading-circle recovery kept the same dirty MediaSource buffer that caused the circle. Route via `kind: 'early'` so the health check gets a fresh MediaSource and access token. Matches the early-reload path's hard-reload behavior (vaft) (#149)



### Bug Fixes
- **Audio/video desync after ad breaks** — PR #144's universal soft reload preserved the MediaSource buffer across reloads, so timestamp weirdness from `BLANK_MP4` injection and recovery segment replay accumulated over time, causing audio/video drift after several ad breaks. Post-ad reload now uses hard reload (new MediaSource, fresh access token) whenever strip or modify activity occurred. HEVC force reload stays soft (codec change only, no strip). Pure CSAI breaks still skip the reload entirely (vaft) (#148)

## v60.1.0 (2026-04-18)

### Bug Fixes
- **Increase early reload budget when recovery cache is thin** — when `RecoverySegments.length < 3`, budget is now `max(2, PodLength)` instead of `max(1, PodLength)`. Gives Twitch a second chance to stop serving ads before giving up. Critical fix for heavy SSAI breaks reported in issue #129 (vaft) (#134)
- **Reset `EarlyReloadTriggered` on 'still ads' result** — the flag was never reset after an early reload landed back in ads, blocking the budget from ever firing a second reload. Applied to both sticky CSAI path and normal backup-search path (vaft) (#134, #147)
- **Use hard reload for mid-break early reloads** — PR #144's universal soft reload reused the cached access token, meaning all N reloads landed in the same ad-decision session. Split by reload kind: `'early'` → hard reload (fresh session, new ad bucket), post-ad → soft reload (smooth transition). Restores SSAI-escape capability that the soft-reload switch accidentally removed (vaft) (#146)

## v60.0.0 (2026-04-17)

### New Features
- **Soft reload for post-ad player restart** — replace hard reload (`isNewMediaPlayerInstance: true, refreshAccessToken: true`) with soft reload (both `false`). Keeps the player instance and cached access token alive; just nudges the player to refetch the m3u8. Reduces post-ad transition from ~1-3s black screen to ~0.5-1s with no visible teardown. Ported from TTV-AB's v6.3.9 / v6.4.3 pattern (vaft) (#144)
- **Early reload on prolonged freeze + reload cooldown** — port vaft's freeze mitigation to video-swap-new. When all segments stripped for N polls (default 5, or 1 when recovery cache is thin), trigger an early reload. 30s reload cooldown with auto-escalation to 90s after 3+ reloads in 5 minutes. Configurable via `twitchAdSolutions_earlyReloadPollThreshold` / `twitchAdSolutions_reloadCooldownSeconds` localStorage (video-swap-new) (#133)

### Bug Fixes
- **Remove promo/Turbo overlay hide** — last remaining use of `.player-overlay-background`. That class is Twitch's generic modal scrim used for content gates, mature warnings, subscription gates, and error dialogs — not just ad promos. The href pre-filter narrowed the trigger, but not safely enough. User reports of "black screen + controls disappear + stream freeze" pointed to overlay-hide false positives. SDA wrapper hide (exact `[data-test-selector]`) retained (vaft) (#143)
- **Remove ad-break-card text-match hide** — scanned `span/p/h1/h2/h3` for "taking an ad break"/"stick around" phrases, then walked up via fuzzy `[class*="overlay"]` + `parentElement` fallback. Could hide player controls if Twitch rendered those phrases inside the controls container. TTV-AB doesn't match this text at all; no upstream precedent to mirror safely (vaft) (#141)
- **Remove `autoplay` from video-swap-new backup player types** — same issue vaft fixed in PR #110: autoplay variants get stuck in loading circles when transitioning back. Replaced with `embed, popout, mobile_web` (video-swap-new) (#132)
- **Guard null `lowResInf` in HEVC→AVC codec substitution** — optional-chain regex match could return `undefined`, and the next line called `.substring()` without a guard, throwing `TypeError` and aborting the substitution loop. Skip the iteration instead (video-swap-new) (#135)
- **Clear `RequestedAds` Set on end-of-break** — without clearing, the Set accumulated every ad URL seen across a session. On long streams with many breaks, grew unboundedly. vaft already cleared it; video-swap-new was missing the cleanup (video-swap-new) (#137)
- **Fix unhandled promise rejection in ad .ts prefetch** — `fetch().then(r => { r.blob() })` discarded the inner promise; `blob()` rejections surfaced as unhandled. Also video-swap-new was missing `.catch()` entirely. Return `response.blob()` so both rejections funnel to the outer catch (vaft + video-swap-new) (#136)
- **Reset `HasLoggedAdAttributes` on end-of-break** — flag was set `true` on first detection but never reset. Only the first ad break of a session logged the attribute list. If Twitch adds a new tracking attribute mid-session, it went unnoticed. Now logs once per break (vaft + video-swap-new) (#138)
- **Silence benign cancel errors in video-swap-new fetch hook** — backup stream switches cancel in-flight fetches. Chrome surfaces `AbortError`, Firefox's IVS wrapper surfaces `Error('Request cancelled')`. Both are lifecycle noise, not errors. Filter covers `err.name === 'AbortError'` and message matching `/cancel|abort/i` (video-swap-new) (#140, #142)

## v59.1.0 (2026-04-17)

### Bug Fixes
- **Fire early reload immediately when recovery cache is thin** — when fewer than 3 recovery segments are cached (common on prerolls), lower the early reload threshold from 5 polls (~10s) to 1 poll (~2s). With only 1 recovery segment the player loops decode errors; reloading immediately saves ~8s of freeze time. Applied to both sticky CSAI and normal backup-search paths (vaft) (#130)
- **Restart drift correction on re-entry** — `startDriftCorrection` now clears stale interval/timeout when called while already running instead of silently returning. Fixes cases where a second drift trigger (e.g. position jump during post-reload drift) was ignored, leaving the player at 1.1x with a partially elapsed safety timeout (vaft) (#131)
- **Guard pause intent reset** — only reset `weJustPaused` tracking when the player wasn't already paused. Prevents the play() retry from firing against user intent when the user pauses during a stall recovery window (vaft) (#131)

## v59.0.0 (2026-04-16)

### New Features
- **Hide Twitch ad break / Turbo promo overlay** — detect and collapse ad break cards ("taking an ad break / stick around"), Turbo promo overlays, and stream display ads (SDA) during ad blocking. One-shot logging per overlay type to prevent console spam. Enabled via `localStorage.twitchAdSolutions_hideAdOverlay = 'true'` (vaft) (#68)
- **Latency-aware post-ad reload** — the health check that skips unnecessary reloads now measures `seekable.end - currentTime`. If the player is >7s behind live edge after an ad strip, proceed with reload to reset latency instead of leaving the viewer desynchronized. Guards against garbage `seekable` values (2^30 sentinel, NaN, Infinity) by treating unknown latency as "proceed with reload" (vaft) (#128, fixes #127)
- **Cache clean native m3u8 for all-stripped recovery** — snapshot the last clean playlist during non-ad polls (mirrors TTV-AB `LastCleanNativeM3U8`). When all segments are stripped, prefer the full-playlist snapshot over the thin per-segment recovery cache for richer recovery content (vaft + video-swap-new) (#125)
- **Sticky CSAI fast path** — once a break enters the CSAI fast path (all segments live), stay on it for the entire break. Adds early-reload trigger from within the sticky path when recovery cache is thin. Includes stale backup commit guard to prevent a cache-stale backup from being committed after a channel switch (vaft) (#124)

### Performance
- **Hoist stripAdSegments regexes** — move per-line regex compilation out of the hot loop. Regexes are now compiled once per `stripAdSegments` call instead of once per line (vaft + video-swap-new) (#122)
- **Throttle AdSegmentCache prune** — limit cache pruning to once per 60s instead of every `processM3U8` call. Add diagnostic log for cache size at prune time (vaft + video-swap-new) (#121)

### Bug Fixes
- **Accept v2 API variant URLs without `.m3u8` extension** — Twitch's v2 API returns raw CDN variant URLs that don't contain `.m3u8`, causing stream info sync and resolution lookup to skip them. Accept absolute URLs (containing `://`) alongside `.m3u8` URLs in all variant URL detection paths (vaft + video-swap-new) (#118)
- **Strip LL-HLS prefetch hints on first poll of ad break** — prefetch hints (`#EXT-X-TWITCH-PREFETCH`, `#EXT-X-PRELOAD-HINT`) were only stripped after the first ad-tagged poll. Now strip on the first poll where `hasAdTags` is true, preventing the player from pre-fetching ad content before the extension can block it (vaft + video-swap-new) (#119)
- **Drop bare `'stitched'` from ad signifier list** — bare `'stitched'` matched non-ad content (e.g. CDN hostnames containing "stitched"). Narrowed to `'stitched-ad'` only (vaft + video-swap-new) (#120)
- **Debounce "Player not found" warnings** — suppress `getPlayerAndState` warnings for the first 10s after page load to avoid false-positive console noise during normal player initialization (vaft) (#126)

### Refactoring
- **StreamInfo factory** — extract the inline StreamInfo object literal into a `createStreamInfo` factory function. All 41 fields (vaft) / 25 fields (video-swap-new) are now declared up-front with appropriate zero values, including 13 fields that were previously lazily assigned (vaft + video-swap-new) (#123)

## v58.0.2 (2026-04-13)

### Bug Fixes
- **Revert PR #89 — always cycle backup player types** — PR #89 committed the first ad-laden backup immediately on the assumption that Twitch serves ads across all player types simultaneously. In practice Twitch stages ads across types, and the premature commit fed an ad-laden m3u8 into the strip+recovery path, starving the buffer and causing 2+ minute freezes (regression identified via user bisect of `afd498c`). Restored cycling as the default; ad-laden backups are only committed as a last resort after `playerTypeIndex >= playerTypesToTry.length - 1`, i.e. the full player-type list has been walked (vaft) (#116, fixes #112)

## v58.0.1 (2026-04-11)

### Bug Fixes
- **Skip injection in nested frames** — Twitch's main channel page has 5+ hidden cross-origin iframes (auth, analytics, ad SDK, etc.) that uBO/Tampermonkey were injecting the script into, causing 4+ racing instances per page that fought for player control. Use `window.frameElement` (the canonical "am I in a nested iframe" check) to skip injection in nested frames, with an allow-list for the three documented Twitch embed contexts (`player.twitch.tv`, `embed.twitch.tv`, `/embed/...`) so third-party Twitch embeds still work (vaft + video-swap-new) (#109, #113)
- **Tampermonkey compatibility** — initial nested-frame check used `window !== window.top` which returned `true` even on the top frame in Tampermonkey (window proxy quirk), causing vaft to never load on Tampermonkey installs. Fixed by switching to `window.frameElement === null` (vaft + video-swap-new) (#113, fixes #112)
- **PR #96 misfiring on initial player init** — the loading-circle health check was firing repeatedly on fresh page load because `readyState=0` is normal during player initialization (not a real stall). Track a `hasHadData` flag that flips true once the player has had data at least once; PR #96 only fires after that. Eliminates the cascade of 4+ reloads observed during fresh-load prerolls (vaft) (#111)
- **Skip `'autoplay'` from `BackupPlayerTypes`** — when the cycle committed `autoplay` as a clean backup (after all other types were ad-laden), the player got stuck in an endless loading circle because autoplay's variant ladder is incompatible with main stream variants. Removed from the cycle list; falls through to the bounded ~10s freeze + early reload path instead (vaft) (#107)
- **All-backups-ad-laden log placement** — the diagnostic log was in a code block that required `fallbackM3u8` to be null, which never happened in practice. Moved to the actual last-resort commit site so it actually fires when all backup player types are ad-laden (vaft) (#108)
- **Tighten cycle-rescue end-of-break reload skip** — PR #98 was incorrectly skipping end-of-break reloads on natural recovery (same player type became clean) cases, leaving the player with low buffer and no recovery. Restricted the skip to only fire on real cycle switches (different player type) (vaft) (#101)
- **Strip ad-laden `#EXT-X-PART:` lines** — LL-HLS parts that contained known ad URLs were leaking through. Now stripped alongside `#EXTINF` segments (vaft + video-swap-new) (#105)
- **Strip `#EXT-X-PRELOAD-HINT`** during ad blocking — forward-compatibility for when Twitch transitions from `#EXT-X-TWITCH-PREFETCH` to the standard LL-HLS tag (vaft + video-swap-new) (#104)
- **video-swap-new ports** — CSAI fast path and `HasConfirmedAdAttrs` false-positive guard ported from vaft (#103)

### Diagnostic Logging
- Log when frame check skips injection: `[AD DEBUG] vaft skipped — nested frame on <host><path>` — helps diagnose "no vaft logs" reports (vaft + video-swap-new)

## v58.0.0 (2026-04-09)

### New Features
- **CSAI fast path** — when all m3u8 segments are live, skip backup stream search entirely. Eliminates the 20-40s rebuffer gap on pure-CSAI ad breaks (vaft + video-swap-new) (#90, #103)
- **Early reload on prolonged SSAI freeze + multi-ad pod support** — after ~10s of strip+recovery loop, trigger a player reload to break the freeze. Bounded to one reload per ad in the pod. Configurable via `localStorage.twitchAdSolutions_earlyReloadPollThreshold` (default 5, set 0 to disable) (vaft) (#94)
- **Loading-circle health check during ad break** — fires reload after ~3s of confirmed `readyState < 3 + paused/no-network` during ad strip. Catches visible player stalls faster than the poll-based early reload (vaft) (#96)
- **Cycle backup player types during freeze** — when first backup is ad-laden and we're already in a recovery freeze, iterate through other player types looking for clean. Avoids unnecessary reloads when an alternate backup is healthy (vaft) (#95)
- **Skip end-of-break reload on real cycle switch** — when cycle rescue actually switched to a different clean player type, skip the redundant end-of-break reload (vaft) (#98, #101)

### Bug Fixes
- **Cross-channel cooldown leak** — first end-of-break reload on a fresh channel session was being incorrectly blocked by cooldown left over from a previous channel's reload (or session-creation timestamp). Two fixes: clear `HasTriggeredPlayerReload` on new session, and don't unconditionally set `LastPlayerReload` on session creation (vaft) (#97, #102)
- **TotalAllStrippedPolls counter never incrementing** — counter was checking `IsStrippingAdSegments && !textStr.includes(',live')` after `stripAdSegments` had already injected recovery segments. Moved the increment into `stripAdSegments` (vaft)
- **CSAI-only breaks falsely flagged as false positives** — the "consecutive ad breaks with 0 segments stripped" warning was firing on real ads that we successfully avoided via clean backup. Added `HasConfirmedAdAttrs` guard checking for `X-TV-TWITCH-AD-AD-SESSION-ID` / `X-TV-TWITCH-AD-RADS-TOKEN` markers (vaft + video-swap-new) (#103)
- **Take first ad-laden backup as fast-exit** — when first backup also has ads, commit immediately instead of cycling all player types in the common case. Cycle behavior preserved for the freeze case via #95 (vaft) (#89)
- **Skip buffer monitor when player has no data loaded** — prevents buffer monitor from misfiring on partially-initialized players (vaft) (#92)

### Low-Latency HLS Hardening
- **Strip `#EXT-X-PRELOAD-HINT`** during ad blocking alongside the existing `#EXT-X-TWITCH-PREFETCH` removal — forward-compatibility for when Twitch transitions to the standard LL-HLS tag (vaft + video-swap-new) (#104)
- **Strip ad-laden `#EXT-X-PART:` lines** — LL-HLS parts that contain known ad URLs are now stripped alongside `#EXTINF` segments. Prevents ads from leaking via the low-latency parts path (vaft + video-swap-new) (#105)

### Debug Logging
- Pod length and expected duration on ad detection: `pod: N ad(s) (~Xs expected)` (vaft)
- Ad break wall-clock duration: `Finished blocking ads — stripped N segments, duration: Xs` (vaft)
- Wall-clock freeze duration in ad break stats — replaces misleading poll-count estimate (vaft)
- Distinguishes "cycle switched to different clean type" from "same type became clean — natural recovery" (vaft) (#99)
- Per-trigger early-reload count: `[1/2]` for pod-aware budget (vaft)
- New CSAI ad request detection log via XHR/fetch hook (vaft)

### Performance / Hygiene
- Player health guard before reload — skip reload when player is already playing fine (vaft)
- PiP-aware reload downgrade — use pause/play instead of setSrc when PiP active (vaft)

### Configurable via localStorage (new in this release)
- `twitchAdSolutions_earlyReloadPollThreshold` — number, default `5` (each poll ~2s, so 5 = ~10s before early reload fires); set `0` to disable

## v57.0.0 (2026-04-09)

### Player Stability
- Skip buffer monitor and position jump drift during ad breaks — prevents unnecessary pause/play and 1.1x speedup when backup stream buffer is thin (vaft)
- Add backup switch grace period to position jump drift detection — 10s window after ad-end suppresses false jumps from stream switch buffer gaps (vaft)
- Reset position tracking on ad-end — fixes race condition where position jump fires before the grace period message arrives from the worker (vaft)
- Fast-exit backup search on known CSAI-only channels — after 3+ consecutive zero-strip ad breaks, takes first backup immediately instead of cycling all player types (~50ms vs ~2min stall) (vaft)

### Debug Logging
- Log access token failure response body (first 200 chars) and integrity header status on 403 (all scripts)
- Log Usher (m3u8 encodings) HTTP failures (all scripts)

## v56.0.0 (2026-04-09)

### Bug Fixes
- Revert hasAdTags to Array.some() — the regex used shortened alternations that matched more broadly than the signifier array, causing false ad detections and empty signifier logs on subscribed channels (#82). Removes AdSignifierRegex entirely.

### Player Stability
- Downgrade reload to pause/play when in Picture-in-Picture mode — setSrc creates a new player instance which exits PiP. Now detects `document.pictureInPictureElement` and uses pause/play instead so PiP stays open throughout ad breaks (all scripts)

### Debug Logging
- Log video element state (readyState, networkState, buffered, currentTime, paused) before buffer monitor fix attempts — helps diagnose iOS video issues and over-aggressive interventions (vaft)

## v55.0.0 (2026-04-08)

### Performance
- Use regex for hasAdTags instead of Array.some() — 6.7x faster on clean playlists (vaft)

### Player Stability
- Set actual playing quality before reload to avoid ABR ramp from low resolution — Twitch starts at the right quality instead of ramping from 360p (all scripts)
- Fall back to unmodified worker if synchronous XHR fetch fails — prevents page reload loop on iOS Safari and other restricted environments (#78) (all scripts)
- Add getCleanWorker null guard — prevents TypeError from class extends null when Worker prototype chain is unexpected (video-swap-new, strip, vaft testing)

### Anti-Fingerprinting
- Mask hooked functions (fetch, revokeObjectURL, XHR.open, localStorage) as native via toString() override — prevents Twitch from detecting the script via function inspection (all scripts)

### Debug Logging
- Warn on 3+ consecutive zero-strip ad breaks — early detection of false positive ad signifiers (vaft, video-swap-new)
- Dedupe CSAI ad request logs to once per type per page load — reduces console spam from 40+ to 2 lines (all scripts)

## v54.0.0 (2026-04-08)

### Performance
- Declare all object properties upfront in playerBufferState and streamInfo for V8 hidden class stability (vaft)

### Hardening (video-swap-new)
- Port 14 features from vaft: parseAttributes null check, Object.create(null) dictionaries, 15s GQL timeout, stream info TTL cleanup, WASM worker JS cache, React fallback discovery, revokeObjectURL hook, version logging, worker rejection/intercept logging, GQL headers log, GQL response validation, fetch hook log, split(/\r?\n/) line parsing

## v53.0.0 (2026-04-08)

### Bug Fixes
- Remove bare `maf-ad` from ad signifiers — over-matched Twitch MAF metadata in non-ad playlists, causing false ad detections every 2-3 minutes (#69). The specific `EXT-X-DATERANGE:CLASS="twitch-maf-ad"` remains for actual MAF ad breaks. Affects vaft and video-swap-new.
- Extend backup switch grace period to cover ad-end transition — buffer monitor no longer triggers pause/play on the momentary micro-stall when switching back from backup to main stream
- Raise position jump drift threshold from 1.5s to 5s — small 2-3s jumps are Twitch's own playback-monitor repositioning, not genuine behind-live-edge scenarios

### Performance
- Replace `.sort()[0]` with O(n) linear scan for HEVC resolution matching — avoids mutating source array

### Debug Logging
- Log version on script load (`TwitchAdSolutions vaft v40 loading`)
- Improve conflict detection message with `[AD DEBUG]` prefix and actionable guidance

## v52.0.0 (2026-04-08)

### CSAI Handling
- Remove pause/play for CSAI-only ad breaks — stream was never interrupted, the unnecessary pause/play caused Twitch's player to seek back ~10s, repeat video, and trigger "video buffering" warnings
- Skip grace period for CSAI-only ad breaks — require only 1 clean playlist instead of 2 (no m3u8 metadata flicker risk when 0 segments were stripped), clears ad state ~2s faster
- Skip position jump drift correction during ad breaks — backup stream switching causes buffer gaps that the browser jumps across, falsely triggering drift correction at 1.1x

### Player Stability
- Guard against drift correction restart while already correcting — prevents perpetual 1.1x playback when repeated position jumps keep resetting the 30s safety timeout
- Make revokeObjectURL hook idempotent — prevents stacking multiple wrappers if hookWindowWorker is called more than once

## v51.0.0 (2026-04-07)

### Hardening
- Harden parseAttributes: null/empty guard + strip HLS tag prefix before parsing (fixes first key incorrectly prefixed with tag name)
- Prevent Twitch from revoking injected worker blob URL (hook URL.revokeObjectURL)
- Walk Worker prototype chain to remove conflicting overrides and re-insert compatible ones (e.g. TwitchNoSub)
- Add 15s timeout on GQL fetch requests from worker (prevents hung backup stream lookups)
- Cache WASM worker JS to avoid redundant synchronous fetches on worker re-creation

### Player Stability
- Fresh player lookup every buffer monitor tick (eliminates stale ref class entirely — no manual invalidation needed)
- React fallback discovery: structural match on getHTMLVideoElement/getBufferDuration/core.state when Twitch renames setPlayerActive/mediaPlayerInstance
- Player state fallback: TTV-AB's videoPlayerInstance.playerMode approach as third discovery path
- Seek past buffer gaps at ad transitions instead of stalling + drift correction to recover
- Trigger drift correction on position jumps >1.5s (native gap recovery by browser)
- Extract startDriftCorrection as shared function (used by post-reload, buffer gap seek, and position jump)

### Backup Stream
- Auto-pin source-quality backup types (embed/site/popout) without requiring PinBackupPlayerType flag
- Default PinBackupPlayerType to true

### Performance
- Use Object.create(null) for StreamInfos, StreamInfosByUrl, streamInfo.Urls dictionaries (avoids prototype chain lookups)
- Prune stale stream infos older than 30 minutes (prevents unbounded memory growth on long sessions)

### Ad Recovery
- Respect reload cooldown when segments were stripped (was force-reloading regardless of cooldown)

## v50.0.0 (2026-04-06)

### CSAI Cascade Fix
- Skip reload for CSAI-only ad breaks where 0 segments were stripped — eliminates the endless reload cascade on ad-heavy channels (no reload = no fresh token = Twitch can't insert another ad)

### Ad Recovery
- Add ad-end grace period: require 2+ consecutive clean playlists before declaring ads done (prevents premature ad-end detection from m3u8 metadata flicker)
- Auto-escalate reload cooldown: if 3+ reloads in 5 minutes, triple the cooldown (30s → 90s) to reduce pressure on heavy-ad channels
- Add 10s backup switch grace period (buffer monitor waits for backup stream to stabilize before attempting fixes)
- Only track actual reloads toward auto-escalation threshold (skipped reloads don't inflate count)

## v49.0.0 (2026-04-06)

### Bug Fixes
- Invalidate cached player reference on reload — root cause fix for black screen after ad-end reloads (stale ref read 242s buffer at position 0, causing false stall detection on wrong player instance)
- Fix stale 30s drift correction timeout not cleared when new correction starts (premature playbackRate reset on back-to-back reloads)

### Player Stability
- Add user pause intent tracking via video element events (distinguishes user-initiated pause from script/system pause, won't auto-resume user pauses)
- Smooth drift correction via gradual 1.1× playback rate instead of jarring instant seek
- Prevent duplicate monitorPlayerBuffering scheduling on tab return (pendingTick guard)

### Performance
- Cache isLiveSegment result per line in stripAdSegments hot loop (avoids repeated string scan)
- Initialize all streamInfo properties upfront (stabilizes V8 hidden class)

### Configuration
- Add twitchAdSolutions_driftCorrectionRate localStorage option (default 1.1, 0 to disable)

### Debug Logging
- Remove 'React root node not found' log (timing artifact on page load, not actionable)
- Add log when user pause intent is respected

## v48.0.0 (2026-04-06)

### Player Stability
- Add one-reload-per-recovery cap to buffer monitor (prevents infinite reload loops during persistent stalls)
- Add 15s reload grace period after player reload (buffer monitor waits for Twitch's player to finish initializing before attempting fixes)
- Add visibility-aware poll backoff (3× slower polling when tab is hidden, PiP-aware, immediate tick on tab return)
- Reset buffer monitor state on channel change (fixAttempts, recoveryReloadUsed)

### Ad Recovery
- Force reload after ad break when real segments were stripped, even within cooldown window (ensures clean player state)
- FailedBackupPlayerTypes now expire after 15s allowing retry on transient failures (was permanent per ad break)

### Configuration
- Add twitchAdSolutions_disableReloadCap localStorage option (revert to unlimited reloads)
- Document twitchAdSolutions_pinBackupPlayerType quality caveat in README

## v47.0.0 (2026-04-05)

### Player Stability
- Retry play() within 10s window after stuck pause/play cycle in buffer monitor (auto-recovers from player stuck paused after ad-state interference)
- Add reload cooldown to break CSAI cascades (skip reload if last reload was <30s ago and no backup stream was used)

### Configuration
- Add twitchAdSolutions_reloadCooldownSeconds localStorage option (default 30, 0 to disable)

### Debug Logging
- Dedupe 'Backup stream (X) also has ads' log to once per player type per ad break
- Dedupe 'React root node / player not found' logs to once per page load (silences m.twitch.tv console spam)

## v46.0.0 (2026-04-05)

### Ad Detection
- Add maf-ad ID signifier
- Add twitch-stream-source, twitch-trigger, twitch-maf-ad, twitch-ad-quartile DATERANGE class signifiers (adopted from uBO playlist replace rule)
- Generalize X-TV-TWITCH-AD-*-URL rewrite regex to catch all ad beacon attributes (quartile, impression, etc.)

### Bug Fixes
- Fix recovery segment injection to rewrite EXT-X-MEDIA-SEQUENCE header (prevents player from replaying seen content or rejecting stale segments)

### Debug Logging
- Detect and log CSAI (client-side ad insertion) requests via fetch, XHR
- Log ad tracking attribute names seen per stream (helps identify new beacon types)

## v45.0.0 (2026-04-03)

### Player Stability
- Add live drift correction after player reload (seeks to live edge if >2s behind)
- Add buffer fix escalation (3 consecutive failures → full player reload)
- Add readyState guard to prevent seeking during active rebuffers
- Detect 7TV extension and log compatibility warning

### Other
- Add known extension conflicts section to README
- Add GitHub issue template for bug reports
- Add unit tests (73 tests) with CI integration

## v44.0.0 (2026-04-03)

### Ad Detection
- Add SCTE35-OUT signifier for alternative SCTE-35 marker detection
- Add ad segment URL pattern detection (/adsquared/, /_404/, /processing)
- Log matched ad signifiers when ads are detected
- Log SCTE-35 CUE-OUT/CUE-IN ad boundary transitions
- Detect and log unknown ad-related HLS tags

### Backup Stream
- Track failed backup player types and skip them during ad breaks
- Pin successful backup player type across ad breaks (opt-in via localStorage)
- Add mobile_web to backup player types
- Log backup stream search time in ms
- Show backup player type in ad blocking banner

### Ad Recovery
- Add segment recovery cache to prevent black screen when all segments are stripped

### Bug Fixes
- Rename .adblock-overlay to .tas-adblock-overlay to fix Twitch CSS conflict (#19)
- Remove unused legacy singular ad signifier variables
- Remove unused isChrome variable from vaft visibility handler

### Configuration
- Add pinBackupPlayerType localStorage option
- Add hideAdOverlay localStorage option to hide "Blocking ads" banner

### Compatibility
- Auto-resume video on tab return regardless of muted state

## v42.0.0 (2026-03-24)

### Ad Detection
- Add SCTE-35 ad signifier detection and CUE-OUT/CUE-IN tracking
- Add multiple ad signifiers (stitched-ad, X-TV-TWITCH-AD, EXT-X-CUE-OUT, EXT-X-DATERANGE)

### Bug Fixes
- Fix Map.forEach parameter order in AdSegmentCache cleanup
- Fix null crash in getServerTimeFromM3u8
- Fix ad tracking URL replacement being silently discarded
- Add null guard for hidden getter in visibilityChange handler
- Add null-safety to regex match results with optional chaining

### Performance
- Cache blank MP4 blob instead of re-fetching data URI on every ad segment
- Cache #root and .video-player DOM element lookups
- Cache Date.now() outside forEach in stripAdSegments
- Replace new URL() with string parsing in monitorPlayerBuffering
- Use split(/\r?\n/) instead of replaceAll + split for line parsing

### Debug Logging
- Add [AD DEBUG] console logging for ad blocking diagnostics
- Add debug logging for detecting Twitch code changes (GQL, React, worker)
- Log stripped ad segment count when ad blocking finishes
- Log conflict string when isValidWorker rejects a worker

### Compatibility
- Wrap document.hasFocus override in try/catch for WebKit compatibility
- Remove Chrome-only restriction on tab focus auto-play resume
- Remove deprecated visibility API prefixes

### Testing
- Add vaft testing scripts with player error auto-recovery (#2000/#3000/#4000)

### Other
- Add ReloadPlayerAfterAd and ForceAccessTokenPlayerType config options with localStorage toggles
- Update userscript URLs and author fields to ryanbr repo
- Clear old worker references when creating new Twitch worker
- Clear RequestedAds set when ads finish
