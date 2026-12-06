# Configuration

Settings for the **vaft** userscript and its uBlock Origin version. The defaults work for most people; change something only when you want different behaviour or are asked to in an issue.

## How to change a setting

Settings are stored in the browser's `localStorage` for twitch.tv. Open the console on twitch.tv (F12), run the command and reload the page. The defaults work for most people.

```js
// Set a value
localStorage.setItem('twitchAdSolutions_hideAdOverlay', 'true');

// Back to the default
localStorage.removeItem('twitchAdSolutions_hideAdOverlay');

// Show everything that is set
Object.keys(localStorage).filter(k => k.startsWith('twitchAdSolutions_')).forEach(k => console.log(k, '=', localStorage.getItem(k)));
```

## Common settings

| Key | Default | Effect |
|---|---|---|
| `twitchAdSolutions_hideAdOverlay` | not set | `true` hides the "Blocking ads" banner on the player. |
| `twitchAdSolutions_lowQualityFirst` | `true` | Try the 360p backup first on every ad break. `false` probes full-quality backups first (better quality when one is clean, freezes when none is). *Fork.* |
| `twitchAdSolutions_preferLowQualityBackup` | `true` | Use the 360p backup when every full-quality backup carries ads. |
| `twitchAdSolutions_reloadPlayerAfterAd` | `true` | Reload the player after a break to return to full quality. `false` uses pause/play (faster, less reliable). |
| `twitchAdSolutions_recoverFromSilentMute` | `true` | Undo a mute Twitch sets on its own during a player reload. A mute you set yourself is kept (68.9.1). |
| `twitchAdSolutions_updateCheck` | `true` | Once a day, check this repository for a newer vaft version and say so in the console (`Update available`). `false` turns the check off. *Fork.* |
| `twitchAdSolutions_playerType` | `popout` | Player type used for stream tokens: `popout`, `embed`, `site`, `autoplay` (360p). |

## Advanced settings

| Key | Default | Effect |
|---|---|---|
| `twitchAdSolutions_alignBackupSequence` | `true` | Renumber backup playlists onto the live numbering at the switch. *Fork.* |
| `twitchAdSolutions_unhookedPageReload` | `true` | Allow the one-time page reload when vaft missed Twitch's video worker. *Fork.* |
| `twitchAdSolutions_untrackedReload` | `true` | Reload the player (at most twice per 10 minutes) when an ad shows up in a playlist vaft does not track. *Fork.* |
| `twitchAdSolutions_sitePs4Backup` | `true` | On the ad when opening a channel (or within 90 s of it), first try the PlayStation stream (`site` on platform `ps4`, full quality). Not used for mid-stream ads. *Fork, from ryanbr.* |
| `twitchAdSolutions_androidBackups` | `true` | Test: also request the stream as Twitch's Android app (`site-android` in full quality right after the 360p backup, `picture-by-picture-android` last). *Fork, idea from Purple AdBlock.* |
| `twitchAdSolutions_warmBackup` | `false` | Test: keep a 360p backup stream warm in the background (playlist only, every 30 s), so it may already be ad-free when an ad break starts mid-stream. *Fork.* |
| `twitchAdSolutions_keepBackupSessions` | `true` | Keep a backup stream that currently shows ads instead of requesting a new one on every check (a new one starts with its own ad). *Fork.* |
| `twitchAdSolutions_staggeredBackupSessions` | `true` | On a mid-stream ad where every backup stream carries ads, keep the 360p and mini-player backup streams for the whole break (they may become ad-free) and replace only the others after 60 s. *Fork.* |
| `twitchAdSolutions_pictureByPictureBackup` | `true` | When every other backup stream carries ads, also try Twitch's mini-player stream (360p) as the last one. *Fork.* |
| `twitchAdSolutions_errorRecovery` | `true` | Replace the player (at most twice per 10 minutes) when Twitch shows error #1000–#4000 after a vaft reload or during an ad break. *Fork.* |
| `twitchAdSolutions_backupSwapFirst` | `true` | Swap to a backup stream on ad detect. `false` strips ad segments from the live stream instead (legacy). |
| `twitchAdSolutions_fastAutoplayFirstTry` | `true` | After a break that needed 360p, try 360p first on the next break; after a break saved by the mini-player stream, try that one right after it. |
| `twitchAdSolutions_pinBackupPlayerType` | `true` | Remember which backup type worked last (360p is never pinned). |
| `twitchAdSolutions_reloadCooldownSeconds` | `30` | Minimum seconds between player reloads; `0` disables it. |
| `twitchAdSolutions_disableReloadCap` | not set | `true` allows unlimited buffer-monitor reloads (risk of reload loops). |
| `twitchAdSolutions_earlyReloadPollThreshold` | `3` | Playlist polls (~2 s each) of frozen playback before an early reload; `0` disables it. |
| `twitchAdSolutions_driftCorrectionRate` | `1.1` | Playback rate used to catch up to live after a reload; `0` disables it. |
| `twitchAdSolutions_disablePostBreakWedge` | not set | `true` disables the "audio plays, video frozen" recovery after breaks. |
| `twitchAdSolutions_disableAdSpoofing` | `true` (off) | `false` sends fake "ad watched" events to Twitch. Not recommended. |
| `twitchAdSolutions_iosSoftReload` | `true` | iPhone/iPad only: soft instead of hard reloads. |
| `twitchAdSolutions_liveMarkerBreakEnd` | `true` | End a break as soon as Twitch marks the playlist live again after the last ad, instead of waiting ~30 s for the leftover ad markers to age out (68.18.0, from ryanbr). |
| `twitchAdSolutions_earlyAdRelease` | `true` | Once the live marker is in and 2 live segments follow the ad block, drop the ad block from the served playlist and return to the main stream early (68.18.0, from ryanbr). |
| `twitchAdSolutions_earlyReleaseSkipReload` | `true` | After a break that was released early, skip the end-of-break reload; the player is reloaded after all if playback has not resumed 4 s later. Needs `earlyAdRelease` (68.18.0, from ryanbr). |
| `twitchAdSolutions_disableVodAdBlock` | not set | `true` turns off ad blocking on replay (VOD) pages, where client-side ad requests are refused (68.18.0, from ryanbr). |
| `twitchAdSolutions_disableInAdGapSeek` | not set | `true` turns off the seek past a frozen buffer gap during an ad break. |
| `twitchAdSolutions_disableOfflineGuard` | not set | `true` lets stall fixes run while the browser reports being offline (by default they wait, so the reload budget is not spent on requests that cannot succeed; 68.18.0, from ryanbr). |
| `twitchAdSolutions_capturePlaylists` | not set | Diagnostics: `true` keeps redacted playlists around the next ad break for a test fixture (see [DEBUG.md](DEBUG.md#capturing-a-playlist-for-a-test-fixture)). |

Options marked *Fork* exist only in this fork. Details and the reasoning behind each default are in the [CHANGELOG](CHANGELOG.md).
