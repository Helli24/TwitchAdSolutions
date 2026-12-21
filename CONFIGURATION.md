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
| `twitchAdSolutions_alignBackupSequence` | `true` | Renumber backup playlists onto the live numbering at the switch, a switch from one backup to another onto the numbering the player got from the previous one, and the live stream onto the numbering the player got when it returns from a backup. *Fork.* |
| `twitchAdSolutions_unhookedPageReload` | `true` | Allow the one-time page reload when vaft missed Twitch's video worker. *Fork.* |
| `twitchAdSolutions_untrackedReload` | `true` | Reload the player (at most twice per 10 minutes) when an ad shows up in a live playlist vaft does not track. Replays are left alone (68.22.0). *Fork.* |
| `twitchAdSolutions_replayDvrPlaylists` | `true` | On a replay (VOD) that Twitch serves with ads stitched into the video (`/v1/vod/` playlists, a Twitch test on some accounts), play the plain replay files of the same video instead, which carry no ads. Live streams are not affected. `false` keeps Twitch's playlists. *Fork (68.23.0).* |
| `twitchAdSolutions_disableVodAdBlock` | not set | `true` stops blocking ad requests on replays (VODs), including Twitch's embedded player showing a replay. Live streams are not affected. *From ryanbr (68.5.20, 68.5.141).* |
| `twitchAdSolutions_sitePs4Backup` | `true` | On the ad when opening a channel (or within 90 s of it), first try the PlayStation stream (`site` on platform `ps4`, full quality). Not tried for mid-stream ads; a clean one is kept until the ad ends, even past the 90 s. *Fork, from ryanbr.* |
| `twitchAdSolutions_androidBackups` | `true` | Test: also request the stream as Twitch's Android app (`site-android` in full quality right after the 360p backup, `picture-by-picture-android` last). *Fork, idea from Purple AdBlock.* |
| `twitchAdSolutions_liveRecordingBackup` | `false` | Test: when every backup stream carries ads, play the recording Twitch writes of the running stream until the ad is over. Only for channels that save their broadcasts publicly. The picture runs behind live meanwhile (about 25 s in Purple AdBlock's measurements), may repeat a few seconds at the start and jumps to live at the end. `true` switches it on. *Fork (68.24.0), idea from Purple AdBlock 2.10.0 and TTV-AB 42.0.0.* |
| `twitchAdSolutions_warmBackup` | `false` | Test: keep a 360p backup stream warm in the background (playlist only, every 30 s), so it may already be ad-free when an ad break starts mid-stream. *Fork.* |
| `twitchAdSolutions_keepBackupSessions` | `true` | Keep a backup stream that currently shows ads instead of requesting a new one on every check (a new one starts with its own ad). *Fork.* |
| `twitchAdSolutions_staggeredBackupSessions` | `true` | When every backup stream carries ads: keep the 360p and mini-player backups for a whole mid-stream ad, and after 60 s request one fresh backup every 15 s (it may be ad-free) instead of all of them every 60 s. *Fork.* |
| `twitchAdSolutions_backupTokensSignedOut` | `true` | Request backup streams as a signed-out viewer (no login, integrity token or session id, a separate device id and playback session). Your own stream stays signed in. If signed-out backups give nothing usable three times in a row (e.g. subscriber-only channels), that stream goes back to signed-in backups. `false` requests them with your login, as before 68.20.0. *Fork, from ryanbr; fallback from xBandaku and TTV-AB.* |
| `twitchAdSolutions_switchBackupLogin` | `true` | When no signed-out backup is clean, try signed-in backups in the same search (and the other way round). A clean one becomes the stream's first choice for the next breaks if it was clean at once; one that was clean only after its own ad serves only that break. Helps accounts where signed-out backups get ads of their own while signed-in ones are clean. `false` stays with signed-out backups. Only with `backupTokensSignedOut` on. *Fork (68.21.0), idea from TTV-AB 35.0.0.* |
| `twitchAdSolutions_quickMidrollSearch` | `true` | On a mid-stream ad, first try the backup types that can be ad-free (360p, the Android app stream, the mini player), signed out and signed in, and the web player types after them. `false` tries every type signed out before any signed-in one. *Fork (68.23.4).* |
| `twitchAdSolutions_liveMarkerBreakEnd` | `true` | End an ad break as soon as Twitch marks the stream live again instead of waiting 20–30 s for the leftover ad markers. Since 68.20.1 a backup stream marked live again after its ad counts as ad-free too. *Fork, from ryanbr.* |
| `twitchAdSolutions_pictureByPictureBackup` | `true` | When every other backup stream carries ads, also try Twitch's mini-player stream (360p) as the last one. *Fork.* |
| `twitchAdSolutions_deferHiddenReload` | `true` | When an ad break ends while the tab is in the background, wait with the end-of-break player reload until the tab is visible again (a player reloaded in a background tab stays paused). `false` reloads at once, as before 68.21.2; the reloaded player then stays paused until the tab is shown. This option does not decide whether the stream plays on in the background. *Fork.* |
| `twitchAdSolutions_errorRecovery` | `true` | Replace the player (at most twice per 10 minutes) when Twitch shows error #1000–#4000 after a vaft reload or during an ad break. *Fork.* |
| `twitchAdSolutions_backupSwapFirst` | `true` | Swap to a backup stream on ad detect. `false` strips ad segments from the live stream instead (legacy). |
| `twitchAdSolutions_fastAutoplayFirstTry` | `true` | After a break that needed 360p, try 360p first on the next break; after a break saved by the mini-player stream, try that one right after it. |
| `twitchAdSolutions_pinBackupPlayerType` | `true` | Remember which backup type worked last (360p is never pinned). |
| `twitchAdSolutions_reloadCooldownSeconds` | `30` | Minimum seconds between player reloads; `0` disables it. |
| `twitchAdSolutions_disableReloadCap` | not set | `true` allows unlimited buffer-monitor reloads (risk of reload loops). |
| `twitchAdSolutions_earlyReloadPollThreshold` | `3` | Playlist polls (~2 s each) of frozen playback before an early reload; `0` disables it. |
| `twitchAdSolutions_driftCorrectionRate` | `1.1` | Playback rate used to catch up to live after a reload; `0` disables it. |
| `twitchAdSolutions_softReloadNoStrip` | `true` | Use a soft reload after breaks that stripped no segments. |
| `twitchAdSolutions_disablePostBreakWedge` | not set | `true` disables the "audio plays, video frozen" recovery after breaks. It never runs in a hidden tab without picture-in-picture (68.21.3, from ryanbr 68.5.31). |
| `twitchAdSolutions_disableAdSpoofing` | `true` (off) | `false` sends fake "ad watched" events to Twitch. Not recommended. |
| `twitchAdSolutions_iosSoftReload` | `true` | iPhone/iPad only: soft instead of hard reloads. |

Options marked *Fork* exist only in this fork. Details and the reasoning behind each default are in the [CHANGELOG](CHANGELOG.md).
