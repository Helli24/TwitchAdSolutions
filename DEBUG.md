# Debugging vaft

vaft writes what it does to the browser console. Every line starts with `[AD DEBUG]`. These lines are what an issue needs.

## Copying the log

1. Open a Twitch channel and the browser console:
   - **Chrome / Edge / Brave:** `F12` or `Ctrl+Shift+J` (Mac: `Cmd+Option+J`), tab **Console**
   - **Firefox:** `F12` or `Ctrl+Shift+K` (Mac: `Cmd+Option+K`), tab **Console**
   - **Safari:** Settings → Advanced → *Show features for web developers*, then `Cmd+Option+C`
2. Type `AD DEBUG` into the console's filter box.
3. Reload the page and wait until the problem happens (for ad problems: until the ad break is over).
4. Copy all filtered lines, from `vaft v… loading` to the end, into the issue.

Copy only the filtered `[AD DEBUG]` lines. The unfiltered console can contain your Twitch user ID and access tokens.

## Startup

Every page load should show:

```
[AD DEBUG] TwitchAdSolutions vaft v114 loading
[AD DEBUG] Config: ReloadPlayerAfterAd = true, ForceAccessTokenPlayerType = popout, PinBackupPlayerType = true
[AD DEBUG] Window fetch hook installed
[AD DEBUG] GQL headers captured — DeviceId: yes, Auth: yes, Integrity: no
[AD DEBUG] Worker intercepted — injecting ad-block hooks
[AD DEBUG] New stream session — channel: <channel>, API: v2
```

- **No `[AD DEBUG]` line at all:** the script is not running. Check that the userscript manager is enabled for twitch.tv and, on Chrome/Edge, that **Allow user scripts** is on (`chrome://extensions` → *Details* of the userscript manager). For uBlock Origin, check the setup in the [README](README.md#ublock-origin).
- **`loading` but no `Worker intercepted`:** vaft started after Twitch's player. See step 3 of [Install](README.md#install) (Tampermonkey: *Content Script API* = *UserScripts API Dynamic*). vaft tries to repair this itself (`Player worker was created before vaft loaded …`).
- **`Update available: vaft v… — this is v…`:** a newer version exists. Userscript: check for updates in Tampermonkey/Violentmonkey. uBlock Origin: see [Updating the uBlock Origin version](README.md#updating-the-ublock-origin-version).
- **`CONFLICT: vaft v<X> skipped — another script already active`:** two copies of vaft are installed. Remove one.

## A normal ad break

```
[AD DEBUG] Ad detected — type: midroll, channel: <channel>, pod: 2 ad(s) (~60s expected), signifiers: stitched, ...
[AD DEBUG] Blocking midroll ads (autoplay) — backup found in 340ms (cold cache: 1 token fetch)
[AD DEBUG] Finished blocking ads — stripped 0 ad segments, duration: 61.2s
[AD DEBUG] Reloading Twitch player (hard) — post-ad
```

During the break the stream continues at 360p (`autoplay`) with sound; the reload afterwards returns to full quality. A short stall at the start of the break and a small jump at the end are normal: the 360p stream often runs a few seconds behind the normal one.

At the ad when a channel is opened, vaft first tries a full-quality stream (68.15.0):

```
[AD DEBUG] site-PS4 probed first — preroll
[AD DEBUG] site-PS4 backup committed — full quality, clean on a preroll
```

## Lines worth reporting

| Console message | Meaning |
|---|---|
| `Ad-laden backup committed (…)` / `All backup player types ad-laden` | Twitch put ads on every backup stream. vaft strips the ad segments; the picture stays black until an ad-free stream is found or the break ends (the player banner says so). |
| `Backup session (…) replaced after …` / `New backup session (…) after the replacement: …` / `Backup session (…) became clean after …` | What happened to the backup streams while every one carried ads: when vaft replaced one, whether the new one was ad-free, and how long a kept one took to become ad-free. |
| `No ad-free backup stream found — ads may leak` | No backup stream could be used at all. |
| `Ad watchdog —` | Twitch showed its ad label or countdown. The following lines describe where the ad came from. Include all of them. |
| `Untracked media playlist` | A playlist bypassed vaft's filter. |
| `Player error #… ` | Twitch showed its error screen; vaft replaces the player at most twice per 10 minutes. |
| `Access token HTTP 403 …` / `Usher HTTP 403 …` | Twitch rejected a backup stream request. |
| `GQL response missing streamPlaybackAccessToken` | Twitch changed its API; the script needs an update. |
| `FetchRequest timed out` | A Twitch request took more than 15 s (network problem or Twitch outage). |
| `Failed to fetch worker JS — falling back to unmodified worker` | The browser blocked vaft's worker hook (iOS Safari). The stream plays, ads are not blocked. |

Player messages that are usually harmless: `Attempt to fix buffering …` (vaft resolves a stall with pause/play), `Position jumped …s — starting drift correction` (catching up to live), `Downgraded reload to pause/play to preserve PiP`.

## Known limits

- **m.twitch.tv** (mobile site) is not supported. See [full-list.md](full-list.md) for mobile options.
- **Long black screen during ads:** the player reload after a break can take a while on slow systems. `twitchAdSolutions_reloadPlayerAfterAd=false` uses pause/play instead (see [CONFIGURATION.md](CONFIGURATION.md)).

## Reporting a bug

[Open an issue](https://github.com/Helli24/TwitchAdSolutions/issues/new?template=bug_report.yml) with the script version, browser and install method, what you saw, and the `[AD DEBUG]` lines as described above. Settings are described in [CONFIGURATION.md](CONFIGURATION.md).
