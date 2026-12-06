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

## Capturing a Playlist for a Test Fixture

The strongest strip-path tests run against a **real** captured ad break rather than hand-written
playlists (`tests/fixtures/preroll-stitched-ad-2026-11-08.json`). Captures are renewable, two ways.

### Unattended, with `tools/capture-har.js`

Waiting fifteen minutes in front of DevTools for a midroll is how the bundled midroll fixture
nearly didn't happen. This drives headless Chrome over CDP instead and stops on its own once a
break is captured:

```
google-chrome --headless=new --no-sandbox --disable-gpu --mute-audio \
  --autoplay-policy=no-user-gesture-required --remote-debugging-port=9222 \
  --user-data-dir=/tmp/tas-capture about:blank &

node tools/capture-har.js <channel> --time=15m capture.har
node tools/fixture-from-polls.js --break --har capture.har > tests/fixtures/<name>.json
```

**Hunting prerolls.** Midrolls depend on the streamer, and a logged-out session gets few: three
channels watched for 26 minutes each on 2026-12-03 served none. A cold first visit is when Twitch
most often serves an ad, so `--reload-every=3m` reopens the channel every 3 minutes as a brand-new
viewer, each visit in a fresh browser context (no cookies, no storage):

```
node tools/capture-har.js <channel> --time=30m prerolls.har --reload-every=3m --inject=vaft/vaft.user.js
```

It never reloads while a break is running: it waits until ad-laden playlists have stopped for a
minute, and for two minutes after a request to Twitch's ad host (`edge.ads.twitch.tv`, matched by
host exactly as vaft does), because a client-side ad never marks the playlist and a reload would
otherwise cut it off. That two minutes is a guess sized to a few 30s ads, and the guard has not
yet been seen firing on a real client-side ad. Each visit's line counts those requests.

It runs to the deadline rather than stopping at the first break, and prints a line per visit plus a summary of which visits drew an ad. Every saved playlist carries `_load`, the visit
that fetched it. It closes any page already open in that browser first, because auto-attach would
capture it too and credit its playlists to the current visit -- a tab left playing by an earlier
run doubled every visit's count in testing -- and closes its own tab when it finishes. With
`--inject`, the console log marks each visit (`load N (fresh profile)`), so vaft's handling of
each preroll can be read visit by visit. The minimum interval is 45s.

**Testing vaft's blocking, not just its prevention.** vaft rewrites the player's access token to
`popout` by default, and for a logged-out viewer that alone stops Twitch serving ads: on
2026-12-03, 30 fresh visits with vaft injected got none, against 5 of 30 without vaft. So an
injected scan never reaches vaft's backup search, stripping or break-end logic. Turn the rewrite
off for the scan with a localStorage preset, which is set in every page before anything else runs:

```
node tools/capture-har.js <channel> --time=30m test.har --reload-every=3m --inject=vaft/vaft.user.js \
  --local-storage=twitchAdSolutions_playerType=site
```

vaft's config line then reads `ForceAccessTokenPlayerType = site` and no `Replaced ... player
type` line appears. `--local-storage=KEY=VALUE` can be repeated for any of the keys in the
localStorage section below.

`--break` is what makes that second step produce something committable: a 15-minute capture holds
~1400 polls across several rotating signed variant URLs, and feeding all of them in yields a
fixture tens of megabytes wide. It narrows to **one** variant's run through the break — one only,
because splicing two rotating URLs together would fabricate a poll sequence that never existed.
When more than one variant carried ad markers -- a HAR can hold a second, short playback session
with its own pod -- it keeps the one with the most ad-laden polls, lists the others on stderr with
a label each, and takes `--variant <label>` to choose another. The master is the one that lists
the kept variant, not merely the last one fetched before it.

It uses a throwaway profile, so the session is logged out and no credentials are involved. That
also means ad treatment differs from a signed-in viewer. Only `m3u8` responses are saved, never
video, which is what keeps the HAR to tens of megabytes.

#### Capturing a whole pod on one variant, with `tools/capture-pod.js`

`capture-har.js` watches the player, and Twitch's **signed variant URL rotates at the break** — so
the player's own requests can never span a pod on a single URL. All five multi-ad pods captured
that way with `capture-har.js` stop at their first ad, and that truncation was briefly mistaken
for Twitch never disclosing a pod's later ads. (Its complete captures, `fulltail` and
`longmarker`, are one-ad pods.) The one whole multi-ad pod, `midroll-2adpod`, came from the
in-page `twitchAdSolutions_capturePlaylists` flag, contiguously on one variant -- one capture, so
not yet evidence that the flag reliably spans a pod.

`capture-pod.js` learns a variant URL from the player, then polls **that one URL** every 2s via
`fetch()` from inside the page (same origin and cookies as player traffic), straight through the
break, stopping only after 45 clean polls (~90s) past the last ad-laden one:

```
node tools/capture-pod.js hiimsky 9251 25 pod.har
node tools/fixture-from-polls.js --break --har pod.har > tests/fixtures/<name>.json
```

It reports a **re-learn count**; anything above 0 means the signed URL expired mid-run and the
sequence has a discontinuity, so do not commit it as contiguous. In practice it rarely does:
across fifteen 12-minute captures the poller stayed on **one** variant URL every time, 0 re-learns,
including straight through both ad breaks it caught. So "rotates at the break" above means the
*player* abandons that URL, not that the URL stops being served — which is precisely why polling
it yourself spans the pod. It captures only the variant, so
the fixture has no `master` and cannot exercise variant selection.

This produced `midroll-fulltail-2026-12-02.json` — 168 contiguous polls, 0 re-learns, and the only
fixture with trailing context, hence the only **positive** tail measurement in the set (+31.0s,
about one playlist window).

**Budget for this: breaks are rare and most of them are one ad.** A retry run of 5 rounds × 12
minutes × 3 channels (`hiimsky`, `ludwig`, `pikabooirl`, fresh profile each round) — 180
channel-minutes of 2s polling — caught **2 breaks**, both on `hiimsky`, both `POD-LENGTH="1"`.
`ludwig` and `pikabooirl` each saw zero ad-laden polls in a full hour, ~345 polls per round. So a
capture spanning **positions 0…1 on one contiguous variant is still unmeasured**: the method is
sound (0 re-learns on both hits) and the pod simply has to cooperate. The passive scans that did
see pods of 2–6 declared those lengths on their *first* ad and were cut off by the URL rotation,
which is the hole this tool exists to fill.

Those two hits did add one thing: `POD-LENGTH="1"` with `FILLED-DURATION="30"` and
`DURATION=30.241`, against the committed long-marker fixture's `1`/`15`/`15.241`. A one-ad pod is
therefore 15s **or** 30s, so `FILLED-DURATION` is read, never derived — confirming v68.5.42 on a
second channel-day rather than on the single capture it shipped with. Both also ran ~60s of
ad-laden polls for a 30.2s ad, the growing-window behaviour again.

#### Watching several channels at once

A midroll fires when the streamer runs one, so the cheapest way to catch one is to watch several
channels. Use **one browser and one capture per channel**, each on its own port and profile:

```
for i in 0 1 2; do
  ch=$(echo "aspen pgl someone" | cut -d' ' -f$((i+1)))
  google-chrome --headless=new --no-sandbox --disable-gpu --mute-audio \
    --autoplay-policy=no-user-gesture-required \
    --remote-debugging-port=$((9222+i)) --user-data-dir=/tmp/tas-cap-$i about:blank &
  sleep 5
  node tools/capture-har.js $ch --time=30m cap-$ch.har --port $((9222+i)) --all-breaks &
done
wait
```

The window is `--time=40m`, and `--time=90s` / `--time=1h` / `--time=0.5h` all work. A bare
`--time=40` means **minutes**, since that is the unit a scan is planned in; a *positional* window
is still **seconds** for scripts that pass one, so the script always echoes what it resolved
(`up to 2400s (40.0 min)`) rather than leaving you to infer it.

For a long deliberate scan add **`--all-breaks`**. Without it the capture stops 120s after the
first break, which is right for a short wait but wrong for a long one: every channel in a
20-minute five-way scan exited within ~5 minutes, so the extra window bought nothing. With it the
capture runs to the deadline and collects every break — more pod shapes per channel, and the only
way an anonymous session might catch a full multi-ad pod playing out. Budget ~3.2 MB of HAR per
minute per channel.

**If a capture reports zero playlists, the attachment failed — it is not a quiet channel.** Seen
live: one instance of a five-way 40-minute scan collected nothing while its browser played at
`readyState 4` and `currentTime 1790s`, and the other four worked. The script now warns after 60s
of total silence (the player needs ~20s to start) and distinguishes `FAILED: zero playlists` from
`no ad break in this window, but N playlists were captured`. On that warning, restart that one
capture; the browser is usually fine.

**Do not use several tabs in one browser.** Focus is exclusive, so only one tab stays active and
every other stops polling within seconds. Measured: two tabs flatlined at **2 and 3 playlists over
three minutes**, while the focused tab ran at 1.5/sec. Forcing `Emulation.setFocusEmulationEnabled`
rescues one tab — not two. This is the same hidden-page behaviour the buffer monitor works around
(CLAUDE.md, *Hidden pages decode no video*): a hidden MSE page stops decoding and Twitch stops
polling. The capture script sets focus emulation on its own tab for that reason, which also lifted
a single capture from ~1.1 to ~2.2 playlists/sec.

One channel per browser also means **one channel per HAR**, which is what keeps a capture's master
and its polls unambiguously paired — mixing channels into one HAR would let the master auto-pick
cross streams.

Two things in that script are not obvious, and each cost a run to find: Twitch fetches playlists
inside a **Web Worker**, which is its own CDP target, so enabling `Network` on the page session
alone returns **zero** playlists; and Chrome returns those bodies **base64-encoded**, so testing
`content.text` for ad markers finds nothing and silently reports an empty capture on a run that
actually caught a whole midroll. Both are commented in the file and asserted in the test suite.

### By hand from DevTools, with `tools/fixture-from-polls.js`

This needs nothing working in the page, so it is the route to use when the in-page flag captures
nothing. In Firefox: `F12` → **Network**, filter `m3u8`, and let a break happen. **Clear the panel (the bin
icon) when the break starts and export right after it ends** — almost all the weight of a HAR is
video segment bodies, and ten minutes of waiting at source quality produces one too large to read
(the tool refuses it and says so). A 90-second break is around 120MB, which is fine. `Persist Logs`
is only needed if the page itself navigates; our own post-break reload is a player reload, not a
navigation, so it does not clear the panel. The media playlist is re-requested every ~2s; you want the ad-laden polls plus two or three
clean ones either side, not all of them.

Then either save each response (**Response** tab → copy) as `poll1.m3u8`, `poll2.m3u8`, … in order:

```
node tools/fixture-from-polls.js poll1.m3u8 poll2.m3u8 ... > tests/fixtures/<name>.json
```

or export the whole log (right-click → **Save All As HAR**) and let the tool pick the media
playlists out of it, in timestamp order, skipping the master and the segments:

```
node tools/fixture-from-polls.js --har capture.har > tests/fixtures/<name>.json
```

**The HAR route also picks up the master playlist**, which is the one input no capture has ever
had. It is the `usher.ttvnw.net` response carrying `#EXT-X-STREAM-INF`, and it is what
`getStreamUrlForResolution`, the codec-family tiering and the `VIDEO`-group name matching read —
the paths where a bad pick splices codecs and produces Twitch error 4000. The in-page flag cannot
see it, because usher is fetched before the worker's m3u8 hook is in play. A session can fetch
several masters (quality changes, channel switches); the tool takes the last one at or before the
first poll, since a master fetched afterwards never served these polls, and says so on stderr when
there was more than one. Override or supply one by hand with:

```
node tools/fixture-from-polls.js --master master.m3u8 poll1.m3u8 poll2.m3u8 ...
```

If no master is found the field is **omitted** rather than written empty, and the tool says on
stderr that those three functions cannot be exercised without one.

**A HAR contains your cookies and `Authorization` header. Never attach one to an issue** — it is
safe only as local input to this tool, whose output carries neither. The same goes for the raw
`.m3u8` files: until the tool has redacted them they hold your `X-TV-TWITCH-SESSIONID`, `USER-IP`
and signed segment URLs, so redact before pasting anything anywhere.

The tool runs the **shipped** worker functions, pulled out of `vaft.user.js` by `tests/extract.js`
with `postMessage` stubbed, so redaction, leak counting and the `expect` block are identical to the
in-page path by construction. A test rebuilds the committed fixture from its own playlists and
requires the same `expect`. Two limits: it reconstructs the **strip** path, so a break served from
a committed backup will not look the same as it did live; and raw files carry no timestamps, so
`maxPollGapMs` is `null` rather than `0` — unknown, not contiguous. A HAR does carry them.

### From the page, with the capture flag

1. On a Twitch page, in the console:
   ```js
   localStorage.setItem('twitchAdSolutions_capturePlaylists', 'true')
   ```
2. Reload. You should see `[AD DEBUG] Playlist capture ENABLED`.
3. Watch until an ad break starts **and finishes**. Enable it whenever you like — retention is keyed on the break, not on page load, so a midroll twenty minutes later is still captured. Nothing is kept while the stream is clean beyond a few polls of lead-in context, and capture goes quiet again a few polls after the break ends.

   You should then see `[AD DEBUG] Playlist capture armed` on the first poll that is kept. **If `ENABLED` appeared but `armed` never does, nothing was captured** and `tasCaptureFixture()` will return `null`. Before v68.5.38 that was the expected outcome of a CSAI-only break: the trigger was the m3u8's own ad markers, which a CSAI break does not have. Both break types arm the capture now — SSAI from the playlist, CSAI from the ad request the main thread sees — so `armed` not appearing on v68.5.38 or later means no break was detected at all.
4. Dump it:
   ```js
   copy(JSON.stringify(window.tasCaptureFixture(), null, 1))
   ```
5. Turn it off — it is not meant to be left on:
   ```js
   localStorage.removeItem('twitchAdSolutions_capturePlaylists')
   ```

**It is redacted before it leaves the worker**, not afterwards: `USER-IP` is zeroed, session and ad
tokens (`X-TV-TWITCH-SESSIONID`, RADS token, ad session id, click beacon id and `ADVERIFICATIONS` in
either ad namespace, `SERVING-ID`, `VIDEO-SESSION-ID`, `C=`, `E=`) become `REDACTED`, query strings
are dropped whole, and any path
segment over 32 characters becomes a stable `R<hash>` token keeping its extension. Host and path
shape survive, because that is what makes a capture diagnosable. Skim it before posting anyway.

Check **`maxPollGapMs`** before anything else. Polls are about 2s apart, so a value much above
that means the capture has holes and its polls are not the consecutive run a fixture implies. The
CSAI arm covers a window of polls around each ad request, so a break whose ad requests are sparser
than that window is captured in patches; the poll cap can also truncate one mid-break. A gapped
capture is still useful as a record, but do not commit it as a sequence.

Since v68.5.64 `tasCaptureFixture()` splits the capture wherever two polls are more than 10s apart
and keeps only the run with the ad break (or the last run, if no poll had ad markers), logging
`Capture held N separate runs of polls ... leaves out M` when it drops any. Gaps under 10s, such as
a missed poll, are still reported in `maxPollGapMs` and still mean the run is not a clean sequence.

Three things to fix by hand before committing a fixture:

- **`description`** is a placeholder. Say what it is: roll type, logged in or out, pod length, and
  what makes it worth keeping.
- **`expect`** records what the script *did* on that run, not what it *should* do. Review it. If the
  run was buggy, committing it as-is locks the bug in as the expectation.
- **`capturedAt`**, but only when built from raw `.m3u8` files — those carry no timestamp, so it
  falls back to the day the tool ran, which is the day you *built* the fixture, not the day you
  captured it. Set it to the capture date. A HAR timestamps its entries, so `--har` gets this
  right on its own and needs no edit.

**The in-page flag does not capture the master playlist**, so a fixture built from it carries the media playlists only and cannot exercise backup variant selection — `getStreamUrlForResolution`, the codec-family tiering, or the `VIDEO`-group name matching. Use `tools/fixture-from-polls.js` with a HAR, or pass `--master`, to get one; the bundled fixture's was added by hand before the tool existed.

A CSAI capture has no ad markers in any poll — that is what CSAI means — so `trigger` is
`'csai'` and `pollsWithAds` is `0`. It cannot drive the strip path, and it is worth keeping anyway:
it records what the player was actually served while an unblockable ad ran, which no hand-written
playlist can tell you.

Shapes still missing, if you want to help. The repo has eight fixtures now — one preroll and
seven midrolls — so what follows is what they still do not cover, and each is code that runs in
the field against input no test has ever seen:

- a **preroll with a multi-ad pod** — several midrolls have one, but the only preroll is a
  single-ad pod, so the preroll path has never been seen with a real pod.
- a capture spanning **`POD-POSITION` 0 and 1** on one contiguous variant. Twitch does disclose
  later ads (see CLAUDE.md), but all eight fixtures carry position 0 only, so the pod-end
  arithmetic has never been validated end to end. `capture-pod.js` is the right tool and the
  odds are poor — see the note under it.
- a **CSAI-only** break — capturable since v68.5.38, and the playlists are clean by
  definition, so it records what the player was served while an unblockable ad ran.
- anything carrying **`#EXT-X-PART`** or **`#EXT-X-PRELOAD-HINT`** — the code handles both and
  neither has ever appeared.

Three entries came off this list on 2026-12-02, having been disproved rather than filled:
`twitch-maf-ad` (`midroll-fulltail` carries one, so `removeClientSideAdSlotMarkers` has real
input), `#EXT-X-TWITCH-PREFETCH` (in seven of the eight fixtures — it is on essentially every
real poll, about two per playlist, not a rarity) and `#EXT-X-TWITCH-LIVE-SEQUENCE` (same seven).

For a **preroll**, use a fresh tab on a channel you neither follow nor subscribe to; Twitch
tends to skip prerolls otherwise.

Two layers a capture cannot reach at all, so don't expect a fixture to cover them:

- **The backup variant flow.** The tool reconstructs the strip path, so a break served from a
  committed backup will not look as it did live, and `expect` has no way to express what a
  backup player type returned.
- **GQL (`PlaybackAccessToken`) responses**, which drive backup selection. A HAR holds them,
  but they carry auth tokens and `redactPlaylistForCapture` only understands playlists — so
  capturing them safely would need new redaction rules, which is not something to add
  casually to a file whose output gets pasted into public issues.


## Reporting a bug

[Open an issue](https://github.com/Helli24/TwitchAdSolutions/issues/new?template=bug_report.yml) with the script version, browser and install method, what you saw, and the `[AD DEBUG]` lines as described above. Settings are described in [CONFIGURATION.md](CONFIGURATION.md).
