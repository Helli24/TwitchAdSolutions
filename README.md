# TwitchAdSolutions

<p align="center">
  <a href="https://github.com/Helli24/TwitchAdSolutions/releases"><img alt="Latest version" src="https://img.shields.io/github/v/release/Helli24/TwitchAdSolutions?display_name=tag&label=version"></a>
  <a href="https://github.com/Helli24/TwitchAdSolutions/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/Helli24/TwitchAdSolutions/total?label=downloads"></a>
  <a href="https://github.com/Helli24/TwitchAdSolutions/commits/master"><img alt="Last commit" src="https://img.shields.io/github/last-commit/Helli24/TwitchAdSolutions"></a>
  <a href="https://github.com/Helli24/TwitchAdSolutions/actions/workflows/validate.yml"><img alt="Validate JS" src="https://img.shields.io/github/actions/workflow/status/Helli24/TwitchAdSolutions/validate.yml?branch=master&label=checks"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/Helli24/TwitchAdSolutions"></a>
</p>

<p align="center">
  Twitch ad blocking with the <b>vaft</b> userscript for Tampermonkey, Violentmonkey and uBlock Origin.<br>
  During ad breaks the stream keeps playing at 360p with sound instead of showing the ads.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#whats-different-in-this-fork">Fork changes</a> ·
  <a href="#scripts">Scripts</a> ·
  <a href="CONFIGURATION.md">Configuration</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

> [!NOTE]
> **Status (2026-12-03):** On Nov 24–25, Twitch served ads on every backup stream vaft can use (the 360p one included), so ad breaks showed a loading circle until they ended. Since Dec 2 this is rolling out again for some viewers, mostly for the ad when opening a channel. v68.15.0 tries a stream that was ad-free on exactly that ad (`sitePs4Backup`). If you still get a loading circle during ads, please [open an issue](https://github.com/Helli24/TwitchAdSolutions/issues/new) with the `[AD DEBUG]` console log.

Fork of [pixeltris/TwitchAdSolutions](https://github.com/pixeltris/TwitchAdSolutions) (archived). The script code is based on [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) v68.5.7 plus the fixes listed below. All update URLs point to this repository.

**Don't combine Twitch specific ad blockers.**

## Install

1. Install a userscript manager: [Tampermonkey](https://www.tampermonkey.net/) (recommended) or [Violentmonkey](https://violentmonkey.github.io/). On Safari: [Userscripts](https://apps.apple.com/us/app/userscripts/id1463298887). *Greasemonkey doesn't work with the scripts.*
2. **Chrome / Edge (Manifest V3):** open `chrome://extensions`, click **Details** on the userscript manager and enable **Allow user scripts**.
3. **Tampermonkey:** Dashboard → Settings → set *Config mode* to **Expert** → section *Security* → set **Content Script API** to **UserScripts API Dynamic** → Save. Without it Chrome may start the script after Twitch's player, and ads on that page are not blocked (vaft then reloads the player or the page once to recover).
4. Open the [vaft userscript](https://github.com/Helli24/TwitchAdSolutions/releases/latest/download/vaft.user.js) and confirm the installation. Updates are then fetched automatically from this repository.
5. Reload Twitch. In the browser console (F12) you should see `[AD DEBUG] TwitchAdSolutions vaft v… loading` and `Worker intercepted — injecting ad-block hooks`.

Remove any older TwitchAdSolutions / vaft userscript first (for example from pixeltris or ryanbr), otherwise both run at the same time.

## What's different in this fork

- **Keeps playing during ad breaks.** The 360p backup stream is tried first (`lowQualityFirst`), so the stream continues with sound instead of freezing while full-quality backups are checked. Backup playlists are renumbered onto the live stream, which removed a 10–30 s freeze at the start of a break, and the live stream onto the backup's numbering when it returns, so no seconds are replayed at the end.
- **Full quality where Twitch allows it.** For the ad when you open a channel, vaft first tries the stream as Twitch's PlayStation app gets it (`sitePs4Backup`, from ryanbr), and a clean full-quality backup is kept instead of being swapped for 360p. Backup streams are requested as a signed-out viewer (`backupTokensSignedOut`, from ryanbr), so the ads Twitch gives your account do not follow them; when every signed-out backup has ads, signed-in ones are tried too (`switchBackupLogin`).
- **Calm when every stream has ads.** When Twitch puts ads on every backup stream, vaft waits instead of feeding the player old video (Error #2000), stops restarting and switching backup streams and skips reloads that cannot help. Twitch's mini-player stream is the last fallback, and the player banner says why the picture is black. Optional (`liveRecordingBackup`, off by default): play the recording Twitch writes of the running stream until the ad is over, for channels that save their broadcasts (idea from Purple AdBlock and TTV-AB, see [CONFIGURATION.md](CONFIGURATION.md)).
- **Repairs itself.** vaft notices when it missed Twitch's video worker, when a paused player resumes into an ad, or when the player shows Error #1000–#4000 after a reload or during an ad break, and replaces the player (or the page, at most once) instead of leaving ads or a dead player.
- **Respects your settings.** A mute set with the player button, the volume slider or the `m` key survives the reload after an ad break.
- **Lighter in the background.** Exactly one player check runs, even after many tab switches ([reported upstream](https://github.com/ryanbr/TwitchAdSolutions/issues/267)). An ad break that ends in a background tab no longer leaves the stream paused there: the player reload waits until the tab is visible again.
- **Replays (VODs) without ads.** On a replay, vaft blocks the page's requests to Twitch's ad server, so the replay continues without the ad (from ryanbr). Where Twitch stitches the ad into the replay itself, vaft plays the plain replay files of the same video instead.
- **Better diagnostics.** `[AD DEBUG]` console lines for switches, timing and ads vaft could not block (`Ad watchdog —`), see [DEBUG.md](DEBUG.md).

Every version is described in the [CHANGELOG](CHANGELOG.md) and published as a [release](https://github.com/Helli24/TwitchAdSolutions/releases) with all scripts, a ZIP bundle and SHA-256 checksums.

## Scripts

| Script | Userscript | uBlock Origin | Notes |
|---|---|---|---|
| **vaft** | [install](https://github.com/Helli24/TwitchAdSolutions/releases/latest/download/vaft.user.js) | [resource](https://raw.githubusercontent.com/Helli24/TwitchAdSolutions/master/vaft/vaft-ublock-origin.js) / [permalink](https://raw.githubusercontent.com/Helli24/TwitchAdSolutions/4a2bfda5ef957af0260f2bd36b6a54335d28a466/vaft/vaft-ublock-origin.js) | Recommended. Swaps to an ad-free backup stream during ad breaks; the fork changes above apply to vaft only. |
| twitch-brave-fix | [install](https://github.com/Helli24/TwitchAdSolutions/raw/master/vaft/twitch-brave-fix.user.js) | [resource](https://raw.githubusercontent.com/Helli24/TwitchAdSolutions/master/vaft/twitch-brave-fix-ublock-origin.js) | Companion for Brave only, if Twitch rejects requests because of Brave's fingerprint protection. |

The older `video-swap-new` and `strip` scripts are no longer shipped here (since December 2026); they are still available from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions).

### uBlock Origin

The userscript is recommended: uBlock Origin [may stop applying the scripts](https://github.com/pixeltris/TwitchAdSolutions/issues/200) for unknown reasons, and uBlock Origin Lite cannot load them at all.

- Open the uBlock Origin dashboard. Under **My filters** add `twitch.tv##+js(twitch-videoad)`.
- Under **Settings** enable *I am an advanced user*, click the cog and set `userResourcesLocation` to the resource URL (append it with a space if a URL is already set), e.g. `userResourcesLocation https://raw.githubusercontent.com/Helli24/TwitchAdSolutions/master/vaft/vaft-ublock-origin.js`.
- Disable and re-enable uBlock Origin (or restart the browser).

To stop using a script remove the filter and set the URL back to `unset`. Permalinks do not auto update; they are refreshed on every release.

#### Updating the uBlock Origin version

uBlock Origin reloads the script together with its own *uBlock filters* list, not on every update check. Since 68.16.1 the console shows `[AD DEBUG] Update available: …` when a newer version exists. To load it right away: Dashboard → *Filter lists* → click the clock icon next to *uBlock filters* (clears its cache) → *Update now*, then reload Twitch. The console line `vaft v… loading` shows the version.

Optional: the [advanced setting](https://github.com/gorhill/uBlock/wiki/Advanced-settings#autoupdateperiod) `autoUpdatePeriod` sets how many hours uBlock Origin waits between update checks (older installs may still have `7`).

## Configuration

The defaults work for most people. Settings are changed with one line in the browser console on twitch.tv, for example to hide the "Blocking ads" banner on the player:

```js
localStorage.setItem('twitchAdSolutions_hideAdOverlay', 'true');
```

Then reload the page. All settings and how to reset them: [CONFIGURATION.md](CONFIGURATION.md).

## Troubleshooting

- Open the console (F12), type `AD DEBUG` into the filter and reload the page. See [DEBUG.md](DEBUG.md) for what the lines mean.
- **Ads play although vaft is installed:** check for `Worker intercepted` after `vaft … loading`. If it is missing, see step 3 of [Install](#install).
- **An ad plays although `Worker intercepted` is there:** vaft logs `Ad watchdog —` lines whenever Twitch shows its ad label or countdown, and `Untracked media playlist` when a playlist bypasses its filter. Include these lines in the issue.
- Known limits (mobile site, long black screen after ads): [DEBUG.md](DEBUG.md#known-limits).
- Still not working? [Open an issue](https://github.com/Helli24/TwitchAdSolutions/issues/new?template=bug_report.yml) with the `[AD DEBUG]` console lines.

### Known extension conflicts

- **7TV**: may cause black screen / infinite buffering ([ryanbr#17](https://github.com/ryanbr/TwitchAdSolutions/issues/17)).
- **TwitchNoSub**: handled automatically, older versions may conflict.
- **TTV-AB**, **Purple AdBlock**: Twitch ad blockers themselves. Use only one.
- **AdGuard Extra**: works on a different layer and can be used alongside.

## Other solutions

Proxies are the most reliable way of avoiding ads ([buffering / downtime info](full-list.md#proxy-issues)):

- `TTV LOL PRO` - [chrome](https://chrome.google.com/webstore/detail/ttv-lol-pro/bpaoeijjlplfjbagceilcgbkcdjbomjd) / [firefox](https://addons.mozilla.org/addon/ttv-lol-pro/) / [code](https://github.com/younesaassila/ttv-lol-pro)
- `Twitch Turbo` - https://www.twitch.tv/turbo
- `Alternate Player for Twitch.tv` - [chrome](https://chrome.google.com/webstore/detail/alternate-player-for-twit/bhplkbgoehhhddaoolmakpocnenplmhf) / [firefox](https://addons.mozilla.org/en-US/firefox/addon/twitch_5/)
- `AdGuard Extra` - [chrome](https://chrome.google.com/webstore/detail/adguard-extra-beta/mglpocjcjbekdckiahfhagndealpkpbj) / [firefox](https://github.com/AdguardTeam/AdGuardExtra/#firefox) / [userscript](https://userscripts.adtidy.org/release/adguard-extra/1.0/adguard-extra.user.js)

[Full list with descriptions](full-list.md) · [List maintained by @zGato](https://github.com/zGato/ScrewTwitchAds)

## Credits

Based on [pixeltris/TwitchAdSolutions](https://github.com/pixeltris/TwitchAdSolutions) and [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions); vaft originates from [cleanlock/VideoAdBlockForTwitch](https://github.com/cleanlock/VideoAdBlockForTwitch#credits). Several fixes follow [GosuDRM/TTV-AB](https://github.com/GosuDRM/TTV-AB). The site-PS4 backup comes from [chardido/twizen-adblock](https://github.com/chardido/twizen-adblock) via ryanbr, the Android backups from [Purple AdBlock](https://github.com/arthurbolsoni/Purple-adblock). Playing the live recording when every backup has ads (optional) is an idea from Purple AdBlock 2.10.0, with the recording lookup from TTV-AB 42.0.0. Signed-out backup tokens come from ryanbr, with the signed-in fallback from [xBandaku/TwitchAdSolutions](https://github.com/xBandaku/TwitchAdSolutions) and TTV-AB; trying both kinds in one search follows TTV-AB 35.0.0. Skipping the post-break wedge and drift checks in a hidden tab comes from ryanbr 68.5.31, the end-of-break reload after a long freeze with a clean backup at its end from ryanbr 68.5.52. Replay (VOD) ad blocking comes from ryanbr 68.5.20 and 68.5.141 ([ryanbr#265](https://github.com/ryanbr/TwitchAdSolutions/pull/265) by qrospars). [MIT License](LICENSE).
