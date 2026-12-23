// Unit tests for TwitchAdSolutions (vaft)
// Run: npm test   (or: node tests/test.js after npm install)
//
// The functions under test are loaded from the shipped files by tests/scripts.js — nothing is
// copied into this file — and every suite runs against both vaft.user.js and vaft-ublock-origin.js,
// so the two formats cannot drift apart unnoticed.

const { formats, findPairDifferences } = require('./scripts');

let passed = 0;
let failed = 0;
let currentFormat = '';

function report(ok, message, detail) {
    if (ok) {
        passed++;
    } else {
        failed++;
        console.error('FAIL [' + currentFormat + ']: ' + message + (detail ? ' — ' + detail : ''));
    }
}

function assert(condition, message) {
    report(!!condition, message);
}

function assertEq(actual, expected, message) {
    report(actual === expected, message, 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}

function assertDeepEq(actual, expected, message) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    report(a === e, message, 'expected ' + e + ', got ' + a);
}

function section(name) {
    console.log('--- [' + currentFormat + '] ' + name + ' ---');
}

// Builds a playlist whose newest segment starts at newestIso; segments are segDur seconds apart
function playlist(firstSeq, count, newestIso, segDur = 2) {
    const newest = Date.parse(newestIso);
    const lines = ['#EXTM3U', '#EXT-X-MEDIA-SEQUENCE:' + firstSeq, '#EXT-X-TWITCH-LIVE-SEQUENCE:' + firstSeq];
    for (let i = 0; i < count; i++) {
        lines.push('#EXT-X-PROGRAM-DATE-TIME:' + new Date(newest - (count - 1 - i) * segDur * 1000).toISOString());
        lines.push('#EXTINF:' + segDur.toFixed(3) + ',live');
        lines.push('https://example.invalid/' + (firstSeq + i) + '.ts');
    }
    return lines.join('\n');
}

// ============================================================
// Worker functions (hasAdTags, stripAdSegments, ...)
// ============================================================
function workerTests(format) {
    const W = format.loadWorker([
        'hasAdTags', 'getMatchedAdSignifiers', 'parseAttributes', 'getServerTimeFromM3u8',
        'replaceServerTimeInM3u8', 'getStreamUrlForResolution', 'stripAdSegments', 'createStreamInfo',
        'getBackupSequenceOffset', 'shiftMediaSequence', 'alignReturnFromBackup', 'getBackupSwitchAlignment', 'keepActiveCleanBackupFirst', 'moveLateMidrollTypesBack', 'isLiveRecordingReady', 'noteServedSegments', 'noteSegmentFetch', 'armReloadPositionProbe', 'describeRequestUrl', 'isReplayPlaylist', 'noteUntrackedPlaylist',
        'planUntrackedAdReload', 'pruneStreamInfos', 'videoCodecFamily', 'parseBackupCandidate', 'useSignedOutBackupToken', 'mayTryOtherBackupLogin', 'switchBackupLogin', 'beginBackupSearch', 'endBackupSearch', 'applyBackupPlaySession', 'noteSignedOutBackupResult', 'isCodecSwapSettling', 'getLiveResumeMs', 'getLiveMarkerAdOver', 'getHeldAdSegmentUrls', 'backupPlaylistHasAds', 'processM3U8'
    ]);
    const newStreamInfo = (overrides) => Object.assign(W.createStreamInfo('test', '', {}), overrides);

    section('hasAdTags');
    assert(W.hasAdTags('stitched-ad-12345.ts') === true, 'detects stitched-ad');
    assert(W.hasAdTags('#EXT-X-CUE-OUT:DURATION=30') === true, 'detects EXT-X-CUE-OUT');
    assert(W.hasAdTags('#EXT-X-DATERANGE:CLASS="twitch-stitched-ad"') === true, 'detects twitch-stitched-ad');
    assert(W.hasAdTags('#EXT-X-DATERANGE:CLASS="twitch-maf-ad"') === true, 'detects twitch-maf-ad');
    assert(W.hasAdTags('#EXT-X-DATERANGE:CLASS="twitch-stitched-mid"') === true, 'detects twitch-stitched-* via prefix');
    // Added upstream (ryanbr "adsignifiers-twitch-trigger") after the old copied tests were written
    assert(W.hasAdTags('#EXT-X-DATERANGE:CLASS="twitch-trigger"') === true, 'detects twitch-trigger');
    assert(W.hasAdTags('normal-segment-12345.ts') === false, 'clean segment returns false');
    assert(W.hasAdTags('#EXTINF:2.000,live\nhttps://video.twitch.tv/segment.ts') === false, 'normal m3u8 returns false');
    assert(W.hasAdTags('') === false, 'empty string returns false');
    // Narrowed out upstream (PR #120 false positives)
    assert(W.hasAdTags('stitched') === false, 'bare stitched is not a signifier');
    assert(W.hasAdTags('X-TV-TWITCH-AD-URL="http://example.com"') === false, 'X-TV-TWITCH-AD is not a signifier');
    assert(W.hasAdTags('#EXT-X-DATERANGE:CLASS="twitch-stream-source"') === false, 'twitch-stream-source is not a signifier');
    assert(W.hasAdTags('#EXT-X-DATERANGE:CLASS="twitch-ad-quartile"') === false, 'twitch-ad-quartile is not a signifier');
    // Marker seen in a field playlist captured during a midroll (2026-10-31)
    assert(W.hasAdTags('#EXT-X-DATERANGE:ID="stitched-ad-1793442681-20320999990",CLASS="twitch-stitched-ad",START-DATE="2026-10-31T10:31:21.988Z",DURATION=20.321') === true, 'detects the field midroll marker');

    section('getMatchedAdSignifiers');
    assertDeepEq(W.getMatchedAdSignifiers('stitched-ad with #EXT-X-CUE-OUT marker'), ['stitched-ad', 'EXT-X-CUE-OUT'], 'matches multiple signifiers');
    assertDeepEq(W.getMatchedAdSignifiers('normal content'), [], 'no matches on clean content');
    assertDeepEq(W.getMatchedAdSignifiers('#EXT-X-DATERANGE:CLASS="twitch-stitched-ad"'), ['stitched-ad', 'twitch-stitched'], 'twitch-stitched-ad matches substring and prefix');

    section('parseAttributes');
    const attrs1 = W.parseAttributes('#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,CODECS="avc1.4D4028",FRAME-RATE=30.0');
    assertEq(attrs1['RESOLUTION'], '1920x1080', 'parses resolution');
    assertEq(attrs1['FRAME-RATE'], 30, 'parses frame rate as number');
    assertEq(attrs1['CODECS'], 'avc1.4D4028', 'parses quoted codecs');
    assertEq(W.parseAttributes('BANDWIDTH=6000000,RESOLUTION=1920x1080')['BANDWIDTH'], 6000000, 'parses bandwidth as number');
    assertEq(W.parseAttributes('#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=852x480,CODECS="hev1.1.6.L120",FRAME-RATE=60.0')['CODECS'], 'hev1.1.6.L120', 'parses HEVC codec');
    assert(typeof W.parseAttributes('') === 'object', 'returns object for empty string');

    section('getServerTimeFromM3u8 / replaceServerTimeInM3u8');
    W.V2API = false;
    assertEq(W.getServerTimeFromM3u8('#EXT-X-TWITCH-ELAPSED-SECS:10.5,SERVER-TIME="1234567890.123"'), '1234567890.123', 'extracts v1 server time');
    assertEq(W.getServerTimeFromM3u8('no server time here'), null, 'null when no v1 server time');
    assertEq(W.getServerTimeFromM3u8('SERVER-TIME="abc"'), null, 'null for non-numeric v1 time');
    const m3u8WithTime = '#EXT-X-TWITCH-ELAPSED-SECS:10.5,SERVER-TIME="1234567890.123"';
    assert(W.replaceServerTimeInM3u8(m3u8WithTime, '9999999999.000').includes('SERVER-TIME="9999999999.000"'), 'replaces v1 server time');
    assertEq(W.replaceServerTimeInM3u8(m3u8WithTime, null), m3u8WithTime, 'unchanged when new time is null');
    W.V2API = true;
    assertEq(W.getServerTimeFromM3u8('#EXT-X-SESSION-DATA:DATA-ID="SERVER-TIME",VALUE="9876543210.456"'), '9876543210.456', 'extracts v2 server time');
    assertEq(W.getServerTimeFromM3u8('#EXT-X-SESSION-DATA:DATA-ID="OTHER",VALUE="123"'), null, 'null for wrong v2 DATA-ID');
    assert(W.replaceServerTimeInM3u8('#EXT-X-SESSION-DATA:DATA-ID="SERVER-TIME",VALUE="1234567890.123"', '9999999999.000').includes('VALUE="9999999999.000"'), 'replaces v2 server time');
    W.V2API = false;

    section('getStreamUrlForResolution');
    const encodingsM3u8 = [
        '#EXTM3U',
        '#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,CODECS="avc1.4D4028",FRAME-RATE=30.0',
        'https://video.twitch.tv/1080p30.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720,CODECS="avc1.4D401F",FRAME-RATE=60.0',
        'https://video.twitch.tv/720p60.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=600000,RESOLUTION=640x360,CODECS="avc1.4D401E",FRAME-RATE=30.0',
        'https://video.twitch.tv/360p30.m3u8'
    ].join('\n');
    assertEq(W.getStreamUrlForResolution(encodingsM3u8, { Resolution: '1920x1080', FrameRate: 30 }), 'https://video.twitch.tv/1080p30.m3u8', 'exact resolution + frame rate');
    assertEq(W.getStreamUrlForResolution(encodingsM3u8, { Resolution: '1280x720', FrameRate: 30 }), 'https://video.twitch.tv/720p60.m3u8', 'resolution match without frame-rate match');
    assert(W.getStreamUrlForResolution(encodingsM3u8, { Resolution: '1600x900', FrameRate: 30 }) != null, 'non-exact resolution returns closest');
    assertEq(W.getStreamUrlForResolution('', { Resolution: '1920x1080', FrameRate: 30 }), null, 'null for empty playlist');
    // 68.15.0: a platform-suffixed backup (site-PS4) comes from another platform's master playlist
    const ps4Master = [
        '#EXTM3U',
        '#EXT-X-STREAM-INF:BANDWIDTH=8000000,RESOLUTION=1920x1080,CODECS="hvc1.1.2.L123.B0,mp4a.40.2",VIDEO="chunked",FRAME-RATE=60.000',
        'https://video.twitch.tv/hevc-1080p60.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1664x936,CODECS="avc1.64002A,mp4a.40.2",VIDEO="chunked",FRAME-RATE=60.000',
        'https://video.twitch.tv/avc-source.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720,CODECS="avc1.4D401F,mp4a.40.2",VIDEO="720p60",FRAME-RATE=60.000',
        'https://video.twitch.tv/avc-720p60.m3u8'
    ].join('\n');
    const avcSource = { Resolution: '1920x1080', FrameRate: 60, Codecs: 'avc1.64002A,mp4a.40.2', Video: 'chunked' };
    assertEq(W.getStreamUrlForResolution(ps4Master, avcSource), 'https://video.twitch.tv/hevc-1080p60.m3u8', 'unchanged default: exact resolution wins regardless of codec');
    assertEq(W.getStreamUrlForResolution(ps4Master, avcSource, true), 'https://video.twitch.tv/avc-source.m3u8', 'sameCodecOnly: an HEVC rendition is skipped, the AVC Source (VIDEO="chunked") is taken');
    assertEq(W.getStreamUrlForResolution(ps4Master, { Resolution: '1280x720', FrameRate: 60, Codecs: 'avc1.4D401F', Video: '720p60' }, true), 'https://video.twitch.tv/avc-720p60.m3u8', 'sameCodecOnly: exact AVC match');
    const hevcOnly = ps4Master.split('\n').slice(0, 3).join('\n');
    assertEq(W.getStreamUrlForResolution(hevcOnly, avcSource, true), 'https://video.twitch.tv/hevc-1080p60.m3u8', 'sameCodecOnly: falls back to the unfiltered choice when no AVC variant exists');
    assertEq(W.getStreamUrlForResolution(encodingsM3u8, { Resolution: '1920x1080', FrameRate: 30 }, true), 'https://video.twitch.tv/1080p30.m3u8', 'sameCodecOnly without known codecs: unchanged result');

    section('parseBackupCandidate (68.15.0)');
    assertDeepEq(W.parseBackupCandidate('site-PS4'), { playerType: 'site', platform: 'ps4', hasPlatformSuffix: true }, "'site-PS4' is site on platform ps4");
    assertDeepEq(W.parseBackupCandidate('autoplay'), { playerType: 'autoplay', platform: 'android', hasPlatformSuffix: false }, 'autoplay stays on android');
    assertDeepEq(W.parseBackupCandidate('embed'), { playerType: 'embed', platform: 'web', hasPlatformSuffix: false }, 'plain types stay on web');
    assertDeepEq(W.parseBackupCandidate('picture-by-picture'), { playerType: 'picture-by-picture', platform: 'web', hasPlatformSuffix: false }, 'a dash without a platform suffix is part of the type');
    assertDeepEq(W.parseBackupCandidate('mobile_web'), { playerType: 'mobile_web', platform: 'web', hasPlatformSuffix: false }, 'mobile_web unchanged');
    const gqlBodies = [];
    const loadedAccessToken = format.loadWorker(['parseBackupCandidate', 'useSignedOutBackupToken', 'applyBackupPlaySession', 'noteSignedOutBackupResult', 'getAccessToken']);
    loadedAccessToken.gqlRequest = (body) => { gqlBodies.push(body); return 'sent'; };
    loadedAccessToken.getAccessToken('chan', 'site-PS4');
    loadedAccessToken.getAccessToken('chan', 'autoplay');
    loadedAccessToken.getAccessToken('chan', 'popout');
    assertDeepEq(gqlBodies.map((b) => b.variables.playerType + '/' + b.variables.platform), ['site/ps4', 'autoplay/android', 'popout/web'], 'the token request carries the parsed player type and platform');
    gqlBodies.length = 0;
    const signedOutFlags = [];
    loadedAccessToken.gqlRequest = (body, signedOut) => { signedOutFlags.push(signedOut); return 'sent'; };
    loadedAccessToken.getAccessToken('chan', 'site', true);
    loadedAccessToken.getAccessToken('chan', 'site', false);
    loadedAccessToken.getAccessToken('chan', 'site');
    assertDeepEq(signedOutFlags, [true, false, false], 'getAccessToken passes signedOut on to gqlRequest only when it is true');

    section('signed-out backup tokens (68.20.0)');
    const gql = format.loadWorker(['gqlRequest']);
    const posted = [];
    gql.postMessage = (msg) => posted.push(msg);
    gql.pendingFetchRequests = new Map();
    gql.setTimeout = () => 0;
    gql.ClientID = 'client-id';
    gql.ClientVersion = 'client-version';
    gql.ClientSession = 'page-session';
    gql.AuthorizationHeader = 'OAuth secret';
    gql.ClientIntegrityHeader = 'integrity';
    gql.GQLDeviceID = 'pagedeviceid';
    gql.gqlRequest({ operationName: 'PlaybackAccessToken' });
    gql.gqlRequest({ operationName: 'PlaybackAccessToken' }, true);
    gql.gqlRequest({ operationName: 'PlaybackAccessToken' }, true);
    const signedInHeaders = posted[0].value.options.headers;
    const signedOutHeaders = posted[1].value.options.headers;
    assertEq(signedInHeaders.Authorization, 'OAuth secret', 'signed in: the login is sent');
    assertEq(signedInHeaders['X-Device-Id'], 'pagedeviceid', "signed in: the page's device id is sent");
    assertDeepEq(Object.keys(signedOutHeaders).sort(), ['Client-ID', 'Client-Version', 'X-Device-Id'], 'signed out: no login, integrity token or session id');
    assert(/^[a-z0-9]{32}$/.test(signedOutHeaders['X-Device-Id']) && signedOutHeaders['X-Device-Id'] !== 'pagedeviceid', 'signed out: a separate random device id');
    assertEq(posted[2].value.options.headers['X-Device-Id'], signedOutHeaders['X-Device-Id'], 'signed out: the device id stays the same for the worker');

    const so = format.loadWorker(['useSignedOutBackupToken', 'applyBackupPlaySession', 'noteSignedOutBackupResult']);
    const soLogs = [];
    so.console = { log: (m) => soLogs.push(String(m)) };
    so.BackupTokensSignedOut = true;
    const soInfo = { SignedInBackupFallback: false, SignedOutBackupFailures: 0, BackupEncodingsM3U8Cache: { site: 'x' }, BackupSessionStartedAt: { site: 1 }, BackupSessionAdSince: { site: 1 } };
    assertEq(so.useSignedOutBackupToken(soInfo), true, 'signed out by default');
    so.BackupTokensSignedOut = false;
    assertEq(so.useSignedOutBackupToken(soInfo), false, 'opt-out: signed in');
    so.BackupTokensSignedOut = true;
    const usherUrl = new URL('https://usher.ttvnw.net/api/channel/hls/chan.m3u8?play_session_id=pagesession&allow_source=true');
    so.applyBackupPlaySession(usherUrl, true);
    assert(/^[0-9a-f]{32}$/.test(usherUrl.searchParams.get('play_session_id')), 'signed out: the backup gets its own play_session_id');
    assertEq(usherUrl.searchParams.get('allow_source'), 'true', 'signed out: the other usher parameters stay');
    const pageUsherUrl = new URL('https://usher.ttvnw.net/api/channel/hls/chan.m3u8?play_session_id=pagesession');
    so.applyBackupPlaySession(pageUsherUrl, false);
    assertEq(pageUsherUrl.searchParams.get('play_session_id'), 'pagesession', "signed in: the page's play_session_id stays");
    assertEq(so.noteSignedOutBackupResult(soInfo, false, 'a'), false, 'first failure: still signed out');
    assertEq(so.noteSignedOutBackupResult(soInfo, true, 'b'), false, 'a usable backup resets the count');
    so.noteSignedOutBackupResult(soInfo, false, 'c');
    so.noteSignedOutBackupResult(soInfo, false, 'd');
    assertEq(soInfo.SignedInBackupFallback, false, 'two failures in a row: still signed out');
    assertEq(so.noteSignedOutBackupResult(soInfo, false, 'usher HTTP 403 for site'), true, 'the third failure in a row switches to signed in');
    assertEq(soInfo.SignedInBackupFallback, true, 'fallback flag set');
    assertDeepEq(Object.keys(soInfo.BackupEncodingsM3U8Cache), [], 'the signed-out sessions are dropped');
    assertEq(so.useSignedOutBackupToken(soInfo), false, 'after the fallback the stream is signed in');
    assert(soLogs.some((l) => l.includes('3 times in a row (last: usher HTTP 403 for site)')), 'the fallback is logged once with its reason');
    assertEq(so.noteSignedOutBackupResult(soInfo, false, 'e'), false, 'after the fallback nothing more is counted');

    section('stripAdSegments');
    W.AdSegmentCache = new Map();
    let info = newStreamInfo();
    let result = W.stripAdSegments(['#EXTM3U', '#EXT-X-TWITCH-PREFETCH:https://prefetch.url', '#EXTINF:2.000,stitched-ad', 'https://ad-1.ts', '#EXTINF:2.000,live', 'https://live-1.ts'].join('\n'), false, info);
    assertEq(info.NumStrippedAdSegments, 1, 'counts stripped ad segment');
    assert(info.IsStrippingAdSegments === true, 'marks as stripping');
    assert(W.AdSegmentCache.has('https://ad-1.ts'), 'caches ad segment URL');
    assert(!result.includes('https://prefetch.url'), 'removes prefetch URLs during ads');

    W.AdSegmentCache = new Map();
    info = newStreamInfo({ NumStrippedAdSegments: 5 });
    W.stripAdSegments(['#EXTM3U', '#EXTINF:2.000,live', 'https://live-1.ts', '#EXTINF:2.000,live', 'https://live-2.ts'].join('\n'), false, info);
    assertEq(info.NumStrippedAdSegments, 0, 'resets stripped count on clean playlist');
    assert(info.IsStrippingAdSegments === false, 'not stripping on clean playlist');

    W.AdSegmentCache = new Map();
    W.stripAdSegments(['#EXTM3U', '#EXT-X-CUE-OUT:DURATION=30', '#EXTINF:2.000,live', 'https://cue-out.ts', '#EXT-X-CUE-IN', '#EXTINF:2.000,live', 'https://normal.ts'].join('\n'), false, newStreamInfo());
    assert(W.AdSegmentCache.has('https://cue-out.ts'), 'strips segment inside CUE-OUT');
    assert(!W.AdSegmentCache.has('https://normal.ts'), 'keeps segment after CUE-IN');

    W.AdSegmentCache = new Map();
    W.stripAdSegments(['#EXTM3U', '#EXTINF:2.000,live', 'https://cdn.twitch.tv/adsquared/ad.ts', '#EXTINF:2.000,live', 'https://cdn.twitch.tv/_404/x.ts', '#EXTINF:2.000,live', 'https://cdn.twitch.tv/processing/y.ts', '#EXTINF:2.000,live', 'https://cdn.twitch.tv/normal.ts'].join('\n'), false, newStreamInfo());
    assert(W.AdSegmentCache.has('https://cdn.twitch.tv/adsquared/ad.ts'), 'detects /adsquared/ URL pattern');
    assert(W.AdSegmentCache.has('https://cdn.twitch.tv/_404/x.ts'), 'detects /_404/ URL pattern');
    assert(W.AdSegmentCache.has('https://cdn.twitch.tv/processing/y.ts'), 'detects /processing URL pattern');
    assert(!W.AdSegmentCache.has('https://cdn.twitch.tv/normal.ts'), 'does not flag a normal URL');

    W.AdSegmentCache = new Map();
    result = W.stripAdSegments(['#EXTM3U', '#EXTINF:2.000,stitched-ad', 'https://ad.ts', 'X-TV-TWITCH-AD-URL="https://tracking.example.com"', 'X-TV-TWITCH-AD-CLICK-TRACKING-URL="https://click.example.com"', 'X-TV-TWITCH-AD-IMPRESSION-URLS="https://imp.example.com"', 'X-TV-TWITCH-AD-COMMERCIAL-ID="abc123"'].join('\n'), false, newStreamInfo());
    assert(result.includes('X-TV-TWITCH-AD-URL="https://twitch.tv"'), 'replaces ad URL');
    assert(result.includes('X-TV-TWITCH-AD-CLICK-TRACKING-URL="https://twitch.tv"'), 'replaces click tracking URL');
    assert(result.includes('X-TV-TWITCH-AD-IMPRESSION-URLS="https://twitch.tv"'), 'replaces impression URLS');
    assert(result.includes('X-TV-TWITCH-AD-COMMERCIAL-ID="abc123"'), 'keeps non-URL attributes');

    W.AdSegmentCache = new Map();
    W.stripAdSegments(['#EXTM3U', '#EXTINF:2.000,live', 'https://live.ts'].join('\n'), true, newStreamInfo());
    assert(W.AdSegmentCache.has('https://live.ts'), 'stripAllSegments strips live segments');

    W.AdSegmentCache = new Map();
    const dupe = ['#EXTM3U', '#EXTINF:2.000,stitched-ad', 'https://same-ad.ts'].join('\n');
    info = newStreamInfo();
    W.stripAdSegments(dupe, false, info);
    assertEq(info.NumStrippedAdSegments, 1, 'first strip counts the segment');
    const info2 = newStreamInfo();
    W.stripAdSegments(dupe, false, info2);
    assertEq(info2.NumStrippedAdSegments, 0, 'already cached segment is not counted again');

    // Fork: AlignBackupSequence (68.8.0) — offsets from field logs (backup/native ranges and newest PDTs)
    section('getBackupSequenceOffset / shiftMediaSequence');
    const cases = [
        // [label, backup first, count, newest, native first, count, newest, expected offset]
        ['15:25 stall (backup numbered 11 lower)', 10630, 14, '2026-10-31T14:25:20.188Z', 10640, 15, '2026-10-31T14:25:21.631Z', 11],
        ['15:43 stall (backup numbered 14 lower)', 11169, 14, '2026-10-31T14:43:18.188Z', 11182, 15, '2026-10-31T14:43:18.279Z', 14],
        ['14:31 smooth (identical numbering)', 9009, 14, '2026-10-31T13:31:18.188Z', 9009, 14, '2026-10-31T13:31:18.188Z', 0],
        ['11:25 smooth (backup newest +1.9s)', 1443, 14, '2026-11-01T10:25:49.611Z', 1441, 15, '2026-11-01T10:25:47.694Z', 0],
        ['papaplatte preroll (native just started)', 957, 14, '2026-11-02T10:46:51.548Z', 0, 3, '2026-11-02T10:46:51.551Z', -968]
    ];
    for (const [label, bFirst, bCount, bNewest, nFirst, nCount, nNewest, expected] of cases) {
        const r = W.getBackupSequenceOffset(playlist(nFirst, nCount, nNewest), playlist(bFirst, bCount, bNewest));
        assertEq(r.offset, expected, label);
        if (expected !== 0) {
            // After the shift the backup's newest segment is numbered within one segment of native's newest
            assert(Math.abs((r.backupInfo.last + r.offset) - r.nativeInfo.last) <= 1, label + ': newest numbers aligned');
        }
    }
    assertEq(W.getBackupSequenceOffset('#EXTM3U\n#EXTINF:2.000,live\nx.ts', playlist(5, 3, '2026-11-01T00:00:00Z')).offset, 0, 'missing sequence/PDT gives offset 0');
    // Fork 68.20.3: nearest rounding for the return from a backup (6.472s = 3.24 segments: floor 3, nearest 3; -3.24: floor -4, nearest -3)
    assertEq(W.getBackupSequenceOffset(playlist(17, 14, '2026-12-13T10:01:00.000Z'), playlist(0, 36, '2026-12-13T10:01:06.472Z')).offset, 30 - 35 + 4, 'floor rounds -3.24 segments down');
    assertEq(W.getBackupSequenceOffset(playlist(17, 14, '2026-12-13T10:01:00.000Z'), playlist(0, 36, '2026-12-13T10:01:06.472Z'), true).offset, 30 - 35 + 3, 'nearest rounds -3.24 segments to -3');
    // A playlist that starts with the short last segment of an ad: the segment length is still 2s
    const shortFirst = playlist(0, 4, '2026-12-13T10:01:06.000Z').replace('#EXTINF:2.000,live', '#EXTINF:0.241,Amazon|1');
    assertEq(W.getBackupSequenceOffset(playlist(17, 14, '2026-12-13T10:01:00.000Z'), shortFirst, true).offset, 30 - 3 + 3, 'the segment length is the longest segment, not a short first one');
    const shifted = W.shiftMediaSequence(playlist(10630, 2, '2026-10-31T14:25:20.188Z'), 11);
    assert(shifted.includes('#EXT-X-MEDIA-SEQUENCE:10641'), 'shifts MEDIA-SEQUENCE');
    assert(shifted.includes('#EXT-X-TWITCH-LIVE-SEQUENCE:10641'), 'shifts TWITCH-LIVE-SEQUENCE');
    const unshifted = playlist(5, 2, '2026-11-01T00:00:00Z');
    assertEq(W.shiftMediaSequence(unshifted, 0), unshifted, 'offset 0 leaves the playlist unchanged');
    assert(W.shiftMediaSequence(playlist(1000, 2, '2026-11-01T00:00:00Z'), -968).includes('#EXT-X-MEDIA-SEQUENCE:32'), 'negative offset shifts down');
    // Preroll (field 21:18: backup 13..26, native 0..2, offset -24): no sequence number below 0
    const prerollBackup = playlist(13, 14, '2026-11-08T20:18:53.384Z');
    const trimmed = W.shiftMediaSequence(prerollBackup, -24);
    assert(trimmed.includes('#EXT-X-MEDIA-SEQUENCE:0\n') && trimmed.includes('#EXT-X-TWITCH-LIVE-SEQUENCE:0\n'), 'a shift below 0 is numbered from 0');
    assert(!/SEQUENCE:-/.test(trimmed), 'never emits a negative sequence number');
    assertEq((trimmed.match(/#EXTINF/g) || []).length, 3, 'keeps exactly the segments that line up with native 0..2');
    assertEq((trimmed.match(/#EXT-X-PROGRAM-DATE-TIME/g) || []).length, 3, 'drops the PROGRAM-DATE-TIME of dropped segments');
    assert(trimmed.includes('/24.ts') && trimmed.includes('/26.ts') && !trimmed.includes('/23.ts'), 'drops the oldest segments, keeps the newest');
    assert(trimmed.includes('2026-11-08T20:18:53.384Z'), 'the newest segment keeps its PROGRAM-DATE-TIME');
    const nextPoll = W.shiftMediaSequence(playlist(15, 14, '2026-11-08T20:18:57.384Z'), -24);
    assert(nextPoll.includes('#EXT-X-MEDIA-SEQUENCE:0\n') && (nextPoll.match(/#EXTINF/g) || []).length === 5, 'the next poll continues the numbering (0..4)');
    const allBelow = W.shiftMediaSequence(playlist(13, 3, '2026-11-08T20:18:53.384Z'), -100);
    assert(allBelow.includes('#EXT-X-MEDIA-SEQUENCE:0\n') && (allBelow.match(/#EXTINF/g) || []).length === 1, 'always keeps at least one segment');
    const withTags = ['#EXTM3U', '#EXT-X-MEDIA-SEQUENCE:2', '#EXT-X-MAP:URI="init.mp4"', '#EXT-X-DATERANGE:ID="x",CLASS="twitch-session"',
        '#EXT-X-PROGRAM-DATE-TIME:2026-11-08T20:00:00.000Z', '#EXTINF:2.000,live', 'a.mp4',
        '#EXT-X-DISCONTINUITY', '#EXT-X-PROGRAM-DATE-TIME:2026-11-08T20:00:02.000Z', '#EXTINF:2.000,live', 'b.mp4',
        '#EXT-X-DISCONTINUITY', '#EXT-X-PROGRAM-DATE-TIME:2026-11-08T20:00:04.000Z', '#EXTINF:2.000,live', 'c.mp4',
        '#EXT-X-TWITCH-PREFETCH:https://example.invalid/d.mp4'].join('\n');
    const trimmedTags = W.shiftMediaSequence(withTags, -4);
    assert(trimmedTags.includes('#EXT-X-MAP:URI="init.mp4"') && trimmedTags.includes('twitch-session') && trimmedTags.includes('#EXT-X-TWITCH-PREFETCH'), 'header, MAP, DATERANGE and prefetch tags survive the trim');
    assert(!trimmedTags.includes('a.mp4') && !trimmedTags.includes('b.mp4') && trimmedTags.includes('c.mp4'), 'drops whole segments');
    assert(trimmedTags.includes('#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-DISCONTINUITY-SEQUENCE:1\n'), 'a dropped discontinuity is counted into DISCONTINUITY-SEQUENCE');
    assertEq((trimmedTags.match(/#EXT-X-DISCONTINUITY\n/g) || []).length, 1, 'the discontinuity before the first kept segment stays');

    // Fork 68.23.2 (field log v135, schradin): clean site-PS4 aligned by -3964, the switch to autoplay 57s later by
    // -3962 from native (native ran 2 ahead through the short ad segments), so the player showed ~4s twice
    section('backup-to-backup switch alignment (68.23.2)');
    {
        const swNow = Date.parse('2026-12-20T16:42:39.500Z');
        // The site-PS4 playlist the player got last: raw 3997..4010 renumbered by -3964 = 33..46, newest 16:42:32.163
        // (raw 3985 was 16:41:42.163 in the field log, 2s per segment)
        const servedSitePs4 = playlist(33, 14, '2026-12-20T16:42:32.163Z');
        const autoplayRaw = playlist(3999, 14, '2026-12-20T16:42:36.163Z');
        const nativeAhead = playlist(22, 30, '2026-12-20T16:42:39.142Z');
        const swInfo = newStreamInfo({ LastServedBackupM3U8: servedSitePs4, LastServedBackupType: 'site-PS4', LastServedBackupAt: swNow - 2000 });
        const fromNative = W.getBackupSequenceOffset(nativeAhead, autoplayRaw);
        assertEq(fromNative.offset, -3962, 'field numbers: native gives -3962');
        let sw = W.getBackupSwitchAlignment(swInfo, nativeAhead, autoplayRaw, swNow);
        assertEq(sw.reference, 'served', 'a switch right after a served backup is matched to that playlist');
        assertEq(sw.offset, -3964, 'the autoplay playlist keeps the numbering the player got (-3964, not -3962)');
        assertEq(sw.backupInfo.last + sw.offset, 48, 'autoplay raw 4012 (16:42:36.163) is numbered 48, two segments after the served 46 (16:42:32.163)');
        sw = W.getBackupSwitchAlignment(swInfo, nativeAhead, autoplayRaw.replace('16:42:36.163', '16:42:36.183'), swNow);
        assertEq(sw.offset, -3964, '20ms of PDT jitter between sessions still gives -3964 (nearest segment, not rounded down)');
        swInfo.LastServedBackupAt = swNow - 60000;
        sw = W.getBackupSwitchAlignment(swInfo, nativeAhead, autoplayRaw, swNow);
        assert(sw.reference === 'native' && sw.offset === -3962, 'a served playlist older than BackupSwitchServedMaxAgeMs (channel left mid-break) is not used');
        sw = W.getBackupSwitchAlignment(newStreamInfo(), nativeAhead, autoplayRaw, swNow);
        assert(sw.reference === 'native' && sw.offset === -3962, 'the first backup of a break is matched to native (as before)');
        swInfo.LastServedBackupAt = swNow - 2000;
        swInfo.LastServedBackupM3U8 = '#EXTM3U\n#EXTINF:2.000,live\nx.ts';
        sw = W.getBackupSwitchAlignment(swInfo, nativeAhead, autoplayRaw, swNow);
        assertEq(sw.reference, 'native', 'a served playlist without sequence or PDT falls back to native');
    }

    section('keepActiveCleanBackupFirst (68.23.2)');
    {
        const logged = [];
        const savedConsole = W.console;
        W.console = { log: (m) => logged.push(String(m)) };
        let kinfo = newStreamInfo({ ActiveBackupPlayerType: 'site-PS4', ActiveBackupWasClean: true });
        let types = ['autoplay', 'site-android', 'site', 'popout'];
        assertEq(W.keepActiveCleanBackupFirst(kinfo, types), true, 'a clean active type missing from the list leads');
        assertDeepEq(types, ['site-PS4', 'autoplay', 'site-android', 'site', 'popout'], 'site-PS4 is put back at the front');
        assert(logged.length === 1 && logged[0].includes('Keeping the clean site-PS4 backup'), 'and that is logged');
        types = ['autoplay', 'site'];
        W.keepActiveCleanBackupFirst(kinfo, types);
        assertEq(logged.length, 1, 'logged once per break');
        kinfo = newStreamInfo({ ActiveBackupPlayerType: 'site', ActiveBackupWasClean: true });
        types = ['autoplay', 'site', 'popout'];
        assertEq(W.keepActiveCleanBackupFirst(kinfo, types), true, 'a clean active type in the list leads');
        assertDeepEq(types, ['site', 'autoplay', 'popout'], 'it is moved to the front (as before)');
        kinfo = newStreamInfo({ ActiveBackupPlayerType: 'site-PS4', ActiveBackupWasClean: false });
        types = ['autoplay', 'site'];
        assertEq(W.keepActiveCleanBackupFirst(kinfo, types), false, 'an ad-laden active backup is not kept');
        assertDeepEq(types, ['autoplay', 'site'], 'the list is unchanged');
        assertEq(W.keepActiveCleanBackupFirst(newStreamInfo(), types), false, 'no active backup: nothing to keep');
        W.console = savedConsole;
    }

    // Fork 68.23.2: where a reloaded player starts compared with where the old one was (log only)
    section('reload position diagnostic (68.23.2)');
    {
        const logged = [];
        const savedConsole = W.console;
        W.console = { log: (m) => logged.push(String(m)) };
        W.ServedSegmentPdts = new Map();
        W.ServedPlaylistGeneration = 0;
        W.LastFetchedSegment = null;
        W.ReloadPositionProbe = null;
        const t0 = 1000000;
        // The backup playlist before the reload: 14 segments, newest 16:43:26.163
        const before = playlist(62, 14, '2026-12-20T16:43:26.163Z');
        W.noteServedSegments(before);
        assertEq(W.ServedSegmentPdts.size, 14, 'every segment of a served playlist is remembered');
        W.noteSegmentFetch('https://example.invalid/74.ts', t0);
        W.noteSegmentFetch('https://example.invalid/75.ts', t0 + 2000);
        assertEq(W.LastFetchedSegment.pdt, Date.parse('2026-12-20T16:43:26.163Z'), 'the last fetched segment is the fetch frontier');
        W.noteSegmentFetch('https://elsewhere.invalid/init.mp4', t0 + 2100);
        assertEq(W.LastFetchedSegment.pdt, Date.parse('2026-12-20T16:43:26.163Z'), 'an unknown URL does not move it');
        W.armReloadPositionProbe({ hard: true, bufferAhead: 1.0 }, t0 + 3000);
        W.noteSegmentFetch('https://example.invalid/75.ts', t0 + 3100);
        assertEq(logged.length, 0, 'a segment from a playlist served before the reload (old player) is not the new start');
        // The reloaded player's first playlist: main numbering, newest 16:43:28.807; it starts at 16:43:24.807
        const after = playlist(100, 3, '2026-12-20T16:43:28.807Z').replace(/example\.invalid/g, 'main.invalid');
        W.noteServedSegments(after);
        W.noteSegmentFetch('https://main.invalid/100.ts', t0 + 4500);
        assert(logged.length === 1 && logged[0].includes('Reload position (hard) — the new player starts at 16:43:24.807, the old player was at about 16:43:27.163 (fetched up to 16:43:28.163, 1.0s buffered): about 2.4s are shown again, 1.5s after the reload'), 'the replayed seconds are logged: ' + logged[0]);
        assertEq(W.ReloadPositionProbe, null, 'logged once per reload');
        W.noteSegmentFetch('https://main.invalid/101.ts', t0 + 6500);
        assertEq(logged.length, 1, 'later segments are not logged');
        // A start past the old playhead is a skip; an unknown buffer ahead still names the frontier
        W.armReloadPositionProbe({ hard: false, bufferAhead: 5.0 }, t0 + 7000);
        W.noteServedSegments(playlist(200, 2, '2026-12-20T16:43:40.000Z').replace(/example\.invalid/g, 'main.invalid'));
        W.noteSegmentFetch('https://main.invalid/201.ts', t0 + 7500);
        assert(logged[1].includes('Reload position (soft)') && logged[1].includes('about') && logged[1].includes('s are skipped'), 'a start past the old playhead is a skip');
        W.armReloadPositionProbe({ hard: true, bufferAhead: null }, t0 + 8000);
        W.noteServedSegments(playlist(300, 2, '2026-12-20T16:43:50.000Z').replace(/example\.invalid/g, 'main.invalid'));
        W.noteSegmentFetch('https://main.invalid/301.ts', t0 + 8500);
        assert(logged[2].includes('the old player had fetched up to') && logged[2].includes('its buffer ahead is unknown'), 'unknown buffer ahead: the frontier is named');
        W.armReloadPositionProbe({ hard: true, bufferAhead: 1 }, t0 + 9000);
        W.noteSegmentFetch('https://main.invalid/301.ts', t0 + 9000 + W.ReloadPositionProbeMaxMs + 1);
        assert(logged[3].includes('fetched no known segment within 20s') && W.ReloadPositionProbe === null, 'a probe without a new segment is dropped after 20s');
        for (let i = 0; i < W.ServedSegmentPdtsMax + 50; i++) {
            W.noteServedSegments(playlist(1000 + i * 3, 3, new Date(Date.parse('2026-12-20T17:00:00Z') + i * 6000).toISOString()));
        }
        assertEq(W.ServedSegmentPdts.size, W.ServedSegmentPdtsMax, 'the URL map is capped');
        W.noteServedSegments('#EXTM3U\n#EXTINF:2.000,live\nx.ts');
        assert(!W.ServedSegmentPdts.has('x.ts'), 'a playlist without PROGRAM-DATE-TIME adds nothing');
        W.console = savedConsole;
    }

    // Fork: ad watchdog (68.10.0)
    section('describeRequestUrl');
    assertEq(W.describeRequestUrl('https://edge.ads.twitch.tv/ads?bp=midroll&token=secret'), 'edge.ads.twitch.tv/ads', 'drops the query (tokens)');
    assertEq(W.describeRequestUrl('https://example.invalid/a#frag'), 'example.invalid/a', 'drops the fragment');
    const longPath = W.describeRequestUrl('https://video-edge.example/v1/segment/' + 'x'.repeat(200) + '.ts');
    assert(longPath.length <= 'video-edge.example'.length + 61 && longPath.endsWith('…'), 'cuts long paths to 60 chars');
    assertEq(W.describeRequestUrl('blob:https://www.twitch.tv/1234'), null, 'blob: URLs are not requests');
    assertEq(W.describeRequestUrl('not a url'), null, 'relative/invalid input gives null');
    assertEq(W.describeRequestUrl(undefined), null, 'undefined gives null');
    assert(Array.isArray(W.RecentWorkerRequests) && W.RecentWorkerRequests.length === 0, 'declareOptions creates the worker request ring buffer');

    // Fork: untracked-playlist diagnostic (68.10.1)
    section('noteUntrackedPlaylist');
    const cleanList = playlist(100, 3, '2026-11-09T00:00:00Z');
    const adList = cleanList.replace('#EXTINF', '#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad"\n#EXTINF');
    const t0 = 1000000;
    assertEq(W.noteUntrackedPlaylist('https://v.example/a.m3u8', '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nx.m3u8', t0), null, 'master playlists are ignored');
    assertEq(W.noteUntrackedPlaylist('https://v.example/vod.m3u8', '#EXTM3U\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:10.000,\n0.ts', t0), null, 'VOD playlists are ignored');
    assertEq(W.noteUntrackedPlaylist('https://v.example/ended.m3u8', cleanList + '\n#EXT-X-ENDLIST', t0), null, 'ended playlists are ignored');
    assertEq(Object.keys(W.UntrackedPlaylists).length, 0, 'ignored playlists do not use up the URL cap');
    const first = W.noteUntrackedPlaylist('https://v.example/a.m3u8?token=secret', cleanList, t0);
    assert(first && first.includes('Untracked media playlist — v.example/a.m3u8') && first.includes('ad markers: none'), 'first sighting of an untracked media playlist is logged');
    assert(!first.includes('secret'), 'no query string in the log');
    assertEq(W.noteUntrackedPlaylist('https://v.example/a.m3u8', cleanList, t0 + 2000), null, 'repeat polls without ads stay quiet');
    const adLine = W.noteUntrackedPlaylist('https://v.example/a.m3u8', adList, t0 + 4000);
    assert(adLine && adLine.includes('carries ads (NOT BLOCKED)') && adLine.includes('stitched-ad'), 'ads in a known untracked playlist are reported');
    assertEq(W.noteUntrackedPlaylist('https://v.example/a.m3u8', adList, t0 + 6000), null, 'ad reports are rate-limited to 30s');
    assert(W.noteUntrackedPlaylist('https://v.example/a.m3u8', adList, t0 + 35000) !== null, 'and repeat after 30s');
    const firstWithAds = W.noteUntrackedPlaylist('https://v.example/b.m3u8', adList, t0);
    assert(firstWithAds.includes('(ADS NOT BLOCKED)'), 'a first sighting with ads says so');
    for (const name of ['c', 'd', 'e']) W.noteUntrackedPlaylist('https://v.example/' + name + '.m3u8', cleanList, t0);
    assertEq(W.noteUntrackedPlaylist('https://v.example/f.m3u8', cleanList, t0), null, 'at most 5 distinct URLs are logged');
    assert(W.noteUntrackedPlaylist('https://v.example/g.m3u8', adList, t0) !== null, 'over the cap, ads are still reported');
    assertEq(W.noteUntrackedPlaylist('https://v.example/h.m3u8', adList, t0 + 1000), null, 'over the cap, one ad report per 30s overall');

    // Fork (68.22.0, field report #65): a replay playlist under /vod/ carries stitched-ad markers but no ENDLIST
    const liveUrl = 'https://video-weaver.example/v1/playlist/abc.m3u8';
    const vodUrl = 'https://euw31.playlist.ttvnw.net/v1/vod/CpExampleVod.m3u8';
    assertEq(W.isReplayPlaylist(liveUrl, adList), false, 'a live playlist is not a replay');
    assertEq(W.isReplayPlaylist(vodUrl, adList), true, 'a /vod/ playlist without ENDLIST is a replay');
    assertEq(W.isReplayPlaylist('not a url', adList + '\n#EXT-X-ENDLIST'), true, 'an ended playlist is a replay');
    assertEq(W.isReplayPlaylist('https://v.example/vod-like.m3u8', adList), false, 'only a /vod/ path segment counts');
    assertEq(W.noteUntrackedPlaylist(vodUrl, adList, t0), null, 'a replay playlist with ad markers is not logged as an untracked live stream');

    // Fork: player reload when an untracked playlist carries ads (68.11.0)
    section('planUntrackedAdReload');
    assertEq(W.planUntrackedAdReload(vodUrl, adList, t0), null, 'a replay playlist with ad markers asks for no reload (68.22.0)');
    assertEq(W.planUntrackedAdReload(liveUrl, cleanList, t0), null, 'no ad markers: nothing to do');
    assertEq(W.planUntrackedAdReload(liveUrl, '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nx.m3u8', t0), null, 'master playlists are ignored');
    assertEq(W.planUntrackedAdReload(liveUrl, adList + '\n#EXT-X-ENDLIST', t0), null, 'ended/VOD playlists are ignored');
    const firstReload = W.planUntrackedAdReload(liveUrl, adList, t0);
    assert(firstReload && firstReload.reload === true && firstReload.log.includes('(1/2 in 10 minutes)'), 'ads in an untracked live playlist ask for a player reload');
    assertEq(W.planUntrackedAdReload(liveUrl, adList, t0 + 2000), null, 'the next polls within 30s do not ask again');
    const secondReload = W.planUntrackedAdReload(liveUrl, adList, t0 + 31000);
    assert(secondReload && secondReload.reload === true && secondReload.log.includes('(2/2'), 'a second reload is allowed after 30s');
    const gaveUp = W.planUntrackedAdReload(liveUrl, adList, t0 + 62000);
    assert(gaveUp && gaveUp.reload === false && gaveUp.log.includes('giving up'), 'after two reloads in 10 minutes it gives up and says so');
    assertEq(W.planUntrackedAdReload(liveUrl, adList, t0 + 93000), null, 'the giving-up line is logged once, not on every poll');
    const afterWindow = W.planUntrackedAdReload(liveUrl, adList, t0 + 31000 + 600001);
    assert(afterWindow && afterWindow.reload === true && afterWindow.log.includes('(1/2'), 'the budget is back once the reloads are older than 10 minutes');
    W.UntrackedReload = false;
    W.UntrackedAdReloads.length = 0;
    assertEq(W.planUntrackedAdReload(liveUrl, adList, t0), null, 'opt-out disables the reload');
    W.UntrackedReload = true;
    // processM3U8 itself: an unknown playlist with ads is passed through and the worker asks for the reload.
    // The untracked branch has no await, so its effects are visible right after the call.
    const workerMessages = [];
    W.postMessage = (message) => workerMessages.push(message);
    W.processM3U8('https://v.example/unknown-with-ads.m3u8', adList, null);
    assertDeepEq(workerMessages, [{ key: 'ReloadPlayer', kind: 'untracked-ads' }], 'processM3U8 posts ReloadPlayer (untracked-ads) for an unknown playlist with ads');
    W.processM3U8('https://v.example/unknown-with-ads.m3u8', adList, null);
    assertEq(workerMessages.length, 1, 'and does not repeat it on the next poll');
    workerMessages.length = 0;
    W.UntrackedAdReloads.length = 0;
    W.processM3U8('https://v.example/unknown-clean.m3u8', cleanList, null);
    assertEq(workerMessages.length, 0, 'an unknown playlist without ads triggers no reload');
    W.processM3U8('https://euw31.playlist.ttvnw.net/v1/vod/CpExampleVod.m3u8', adList, null);
    assertEq(workerMessages.length, 0, 'a replay playlist with ad markers triggers no reload (68.22.0)');

    // Fork: a paused player keeps its stream registered (68.11.0)
    section('pruneStreamInfos');
    const maxAge = W.StreamInfoMaxAgeMs;
    const addStream = (name, seenAgoMs) => {
        const info = W.createStreamInfo(name, '', {});
        info.LastSeenAt = Date.now() - seenAgoMs;
        info.Urls['https://v.example/' + name + '.m3u8'] = {};
        W.StreamInfos[name] = info;
        W.StreamInfosByUrl['https://v.example/' + name + '.m3u8'] = info;
        return info;
    };
    const tracked = () => Object.keys(W.StreamInfosByUrl).sort().join(',');
    for (const key of Object.keys(W.StreamInfos)) delete W.StreamInfos[key];
    for (const key of Object.keys(W.StreamInfosByUrl)) delete W.StreamInfosByUrl[key];
    addStream('paused', 3 * 60 * 60 * 1000);
    W.pruneStreamInfos();
    assertEq(tracked(), 'https://v.example/paused.m3u8', 'the only stream stays registered however long it was not polled (paused player)');
    addStream('paused2', 2 * 60 * 60 * 1000);
    W.pruneStreamInfos();
    assertEq(Object.keys(W.StreamInfos).length, 2, 'two paused streams: neither is pruned');
    addStream('watching', 1000);
    W.pruneStreamInfos();
    assertEq(Object.keys(W.StreamInfos).join(','), 'watching', 'streams left for another one are pruned once that one is being polled');
    assertEq(tracked(), 'https://v.example/watching.m3u8', 'pruning removes the variant URLs of the pruned streams only');
    addStream('recent', maxAge - 60000);
    W.pruneStreamInfos();
    assertEq(Object.keys(W.StreamInfos).sort().join(','), 'recent,watching', 'a stream polled within the window is kept');
    W.StreamInfos.broken = null;
    W.pruneStreamInfos();
    assert(!('broken' in W.StreamInfos), 'malformed entries are removed');
}

// ============================================================
// Main-thread functions
// ============================================================
async function mainTests(format) {
    section('isValidWorker');
    const M = format.loadMain(['workerStringConflicts', 'workerStringReinsert', 'isValidWorker'], {});
    assert(M.isValidWorker({ toString: () => 'function Worker() { /* twitch worker */ }' }) === false, 'rejects worker with twitch conflict');
    assert(M.isValidWorker({ toString: () => 'function Worker() { isVariantA }' }) === true, 'allows TwitchNoSub reinsert pattern');
    assert(M.isValidWorker({ toString: () => 'function Worker() { besuper/ }' }) === true, 'allows besuper reinsert');
    assert(M.isValidWorker({ toString: () => 'function Worker() { /* clean */ }' }) === true, 'allows clean worker');
    assert(M.isValidWorker({ toString: () => 'function Worker() { ${patch_url} }' }) === true, 'allows ${patch_url} reinsert');

    // Fork: unhooked-worker recovery (68.6.0 / 68.9.0)
    section('checkUnhookedPlayerWorker / tryUnhookedPageReload');
    const makeUnhooked = (storage = {}) => {
        const calls = { playerTask: [], pageReloads: 0 };
        const store = (initial) => {
            const data = Object.assign({}, initial);
            return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
        };
        const ctx = format.loadMain(
            ['hookedTwitchWorkers', 'unhookedWorkerState', 'MaxUnhookedWorkerReloads', 'UnhookedPageReloadKey',
                'UnhookedPageReloadMinIntervalMs', 'tryUnhookedPageReload', 'isDocumentHidden', 'checkUnhookedPlayerWorker'],
            {
                playerBufferState: { userPauseIntent: false },
                doTwitchPlayerTask: (...args) => calls.playerTask.push(args),
                document: { hidden: false, pictureInPictureElement: null },
                location: { reload: () => { calls.pageReloads++; } },
                localStorage: store(storage.local),
                sessionStorage: store(storage.session)
            });
        const video = { isConnected: true, readyState: 4, paused: false, ended: false };
        const worker = { postMessage() {} };
        const player = { core: { worker }, getHTMLVideoElement: () => video };
        // Simulates the 5s of playback the check waits for before acting
        const tickAfterWait = () => { ctx.unhookedWorkerState.firstSeenAt = Date.now() - 6000; ctx.checkUnhookedPlayerWorker(player); };
        return { ctx, calls, video, worker, player, tickAfterWait };
    };

    let t = makeUnhooked();
    t.ctx.hookedTwitchWorkers.add(t.worker);
    t.ctx.checkUnhookedPlayerWorker(t.player);
    t.tickAfterWait();
    assertEq(t.calls.playerTask.length, 0, 'hooked worker: no recovery');

    t = makeUnhooked();
    t.ctx.checkUnhookedPlayerWorker(t.player);
    assertEq(t.calls.playerTask.length, 0, 'unhooked worker: waits before acting');
    t.tickAfterWait();
    assertDeepEq(t.calls.playerTask, [[false, true, 'worker-recovery']], 'unhooked worker: one worker-recovery player reload');
    t.tickAfterWait();
    assertEq(t.calls.pageReloads, 1, 'still unhooked after the player reload: page reload');
    assert(t.ctx.sessionStorage.data[t.ctx.UnhookedPageReloadKey], 'page reload stores its timestamp');
    t.tickAfterWait();
    assertEq(t.calls.pageReloads, 1, 'page reload happens only once per page');
    assertEq(t.calls.playerTask.length, 1, 'player reload happens only once per page');

    t = makeUnhooked({ session: { twitchAdSolutions_unhookedPageReloadAt: String(Date.now() - 60 * 1000) } });
    t.ctx.checkUnhookedPlayerWorker(t.player);
    t.tickAfterWait();
    t.tickAfterWait();
    assertEq(t.calls.pageReloads, 0, 'no page reload within 10 minutes of the last one');

    t = makeUnhooked({ local: { twitchAdSolutions_unhookedPageReload: 'false' } });
    t.ctx.checkUnhookedPlayerWorker(t.player);
    t.tickAfterWait();
    t.tickAfterWait();
    assertEq(t.calls.pageReloads, 0, 'page reload opt-out is respected');

    t = makeUnhooked();
    t.video.paused = true;
    t.ctx.checkUnhookedPlayerWorker(t.player);
    t.tickAfterWait();
    assertEq(t.calls.playerTask.length, 0, 'paused video: no recovery');

    // The worker blob is a template literal evaluated when Twitch constructs its worker: a serialized
    // function or injected option that does not exist is a ReferenceError there, which no syntax check sees.
    section('worker blob references');
    const blobSource = format.declarationSource('hookWindowWorker');
    const optionsSource = format.declarationSource('declareOptions');
    const serializedNames = [...blobSource.matchAll(/\$\{(\w+)\.toString\(\)\}/g)].map((m) => m[1]);
    assert(serializedNames.length >= 20, 'finds the functions serialized into the worker blob (' + serializedNames.length + ')');
    assertDeepEq(serializedNames.filter((name) => !format.hasDeclaration(name)), [], 'every function serialized into the worker blob is declared');
    for (const name of ['processM3U8', 'hookWorkerFetch', 'pruneStreamInfos', 'isReplayPlaylist', 'noteUntrackedPlaylist', 'planUntrackedAdReload', 'describeRequestUrl', 'shiftMediaSequence', 'getBackupSequenceOffset', 'alignReturnFromBackup', 'getBackupSwitchAlignment', 'keepActiveCleanBackupFirst', 'moveLateMidrollTypesBack', 'isLiveRecordingReady', 'noteServedSegments', 'noteSegmentFetch', 'armReloadPositionProbe']) {
        assert(serializedNames.includes(name), name + ' is serialized into the worker blob');
    }
    const injectedOptions = [...blobSource.matchAll(/^\s*(\w+) = \$\{(\w+)\};/gm)];
    assert(injectedOptions.length >= 10, 'finds the options injected into the worker blob (' + injectedOptions.length + ')');
    assertDeepEq(injectedOptions.filter((m) => m[1] !== m[2] || !optionsSource.includes('scope.' + m[1] + ' = ')).map((m) => m[0].trim()), [], 'every injected option is declared in declareOptions under the same name');
    assert(injectedOptions.some((m) => m[1] === 'UntrackedReload'), 'UntrackedReload is injected into the worker blob');
    assert(blobSource.includes("e.data.key == 'TriggeredPlayerReload'") && /TriggeredPlayerReload'\) \{\s*HasTriggeredPlayerReload = true;[^}]*armReloadPositionProbe\(e\.data\.value, Date\.now\(\)\)/.test(blobSource), '68.23.2: the worker arms the reload position probe on TriggeredPlayerReload');

    // Fork (68.22.0, ported from ryanbr 68.5.20/68.5.141, ryanbr/TwitchAdSolutions#265; field report #65): replay ad requests
    section('shouldBlockVodAdRequest');
    const vodLogs = [];
    const page = { hostname: 'www.twitch.tv', pathname: '/videos/2345678901', search: '', href: 'https://www.twitch.tv/videos/2345678901' };
    const vod = format.loadMain(['VodAdRequestHosts', 'vodAdBlockState', 'isReplayPage', 'shouldBlockVodAdRequest'], {
        console: { log: (m) => vodLogs.push(String(m)) },
        document: { location: page }
    });
    const adUrl = 'https://edge.ads.twitch.tv/ads?bp=midroll&rt=vast';
    assertEq(vod.shouldBlockVodAdRequest(adUrl, 'fetch'), true, 'a replay page blocks the ad server request');
    assert(vodLogs.length === 1 && vodLogs[0].includes('Blocked replay (VOD) ad request (fetch) #1 — edge.ads.twitch.tv'), 'the first block is logged');
    assertEq(vod.shouldBlockVodAdRequest('https://aax.amazon-adsystem.com/e/x', 'xhr'), true, 'amazon-adsystem.com is blocked too');
    assertEq(vod.shouldBlockVodAdRequest({ url: adUrl }, 'fetch'), true, 'a Request object is read by its url');
    assertEq(vod.shouldBlockVodAdRequest('https://gql.twitch.tv/gql', 'fetch'), false, 'other requests pass');
    assertEq(vod.shouldBlockVodAdRequest('https://example.com/t?r=edge.ads.twitch.tv', 'fetch'), false, 'the host must match, not a substring');
    assertEq(vod.shouldBlockVodAdRequest('https://edge.ads.twitch.tv.example.com/a', 'fetch'), false, 'a look-alike host passes');
    assertEq(vodLogs.length, 1, 'later blocks are logged every 10th time only');
    page.pathname = '/somechannel/v/2345678901';
    assertEq(vod.shouldBlockVodAdRequest(adUrl, 'fetch'), true, 'the /<channel>/v/<id> replay path is a replay page');
    page.pathname = '/somechannel';
    assertEq(vod.shouldBlockVodAdRequest(adUrl, 'fetch'), false, 'a live channel page is never touched');
    page.pathname = '/videos';
    assertEq(vod.shouldBlockVodAdRequest(adUrl, 'fetch'), false, 'the video list is not a replay');
    Object.assign(page, { hostname: 'player.twitch.tv', pathname: '/', search: '?video=v2345678901&parent=example.com' });
    assertEq(vod.shouldBlockVodAdRequest(adUrl, 'fetch'), true, 'the embedded player showing a replay blocks it');
    page.search = '?channel=somechannel&parent=example.com';
    assertEq(vod.shouldBlockVodAdRequest(adUrl, 'fetch'), false, 'the embedded player showing a live channel does not');
    Object.assign(page, { hostname: 'www.twitch.tv', pathname: '/videos/2345678901', search: '' });
    vod.vodAdBlockState.enabled = false;
    assertEq(vod.shouldBlockVodAdRequest(adUrl, 'fetch'), false, 'opt-out disables it');
    assert(format.declarationSource('hookFetch').includes("shouldBlockVodAdRequest(url, 'fetch')"), 'the window fetch hook asks shouldBlockVodAdRequest');
    const xhrHook = format.source().split('XMLHttpRequest.prototype.open = maskAsNative(')[1].split("}, 'open');")[0];
    assert(/if \(shouldBlockVodAdRequest\(url, 'xhr'\)\) \{[^}]*arguments\[1\] = 'https:\/\/blocked-vod-ad\.invalid\/';/.test(xhrHook), 'the XHR hook sends a blocked replay ad request to an unresolvable host');

    // Fork: reload kinds that replace a healthy player (68.11.0)
    section('isRecoveryReloadKind');
    const kinds = format.loadMain(['isRecoveryReloadKind'], {});
    assert(kinds.isRecoveryReloadKind('worker-recovery') && kinds.isRecoveryReloadKind('untracked-ads') && kinds.isRecoveryReloadKind('error-recovery'), 'worker-recovery, untracked-ads and error-recovery replace the player unconditionally');
    assert(kinds.isRecoveryReloadKind('codec-swap'), '68.19.2: codec-swap replaces the player unconditionally too (the soft one ended in Error #4000)');
    assert(!kinds.isRecoveryReloadKind('early') && !kinds.isRecoveryReloadKind('post-ad') && !kinds.isRecoveryReloadKind(undefined), 'early, post-ad and plain reloads keep the healthy-player check');

    // Fork: player error recovery (68.12.0). Field log: soft codec-swap reload at 12:15:51.017, player error
    // 6 ms later, Twitch shows "(Error #4000)", the 'early' reload 390 ms later is dropped (player paused).
    section('player error recovery');
    const makeErrorCtx = () => {
        const logs = [];
        const tasks = [];
        const dom = { playerText: '' };
        const ctx = format.loadMain(
            ['PlayerErrorPattern', 'playerErrorState', 'findPlayerErrorCode', 'planPlayerErrorRecovery', 'checkPlayerErrorRecovery'],
            {
                console: { log: (m) => logs.push(String(m)) },
                document: { querySelector: (selector) => selector === '[data-a-target="video-player"]' ? { textContent: dom.playerText } : null },
                playerBufferState: { lastReloadAt: 0, lastReloadDesc: '', inAdBreak: false },
                doTwitchPlayerTask: (...args) => tasks.push(args)
            });
        return { ctx, logs, tasks, dom };
    };
    let pe = makeErrorCtx();
    const errorText = 'This video is either unavailable or not supported in this browser. (Error #4000)';
    assertEq(pe.ctx.findPlayerErrorCode(), null, 'no error overlay: no code');
    pe.dom.playerText = 'LIVE 1,353 viewers';
    assertEq(pe.ctx.findPlayerErrorCode(), null, 'ordinary player text is not an error');
    pe.dom.playerText = errorText;
    assertEq(pe.ctx.findPlayerErrorCode(), '4000', 'reads the code from Twitch\'s error overlay');
    pe.dom.playerText = 'Beim Abspielen ist ein Fehler aufgetreten. (Fehler #2000)';
    assertEq(pe.ctx.findPlayerErrorCode(), '2000', 'German UI text');
    pe.dom.playerText = 'This content is not available. (Error #5000)';
    assertEq(pe.ctx.findPlayerErrorCode(), null, 'errors a reload cannot fix (#5000) are ignored');

    const p0 = 5000000;
    assertEq(pe.ctx.planPlayerErrorRecovery('4000', p0, 5000, Infinity, false), null, 'an error unrelated to vaft (no recent reload, no ad break) is left alone');
    assertEq(pe.ctx.planPlayerErrorRecovery('4000', p0, 500, 600, true), null, 'waits until the error has been up for 2s');
    const firstRecovery = pe.ctx.planPlayerErrorRecovery('4000', p0, 2500, 2500, false);
    assert(firstRecovery && firstRecovery.reload === true && firstRecovery.log.includes('#4000') && firstRecovery.log.includes('(1/2'), 'error after a vaft reload: replace the player');
    assertEq(pe.ctx.planPlayerErrorRecovery('4000', p0 + 5000, 7500, 5000, false), null, 'no second attempt within 15s');
    const secondRecovery = pe.ctx.planPlayerErrorRecovery('4000', p0 + 16000, 3000, 16000, true);
    assert(secondRecovery && secondRecovery.reload === true && secondRecovery.log.includes('(2/2'), 'a second attempt is allowed after 15s');
    const errorGaveUp = pe.ctx.planPlayerErrorRecovery('4000', p0 + 40000, 3000, 24000, true);
    assert(errorGaveUp && errorGaveUp.reload === false && errorGaveUp.log.includes('giving up'), 'after two attempts in 10 minutes it gives up and says so');
    assertEq(pe.ctx.planPlayerErrorRecovery('4000', p0 + 60000, 3000, 44000, true), null, 'the giving-up line is logged once');
    const errorAfterWindow = pe.ctx.planPlayerErrorRecovery('3000', p0 + 16000 + 600001, 3000, 100, true);
    assert(errorAfterWindow && errorAfterWindow.reload === true && errorAfterWindow.log.includes('(1/2'), 'the budget is back after 10 minutes');
    pe.ctx.playerErrorState.recoveries.length = 0;
    assert(pe.ctx.planPlayerErrorRecovery('4000', p0, 3000, Infinity, true) !== null, 'an error during an ad break is recovered even without a recent reload');
    pe.ctx.playerErrorState.recoveries.length = 0;
    pe.ctx.playerErrorState.enabled = false;
    assertEq(pe.ctx.planPlayerErrorRecovery('4000', p0, 3000, 100, true), null, 'opt-out disables the recovery');

    // The whole check, as the buffer monitor runs it
    pe = makeErrorCtx();
    pe.ctx.playerBufferState.lastReloadAt = Date.now() - 400;
    pe.ctx.playerBufferState.lastReloadDesc = 'soft, codec-swap';
    pe.ctx.playerBufferState.inAdBreak = true;
    pe.ctx.checkPlayerErrorRecovery();
    assertEq(pe.logs.length, 0, 'no error overlay: nothing logged');
    pe.dom.playerText = errorText;
    pe.ctx.checkPlayerErrorRecovery();
    assert(pe.logs.length === 1 && pe.logs[0].includes('Player error #4000 shown') && pe.logs[0].includes('(soft, codec-swap)') && pe.logs[0].includes('ad break: yes'), 'first sighting logs the error with the last reload and the break state');
    assertEq(pe.tasks.length, 0, 'no reload on the first sighting');
    pe.ctx.checkPlayerErrorRecovery();
    assertEq(pe.logs.length, 1, 'the sighting is logged once');
    pe.ctx.playerErrorState.firstSeenAt = Date.now() - 2100;
    pe.ctx.checkPlayerErrorRecovery();
    assertDeepEq(pe.tasks, [[false, true, 'error-recovery']], 'after 2s the player is replaced with an error-recovery reload');
    pe.ctx.checkPlayerErrorRecovery();
    assertEq(pe.tasks.length, 1, 'no second reload on the next tick');
    pe.dom.playerText = 'LIVE';
    pe.ctx.checkPlayerErrorRecovery();
    assert(pe.ctx.playerErrorState.firstSeenAt === 0 && pe.ctx.playerErrorState.logged === false, 'state resets once the error is gone');
    pe = makeErrorCtx();
    pe.dom.playerText = errorText;
    pe.ctx.checkPlayerErrorRecovery();
    pe.ctx.playerErrorState.firstSeenAt = Date.now() - 5000;
    pe.ctx.checkPlayerErrorRecovery();
    assert(pe.logs.length === 1 && pe.logs[0].includes('last vaft reload: none') && pe.tasks.length === 0, 'an error without any vaft involvement is logged but not touched');

    // The real doTwitchPlayerTask with a mocked Twitch player: reload routing for the fork's kinds
    section('doTwitchPlayerTask reload routing');
    const makeReloadCtx = (paused) => {
        const logs = [];
        const srcCalls = [];
        const posted = [];
        const postedValues = [];
        const video = { muted: false, readyState: paused ? 0 : 4, paused: paused, ended: false, isConnected: true };
        const player = { isPaused: () => paused, core: { paused: paused, state: {} }, pause() {}, play() { return Promise.resolve(); }, getHTMLVideoElement: () => video };
        const ctx = format.loadMain(['isRecoveryReloadKind', 'getBufferAhead', 'doTwitchPlayerTask'], {
            console: { log: (m) => logs.push(String(m)) },
            getPlayerAndState: () => ({ player, state: { setSrc: (options) => srcCalls.push(options) } }),
            playerBufferState: { userPauseIntent: false, weJustPaused: 0, lastReloadAt: 0, lastReloadDesc: '' },
            document: { pictureInPictureElement: null, addEventListener() {}, removeEventListener() {}, getElementsByTagName: () => [] },
            localStorage: { getItem: () => null, setItem() {} },
            getPlayerVideoElement: () => video,
            postTwitchWorkerMessage: (key, value) => { posted.push(key); postedValues.push(value); },
            iosSoftReload: false,
            RecoverFromSilentMute: true,
            setTimeout: () => 1,
            setInterval: () => 1, clearInterval() {}, PostReloadLiveEdgePollMs: 250
        });
        return { ctx, logs, srcCalls, posted, postedValues };
    };
    let rl = makeReloadCtx(true);// player stopped with an error: reports paused, readyState 0
    rl.ctx.doTwitchPlayerTask(false, true, 'early');
    assertEq(rl.srcCalls.length, 0, 'an early reload for a paused player is dropped (as before)');
    assert(rl.logs.join('|').includes('Reload request (early) ignored — player is paused'), 'and the drop is logged now');
    rl.ctx.doTwitchPlayerTask(false, true, 'early');
    assertEq(rl.logs.length, 1, 'the drop log is rate-limited');
    rl.ctx.doTwitchPlayerTask(false, true, 'error-recovery');
    assertDeepEq(rl.srcCalls, [{ isNewMediaPlayerInstance: true, refreshAccessToken: true }], 'error-recovery replaces a paused/errored player: new media player instance and new token');
    assertDeepEq(rl.posted, ['TriggeredPlayerReload'], 'and tells the worker about the reload');
    assertDeepEq(rl.postedValues, [{ hard: true, bufferAhead: null }], '68.23.2: with the kind of reload and the old player\'s buffer ahead (unknown here: nothing buffered)');
    assert(rl.logs.join('|').includes('Reloading Twitch player (hard) — error-recovery'), 'the reload log names the kind');
    assertEq(rl.ctx.playerBufferState.lastReloadDesc, 'hard, error-recovery', 'the reload is remembered for the error diagnostic');
    rl = makeReloadCtx(false);
    rl.ctx.doTwitchPlayerTask(false, true, 'codec-swap');
    assertDeepEq(rl.srcCalls, [{ isNewMediaPlayerInstance: true, refreshAccessToken: true }], '68.19.2: codec-swap is a hard reload with a new token (field logs v108/v123: the soft one ended in Error #4000)');
    assert(rl.logs.join('|').includes('Reloading Twitch player (hard) — codec-swap'), 'and is named in the log');
    assert(!rl.logs.join('|').includes('Skipping reload'), 'a codec swap is never skipped as "player healthy"');
    rl = makeReloadCtx(false);
    rl.ctx.doTwitchPlayerTask(false, true);
    assert(rl.logs.join('|').endsWith('Reloading Twitch player (soft)'), 'a reload without a kind logs as before');

    // Fork 68.23.2: the old player's buffer ahead goes with TriggeredPlayerReload (reload position diagnostic)
    section('getBufferAhead (68.23.2)');
    {
        const ba = format.loadMain(['getBufferAhead'], {});
        const ranges = (list) => ({ length: list.length, start: (i) => list[i][0], end: (i) => list[i][1] });
        assertEq(ba.getBufferAhead({ currentTime: 10, buffered: ranges([[0, 4], [8, 11.25]]) }), 1.25, 'seconds to the end of the range that holds the playhead');
        assertEq(ba.getBufferAhead({ currentTime: 5, buffered: ranges([[0, 4], [8, 11]]) }), 0, 'playhead in a gap: nothing ahead');
        assertEq(ba.getBufferAhead(null), null, 'no element: unknown');
        assertEq(ba.getBufferAhead({ currentTime: 1, buffered: { length: 1, start() { throw new Error('x'); }, end: () => 2 } }), null, 'unreadable ranges: unknown');
        assertEq(ba.getBufferAhead({ currentTime: 0, buffered: ranges([[0, Infinity]]) }), null, 'an infinite range: unknown');
    }

    // Fork 68.20.3 (field log v127): after the end-of-break hard reload the player started 13.2s behind live and the
    // seek came only after a fixed 3000ms, replaying ~3s the backup had already shown
    section('post-reload live edge (68.20.3)');
    const driftCtx = () => {
        const logs = [];
        const corrected = [];
        const ctx = format.loadMain(['correctPostReloadDrift'], {
            console: { log: (m) => logs.push(String(m)) },
            startDriftCorrection: (v) => corrected.push(v)
        });
        return { ctx, logs, corrected };
    };
    const mediaAt = (currentTime, bufferedEnd, readyState = 4) => ({ currentTime, readyState, buffered: { length: bufferedEnd === null ? 0 : 1, end: () => bufferedEnd } });
    let dc = driftCtx();
    assertEq(dc.ctx.correctPostReloadDrift(mediaAt(0, null), true, Date.now(), false), false, 'nothing buffered yet: not done');
    assertEq(dc.ctx.correctPostReloadDrift(mediaAt(0, 4, 2), true, Date.now(), false), false, 'readyState below 3: not done');
    let media = mediaAt(6.8, 20);
    assertEq(dc.ctx.correctPostReloadDrift(media, true, Date.now() - 800, false), true, 'hard reload 13.2s behind: done');
    assertEq(media.currentTime, 20, 'it seeks to the live edge');
    assert(dc.logs.length === 1 && dc.logs[0].includes('Post-hard-reload seek to live — 13.2s behind 0.8s after the reload'), 'the seek log says how soon after the reload');
    dc = driftCtx();
    media = mediaAt(17, 20);
    assertEq(dc.ctx.correctPostReloadDrift(media, true, Date.now(), false), false, 'a small drift before 3s: left to the 3000ms check');
    assert(media.currentTime === 17 && dc.corrected.length === 0 && dc.logs.length === 0, 'and nothing is changed');
    assertEq(dc.ctx.correctPostReloadDrift(media, true, Date.now(), true), true, 'the 3000ms check takes it');
    assert(dc.corrected.length === 1 && dc.logs[0].includes('Post-reload live drift correction: 3.0s behind'), 'with the gradual drift correction, as before');
    dc = driftCtx();
    media = mediaAt(6.8, 20);
    dc.ctx.correctPostReloadDrift(media, false, Date.now(), true);
    assert(media.currentTime === 6.8 && dc.corrected.length === 1, 'a soft reload never seeks (as before)');
    // The real doTwitchPlayerTask: the check runs on the new <video> right after a hard reload
    const liveEdgeReload = (hard) => {
        const logs = [];
        const intervals = [];
        const timeouts = [];
        const oldVideo = Object.assign(mediaAt(90, 102), { muted: true, paused: false, ended: false, isConnected: true });
        const newVideo = Object.assign(mediaAt(6.8, 20), { muted: false, paused: false, ended: false, isConnected: true });
        let current = oldVideo;
        const player = { isPaused: () => false, core: { paused: false, state: {} }, pause() {}, play() { return Promise.resolve(); }, getHTMLVideoElement: () => current };
        const ctx = format.loadMain(['isRecoveryReloadKind', 'correctPostReloadDrift', 'getBufferAhead', 'doTwitchPlayerTask'], {
            console: { log: (m) => logs.push(String(m)) },
            getPlayerAndState: () => ({ player, state: { setSrc() {} } }),
            playerBufferState: { userPauseIntent: false, weJustPaused: 0, lastReloadAt: 0, lastReloadDesc: '' },
            document: { pictureInPictureElement: null, addEventListener() {}, removeEventListener() {}, getElementsByTagName: () => [current] },
            localStorage: { getItem: () => null, setItem() {} },
            getPlayerVideoElement: () => current,
            postTwitchWorkerMessage() {},
            iosSoftReload: false,
            RecoverFromSilentMute: true,
            startDriftCorrection() { logs.push('drift correction started'); },
            setTimeout: (fn, ms) => { timeouts.push({ fn, ms }); return timeouts.length; },
            setInterval: (fn, ms) => { intervals.push({ fn, ms, cleared: false }); return intervals.length; },
            clearInterval: (id) => { if (intervals[id - 1]) intervals[id - 1].cleared = true; },
            PostReloadLiveEdgePollMs: 250
        });
        ctx.doTwitchPlayerTask(false, true, hard ? 'early' : 'post-ad');
        return { logs, intervals, timeouts, oldVideo, newVideo, setCurrent: (v) => { current = v; } };
    };
    let le = liveEdgeReload(true);
    assertEq(le.intervals.length, 1, 'a hard reload starts the live-edge check');
    assertEq(le.intervals[0].ms, 250, 'every 250ms');
    le.intervals[0].fn();
    assertEq(le.oldVideo.currentTime, 90, 'the old <video> (12s of buffer ahead) is never touched');
    assertEq(le.intervals[0].cleared, false, 'and the check goes on');
    le.setCurrent(le.newVideo);
    le.intervals[0].fn();
    assertEq(le.newVideo.currentTime, 20, 'the new <video> 13.2s behind is moved to the live edge at once');
    assertEq(le.intervals[0].cleared, true, 'and the check stops');
    le.newVideo.currentTime = 16;// playing on, 4s behind its buffer end
    le.timeouts.find((t) => t.ms === 3000).fn();
    assertEq(le.logs.filter((l) => l.includes('Post-hard-reload seek') || l.includes('drift correction')).length, 1, 'the 3000ms check does not act a second time');
    le = liveEdgeReload(false);
    assertEq(le.intervals.length, 0, 'a soft reload has no early check');
    le.setCurrent(le.newVideo);
    le.timeouts.find((t) => t.ms === 3000).fn();
    assert(le.logs.some((l) => l.includes('Post-reload live drift correction: 13.2s behind')), 'a soft reload keeps the 3000ms drift correction');

    // 68.18.0 (from ryanbr#342): a reload under Auto quality leaves the saved preference on Auto
    const qualityReload = (saved) => {
        const store = { 'video-quality': saved };
        const writes = [];
        const video = { muted: false, readyState: 4, paused: false, ended: false, isConnected: true };
        const player = { isPaused: () => false, core: { paused: false, state: { quality: { group: '480p30' } } }, pause() {}, play() { return Promise.resolve(); }, getHTMLVideoElement: () => video };
        const ctx = format.loadMain(['isRecoveryReloadKind', 'isFixedQualityPreference', 'getBufferAhead', 'doTwitchPlayerTask'], {
            getPlayerAndState: () => ({ player, state: { setSrc() {} } }),
            playerBufferState: { userPauseIntent: false, weJustPaused: 0, lastReloadAt: 0, lastReloadDesc: '' },
            document: { pictureInPictureElement: null, addEventListener() {}, removeEventListener() {}, getElementsByTagName: () => [] },
            localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { writes.push([k, v]); store[k] = v; } },
            getPlayerVideoElement: () => video,
            postTwitchWorkerMessage() {},
            localStorageHookFailed: false,
            iosSoftReload: false,
            RecoverFromSilentMute: true,
            setTimeout: () => 1,
            setInterval: () => 1, clearInterval() {}, PostReloadLiveEdgePollMs: 250
        });
        ctx.doTwitchPlayerTask(false, true, 'worker-recovery');
        return writes.filter(([k]) => k === 'video-quality');
    };
    assertDeepEq(qualityReload('{"default":"auto"}'), [], 'Auto: the playing rendition is not written over the preference');
    assertDeepEq(qualityReload('{"default":"chunked"}'), [['video-quality', '{"default":"480p30"}']], 'a fixed quality: the playing rendition is saved for the reload, as before');

    // 68.23.3 (diagnostic, field log 20.12.): the 3000ms post-reload unmute writes a log line
    const unmuteReload = (savedMuted, userMuteIntent) => {
        const store = savedMuted === null ? {} : { 'video-muted': savedMuted };
        const logs = [];
        const timeouts = [];
        const video = { muted: true, readyState: 4, paused: false, ended: false, isConnected: true, buffered: { length: 0 } };
        const player = { isPaused: () => false, core: { paused: false, state: {} }, pause() {}, play() { return Promise.resolve(); }, getHTMLVideoElement: () => video };
        const ctx = format.loadMain(['isRecoveryReloadKind', 'isFixedQualityPreference', 'getBufferAhead', 'correctPostReloadDrift', 'doTwitchPlayerTask'], {
            console: { log: (m) => logs.push(String(m)) },
            getPlayerAndState: () => ({ player, state: { setSrc() {} } }),
            playerBufferState: { userPauseIntent: false, weJustPaused: 0, lastReloadAt: 0, lastReloadDesc: '', userMuteIntent, vaftEverUnmuted: false },
            document: { pictureInPictureElement: null, addEventListener() {}, removeEventListener() {}, getElementsByTagName: () => [video] },
            localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
            getPlayerVideoElement: () => video,
            postTwitchWorkerMessage() {},
            localStorageHookFailed: false,
            iosSoftReload: false,
            RecoverFromSilentMute: true,
            setTimeout: (fn, ms) => { timeouts.push({ fn, ms }); return 1; },
            setInterval: () => 1, clearInterval() {}, PostReloadLiveEdgePollMs: 250
        });
        ctx.doTwitchPlayerTask(false, true, 'worker-recovery');
        timeouts.find((t) => t.ms === 3000).fn();
        return { muted: video.muted, lines: logs.filter((l) => l.includes('Post-reload unmute (3s check)')) };
    };
    let um = unmuteReload(null, true);
    assertEq(um.muted, false, 'no saved mute: the 3s check unmutes, as before');
    assertDeepEq(um.lines, ['[AD DEBUG] Post-reload unmute (3s check) — video-muted in localStorage: not set, user mute: yes'], 'and says so, with the saved value and the user mute');
    um = unmuteReload('{"default":false}', false);
    assertDeepEq(um.lines, ['[AD DEBUG] Post-reload unmute (3s check) — video-muted in localStorage: {"default":false}, user mute: no'], 'the saved value is quoted as stored');
    um = unmuteReload('{"default":true}', true);
    assertEq(um.muted, true, 'a saved mute keeps the player muted');
    assertEq(um.lines.length, 0, 'no unmute, no line');

    // Fork: one buffer monitor chain (68.12.1, ryanbr/TwitchAdSolutions#267). Runs the real
    // monitorPlayerBuffering with fake timers; with no player found, a tick only does the cheap parts.
    section('buffer monitor scheduling');
    const makeMonitor = (options = {}) => {
        const clock = { now: 0, nextId: 1, timers: new Map() };
        const listeners = {};
        const counts = { ticks: 0 };
        const doc = { hidden: false, pictureInPictureElement: null, addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); } };
        const ctx = format.loadMain(['playerForMonitoringBuffering', 'monitorTickTimer', 'scheduleMonitorTick', 'isDocumentHidden', 'isVideoPresentationHidden', 'hookMonitorVisibility', 'monitorPlayerBuffering'], {
            setTimeout: (fn, ms) => { const id = clock.nextId++; clock.timers.set(id, { at: clock.now + ms, fn }); return id; },
            clearTimeout: (id) => clock.timers.delete(id),
            document: doc,
            getPlayerAndState: () => {
                counts.ticks++;
                if (options.throwOnTick && counts.ticks === options.throwOnTick) throw new Error('simulated failure inside a tick');
                return null;
            },
            isActivelyStrippingAds: false,
            playerBufferState: { isLive: false, inAdBreak: false },
            updateAdblockBanner() {},
            hideTwitchAdOverlays() {},
            PlayerBufferingDelay: 600,
            DisablePostBreakWedge: false
        });
        // Runs due timers in time order; an exception in a timer is swallowed like a browser does
        const runUntil = (t) => {
            // Guard: a scheduling bug can multiply the pending ticks; fail the check instead of hanging the run
            for (let executed = 0; ; executed++) {
                if (executed > 5000 || clock.timers.size > 500) {
                    clock.timers.clear();
                    counts.runaway = true;
                    break;
                }
                let due = null;
                for (const [id, timer] of clock.timers) {
                    if (timer.at <= t && (!due || timer.at < due[1].at)) due = [id, timer];
                }
                if (!due) break;
                clock.timers.delete(due[0]);
                clock.now = due[1].at;
                try { due[1].fn(); } catch {}
            }
            clock.now = t;
        };
        const tabReturn = () => (listeners.visibilitychange || []).forEach((fn) => fn());
        return { ctx, clock, counts, doc, runUntil, tabReturn };
    };
    let mon = makeMonitor();
    mon.ctx.monitorPlayerBuffering();
    mon.runUntil(6000);
    assert(!mon.counts.runaway, 'the number of pending ticks does not grow');
    assertEq(mon.counts.ticks, 11, 'one chain: a tick every 600ms (11 in the first 6s incl. the start)');
    assertEq(mon.clock.timers.size, 1, 'exactly one tick pending');
    for (let i = 0; i < 10; i++) {
        mon.tabReturn();
        mon.runUntil(mon.clock.now + 200);
    }
    assertEq(mon.clock.timers.size, 1, 'after 10 tab returns still exactly one tick pending (upstream: one more chain per return)');
    mon.counts.ticks = 0;
    mon.runUntil(mon.clock.now + 6000);
    assertEq(mon.counts.ticks, 10, 'and still 10 ticks per 6s (upstream measurement in #267: 110)');
    mon.tabReturn();
    const pendingAfterReturn = [...mon.clock.timers.values()][0];
    assert(mon.clock.timers.size === 1 && pendingAfterReturn.at - mon.clock.now === 100, 'a tab return moves the pending tick to 100ms instead of adding one');
    mon.doc.hidden = true;
    mon.runUntil(mon.clock.now + 200);
    assertEq([...mon.clock.timers.values()][0].at - mon.clock.now, 1800 - 100, 'hidden tab: the next tick comes after the 3x delay');
    mon = makeMonitor({ throwOnTick: 3 });
    mon.ctx.monitorPlayerBuffering();
    mon.runUntil(3000);
    assert(mon.counts.ticks >= 5 && mon.clock.timers.size === 1, 'an exception inside a tick does not end the chain (upstream: the chain stopped)');

    // Fork: user mute intent (68.9.1, input filter 68.10.3)
    // Fork 68.13.0: no loading-circle reload while the worker reports that every backup type carries ads
    section('loading-circle reload during an ad break');
    const loadingCircle = (allBackupsAdLaden) => {
        const calls = [];
        const video = { ended: false, readyState: 1, paused: true, networkState: 2, addEventListener() {}, __tasIntentHooked: true };
        const player = { getHTMLVideoElement: () => video, isPaused: () => true, core: { state: {} } };
        const state = { props: { content: { type: 'live' } } };
        const ctx = format.loadMain(['playerForMonitoringBuffering', 'monitorTickTimer', 'scheduleMonitorTick', 'isDocumentHidden', 'isVideoPresentationHidden', 'hookMonitorVisibility', 'monitorPlayerBuffering'], {
            setTimeout: () => 1, clearTimeout() {},
            document: { hidden: false, pictureInPictureElement: null, addEventListener() {} },
            getPlayerAndState: () => ({ player, state }),
            checkUnhookedPlayerWorker() {}, checkAdWatchdog() {}, checkPlayerErrorRecovery() {},
            isActivelyStrippingAds: true,
            playerBufferState: { isLive: true, inAdBreak: true, hasHadData: true, userPauseIntent: false, lastAdStallReloadAt: 0, lastReloadAt: 0, adStallStartAt: Date.now() - 4000, allBackupsAdLaden },
            doTwitchPlayerTask: (...args) => calls.push(args),
            updateAdblockBanner() {}, hideTwitchAdOverlays() {},
            PlayerBufferingDelay: 600, PlayerBufferingMinRepeatDelay: 8000, DisablePostBreakWedge: true
        });
        ctx.monitorPlayerBuffering();
        return calls;
    };
    assertDeepEq(loadingCircle(false), [[false, true, 'early']], 'a stalled player during an ad break is reloaded after 3s');
    assertDeepEq(loadingCircle(true), [], 'no reload while every backup type carries ads');

    // Fork (68.21.3, #61, from ryanbr 68.5.31): Chrome stops decoding video in a hidden tab, so the post-break wedge check
    // and the position-jump drift check must not act there. Runs the real monitorPlayerBuffering tick by tick.
    section('wedge and drift checks in a hidden tab (68.21.3, #61, from ryanbr 68.5.31)');
    const makePlayback = (options = {}) => {
        const doc = { hidden: !!options.hidden, pictureInPictureElement: options.pip ? {} : null, addEventListener() {} };
        // The video plays on (currentTime +0.6s per tick) but decodes frames only while visible, like Chrome
        const video = { ended: false, paused: false, readyState: 4, videoWidth: 1280, currentTime: 100, frames: 1000, networkState: 2,
            buffered: { length: 1, start: () => 0, end: () => 200 }, addEventListener() {}, __tasIntentHooked: true,
            getVideoPlaybackQuality() { return { totalVideoFrames: this.frames }; } };
        const coreState = { position: 100, bufferedPosition: 102 };
        const player = { core: { state: coreState }, getHTMLVideoElement: () => video, isPaused: () => false, getState: () => 'Playing', getBufferDuration: () => 2 };
        const state = { props: { content: { type: 'live' } } };
        const tasks = [];
        const drifts = [];
        const logs = [];
        const pbs = { isLive: true, inAdBreak: false, wedgePrevInAdBreak: true, hasStreamStarted: true, userPauseIntent: false,
            lastFixTime: options.blockBufferCheck ? Date.now() + 1e9 : 0, lastReloadAt: 0, lastBackupSwitchAt: 0, position: 0, bufferedPosition: 0, bufferDuration: 0, numSame: 0, fixAttempts: 0 };
        const ctx = format.loadMain(['playerForMonitoringBuffering', 'monitorTickTimer', 'scheduleMonitorTick', 'isDocumentHidden', 'isVideoPresentationHidden', 'hookMonitorVisibility', 'monitorPlayerBuffering'], {
            setTimeout: () => 1, clearTimeout() {},
            document: doc,
            console: { log: (m) => logs.push(String(m)), error() {} },
            getPlayerAndState: () => ({ player, state }),
            checkUnhookedPlayerWorker() {}, checkAdWatchdog() {}, checkPlayerErrorRecovery() {},
            isActivelyStrippingAds: false,
            playerBufferState: pbs,
            doTwitchPlayerTask: (...args) => tasks.push(args),
            startDriftCorrection: () => drifts.push(1),
            updateAdblockBanner() {}, hideTwitchAdOverlays() {},
            PlayerBufferingDelay: 600, PlayerBufferingMinRepeatDelay: 8000, PlayerBufferingDangerZone: 1, PlayerBufferingSameStateCount: 3,
            PlayerBufferingPrerollCheckEnabled: false, PlayerBufferingPrerollCheckOffset: 5, PlayerBufferingDoPlayerReload: false,
            DisableReloadCap: false, DisablePostBreakWedge: false
        });
        const tick = (n = 1, positionStep = 0.6) => {
            for (let i = 0; i < n; i++) {
                ctx.monitorPlayerBuffering();
                video.currentTime += 0.6;
                coreState.position += positionStep;
                coreState.bufferedPosition += positionStep;
                if (!doc.hidden || doc.pictureInPictureElement) video.frames += 18;
            }
        };
        return { doc, video, pbs, tasks, drifts, logs, tick };
    };
    const wedgeNudges = (pb) => pb.logs.filter((l) => l.includes('Post-break video wedge')).length;
    let pb = makePlayback({ hidden: false, blockBufferCheck: true });
    pb.tick(1);
    pb.doc.hidden = true;
    pb.tick(30);
    assertEq(wedgeNudges(pb), 0, 'hidden tab after a break: no wedge nudge although no frames are decoded (field log #61: pause/play left the player paused)');
    assertDeepEq(pb.tasks, [], 'hidden tab after a break: no pause/play and no reload');
    assertEq(pb.pbs.wedgeEvalsRemaining, 40, 'hidden ticks do not use up the watch window');
    assertEq(pb.pbs.wedgeLastTime, -1, 'hidden ticks drop the baseline');
    pb.doc.hidden = false;
    pb.tick(10);
    assertEq(wedgeNudges(pb), 0, 'back in the visible tab with frames decoded: still no nudge (the hidden span is not compared against zero new frames)');
    pb = makePlayback({ hidden: false, blockBufferCheck: true });
    pb.video.getVideoPlaybackQuality = () => ({ totalVideoFrames: 1000 });
    pb.tick(10);
    assertEq(wedgeNudges(pb), 1, 'visible tab, frames really stuck: the wedge check still nudges');
    assertDeepEq(pb.tasks, [[true, false]], 'visible tab: the nudge is a pause/play');
    pb = makePlayback({ hidden: true, pip: true, blockBufferCheck: true });
    pb.video.getVideoPlaybackQuality = () => ({ totalVideoFrames: 1000 });
    pb.tick(10);
    assertEq(wedgeNudges(pb), 1, 'picture-in-picture counts as visible: a real wedge is still caught');

    const driftStarts = (pb) => pb.logs.filter((l) => l.includes('Position jumped')).length;
    pb = makePlayback({ hidden: true });
    pb.pbs.wedgeEvalsRemaining = 0;
    pb.tick(6, 6);
    assertEq(driftStarts(pb), 0, 'hidden tab: stretched timers make the position jump 6s per tick, no drift correction');
    assertEq(pb.drifts.length, 0, 'hidden tab: the stream is not played at 1.1x');
    pb.doc.hidden = false;
    pb.tick(1, 6);
    assertEq(driftStarts(pb), 0, 'first visible tick: only a new baseline, no jump against the position from the hidden tab');
    pb.tick(1, 6);
    assertEq(driftStarts(pb), 1, 'visible tab: a real 6s jump still starts the drift correction');

    section('ad-block banner text (68.15.1)');
    const bannerCtx = format.loadMain(['adblockBannerText'], {});
    assertEq(bannerCtx.adblockBannerText({ hasAds: true, isMidroll: true, activeBackupPlayerType: 'autoplay' }), 'Blocking midroll ads (autoplay)', 'a clean backup: the usual text');
    assertEq(bannerCtx.adblockBannerText({ hasAds: true, isMidroll: false, isStrippingAdSegments: true, activeBackupPlayerType: null }), 'Blocking ads (stripping)', 'stripping without a backup: the usual text');
    const adLadenText = bannerCtx.adblockBannerText({ hasAds: true, isMidroll: false, activeBackupPlayerType: 'embed', allBackupsAdLaden: true });
    assert(adLadenText.startsWith('Blocking ads — Twitch has ads on every stream right now'), 'every backup type ad-laden: the banner explains the black picture');
    assert(!adLadenText.includes('(embed)'), 'every backup type ad-laden: no backup type name');

    section('tab-focus resume with a faked visibility (68.19.1, from ryanbr#245, field report #51)');
    // FrankerFaceZ Enhancing defines document.hidden on the document itself and reports "visible" for a few
    // seconds after the tab is left, then sends its own visibilitychange
    const makeVisibility = () => {
        const state = { realHidden: false, fakeHidden: null };
        function Document() {}
        Object.defineProperty(Document.prototype, 'hidden', { get() { return state.realHidden; }, configurable: true });
        const listeners = {};
        const doc = Object.create(Document.prototype);
        Object.defineProperty(doc, 'hidden', { get() { return state.fakeHidden === null ? state.realHidden : state.fakeHidden; }, configurable: true });
        doc.addEventListener = (type, fn) => { listeners[type] = fn; };
        doc.getElementById = () => null;
        const plays = [];
        const video = { paused: false, ended: false, play() { plays.push(1); this.paused = false; return Promise.resolve(); } };
        const store = {};
        const tasks = [];
        const timers = [];
        const logs = [];
        const ctx = format.loadMain(['isDocumentHidden', 'hiddenReloadState', 'deferEndOfBreakReload', 'takeDeferredEndOfBreakReload', 'onContentLoaded'], {
            Document, document: doc,
            console: { log: (m) => logs.push(String(m)) },
            getPlayerVideoElement: () => video,
            playerBufferState: { hasStreamStarted: false, userPauseIntent: false, inAdBreak: false },
            doTwitchPlayerTask: (...args) => tasks.push({ args, paused: video.paused }),
            setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
            localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
            maskAsNative: (fn) => fn,
            localStorageHookFailed: false
        });
        ctx.onContentLoaded();
        const fire = () => listeners.visibilitychange();
        const runTimers = () => timers.splice(0).forEach((t) => t.fn());
        return { ctx, state, video, plays, fire, tasks, timers, runTimers, logs };
    };
    let vis = makeVisibility();
    vis.state.realHidden = true;
    vis.state.fakeHidden = false;
    assertEq(vis.ctx.isDocumentHidden(), true, 'the real visibility is read past the faked document.hidden');
    // #51: paused on purpose, tab left with FFZ faking "visible", then back
    vis = makeVisibility();
    vis.video.paused = true;
    vis.state.realHidden = true;
    vis.state.fakeHidden = false;
    vis.fire();
    vis.state.fakeHidden = null;
    vis.state.realHidden = false;
    vis.fire();
    assertEq(vis.plays.length, 0, '#51: a video paused on purpose stays paused across the tab switch');
    // a visible event without a hidden one before it never resumes (the old default was "was playing")
    vis = makeVisibility();
    vis.video.paused = true;
    vis.fire();
    assertEq(vis.plays.length, 0, 'no resume without having seen the tab go hidden');
    // the case the handler exists for: playing, tab hidden, Twitch pauses for an ad, tab back
    vis = makeVisibility();
    vis.state.realHidden = true;
    vis.fire();
    vis.video.paused = true;
    vis.ctx.playerBufferState.userPauseIntent = true;// Twitch's ad pause looks like a user pause
    vis.state.realHidden = false;
    vis.fire();
    assertEq(vis.plays.length, 1, "a video Twitch paused while the tab was hidden is resumed on return");
    assertEq(vis.ctx.playerBufferState.userPauseIntent, false, 'and the pause intent it set is cleared');
    // the same with FFZ faking "visible" when the tab is left: the real visibility still records the hidden tab
    vis = makeVisibility();
    vis.state.realHidden = true;
    vis.state.fakeHidden = false;
    vis.fire();
    vis.video.paused = true;
    vis.state.fakeHidden = null;
    vis.state.realHidden = false;
    vis.fire();
    assertEq(vis.plays.length, 1, 'with a faked visibility, a video Twitch paused while hidden is still resumed');

    section('end-of-break reload in a hidden tab (68.21.2, #61)');
    // Field log v130 (#61): the hard end-of-break reload ran in a background tab and the new player stayed
    // paused until the tab was shown again
    vis = makeVisibility();
    let defer = vis.ctx.deferEndOfBreakReload;
    assertEq(defer('early', false, false, 1000), false, 'visible tab: the reload runs at once');
    assertEq(defer('early', true, true, 1000), false, 'hidden tab with picture-in-picture: the reload runs at once');
    assertEq(vis.ctx.hiddenReloadState.pendingKind, null, 'nothing postponed so far');
    vis.ctx.hiddenReloadState.enabled = false;
    assertEq(defer('early', true, false, 1000), false, 'opt-out: the reload runs in a hidden tab too');
    vis.ctx.hiddenReloadState.enabled = true;
    assertEq(defer('post-ad', true, false, 1000), true, 'hidden tab: the reload is postponed');
    assert(vis.logs.some((l) => l.includes('End-of-break reload (post-ad) postponed — the tab is hidden')), 'and that is logged');
    defer('early', true, false, 2000);
    defer('post-ad', true, false, 3000);
    assertEq(vis.ctx.hiddenReloadState.pendingKind, 'early', 'two breaks in one hidden stretch: the hard reload wins');
    assertEq(vis.ctx.takeDeferredEndOfBreakReload(false, 13000), 'early', 'the postponed kind is handed out once');
    assert(vis.logs.some((l) => l.includes('running the end-of-break reload (early) postponed 10s ago')), 'with how long it waited');
    assertEq(vis.ctx.takeDeferredEndOfBreakReload(false, 14000), null, 'and only once');
    defer('early', true, false, 20000);
    assertEq(vis.ctx.takeDeferredEndOfBreakReload(true, 30000), null, 'a new ad break started meanwhile: dropped, its end reloads');
    assertEq(vis.ctx.hiddenReloadState.pendingKind, null, 'and not kept for later');
    assert(vis.logs.some((l) => l.includes('Postponed end-of-break reload dropped — another ad break started')), 'the drop is logged');
    // The visibility handler: playing, tab hidden, break ends (reload postponed), Twitch pauses, tab back
    vis = makeVisibility();
    vis.state.realHidden = true;
    vis.fire();
    assertEq(vis.ctx.deferEndOfBreakReload('early', vis.ctx.isDocumentHidden(), false, Date.now()), true, 'the break ends in the hidden tab: postponed');
    vis.video.paused = true;
    vis.state.realHidden = false;
    vis.fire();
    assertEq(vis.plays.length, 1, 'on return the paused video is resumed first');
    assertEq(vis.tasks.length, 0, 'the reload waits for the resume');
    assertDeepEq(vis.timers.map((t) => t.ms), [1000], 'it runs 1s later');
    vis.runTimers();
    assertDeepEq(vis.tasks.map((t) => t.args), [[false, true, 'early']], 'then the postponed reload runs with its kind');
    assertEq(vis.tasks[0].paused, false, 'on a playing player (a paused one ignores reload requests)');
    vis.fire();
    vis.runTimers();
    assertEq(vis.tasks.length, 1, 'a second visible event does not reload again');
    // Tab back during a new break: no reload
    vis = makeVisibility();
    vis.state.realHidden = true;
    vis.fire();
    vis.ctx.deferEndOfBreakReload('early', true, false, Date.now());
    vis.ctx.playerBufferState.inAdBreak = true;
    vis.state.realHidden = false;
    vis.fire();
    vis.runTimers();
    assertEq(vis.tasks.length, 0, 'tab back during the next break: the postponed reload is dropped');
    assertEq(makeVisibility().ctx.hiddenReloadState.enabled, true, 'on by default');
    // The worker's ReloadPlayer message reaches the main thread in hookWindowWorker's listener (a Worker subclass,
    // not loadable here): its end-of-break reloads go through deferEndOfBreakReload with the real visibility
    const reloadBranch = /e\.data\.key == 'ReloadPlayer'\) \{([\s\S]*?)doTwitchPlayerTask\(false, true, e\.data\.kind\);/.exec(format.declarationSource('hookWindowWorker'));
    assert(reloadBranch && /if \(e\.data\.endOfBreak && deferEndOfBreakReload\(e\.data\.kind, isDocumentHidden\(\), !!document\.pictureInPictureElement, Date\.now\(\)\)\) \{\s*return;\s*\}/.test(reloadBranch[1]), 'the worker message handler postpones a marked end-of-break reload in a hidden tab before reloading');

    section('Auto quality across reloads (68.18.0, from ryanbr#342)');
    const q = format.loadMain(['isFixedQualityPreference'], {});
    assertEq(q.isFixedQualityPreference('{"default":"auto"}'), false, 'Auto is not a fixed quality: the playing rendition is not saved');
    assertEq(q.isFixedQualityPreference('{"default":"chunked"}'), true, 'Source is fixed');
    assertEq(q.isFixedQualityPreference('{"default":"720p60"}'), true, '720p60 is fixed');
    assertEq(q.isFixedQualityPreference(null), false, 'nothing saved: not fixed');
    assertEq(q.isFixedQualityPreference('not json'), false, 'unreadable: not fixed');
    assertEq(q.isFixedQualityPreference('{"default":" AUTO "}'), false, 'Auto in any spelling');

    section('update notice (68.16.1)');
    const upd = format.loadMain(['updateNoticeFor'], {});
    assertEq(upd.updateNoticeFor({ internal: 118, version: '68.16.1' }, 118), null, 'same version: no notice');
    assertEq(upd.updateNoticeFor({ internal: 117 }, 118), null, 'older version (cache from before an update): no notice');
    assertEq(upd.updateNoticeFor({ internal: NaN }, 118), null, 'broken version file: no notice');
    assertEq(upd.updateNoticeFor(null, 118), null, 'no data: no notice');
    const notice = upd.updateNoticeFor({ internal: 119, version: '68.17.0' }, 118);
    assert(notice && notice.startsWith('[AD DEBUG] Update available: vaft v119 (68.17.0) — this is v118.'), 'newer version: the notice names both versions');
    assert(notice && notice.includes('#updating-the-ublock-origin-version'), 'the notice links the uBlock update steps');
    const runUpdateCheck = async (stored, fetchResult) => {
        const store = Object.assign({}, stored);
        const logs = [];
        const fetches = [];
        const ctx = format.loadMain(['UpdateCheckUrl', 'UpdateCheckIntervalMs', 'UpdateCheckCacheKey', 'updateNoticeFor', 'checkForUpdate'], {
            console: { log: (m) => logs.push(String(m)) },
            localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
            window: { realFetch: async (url, options) => { fetches.push({ url, options }); if (fetchResult instanceof Error) throw fetchResult; return fetchResult; } },
            ourTwitchAdSolutionsVersion: 118
        });
        await ctx.checkForUpdate();
        return { logs, fetches, store };
    };
    const ok = (body) => ({ status: 200, json: async () => body });
    let r = await runUpdateCheck({}, ok({ version: '68.17.0', internal: 119 }));
    assertEq(r.fetches.length, 1, 'no cache: version.json is fetched once');
    assertEq(r.fetches[0].url, 'https://raw.githubusercontent.com/Helli24/TwitchAdSolutions/master/vaft/version.json', 'from this repository');
    assertEq(r.fetches[0].options.credentials, 'omit', 'without credentials');
    assert(r.logs.some((l) => l.startsWith('[AD DEBUG] Update available: vaft v119')), 'a newer version is announced');
    assertEq(JSON.parse(r.store.twitchAdSolutions_updateCheckCache).internal, 119, 'the result is cached');
    r = await runUpdateCheck({ twitchAdSolutions_updateCheckCache: JSON.stringify({ checkedAt: Date.now() - 3600000, internal: 119, version: '68.17.0' }) }, ok({ internal: 120 }));
    assertEq(r.fetches.length, 0, 'checked within the last day: no request');
    assert(r.logs.some((l) => l.includes('vaft v119')), 'the cached result still shows the notice');
    r = await runUpdateCheck({ twitchAdSolutions_updateCheckCache: JSON.stringify({ checkedAt: Date.now() - 25 * 3600000, internal: 118 }) }, ok({ internal: 118, version: '68.16.1' }));
    assertEq(r.fetches.length, 1, 'cache older than a day: checked again');
    assertEq(r.logs.length, 0, 'up to date: nothing is logged');
    r = await runUpdateCheck({}, new Error('blocked'));
    assertEq(r.logs.length, 0, 'a failed request is ignored silently');
    r = await runUpdateCheck({}, { status: 404, json: async () => ({}) });
    assertEq(r.store.twitchAdSolutions_updateCheckCache, undefined, 'a non-200 answer is not cached');
    r = await runUpdateCheck({ twitchAdSolutions_updateCheck: 'false' }, ok({ internal: 119 }));
    assertEq(r.fetches.length, 0, 'opt-out: no request');

    section('trackUserMuteIntent');
    class HTMLVideoElement {}
    const playerVideo = new HTMLVideoElement();
    const otherVideo = new HTMLVideoElement();
    const handlers = {};
    const muteLogs = [];
    const muteCtx = format.loadMain(['trackUserMuteIntent'], {
        HTMLVideoElement,
        console: { log: (m) => muteLogs.push(String(m)) },
        playerBufferState: { userMuteIntent: false, lastUserInputAt: 0, lastOwnMuteAt: 0, lastReloadAt: 0, lastReloadDesc: '' },
        getPlayerVideoElement: () => playerVideo,
        document: { addEventListener: (type, fn) => { handlers[type] = fn; } }
    });
    muteCtx.trackUserMuteIntent();
    const state = muteCtx.playerBufferState;
    const inPlayerEl = { tagName: 'BUTTON', closest: (sel) => sel.includes('.video-player') ? {} : null };
    const outsideEl = { tagName: 'DIV', closest: () => null };
    const chatInput = { tagName: 'DIV', isContentEditable: true, closest: () => null };
    const forgetInput = () => { state.lastUserInputAt = Date.now() - 5000; };
    playerVideo.muted = true;
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, false, 'mute without user input is not the user\'s');
    handlers.pointerdown({ target: outsideEl });
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, false, 'a click outside the player does not make a mute the user\'s');
    handlers.keydown({ target: chatInput });
    handlers.keydown({ target: { tagName: 'INPUT' } });
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, false, 'typing in chat or a text field does not make a mute the user\'s');
    handlers.pointerdown({ target: inPlayerEl });
    state.lastOwnMuteAt = Date.now();
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, false, 'vaft\'s own pre-mute on a hard reload is not the user\'s');
    state.lastOwnMuteAt = 0;
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, true, 'mute right after a click on the player is the user\'s');
    otherVideo.muted = false;
    handlers.keydown({ target: { tagName: 'BODY' } });
    handlers.volumechange({ target: otherVideo });
    assertEq(state.userMuteIntent, true, 'other <video> elements (ads) are ignored');
    forgetInput();
    playerVideo.muted = false;
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, true, 'unmute without recent input keeps the user mute (Twitch restoring volume on a new element)');
    handlers.keydown({ target: { tagName: 'BODY' } });
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, false, 'unmute right after a keypress outside a text field clears it');
    forgetInput();
    playerVideo.muted = true;
    handlers.pointermove({ target: inPlayerEl, buttons: 0 });
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, false, 'moving the pointer over the player is not input');
    handlers.pointermove({ target: inPlayerEl, buttons: 1 });
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, true, 'dragging the volume slider to 0 is the user\'s mute');
    forgetInput();
    playerVideo.muted = false;
    handlers.wheel({ target: inPlayerEl });
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, false, 'wheel over the player counts as input');
    // 68.23.3 (diagnostic, field log 20.12.): an unmute nobody asked for while the user's mute stands is logged
    const unrequested = (l) => l.includes('Player unmuted without input while the user had muted it');
    assertEq(muteLogs.filter(unrequested).length, 1, 'one notice so far: the unmute without input while the user mute stood (Twitch restoring volume), not the unmutes with input');
    forgetInput();
    playerVideo.muted = true;
    handlers.volumechange({ target: playerVideo });
    playerVideo.muted = false;
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, false, 'a mute and unmute without input while no user mute stands leave it unset');
    assertEq(muteLogs.filter(unrequested).length, 1, 'an unmute without input is only logged while the user\'s mute stands (Twitch\'s own autoplay mute and unmute are not)');
    handlers.pointerdown({ target: inPlayerEl });
    playerVideo.muted = true;
    handlers.volumechange({ target: playerVideo });
    assertEq(state.userMuteIntent, true, 'muted by the user again');
    forgetInput();
    state.lastReloadAt = Date.now() - 3200;
    state.lastReloadDesc = 'hard, early';
    playerVideo.muted = false;
    handlers.volumechange({ target: playerVideo });
    const unrequestedLogs = muteLogs.filter(unrequested);
    assertEq(unrequestedLogs.length, 2, 'an unmute without input while the user had muted is logged');
    assert(/— 3\.\ds after the last vaft reload \(hard, early\)/.test(unrequestedLogs[1]), 'the notice names the time since the last reload and its kind: ' + unrequestedLogs[1]);
    assertEq(state.userMuteIntent, true, 'the notice does not change the user\'s mute');
    state.lastReloadAt = Date.now() - 120000;
    handlers.volumechange({ target: playerVideo });
    assert(!muteLogs.filter(unrequested)[2].includes('after the last vaft reload'), 'a reload long ago is not named');
    playerVideo.muted = true;
    const before = muteLogs.filter(unrequested).length;
    handlers.volumechange({ target: playerVideo });
    assertEq(muteLogs.filter(unrequested).length, before, 'a mute without input is not an unmute notice');

    // Fork: ad watchdog (68.10.0)
    section('checkAdWatchdog');
    const makeWatchdog = () => {
        const logs = [];
        const posted = [];
        const visible = { getClientRects: () => [{}] };
        const hidden = { getClientRects: () => [] };
        const dom = { adUi: [], videos: [], iframes: [], playerRoot: null, textNodes: [] };
        const ctx = format.loadMain(
            ['hookedTwitchWorkers', 'describeRequestUrl', 'AdWatchdogSelectors', 'AdWatchdogTextPattern', 'adWatchdogState', 'recentMainRequests',
                'startAdWatchdogRequestLog', 'summarizeRecentRequests', 'findVisibleAdUi', 'describeMediaElements',
                'checkAdWatchdog', 'logAdWatchdogWorkerRequests'],
            {
                console: { log: (m) => logs.push(String(m)) },
                document: {
                    querySelectorAll: (selector) => selector === 'video' ? dom.videos : selector === 'iframe' ? dom.iframes
                        : selector === '[data-a-target="video-ad-label"]' ? dom.adUi : [],
                    querySelector: (selector) => selector === '[data-a-target="video-player"]' ? dom.playerRoot : null,
                    createTreeWalker: () => {
                        let i = 0;
                        return { nextNode: () => dom.textNodes[i++] || null };
                    }
                },
                NodeFilter: { SHOW_TEXT: 4 },
                playerBufferState: { inAdBreak: false },
                getPlayerVideoElement: () => dom.videos[0] || null,
                postTwitchWorkerMessage: (key) => posted.push('all:' + key),
                PerformanceObserver: class { observe() {} },
                performance: { timeOrigin: 0 },
                setTimeout: () => 1,
                clearTimeout: () => {}
            });
        return { ctx, logs, posted, dom, visible, hidden };
    };
    let wd = makeWatchdog();
    const playerWorker = { postMessage: (msg) => wd.posted.push('player:' + msg.key) };
    const wdPlayer = { core: { worker: playerWorker } };
    wd.ctx.hookedTwitchWorkers.add(playerWorker);
    wd.ctx.checkAdWatchdog(wdPlayer);
    assertEq(wd.logs.length, 0, 'no ad UI: nothing logged');
    wd.dom.adUi = [wd.hidden];
    wd.ctx.checkAdWatchdog(wdPlayer);
    assertEq(wd.logs.length, 0, 'hidden ad UI element: nothing logged');
    wd.dom.adUi = [Object.assign({ textContent: '  ' }, wd.visible)];
    wd.ctx.checkAdWatchdog(wdPlayer);
    assertEq(wd.logs.length, 0, 'visible element without text (field: ax-overlay at page load): nothing logged');
    wd.dom.adUi = [Object.assign({ textContent: ' Ad 1 of 2\n 0:15 ' }, wd.visible)];
    wd.dom.videos = [{ currentSrc: 'blob:https://www.twitch.tv/x', clientWidth: 1280, clientHeight: 720, paused: false, muted: false },
        { currentSrc: 'https://m.media-amazon.com/ad.mp4?sig=secret', clientWidth: 1280, clientHeight: 720, paused: false, muted: false }];
    // Buffer order is completion order: an old long request can follow a newer one
    wd.ctx.recentMainRequests.push({ t: Date.now() - 5000, u: 'edge.ads.twitch.tv/ads' }, { t: Date.now() - 120000, u: 'old.example/x' });
    for (let i = 0; i < 40; i++) wd.ctx.recentMainRequests.push({ t: Date.now() - 1000, u: 'static-cdn.example/emoticons/' + i + '.png' });
    wd.ctx.checkAdWatchdog(wdPlayer);
    const wdLog = wd.logs.join('\n');
    assert(wdLog.includes('Twitch ad UI visible, vaft saw NO ad break'), 'visible ad UI without a break is reported');
    assert(wdLog.includes('"Ad 1 of 2 0:15"'), 'reports the ad UI text with whitespace collapsed');
    assert(wdLog.includes('player worker hooked'), 'reports the worker hook state');
    assert(wdLog.includes('PLAYER blob 1280x720 playing') && wdLog.includes('m.media-amazon.com/ad.mp4'), 'lists the player video and the ad video host');
    assert(!wdLog.includes('secret'), 'never logs query strings');
    assert(wdLog.includes('edge.ads.twitch.tv ×1: /ads') && !wdLog.includes('old.example'), 'lists only requests from the last 30s');
    assert(wdLog.includes('static-cdn.example ×40: /emoticons/39.png , /emoticons/38.png (+38 more paths)'), 'groups requests by host, newest paths first, so a busy host cannot push others out');
    assertDeepEq(wd.posted, ['player:GetRecentRequests'], 'asks the player\'s own hooked worker for its requests');
    const linesAfterFirst = wd.logs.length;
    wd.ctx.checkAdWatchdog(wdPlayer);
    assertEq(wd.logs.length, linesAfterFirst, 'logs only once per ad UI appearance');
    wd.ctx.logAdWatchdogWorkerRequests([{ t: Date.now() - 1000, u: 'video-weaver.example/v1/playlist/abc.m3u8' }]);
    assert(wd.logs[wd.logs.length - 1].includes('worker requests (last 30s): video-weaver.example ×1: /v1/playlist/abc.m3u8'), 'logs the worker requests reply');
    wd.ctx.logAdWatchdogWorkerRequests([{ t: Date.now(), u: 'late.example/x' }]);
    assert(!wd.logs.join('\n').includes('late.example'), 'ignores worker replies nobody asked for');
    wd.dom.adUi = [];
    wd.ctx.adWatchdogState.lastSeenAt = Date.now() - 11000;
    wd.ctx.checkAdWatchdog(wdPlayer);
    wd.dom.adUi = [Object.assign({ textContent: 'Ad' }, wd.visible)];
    wd.ctx.playerBufferState.inAdBreak = true;
    wd.ctx.checkAdWatchdog({ core: { worker: { postMessage() {} } } });
    const rearmLog = wd.logs.slice(linesAfterFirst + 1).join('\n');
    assert(rearmLog.includes('vaft IS blocking an ad break'), 're-arms after the UI was gone 10s and reports a blocked break');
    assert(rearmLog.includes('player worker NOT hooked'), 'reports an unhooked player worker');
    assertDeepEq(wd.posted, ['player:GetRecentRequests', 'all:GetRecentRequests'], 'falls back to the tracked workers when the player worker is not hooked');
    const manyHosts = [];
    for (let i = 0; i < 25; i++) manyHosts.push({ t: 1000, u: 'h' + i + '.example/x' });
    const hostSummary = wd.ctx.summarizeRecentRequests(manyHosts, 1000, 30000, 20);
    assertEq(hostSummary.length, 21, 'caps the number of hosts');
    assertEq(hostSummary[0], 'h24.example ×1: /x', 'most recent host first');
    assertEq(hostSummary[20], '+5 more hosts', 'says how many hosts were left out');
    assertDeepEq(Array.from(wd.ctx.summarizeRecentRequests([null, { t: 1000 }, { t: 1000, u: 'bare-host.example' }], 1000, 30000, 20)), ['bare-host.example ×1: /'], 'tolerates malformed entries from the worker');

    // Text fallback (attributes renamed) + video fed through srcObject (MSE in the worker)
    wd = makeWatchdog();
    const banner = Object.assign({ tagName: 'P', getAttribute: (a) => a === 'class' ? 'CoreText-sc-1' : null,
        textContent: 'nyanners is taking an ad break; stick around to support the stream!' }, wd.visible);
    const label = Object.assign({ tagName: 'SPAN', getAttribute: () => null, textContent: 'Ad (0:02)' }, wd.visible);
    const bar = { textContent: '', parentElement: null };
    banner.parentElement = bar;
    label.parentElement = bar;
    bar.textContent = banner.textContent + ' Ad (0:02)';
    wd.dom.playerRoot = { textContent: 'Live ' + bar.textContent };
    wd.dom.textNodes = [{ nodeValue: 'Live', parentElement: Object.assign({ tagName: 'DIV', getAttribute: () => null }, wd.hidden) },
        { nodeValue: banner.textContent, parentElement: banner }, { nodeValue: 'Ad (0:02)', parentElement: label }];
    class MediaSourceHandle {}
    wd.dom.videos = [{ currentSrc: '', src: '', srcObject: new MediaSourceHandle(), clientWidth: 1259, clientHeight: 708, paused: false, muted: false }];
    wd.ctx.checkAdWatchdog(wdPlayer);
    const textLog = wd.logs.join('\n');
    assert(textLog.includes('text match <p class="CoreText-sc-1">'), 'text fallback names the matching element');
    assert(textLog.includes('Ad (0:02)'), 'text fallback reports the surrounding ad UI text');
    assert(textLog.includes('PLAYER srcObject:MediaSourceHandle 1259x708 playing'), 'describes a srcObject-fed player video');
    wd = makeWatchdog();
    wd.dom.playerRoot = { textContent: 'Live chat about ads' };
    wd.ctx.checkAdWatchdog(wdPlayer);
    assertEq(wd.logs.length, 0, 'no ad UI text in the player: nothing logged');
}

// ============================================================
// Fork 68.24.0 (LiveRecordingBackup, opt-in): the channel's live recording while every backup carries ads.
// Recording playlists as measured by Purple AdBlock (docs/findings/2026-12-10-archive-fallback.md): an EVENT playlist
// from the start of the stream, 10s segments, relative URLs, MPEG-TS without and fMP4 with PROGRAM-DATE-TIME.
// ============================================================
async function liveRecordingTests(format) {
    const T0 = Date.parse('2026-12-21T20:00:00.000Z');// the stream started here
    const variantUrl = 'https://native.invalid/1080p60.m3u8';
    const recordingUrl = 'https://vod.invalid/folder/chunked/index-dvr.m3u8';
    // Everything the worker asks for: `state` is changed by the tests
    const setup = (enabled) => {
        const W = format.loadWorker([
            'hasAdTags', 'getMatchedAdSignifiers', 'parseAttributes', 'getStreamUrlForResolution', 'stripAdSegments',
            'createStreamInfo', 'getBackupSequenceOffset', 'shiftMediaSequence', 'alignReturnFromBackup', 'getBackupSwitchAlignment', 'keepActiveCleanBackupFirst', 'moveLateMidrollTypesBack', 'isLiveRecordingReady',
            'describeRequestUrl', 'isReplayPlaylist', 'noteUntrackedPlaylist', 'planUntrackedAdReload', 'videoCodecFamily', 'warmBackupSession', 'parseBackupCandidate', 'useSignedOutBackupToken', 'mayTryOtherBackupLogin',
            'switchBackupLogin', 'beginBackupSearch', 'endBackupSearch', 'applyBackupPlaySession', 'noteSignedOutBackupResult', 'shouldKeepAdLadenSession', 'isCodecSwapSettling', 'getLiveResumeMs', 'getLiveMarkerAdOver',
            'getHeldAdSegmentUrls', 'backupPlaylistHasAds', 'getReplayDvrBase', 'rewriteReplayMaster', 'swapReplayAdPlaylists', 'getAccessToken',
            'findLiveRecording', 'readLiveRecording', 'parseLiveRecording', 'buildLiveRecordingPlaylist', 'playLiveRecording', 'leaveLiveRecording', 'processM3U8'
        ]);
        const t = { W, logs: [], messages: [], gql: [], fetched: [], clock: T0 + 1000 * 1000, backupsClean: false };
        W.Date = class extends Date { static now() { return t.clock; } };
        W.console = { log: (m) => t.logs.push(String(m)), warn() {}, error() {} };
        W.postMessage = (m) => t.messages.push(m);
        W.fetch = async () => ({ blob: async () => null });
        assertEq(W.LiveRecordingBackup, false, 'off by default');
        W.LiveRecordingBackup = enabled;
        t.video = { id: '123456', status: 'RECORDING' };
        t.token = { value: 'vod-token', signature: 'vod-sig' };
        t.masterStatus = 200;
        t.master = ['#EXTM3U',
            '#EXT-X-STREAM-INF:BANDWIDTH=9000000,CODECS="hvc1.1.2.L123,mp4a.40.2",RESOLUTION=1920x1080,VIDEO="hevc",FRAME-RATE=60.000', 'https://vod.invalid/folder/hevc/index-dvr.m3u8',
            '#EXT-X-STREAM-INF:BANDWIDTH=8000000,CODECS="avc1.64002A,mp4a.40.2",RESOLUTION=1920x1080,VIDEO="chunked",FRAME-RATE=60.000', recordingUrl,
            '#EXT-X-STREAM-INF:BANDWIDTH=1200000,CODECS="avc1.4D401F,mp4a.40.2",RESOLUTION=852x480,VIDEO="480p30",FRAME-RATE=30.000', 'https://vod.invalid/folder/480p30/index-dvr.m3u8',
            '#EXT-X-STREAM-INF:BANDWIDTH=200000,CODECS="mp4a.40.2",VIDEO="audio_only"', 'https://vod.invalid/folder/audio_only/index-dvr.m3u8'].join('\n');
        t.recordingStatus = 200;
        t.recordingSegments = null;// null: every segment finished recordingLagMs ago or earlier
        t.recordingLagMs = 4000;
        t.recordingDates = true;
        t.recordingExtra = [];
        t.recordingMap = false;
        t.recording = () => {
            const count = t.recordingSegments ?? Math.floor((t.clock - t.recordingLagMs - T0) / 10000);
            const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:10', '#ID3-EQUIV-TDTG:2026-12-21T20:00:00', '#EXT-X-PLAYLIST-TYPE:EVENT', '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-TWITCH-ELAPSED-SECS:0.000', '#EXT-X-TWITCH-TOTAL-SECS:' + count * 10];
            if (t.recordingMap) lines.push('#EXT-X-MAP:URI="init-0.mp4"');
            for (let i = 0; i < count; i++) {
                if (t.recordingDates) lines.push('#EXT-X-PROGRAM-DATE-TIME:' + new Date(T0 + i * 10000).toISOString());
                lines.push('#EXTINF:10.000,', i + '.ts');
            }
            return lines.concat(t.recordingExtra).join('\n');
        };
        W.gqlRequest = async (body, signedOut) => {
            t.gql.push({ body, signedOut });
            if (body.query) return { status: 200, json: async () => ({ data: { user: { stream: { archiveVideo: t.video } } } }) };
            if (body.variables.isVod) return { status: 200, json: async () => ({ data: { videoPlaybackAccessToken: t.token } }) };
            return { status: 200, json: async () => ({ data: { streamPlaybackAccessToken: { signature: 'sig', value: body.variables.playerType } } }) };
        };
        // Live playlists: 3 segments of 2s, numbered from the stream's start; the newest starts 2s before the clock
        t.live = (host, title) => {
            const first = Math.floor((t.clock - T0) / 2000) - 3;
            const lines = ['#EXTM3U', '#EXT-X-TARGETDURATION:6', '#EXT-X-MEDIA-SEQUENCE:' + first];
            if (title !== 'live') lines.push('#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="2026-12-21T20:00:00.000Z",DURATION=30.0,X-TV-TWITCH-AD-ROLL-TYPE="MIDROLL"');
            for (let i = first; i < first + 3; i++) {
                lines.push('#EXT-X-PROGRAM-DATE-TIME:' + new Date(T0 + i * 2000).toISOString(), '#EXTINF:2.000,' + title, 'https://' + host + '/' + i + '.ts');
            }
            return lines.join('\n');
        };
        t.realFetch = async (url) => {
            t.fetched.push(url);
            const parsed = new URL(url);
            if (parsed.hostname === 'usher.ttvnw.net' && parsed.pathname.startsWith('/vod/')) return { status: t.masterStatus, text: async () => t.master };
            if (parsed.hostname === 'usher.ttvnw.net') return { status: 200, text: async () => '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=8000000,RESOLUTION=1920x1080,CODECS="avc1.64002A,mp4a.40.2",FRAME-RATE=60.000\nhttps://backup.invalid/' + parsed.searchParams.get('token') + '.m3u8' };
            if (parsed.hostname === 'vod.invalid') return { status: t.recordingStatus, text: async () => t.recording() };
            return { status: 200, text: async () => t.live('backup.invalid', t.backupsClean ? 'live' : 'Amazon|1') };
        };
        const resolution = { Resolution: '1920x1080', FrameRate: 60, Codecs: 'avc1.64002A', Url: variantUrl };
        t.info = W.createStreamInfo('chan', '', '?allow_source=true');
        t.info.CreatedAt = T0;
        t.info.Urls[variantUrl] = resolution;
        t.info.ResolutionList.push(resolution);
        W.StreamInfosByUrl[variantUrl] = t.info;
        t.poll = async (title, seconds = 2) => {
            t.clock += seconds * 1000;
            t.messages.length = 0;
            t.logs.length = 0;
            t.fetched.length = 0;
            t.gql.length = 0;
            t.served = t.live('native.invalid', title);
            return t.W.processM3U8(variantUrl, t.served, t.realFetch);
        };
        t.sent = (key) => t.messages.filter((m) => m.key === key);
        t.vodRequests = () => t.fetched.filter((u) => u.includes('/vod/') || u.includes('vod.invalid')).length + t.gql.filter((g) => g.body.query || g.body.variables.isVod).length;
        return t;
    };
    const seq = (m3u8) => parseInt(m3u8.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/)[1]);
    const urls = (m3u8) => m3u8.split('\n').filter((l) => l && !l.startsWith('#'));

    section('live recording: off (68.24.0)');
    let t = setup(false);
    await t.poll('live');
    let out = await t.poll('Amazon|1');
    assertEq(t.info.AllBackupsAdLaden, true, 'off: every backup carries ads');
    assertEq(t.vodRequests(), 0, 'off: nothing is requested for a recording');
    assert(!out.includes('vod.invalid') && t.info.IsStrippingAdSegments, 'off: the ad is stripped as before');
    assertEq(t.info.LiveRecording, null, 'off: no lookup');
    assertEq(t.sent('PauseResumePlayer').length, 0, 'off: the player is not restarted');

    section('live recording: a break without a clean backup (68.24.0)');
    t = setup(true);
    await t.poll('live');
    assertEq(t.vodRequests(), 0, 'no request before an ad');
    out = await t.poll('Amazon|1');// clock 1004s: the recording has 100 segments, the newest ends at 1000s
    const lastNative = seq(t.served) + 2;
    assertDeepEq(urls(out), ['https://vod.invalid/folder/chunked/98.ts', 'https://vod.invalid/folder/chunked/99.ts'], 'the player gets the two newest recorded segments, in the quality it plays');
    assertEq(seq(out), lastNative + 1, 'numbered right after the last segment it had');
    assert(out.includes('#EXT-X-TWITCH-ELAPSED-SECS:980.000') && out.includes('#EXT-X-TARGETDURATION:10') && out.includes('#EXT-X-VERSION:3'), 'the header describes the first given segment');
    assert(!out.includes('EXT-X-PLAYLIST-TYPE') && !out.includes('EXT-X-ENDLIST'), 'it reads as a live playlist');
    assertDeepEq(t.sent('PauseResumePlayer'), [{ key: 'PauseResumePlayer', liveRecording: true }], 'the player is restarted onto it once');
    assertEq(t.sent('ReloadPlayer').length, 0, 'no reload');
    let banner = t.sent('UpdateAdBlockBanner').pop();
    assert(banner.hasAds && banner.liveRecording === true && banner.allBackupsAdLaden === true && banner.isStrippingAdSegments === false, 'the main thread is told');
    assert(t.logs.some((l) => l.includes('Playing the live recording') && l.includes('ends 4.0s behind live')), 'the start is logged with the distance to live');
    const lookup = t.gql.filter((g) => g.body.query)[0];
    assertDeepEq(lookup.body.variables, { login: 'chan' }, 'the recording is looked up by channel');
    assertEq(t.gql[0], lookup, 'the lookup starts with the break, before the backup search');
    const vodToken = t.gql.filter((g) => g.body.variables.isVod)[0];
    assert(vodToken.body.variables.vodID === '123456' && vodToken.body.variables.isLive === false, 'a normal replay token is requested');
    assert(lookup.signedOut === true && vodToken.signedOut === true, 'signed out, like the backups');
    const usher = new URL(t.fetched.find((u) => u.includes('usher.ttvnw.net/vod/')));
    assertEq(usher.pathname, '/vod/123456.m3u8', 'the recording\'s master playlist');
    assert(usher.searchParams.get('sig') === 'vod-sig' && usher.searchParams.get('token') === 'vod-token' && usher.searchParams.get('supported_codecs') === 'avc1', 'with its token, H.264 only');
    assert(!t.logs.some((l) => l.includes('vod-token') || l.includes('vod-sig')), 'no token in the log');

    const base = seq(out) - 98;
    out = await t.poll('Amazon|1');
    assertDeepEq(t.gql, [], 'while it plays: no backup search, no new token');
    assertEq(t.fetched.length, 0, 'the recording is not read again within 4s');
    assertEq(t.sent('PauseResumePlayer').length, 0, 'no second restart');
    assertEq(seq(out), base + 98, 'the numbering stays');
    t.backupsClean = true;
    out = await t.poll('Amazon|1', 10);// 1016s: 101 segments
    assertDeepEq(urls(out).map((u) => u.split('/').pop()), ['98.ts', '99.ts', '100.ts'], 'a new segment is appended; a backup that is clean now does not end it');
    assertEq(seq(out), base + 98, 'the first number still belongs to the same segment');
    out = await t.poll('Amazon|1', 10);
    assertDeepEq(urls(out).map((u) => u.split('/').pop()), ['99.ts', '100.ts', '101.ts'], 'the window slides');
    assertEq(seq(out), base + 99, 'and its first number with it');
    t.recordingStatus = 500;
    out = await t.poll('Amazon|1', 5);
    assertEq(seq(out), base + 99, 'a failed read: the last one is used');
    t.recordingStatus = 200;
    t.W.HasTriggeredPlayerReload = true;
    out = await t.poll('Amazon|1', 5);
    assertEq(urls(out).length, 2, 'a player reloaded in the break starts on the two newest segments');

    out = await t.poll('live');
    assert(out.includes('vod.invalid') && t.info.IsShowingAd, 'first clean poll: still the recording');
    out = await t.poll('live');
    assert(out.includes('vod.invalid') && t.info.IsShowingAd, 'second clean poll: still the recording');
    const lastRecorded = seq(out) + urls(out).length - 1;
    const recordedUntil = T0 + (parseInt(urls(out).pop().split('/').pop()) + 1) * 10000;
    out = await t.poll('live');
    assertEq(t.info.IsShowingAd, false, 'third clean poll: the break is over');
    assertDeepEq(t.sent('ReloadPlayer'), [{ key: 'ReloadPlayer', kind: 'recording-end', endOfBreak: true }], 'the player is reloaded at live, once');
    assertEq(t.sent('PauseResumePlayer').length, 0, 'and not restarted as well');
    assertEq(t.info.ActiveLiveRecording, null, 'the recording is over');
    const freshSeq = (m3u8) => {
        const starts = m3u8.match(/PROGRAM-DATE-TIME:[^\n]+/g).map((l) => Date.parse(l.substring(18)));
        const at = starts.findIndex((s) => s >= recordedUntil);
        return seq(m3u8) + (at === -1 ? starts.length : at);
    };
    assert(out.includes('native.invalid'), 'the main stream is served again');
    assertEq(freshSeq(out), lastRecorded + 1, 'its first segment after the recorded ones goes on with their numbers');
    const later = await t.poll('live', 4);
    assertEq(seq(later) - seq(out), 2, 'later polls keep that numbering until the reload');
    banner = t.sent('UpdateAdBlockBanner').pop();
    assert(banner.hasAds === false && !banner.liveRecording, 'the banner goes');

    // The next break: the recording found before is used without another lookup
    t.backupsClean = false;
    out = await t.poll('Amazon|1', 30);
    assert(out.includes('vod.invalid'), 'next break: the recording plays again');
    assertEq(t.gql.filter((g) => g.body.query || g.body.variables.isVod).length, 0, 'next break: no new lookup within 10 minutes');

    section('live recording: only when no backup is clean (68.24.0)');
    t = setup(true);
    t.backupsClean = true;
    await t.poll('live');
    out = await t.poll('Amazon|1');
    assert(out.includes('backup.invalid') && !out.includes('vod.invalid'), 'a clean backup is played, not the recording');
    assertEq(t.info.ActiveLiveRecording, null, 'the recording does not start');
    // First poll of a page load: the player has nothing yet
    t = setup(true);
    out = await t.poll('Amazon|1');
    assert(out.includes('vod.invalid'), 'an ad on the first poll: the recording is played');
    assertEq(t.sent('PauseResumePlayer').length, 0, 'the player starts on it by itself');

    section('live recording: not usable (68.24.0)');
    const refused = async (change, reason, message) => {
        const r = setup(true);
        await r.poll('live');
        change(r);
        const text = await r.poll('Amazon|1');
        assert(!text.includes('vod.invalid') && r.info.ActiveLiveRecording === null, message + ': not played');
        assert(r.info.IsStrippingAdSegments, message + ': the ad is stripped as without the option');
        assert(r.logs.some((l) => l.includes(reason)), message + ': the reason is logged');
        assertEq(r.sent('PauseResumePlayer').length, 0, message + ': no restart');
        await r.poll('Amazon|1');
        assertEq(r.vodRequests(), 0, message + ': not asked again on the next poll');
        return r;
    };
    await refused((r) => { r.video = null; }, 'does not record this stream', 'no recording');
    await refused((r) => { r.video.status = 'RECORDED'; }, 'does not record this stream', 'a finished recording');
    await refused((r) => { r.token = null; }, 'no token for the recording', 'no token');
    const subscribersOnly = await refused((r) => { r.masterStatus = 403; }, 'answered HTTP 403', 'subscribers only');
    subscribersOnly.masterStatus = 200;
    assert((await subscribersOnly.poll('Amazon|1', 61)).includes('vod.invalid'), 'a failed lookup is repeated after a minute');
    await refused((r) => { r.master = r.master.replaceAll('avc1', 'hvc1'); }, 'no usable H.264 quality', 'HEVC only');
    await refused((r) => { r.master = r.master.replaceAll('https://vod.invalid/folder', 'https://x.playlist.ttvnw.net/v1/vod'); }, 'no usable H.264 quality', 'ad-stitched replay playlists only');
    await refused((r) => { r.recordingStatus = 403; }, 'answered HTTP 403', 'its playlist is refused');
    await refused((r) => { r.recordingExtra = ['#EXT-X-DATERANGE:ID="stitched-ad-9",CLASS="twitch-stitched-ad"']; }, 'it lists ads', 'ads in it');
    await refused((r) => { r.recordingExtra = ['#EXT-X-ENDLIST']; }, 'it has ended', 'ended');
    await refused((r) => { r.recordingExtra = ['#EXT-X-KEY:METHOD=AES-128,URI="k"']; }, 'it is encrypted', 'encrypted');
    await refused((r) => { r.recordingMap = true; }, 'segment format differs', 'fMP4 for an MPEG-TS stream');
    await refused((r) => { r.recordingSegments = 0; }, 'has no segments', 'empty');
    await refused((r) => { r.recordingSegments = 90; }, 's behind live', 'far behind live');

    // It stops growing in the break: back to the search, and not used again in this break
    t = setup(true);
    await t.poll('live');
    await t.poll('Amazon|1');
    t.recordingSegments = 100;
    await t.poll('Amazon|1', 29);
    assert(t.info.ActiveLiveRecording, '29s without a new segment: it goes on');
    t.backupsClean = true;
    out = await t.poll('Amazon|1', 5);
    assert(out.includes('backup.invalid'), 'more than 30s without one: the backup search takes over');
    assert(t.logs.some((l) => l.includes('Live recording stopped') && l.includes('no new segment')), 'the reason is logged');
    assertEq(t.sent('PauseResumePlayer').length, 1, 'the player is restarted off it');
    t.recordingSegments = null;
    t.backupsClean = false;
    assert(!(await t.poll('Amazon|1')).includes('vod.invalid'), 'not used again in this break');
    // Its playlist is gone in the break
    t = setup(true);
    await t.poll('live');
    await t.poll('Amazon|1');
    t.recordingStatus = 404;
    assert(!(await t.poll('Amazon|1', 5)).includes('vod.invalid') && !t.info.ActiveLiveRecording, 'HTTP 404 in the break ends it at once');

    section('live recording: formats and slow answers (68.24.0)');
    // fMP4 stream and recording; the init segment's URL is made absolute
    t = setup(true);
    const tsLive = t.live;
    t.live = (host, title) => tsLive(host, title).replace('#EXT-X-TARGETDURATION:6', '#EXT-X-TARGETDURATION:6\n#EXT-X-MAP:URI="https://' + host + '/init.mp4"');
    t.recordingMap = true;
    await t.poll('live');
    out = await t.poll('Amazon|1');
    assertEq(out.match(/#EXT-X-MAP:URI="([^"]+)"/)?.[1], 'https://vod.invalid/folder/chunked/init-0.mp4', 'fMP4: the init segment is listed with its full address');
    assert(out.indexOf('#EXT-X-MAP') < out.indexOf('98.ts') && out.match(/#EXT-X-MAP/g).length === 1, 'fMP4: once, before the first segment');
    // MPEG-TS recording without times
    t = setup(true);
    t.recordingDates = false;
    await t.poll('live');
    out = await t.poll('Amazon|1');
    assert(out.includes('vod.invalid') && t.logs.some((l) => l.includes('at an unknown distance')), 'no times in the recording: played, distance unknown');
    await t.poll('live');
    out = await t.poll('live');
    const lastWithoutTimes = seq(out) + urls(out).length - 1;
    out = await t.poll('live');
    assertEq(seq(out), lastWithoutTimes + 1, 'no times: the main stream\'s newest segments follow the recorded ones');
    // The recording ends inside the main stream's window: only the segments after it count as new
    t = setup(true);
    t.recordingLagMs = 0;
    t.clock = T0 + 992 * 1000;
    await t.poll('live');
    await t.poll('Amazon|1');
    await t.poll('live', 1);
    out = await t.poll('live', 3);// 1000s: segment 99 has just ended
    assertEq(urls(out).pop(), 'https://vod.invalid/folder/chunked/99.ts', 'the recording is level with live');
    const lastLevel = seq(out) + urls(out).length - 1;
    out = await t.poll('live');// 996s..1002s
    assertEq(seq(out), lastLevel - 1, 'the two main segments the recording has shown keep used numbers, the third goes on');
    // HEVC stream: nothing before the codec swap, the recording on the H.264 list
    t = setup(true);
    const hevcUrl = 'https://native.invalid/hevc.m3u8';
    t.info.Urls[hevcUrl] = { Resolution: '1920x1080', FrameRate: 60, Codecs: 'hvc1.1.2.L123', Url: hevcUrl };
    t.info.ModifiedM3U8 = '#EXTM3U';
    t.W.StreamInfosByUrl[hevcUrl] = t.info;
    await t.poll('live');
    out = await t.W.processM3U8(hevcUrl, t.live('native.invalid', 'Amazon|1'), t.realFetch);
    assert(!out.includes('vod.invalid') && t.sent('ReloadPlayer').some((m) => m.kind === 'codec-swap'), 'HEVC: the codec swap comes first');
    t.clock += 2000;
    await t.W.processM3U8(hevcUrl, t.live('native.invalid', 'Amazon|1'), t.realFetch);
    assert(t.info.AllBackupsAdLaden && !t.info.ActiveLiveRecording && t.info.LiveRecordingFailedBreak === 0, 'HEVC: a poll before the swapped player arrives does not rule the recording out');
    out = await t.poll('Amazon|1');
    assert(out.includes('vod.invalid'), 'HEVC: the recording plays once the player is on H.264');
    // A quality without a known codec
    t = setup(true);
    t.info.Urls[variantUrl].Codecs = '';
    await t.poll('live');
    out = await t.poll('Amazon|1');
    assert(!out.includes('vod.invalid') && t.logs.some((l) => l.includes('no quality in the codec of the stream')), 'unknown codec: not played');
    // The lookup is slower than a poll may wait: this poll strips the ad, the next one plays the recording
    t = setup(true);
    t.W.LiveRecordingMaxWaitMs = 5;
    let answer = null;
    const gqlRequest = t.W.gqlRequest;
    t.W.gqlRequest = (body, signedOut) => body.query ? new Promise((resolve) => { answer = () => resolve(gqlRequest(body, signedOut)); }) : gqlRequest(body, signedOut);
    await t.poll('live');
    out = await t.poll('Amazon|1');
    assert(!out.includes('vod.invalid') && t.info.IsStrippingAdSegments, 'slow lookup: the poll does not wait for it');
    answer();
    await t.info.LiveRecording.promise;
    out = await t.poll('Amazon|1');
    assert(out.includes('vod.invalid'), 'slow lookup: played from the next poll on');
    assertEq(t.info.IsStrippingAdSegments, false, 'nothing is stripped any more');
    assertEq(t.info.LastServedBackupM3U8, null, 'the ad-laden backup served before is no numbering reference any more');
    // The break ends while a poll still reads the recording
    t = setup(true);
    await t.poll('live');
    await t.poll('Amazon|1');
    t.clock += 5000;
    let release = null;
    const slowFetch = (url) => url.includes('vod.invalid') ? new Promise((resolve) => { release = () => resolve(t.realFetch(url)); }) : t.realFetch(url);
    const pending = t.W.playLiveRecording(t.info, variantUrl, t.live('native.invalid', 'Amazon|1'), slowFetch);
    t.info.IsShowingAd = false;
    t.info.ActiveLiveRecording = null;
    release();
    assertEq(await pending, null, 'the break ended meanwhile: the late poll gets no recording');
    assertEq(t.info.ActiveLiveRecording, null, 'and does not start it again');

    section('live recording: the backup search stops when it is ready (68.24.1)');
    const tokens = (r) => r.gql.filter((g) => !g.body.query && !g.body.variables.isVod).map((g) => g.body.variables.playerType + (g.body.variables.playerType === 'site' && g.body.variables.platform !== 'web' ? '-' + g.body.variables.platform : '') + (g.signedOut ? '' : ' in'));
    const lateTypes = ['site', 'popout', 'mobile_web', 'embed'];
    const isLate = (type) => lateTypes.includes(type.replace(' in', ''));
    t = setup(true);
    await t.poll('live');
    out = await t.poll('Amazon|1');
    assert(out.includes('vod.invalid'), 'ready: the recording plays');
    let asked = tokens(t);
    assert(asked.includes('autoplay') && asked.includes('autoplay in') && asked.includes('picture-by-picture') && asked.includes('picture-by-picture in'), 'the likely types are probed with both kinds of token');
    assertDeepEq(asked.filter(isLate), [], 'the types probed last are left out');
    let stopLogs = t.logs.filter((l) => l.includes('Backup search stopped after'));
    assert(stopLogs.length === 1 && lateTypes.every((type) => stopLogs[0].includes(type)) && !stopLogs[0].includes('autoplay'), 'the log names what was not probed');
    assertEq(t.info.SignedInBackupMode, false, 'the stream is back at its own kind of token');
    // No recording, or the option off: every type is probed as before
    for (const [enabled, video, message] of [[true, null, 'no recording'], [false, { id: '123456', status: 'RECORDING' }, 'option off']]) {
        t = setup(enabled);
        t.video = video;
        await t.poll('live');
        await t.poll('Amazon|1');
        asked = tokens(t);
        assert(lateTypes.every((type) => asked.includes(type) && asked.includes(type + ' in')), message + ': every type is probed with both kinds');
        assert(!t.logs.some((l) => l.includes('Backup search stopped')), message + ': the search is not cut short');
    }
    // A clean type among the likely ones is still found, signed in too
    t = setup(true);
    const allLaden = t.realFetch;
    t.realFetch = async (url) => {
        if (t.gql.some((g) => !g.body.query && !g.body.variables.isVod && !g.signedOut) && url.startsWith('https://backup.invalid/')) return { status: 200, text: async () => t.live('backup.invalid', 'live') };
        return allLaden(url);
    };
    await t.poll('live');
    out = await t.poll('Amazon|1');
    assert(out.includes('backup.invalid') && !t.info.ActiveLiveRecording, 'a clean signed-in type wins over the recording');
    // One kind of token only
    t = setup(true);
    t.W.SwitchBackupLogin = false;
    await t.poll('live');
    out = await t.poll('Amazon|1');
    asked = tokens(t);
    assert(out.includes('vod.invalid') && asked.length > 0 && !asked.some((type) => type.endsWith(' in') || isLate(type)), 'without signed-in backups it stops after the likely signed-out types');
    // The recording was found but cannot be read: this poll gave up the rest, the next one probes everything
    t = setup(true);
    t.recordingStatus = 403;
    await t.poll('live');
    await t.poll('Amazon|1');
    assertDeepEq(tokens(t).filter(isLate), [], 'unreadable recording: the first search was cut short');
    await t.poll('Amazon|1');
    asked = tokens(t);
    assert(lateTypes.every((type) => asked.includes(type) && asked.includes(type + ' in')), 'unreadable recording: the next search probes the types left out');
    // The ad when a channel is opened: the full order, nothing is left out
    t = setup(true);
    const midroll = t.live;
    t.live = (host, title) => midroll(host, title).replace('"MIDROLL"', '"PREROLL"');
    out = await t.poll('Amazon|1');
    asked = tokens(t);
    assert(out.includes('vod.invalid') && lateTypes.every((type) => asked.includes(type)) && !t.logs.some((l) => l.includes('Backup search stopped')), 'preroll: every type is probed before the recording plays');
    // isLiveRecordingReady itself
    const ready = t.W.isLiveRecordingReady;
    const avc = { Codecs: 'avc1.64002A' };
    const known = { LiveRecording: { master: 'm' }, LiveRecordingFailedBreak: 0, AdBreakStartedAt: 5 };
    assertEq(ready(known, avc), true, 'ready: found, not failed, H.264');
    assertEq(ready(known, { Codecs: 'hvc1.1.2.L123' }), false, 'not ready on HEVC: the recording waits for the codec swap');
    assertEq(ready({ ...known, LiveRecordingFailedBreak: 5 }, avc), false, 'not ready: failed in this break');
    t.W.LiveRecordingBackup = false;
    assertEq(ready(known, avc), false, 'not ready: the option is off');
    t.W.LiveRecordingBackup = true;
    assertEq(ready({ ...known, LiveRecording: null }, avc), false, 'not ready: nothing looked up');
    assertEq(ready({ ...known, LiveRecording: { master: null } }, avc), false, 'not ready: not found yet');

    section('live recording: looked up signed out (68.24.2)');
    // Field log 23.12. (v140): the stream's backups were signed in, and the signed-in lookup found no recording
    for (const [change, message] of [
        [(r) => { r.info.SignedInBackupMode = true; }, 'signed-in backups after a win'],
        [(r) => { r.info.SignedInBackupFallback = true; }, 'signed-in fallback'],
        [(r) => { r.W.BackupTokensSignedOut = false; }, 'signed-out backups switched off']
    ]) {
        t = setup(true);
        change(t);
        const answer = t.W.gqlRequest;
        t.W.gqlRequest = async (body, signedOut) => body.query && !signedOut ? { status: 200, json: async () => ({ data: { user: { stream: null } } }) } : answer(body, signedOut);
        await t.poll('live');
        out = await t.poll('Amazon|1');
        assert(out.includes('vod.invalid'), message + ': the recording is found and plays');
        assert(t.gql.filter((g) => g.body.query || g.body.variables.isVod).every((g) => g.signedOut === true), message + ': lookup and token are requested signed out');
        assert(new URL(t.fetched.find((u) => u.includes('usher.ttvnw.net/vod/'))).searchParams.has('play_session_id'), message + ': with its own play session');
        assert(t.gql.some((g) => !g.body.query && !g.body.variables.isVod && !g.signedOut), message + ': the backups still use their own kind of token');
    }
    // The log says why nothing was found
    for (const [reply, reason] of [
        [{ errors: [{ message: 'failed integrity check' }], data: { user: null } }, 'the recording lookup was refused: failed integrity check'],
        [{ message: 'must provide a valid Client-ID' }, 'the recording lookup was refused: must provide a valid Client-ID'],
        [{ data: { user: { stream: null } } }, 'Twitch lists no running stream for the channel'],
        [{ data: { user: { stream: { archiveVideo: null } } } }, 'the channel does not record this stream'],
        [null, 'Twitch lists no running stream for the channel']
    ]) {
        t = setup(true);
        t.W.gqlRequest = async () => ({ status: 200, json: async () => reply });
        assertEq(await t.W.findLiveRecording(t.info, t.realFetch), null, reason + ': nothing to play');
        assert(t.logs.some((l) => l.includes('Live recording not available — ' + reason + ' (')), 'logged: ' + reason);
    }
    t = setup(true);
    t.W.gqlRequest = async () => ({ status: 200, json: async () => ({ errors: [{ message: 'x'.repeat(500) }] }) });
    await t.W.findLiveRecording(t.info, t.realFetch);
    assert(t.logs[0].includes('x'.repeat(200) + ' (') && t.logs[0].length < 350, 'a long message is cut');

    section('live recording: the end of the break (68.24.1)');
    const onRecording = async () => {
        const r = setup(true);
        await r.poll('live');
        await r.poll('Amazon|1');
        assert(r.info.ActiveLiveRecording, 'the recording plays');
        return r;
    };
    // Polls 10s apart without ad markers
    t = await onRecording();
    await t.poll('live', 10);
    assertEq(t.info.IsShowingAd, true, 'polls 10s apart: one clean poll is not enough');
    await t.poll('live', 10);
    assertEq(t.info.IsShowingAd, false, 'polls 10s apart: the second one ends the break');
    assertDeepEq(t.sent('ReloadPlayer'), [{ key: 'ReloadPlayer', kind: 'recording-end', endOfBreak: true }], 'and the player goes back to live');
    assert(t.logs.some((l) => l.includes('on the live recording (2 playlist polls)')), 'the log counts the polls');
    // Ads come back after one clean poll
    t = await onRecording();
    await t.poll('live', 2);
    await t.poll('Amazon|1', 2);
    await t.poll('live', 6);
    assertEq(t.info.IsShowingAd, true, 'a clean poll after ads came back counts from the start');
    // Twitch's live marker after the last ad
    const marked = (r, liveSegments) => {
        const at = (ms) => new Date(ms).toISOString();
        const start = r.clock - (liveSegments + 2) * 2000;
        const lines = ['#EXTM3U', '#EXT-X-TARGETDURATION:6', '#EXT-X-MEDIA-SEQUENCE:900',
            '#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="' + at(start - 30000) + '",DURATION=30.0,X-TV-TWITCH-AD-ROLL-TYPE="MIDROLL"',
            '#EXT-X-DATERANGE:ID="source-2",CLASS="twitch-stream-source",START-DATE="' + at(start + 4000) + '",X-TV-TWITCH-STREAM-SOURCE="live"'];
        for (let i = 0; i < liveSegments + 2; i++) {
            lines.push('#EXT-X-PROGRAM-DATE-TIME:' + at(start + i * 2000), '#EXTINF:2.000,' + (i < 2 ? 'Amazon|1' : 'live'), 'https://native.invalid/m' + i + '.ts');
        }
        return lines.join('\n');
    };
    t = await onRecording();
    t.clock += 10000;
    out = await t.W.processM3U8(variantUrl, marked(t, 3), t.realFetch);
    assert(t.info.IsShowingAd && out.includes('vod.invalid'), 'three live segments after the ad: not over yet');
    t.clock += 10000;
    out = await t.W.processM3U8(variantUrl, marked(t, 8), t.realFetch);
    assert(!t.info.IsShowingAd && out.includes('native.invalid'), 'marked live with 8 live segments: over on this poll');
    // Without the recording the rule is the old one
    t = setup(false);
    await t.poll('live');
    await t.poll('Amazon|1');
    t.clock += 2000;
    await t.W.processM3U8(variantUrl, marked(t, 8), t.realFetch);
    assertEq(t.info.IsShowingAd, true, 'not on the recording: the live marker still needs three polls');
    await t.poll('live', 5);
    assertEq(t.info.IsShowingAd, true, 'not on the recording: two clean polls 5s apart do not end the break');

    section('live recording: restarting the player (68.24.1)');
    const restartWith = ({ paused = false, corePaused = false, intent = false, emptyBuffer = false, hidden = false, noPlayer = false }) => {
        const r = { logs: [], tasks: [], diags: [], plays: 0 };
        const player = { isPaused: () => paused, core: { paused: corePaused }, play() { r.plays++; return Promise.reject(new Error('blocked')); } };
        r.ctx = format.loadMain(['restartPlayerForLiveRecording'], {
            console: { log: (m) => r.logs.push(String(m)) },
            isVideoPresentationHidden: () => hidden,
            getPlayerAndState: () => noPlayer ? null : ({ player, state: {} }),
            playerBufferState: { userPauseIntent: intent, pausedByEmptyBuffer: emptyBuffer, weJustPaused: 0, lastFixTime: 0 },
            doTwitchPlayerTask: (...args) => r.tasks.push(args),
            startSwitchPlaybackDiag: (label) => r.diags.push(label)
        });
        r.ctx.restartPlayerForLiveRecording();
        r.state = r.ctx.playerBufferState;
        return r;
    };
    let r = restartWith({});
    assertDeepEq(r.tasks, [[true, false]], 'a running player: pause/play as before');
    assertEq(r.plays, 0, 'a running player: no extra play');
    assertDeepEq(r.diags, ['live recording'], 'the playback diagnostic starts');
    r = restartWith({ paused: true });
    assert(r.plays === 1 && r.tasks.length === 0 && r.state.weJustPaused > 0 && r.state.lastFixTime > 0, 'a paused player nobody paused is started');
    assertDeepEq(r.diags, ['live recording'], 'and measured');
    assertEq(restartWith({ corePaused: true }).plays, 1, 'paused in the player core only: started too');
    r = restartWith({ paused: true, intent: true, emptyBuffer: true });
    assert(r.plays === 1 && r.state.userPauseIntent === false, 'paused by an empty buffer: started, and no longer taken for the user\'s pause');
    r = restartWith({ paused: true, intent: true });
    assert(r.plays === 0 && r.tasks.length === 0 && r.diags.length === 0 && r.state.userPauseIntent === true, 'paused by the user: left alone');
    assert(r.logs.some((l) => l.includes('the user paused the player')), 'and logged');
    r = restartWith({ hidden: true });
    assert(r.plays === 0 && r.tasks.length === 0 && r.diags.length === 0 && r.logs.some((l) => l.includes('tab is hidden')), 'a hidden tab is not paused and played (#61), and says so');
    assertDeepEq(restartWith({ noPlayer: true }).tasks, [[true, false]], 'no player found: doTwitchPlayerTask reports it');
    // What counts as a pause from an empty buffer
    const pauseCtx = format.loadMain(['getBufferAhead', 'isEmptyBufferPause'], { playerBufferState: { inAdBreak: true, lastUserInputAt: 0 } });
    const videoWith = (ahead) => ({ currentTime: 10, buffered: { length: 1, start: () => 0, end: () => 10 + ahead } });
    assertEq(pauseCtx.isEmptyBufferPause(videoWith(0.1), 10000), true, 'ad break, 0.1s buffered, no input: an empty buffer');
    assertEq(pauseCtx.isEmptyBufferPause(videoWith(3), 10000), false, '3s buffered: not an empty buffer');
    assertEq(pauseCtx.isEmptyBufferPause(null, 10000), false, 'buffer unknown: not an empty buffer');
    pauseCtx.playerBufferState.lastUserInputAt = 9000;
    assertEq(pauseCtx.isEmptyBufferPause(videoWith(0.1), 10000), false, 'the user clicked 1s before: the user\'s pause');
    pauseCtx.playerBufferState.lastUserInputAt = 0;
    pauseCtx.playerBufferState.inAdBreak = false;
    assertEq(pauseCtx.isEmptyBufferPause(videoWith(0.1), 10000), false, 'outside an ad break: not used');
    assert(/addEventListener\('pause', \(\) => \{\s*playerBufferState\.pausedByEmptyBuffer = isEmptyBufferPause\(video, Date\.now\(\)\);/.test(format.source()), 'every pause of the player is classified');
    // The playback diagnostic: the recording's start does not throw away the samples of the ad start
    const diag = { logs: [], tick: null, now: 1000 };
    const diagCtx = format.loadMain(['switchDiagTimer', 'switchDiagFinish', 'startSwitchPlaybackDiag'], {
        console: { log: (m) => diag.logs.push(String(m)) },
        Date: class extends Date { static now() { return diag.now; } },
        getPlayerVideoElement: () => ({ currentTime: 5, buffered: { length: 0 }, paused: true, readyState: 4 }),
        setInterval: (fn) => { diag.tick = fn; return 1; }, clearInterval() { diag.tick = null; }
    });
    const run = (seconds) => { for (let i = 0; i < seconds * 4 && diag.tick; i++) { diag.now += 250; diag.tick(); } };
    diagCtx.startSwitchPlaybackDiag('ad start');
    run(5);
    diagCtx.startSwitchPlaybackDiag('live recording');
    assert(diag.logs.length === 2 && diag.logs[0].includes('(ad start) — frozen 4.75s of 5s'), 'the ad start samples so far are logged');
    run(21);
    assert(diag.logs.length === 4 && diag.logs[2].includes('(live recording) — frozen 19.75s of 20s') && diag.tick === null, 'the recording gets its own 20s');
    diagCtx.startSwitchPlaybackDiag('ad start');
    run(5);
    diagCtx.startSwitchPlaybackDiag('ad end');
    assertEq(diag.logs.length, 4, 'any other new diagnostic replaces the old one silently, as before');

    section('live recording: main thread (68.24.0)');
    const main = format.loadMain(['isRecoveryReloadKind', 'adblockBannerText'], {});
    assertEq(main.isRecoveryReloadKind('recording-end'), true, 'the reload after it also replaces a healthy player');
    assert(main.adblockBannerText({ hasAds: true, isMidroll: true, allBackupsAdLaden: true, liveRecording: true }).includes('Playing the recording of this stream'), 'the banner says what plays');
    assert(/e\.data\.key == 'PauseResumePlayer'\) \{\s*(?:\/\/[^\n]*\s*)*if \(e\.data\.liveRecording\) \{\s*restartPlayerForLiveRecording\(\);\s*return;\s*\}\s*doTwitchPlayerTask\(true, false\);/.test(format.declarationSource('hookWindowWorker')), 'the recording has its own restart, every other pause/play is unchanged');
    assert(/localStorage\.getItem\('twitchAdSolutions_liveRecordingBackup'\) === 'true'\) \{\s*LiveRecordingBackup = true;/.test(format.source()), 'the option switches it on');
}

// ============================================================
// Fork 68.12.2: the real processM3U8 through ad breaks, with mocked token and playlist requests.
// Field log (v110): a midroll where all five backup types carried ads replayed recovery segments
// cached 4.7 h earlier in a previous break; every one failed with HTTP 403 and the player showed
// Error #2000. Also: picture-by-picture is tried as the very last backup type.
// ============================================================
async function backupTests(format) {
    const W = format.loadWorker([
        'hasAdTags', 'getMatchedAdSignifiers', 'parseAttributes', 'getStreamUrlForResolution', 'stripAdSegments',
        'createStreamInfo', 'getBackupSequenceOffset', 'shiftMediaSequence', 'alignReturnFromBackup', 'getBackupSwitchAlignment', 'keepActiveCleanBackupFirst', 'moveLateMidrollTypesBack', 'isLiveRecordingReady', 'noteServedSegments', 'noteSegmentFetch', 'armReloadPositionProbe', 'describeRequestUrl', 'isReplayPlaylist', 'noteUntrackedPlaylist',
        'planUntrackedAdReload', 'videoCodecFamily', 'warmBackupSession', 'parseBackupCandidate', 'useSignedOutBackupToken', 'mayTryOtherBackupLogin', 'switchBackupLogin', 'beginBackupSearch', 'endBackupSearch', 'applyBackupPlaySession', 'noteSignedOutBackupResult', 'shouldKeepAdLadenSession', 'isCodecSwapSettling', 'getLiveResumeMs', 'getLiveMarkerAdOver', 'getHeldAdSegmentUrls', 'backupPlaylistHasAds', 'processM3U8'
    ]);
    const logs = [];
    W.console = { log: (m) => logs.push(String(m)), warn() {}, error() {} };
    const messages = [];
    W.postMessage = (m) => messages.push(m);
    const variantUrl = 'https://native.invalid/1080p60.m3u8';
    const resolution = { Resolution: '1920x1080', FrameRate: 60, Codecs: 'avc1.64002A', Url: variantUrl };
    const newTrackedStream = () => {
        const info = W.createStreamInfo('chan', '', '?allow_source=true');
        info.Urls[variantUrl] = resolution;
        info.ResolutionList.push(resolution);
        W.StreamInfosByUrl[variantUrl] = info;
        info.CreatedAt = Date.now() - 10 * 60 * 1000;// outside the cold-start window unless a test says otherwise
        return info;
    };
    // Playlists: segment titles 'live' or 'Amazon|1' (ad); the host names who served the segment
    let pdtBase = Date.parse('2026-11-24T20:00:00.000Z');
    const mediaPlaylist = (host, firstSeq, titles, rollType = 'MIDROLL') => {
        const lines = ['#EXTM3U', '#EXT-X-TARGETDURATION:6', '#EXT-X-MEDIA-SEQUENCE:' + firstSeq];
        if (titles.some((t) => t !== 'live')) {
            lines.push('#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="2026-11-24T20:00:00.000Z",DURATION=30.0,X-TV-TWITCH-AD-ROLL-TYPE="' + rollType + '"');
        }
        titles.forEach((title, i) => {
            lines.push('#EXT-X-PROGRAM-DATE-TIME:' + new Date(pdtBase + (firstSeq + i) * 2000).toISOString());
            lines.push('#EXTINF:2.000,' + title);
            lines.push('https://' + host + '/' + (title === 'live' ? 'live' : 'ad') + '-' + (firstSeq + i) + '.ts');
        });
        return lines.join('\n');
    };
    const nativeAds = (seq) => mediaPlaylist('native.invalid', seq, ['Amazon|1', 'Amazon|1', 'Amazon|1']);
    const nativeClean = (seq) => mediaPlaylist('native.invalid', seq, ['live', 'live', 'live']);
    let adTypes = new Set();
    let failingTokenTypes = new Set();
    let markSignedIn = false;// 68.21.0: signed-in backups are served from '<type>-in' hosts
    let failingUsherTokens = new Set();// 68.21.0: usher answers 404 for these token values
    const requested = [];
    const requestedSignedOut = [];
    W.getAccessToken = async (channel, playerType, signedOut) => {
        requested.push(playerType);
        requestedSignedOut.push(signedOut);
        if (failingTokenTypes.has(playerType)) return { status: 500, text: async () => 'error' };
        return { status: 200, json: async () => ({ data: { streamPlaybackAccessToken: { signature: 'sig', value: playerType + (markSignedIn && !signedOut ? '-in' : '') } } }) };
    };
    const usherRequests = [];
    const realFetch = async (url) => {
        const parsed = new URL(url);
        if (parsed.hostname === 'usher.ttvnw.net') {
            usherRequests.push(parsed);
            const type = parsed.searchParams.get('token');
            if (failingUsherTokens.has(type)) return { status: 404, text: async () => '' };
            return { status: 200, text: async () => '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=630000,RESOLUTION=640x360,CODECS="avc1.4D401E,mp4a.40.2",FRAME-RATE=30.000\nhttps://' + type + '.backup.invalid/360p.m3u8' };
        }
        const host = parsed.hostname.split('.')[0];
        const type = host === 'site-ps4' ? 'site-PS4' : host;// URL host names are lower-case
        return { status: 200, text: async () => mediaPlaylist(type + '.backup.invalid', 100, adTypes.has(type) ? ['Amazon|1', 'Amazon|1', 'Amazon|1'] : ['live', 'live', 'live']) };
    };
    const allSourceTypes = ['autoplay', 'site', 'popout', 'mobile_web', 'embed'];
    const breakEndReloads = [];// every ReloadPlayer message posted while a break ends (68.21.2)
    const breakEnd = async (info, seq) => {
        for (let i = 0; i < 3 && info.IsShowingAd; i++) {
            const before = messages.length;
            await W.processM3U8(variantUrl, nativeClean(seq + i), realFetch);
            breakEndReloads.push(...messages.slice(before).filter((m) => m.key === 'ReloadPlayer').map((m) => ({ kind: m.kind, endOfBreak: m.endOfBreak })));
        }
    };

    W.AndroidBackups = false;// the sections before 68.17.0 describe the order without the Android types; tested in their own section
    W.SwitchBackupLogin = false;// the sections before 68.21.0 describe one kind of backup token; tested in their own section
    W.QuickMidrollSearch = false;// the next two sections describe the full order; the midroll order is tested in its own section (68.23.4)
    section('picture-by-picture backup (68.12.2)');
    // Autoplay clean (the usual case): picture-by-picture is never requested
    let info = newTrackedStream();
    adTypes = new Set(['site', 'popout', 'mobile_web', 'embed']);
    requested.length = 0;
    let out = await W.processM3U8(variantUrl, nativeAds(1000), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'autoplay clean: autoplay is committed');
    assertDeepEq(requested, ['autoplay'], 'autoplay clean: only autoplay is requested');
    assertDeepEq(requestedSignedOut, [true], 'the backup token is requested signed out (68.20.0)');
    assert(/^[0-9a-f]{32}$/.test(usherRequests[usherRequests.length - 1].searchParams.get('play_session_id') || ''), 'the backup usher request has its own play_session_id (68.20.0)');
    assert(out.includes('autoplay.backup.invalid/live-'), 'autoplay clean: the player gets the autoplay segments');
    await breakEnd(info, 1010);
    assertEq(info.IsShowingAd, false, 'three clean polls end the break');

    // Every other type carries ads: picture-by-picture is tried last and committed when clean
    info = newTrackedStream();
    adTypes = new Set(allSourceTypes);
    requested.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(2000), realFetch);
    assertDeepEq(requested, ['autoplay', 'site', 'popout', 'mobile_web', 'embed', 'picture-by-picture'], 'all others ad-laden: picture-by-picture is requested last');
    assertEq(info.ActiveBackupPlayerType, 'picture-by-picture', 'a clean picture-by-picture is committed');
    assert(out.includes('picture-by-picture.backup.invalid/live-'), 'the player gets the picture-by-picture segments');
    assert(logs.some((l) => l.includes('Picture-by-picture backup committed')), 'the commit is logged');
    assert(info.PinnedBackupPlayerType !== 'picture-by-picture', 'picture-by-picture is never pinned');
    await breakEnd(info, 2010);

    // Picture-by-picture carries ads too: the last-resort commit stays embed, as before 68.12.2
    info = newTrackedStream();
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    requested.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(3000), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'embed', 'picture-by-picture ad-laden too: embed is the last-resort commit');
    assert(logs.some((l) => l.includes('(picture-by-picture too) — taking embed')), 'the last-resort commit is logged');
    await breakEnd(info, 3010);

    // Picture-by-picture token request fails: still embed
    info = newTrackedStream();
    adTypes = new Set(allSourceTypes);
    failingTokenTypes = new Set(['picture-by-picture']);
    out = await W.processM3U8(variantUrl, nativeAds(4000), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'embed', 'picture-by-picture token fails: embed is the last-resort commit');
    failingTokenTypes = new Set();
    await breakEnd(info, 4010);

    // Opt-out: picture-by-picture is not requested, the old last-resort path commits embed
    W.PictureByPictureBackup = false;
    info = newTrackedStream();
    requested.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(5000), realFetch);
    assert(!requested.includes('picture-by-picture'), 'opt-out: picture-by-picture is not requested');
    assertEq(info.ActiveBackupPlayerType, 'embed', 'opt-out: embed is the last-resort commit');
    assert(logs.some((l) => l.includes('All backup player types ad-laden — taking embed')), 'opt-out: the unchanged last-resort log');
    W.PictureByPictureBackup = true;
    await breakEnd(info, 5010);

    section('signed-out fallback in the probe loop (68.20.0)');
    info = newTrackedStream();
    adTypes = new Set();
    requested.length = 0;
    requestedSignedOut.length = 0;
    const forbiddenUsher = async (url) => new URL(url).hostname === 'usher.ttvnw.net' && requestedSignedOut[requestedSignedOut.length - 1] === true
        ? { status: 403, text: async () => 'subscriber only' }
        : realFetch(url);
    await W.processM3U8(variantUrl, nativeAds(4000), forbiddenUsher);
    assertEq(info.SignedInBackupFallback, true, 'three signed-out usher 403s switch the stream to signed-in tokens');
    assertDeepEq(requestedSignedOut.slice(0, 3), [true, true, true], 'the first three tokens were signed out');
    assert(requestedSignedOut.slice(3).length > 0 && requestedSignedOut.slice(3).every((v) => v === false), 'every later token is signed in');
    assert(info.ActiveBackupPlayerType !== null, 'a signed-in backup is committed in the same search');
    await breakEnd(info, 4010);
    info = newTrackedStream();
    assertEq(info.SignedInBackupFallback, false, 'a new stream starts signed out again');

    W.QuickMidrollSearch = true;
    section('signed-in backups when every signed-out one has ads (68.21.0, SwitchBackupLogin)');
    const swapInfo68210 = W.createStreamInfo('chan', '', '');
    const outCaches = [swapInfo68210.BackupEncodingsM3U8Cache, swapInfo68210.BackupSessionStartedAt, swapInfo68210.BackupSessionAdSince, swapInfo68210.BackupSessionReplacedAt];
    swapInfo68210.BackupSessionAdSince.autoplay = 1;
    assertEq(W.switchBackupLogin(swapInfo68210), true, 'switchBackupLogin: signed out -> signed in');
    const inCaches = [swapInfo68210.BackupEncodingsM3U8Cache, swapInfo68210.BackupSessionStartedAt, swapInfo68210.BackupSessionAdSince, swapInfo68210.BackupSessionReplacedAt];
    assert(inCaches.every((c, i) => c !== outCaches[i] && Object.keys(c).length === 0), 'switchBackupLogin: the signed-in kind starts with its own empty session caches');
    swapInfo68210.BackupSessionAdSince.autoplay = 2;
    assertEq(W.switchBackupLogin(swapInfo68210), false, 'switchBackupLogin: signed in -> signed out');
    assert([swapInfo68210.BackupEncodingsM3U8Cache, swapInfo68210.BackupSessionStartedAt, swapInfo68210.BackupSessionAdSince, swapInfo68210.BackupSessionReplacedAt].every((c, i) => c === outCaches[i]), 'switchBackupLogin: the signed-out sessions come back');
    assertEq(swapInfo68210.BackupSessionAdSince.autoplay, 1, 'switchBackupLogin: each kind keeps its own ad times');
    W.switchBackupLogin(swapInfo68210);
    assertEq(swapInfo68210.BackupSessionAdSince.autoplay, 2, 'switchBackupLogin: and the signed-in ones too');
    // Field log 13.12. (v128, Firefox + uBlock Origin): signed-out autoplay was clean on the first poll and had its own ad
    // on the next, every signed-out type too, the picture stood ~50s; with signed-in backup tokens autoplay stayed clean.
    W.SwitchBackupLogin = true;
    markSignedIn = true;
    const signedOutAds = ['autoplay', 'site', 'popout', 'mobile_web', 'embed', 'picture-by-picture'];
    info = newTrackedStream();
    adTypes = new Set();
    requestedSignedOut.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(9000), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'poll 1: the signed-out autoplay is clean and committed');
    assertEq(info.ActiveBackupSignedOut, true, 'poll 1: the active backup is signed out');
    assertDeepEq(requestedSignedOut, [true], 'poll 1: only the signed-out token is requested');
    // Poll 2: the signed-out autoplay session gets its own ad, so does every new signed-out session
    adTypes = new Set(signedOutAds);
    requested.length = 0;
    requestedSignedOut.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(9001), realFetch);
    assertEq(info.SignedInBackupMode, true, 'poll 2: a clean signed-in backup makes the stream start signed in');
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'poll 2: the signed-in autoplay is committed');
    assertEq(info.ActiveBackupSignedOut, false, 'poll 2: the active backup is signed in');
    assert(out.includes('autoplay-in.backup.invalid/live-'), 'poll 2: the player gets the signed-in autoplay segments');
    assertEq(requestedSignedOut[requestedSignedOut.length - 1], false, 'poll 2: the last token is signed in');
    assertEq(requested.filter((t, i) => requestedSignedOut[i] === false).length, 1, 'poll 2: one signed-in token (autoplay is clean at once)');
    assert(logs.some((l) => l.includes('No clean signed-out backup — trying signed-in backups in the same search')), 'poll 2: the switch is logged');
    assert(logs.some((l) => l.includes('Signed-in backup (autoplay) is clean where every signed-out one had ads')), 'poll 2: the win is logged');
    assert(logs.some((l) => /Blocking midroll ads \(autoplay\).*signed-in token \(signed-out backups had ads\)/.test(l)), 'poll 2: a change of kind under the same type is a new backup (Blocking line)');
    assert(logs.some((l) => l.includes('Switch diag — backup (autoplay)')), 'poll 2: the new session is aligned again (switch diagnostic)');
    assertEq(info.AllBackupsAdLaden, false, 'poll 2: not every backup carries ads');
    assert(info.ParkedBackupSessions && info.ParkedBackupSessions.encodings.autoplay, 'poll 2: the signed-out sessions are parked');
    await breakEnd(info, 9010);
    assertEq(info.ParkedBackupSessions, null, 'break end drops the parked sessions');
    assertEq(info.SignedInBackupMode, true, 'break end keeps the stream signed in');
    // Next break: signed in from the start, no signed-out request
    info.LastPlayerReload = 0;
    requestedSignedOut.length = 0;
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9100), realFetch);
    assert(requestedSignedOut.every((v) => v === false), 'next break: no signed-out token');
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'next break: the signed-in autoplay is committed');
    assertEq(info.ActiveBackupSignedOut, false, 'next break: from the signed-in session');
    assert(!logs.some((l) => l.includes('SwitchBackupLogin')), 'next break: no switch');
    await breakEnd(info, 9110);
    // Later the signed-in backups carry ads and a signed-out one is clean: back to signed out (and logged again)
    info.LastPlayerReload = 0;
    adTypes = new Set(signedOutAds.map((t) => t + '-in'));
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(9150), realFetch);
    assertEq(info.SignedInBackupMode, false, 'signed-in backups with ads, a clean signed-out one: the stream goes back to signed out');
    assertEq(info.ActiveBackupSignedOut, true, 'the signed-out backup is committed');
    assert(out.includes('autoplay.backup.invalid/live-'), 'the player gets the signed-out autoplay segments');
    assert(logs.some((l) => l.includes('No clean signed-in backup — trying signed-out backups')), 'the switch back is logged');
    assert(logs.some((l) => l.includes('Signed-out backup (autoplay) is clean where every signed-in one had ads')), 'the win is logged in the next break too');
    await breakEnd(info, 9160);
    // Signed in again, with only some signed-in types ad-laden: the contamination reorder sees them
    info.LastPlayerReload = 0;
    W.switchBackupLogin(info);
    adTypes = new Set(['autoplay-in', 'site-in']);
    W.QuickMidrollSearch = false;
    await W.processM3U8(variantUrl, nativeAds(9170), realFetch);
    W.QuickMidrollSearch = true;
    assertEq(info.ActiveBackupPlayerType, 'popout', 'signed in: the first clean signed-in type is committed');
    assert(info.LoggedBackupAdsByType.has('autoplay') && info.LoggedBackupAdsByType.has('site'), 'signed-in types with ads count for the contamination reorder');
    await breakEnd(info, 9180);
    // Both kinds carry ads (accounts where Twitch puts the ad on every signed-in stream): stay with the first kind,
    // and keep the active backup's own playlist as the last resort
    info = newTrackedStream();
    info.LastPlayerReload = 0;
    adTypes = new Set([...signedOutAds, ...signedOutAds.map((t) => t + '-in')]);
    requested.length = 0;
    requestedSignedOut.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(9200), realFetch);
    assertEq(info.SignedInBackupMode, false, 'both kinds ad-laden: the stream stays signed out');
    assertEq(info.ActiveBackupSignedOut, true, 'both kinds ad-laden: the committed last resort is signed out');
    assert(!out.includes('-in.backup.invalid'), 'both kinds ad-laden: the player gets no signed-in playlist');
    assertEq(info.AllBackupsAdLaden, true, 'both kinds ad-laden: the break is marked');
    assert(logs.some((l) => l.includes('Signed-in backups have ads too — staying with signed-out backups')), 'both kinds ad-laden: logged');
    assert(logs.some((l) => l.includes('Backup stream (autoplay, signed in) also has ads')), 'signed-in backups with ads are logged on their own');
    const firstActive = info.ActiveBackupPlayerType;
    requested.length = 0;
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9201), realFetch);
    assertEq(requested.length, 0, 'poll 2: both kinds keep their ad-laden sessions, no new token');
    assertEq(info.ActiveBackupPlayerType, firstActive, 'poll 2: the active backup stays');
    assert(!logs.some((l) => l.includes('Switch diag')), 'poll 2: no backup switch');
    assert(!logs.some((l) => l.includes('SwitchBackupLogin') || l.includes('also has ads')), 'poll 2: the switch and the ad-laden types are logged once per break');
    // A signed-in session turns clean later in the break: it is taken
    adTypes.delete('embed-in');
    adTypes.delete('autoplay-in');
    out = await W.processM3U8(variantUrl, nativeAds(9202), realFetch);
    assertEq(info.SignedInBackupMode, true, 'a kept signed-in session turning clean is taken');
    assert(out.includes('-in.backup.invalid/live-'), 'the player gets its segments');
    await breakEnd(info, 9210);
    // A clean signed-out autoplay is active, then both kinds carry ads: the player keeps getting the signed-out session
    info = newTrackedStream();
    info.LastPlayerReload = 0;
    adTypes = new Set();
    await W.processM3U8(variantUrl, nativeAds(9250), realFetch);
    assertEq(info.ActiveBackupSignedOut, true, 'active: a clean signed-out autoplay');
    adTypes = new Set([...signedOutAds, ...signedOutAds.map((t) => t + '-in')]);
    out = await W.processM3U8(variantUrl, nativeAds(9251), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'both kinds ad-laden: the active autoplay is kept');
    assert(out.includes('autoplay.backup.invalid/') && !out.includes('-in.backup.invalid'), "both kinds ad-laden: the player keeps the active signed-out session's playlist");
    // Field log v129: the signed-in autoplay session, opened in this break, is clean after its own ad before the signed-out ones
    adTypes.delete('autoplay-in');
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(9252), realFetch);
    assertEq(info.ActiveBackupSignedOut, false, 'late signed-in win: committed for this break');
    assert(out.includes('autoplay-in.backup.invalid/live-'), 'late signed-in win: the player gets its segments');
    assert(logs.some((l) => /Signed-in backup \(autoplay\) is clean after \d+s of its own ad, before the signed-out ones — used for this break only/.test(l)), 'late signed-in win: logged as this break only');
    assert(logs.some((l) => l.includes('A signed-in autoplay session (not the active signed-out one) became clean during freeze')), '68.21.1: the recovery line names the other session');
    assert(!logs.some((l) => l.includes('Same backup type (autoplay) became clean')), '68.21.1: not called the same backup');
    await breakEnd(info, 9260);
    assertEq(info.SignedInBackupMode, false, 'late signed-in win: the next break starts signed out again');
    assertEq(info.ParkedBackupSessions, null, 'late signed-in win: the signed-in sessions are dropped at break end');
    adTypes = new Set();
    info.LastPlayerReload = 0;
    requestedSignedOut.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9262), realFetch);
    assertEq(info.ActiveBackupSignedOut, true, 'late signed-in win: the next break commits a signed-out backup');
    assert(requestedSignedOut.every((v) => v === true), 'late signed-in win: no signed-in token in the next break');
    await breakEnd(info, 9265);
    adTypes = new Set([...signedOutAds, ...signedOutAds.map((t) => t + '-in')]);
    info.LastPlayerReload = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(9270), realFetch);
    assert(logs.some((l) => l.includes('No clean signed-out backup — trying signed-in')) && logs.some((l) => l.includes('Signed-in backups have ads too')), 'next break: the switch is logged again');
    assert(logs.some((l) => l.includes('Backup stream (autoplay, signed in) also has ads')), 'next break: ad-laden signed-in types are logged again');
    assertEq(info.ActiveBackupSignedOut, true, 'next break: the new backup is signed out');
    await breakEnd(info, 9280);
    // The other kind's last ad-laden type differs (its embed gave nothing): the last resort is the first kind's own type
    info = newTrackedStream();
    info.LastPlayerReload = 0;
    adTypes = new Set([...signedOutAds, ...signedOutAds.map((t) => t + '-in')]);
    failingUsherTokens = new Set(['embed-in']);
    out = await W.processM3U8(variantUrl, nativeAds(9290), realFetch);
    failingUsherTokens = new Set();
    assertEq(info.ActiveBackupPlayerType, 'embed', 'both kinds ad-laden: the last resort keeps the signed-out type name with its playlist');
    await breakEnd(info, 9295);
    // Right after a reload (few requests) the other kind is not tried
    info = newTrackedStream();
    adTypes = new Set([...signedOutAds]);
    info.ActiveBackupPlayerType = 'embed';
    info.LastPlayerReload = Date.now();
    requestedSignedOut.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9300), realFetch);
    assert(requestedSignedOut.every((v) => v === true), 'post-reload minimal requests: no signed-in token');
    assertEq(info.SignedInBackupMode, false, 'post-reload minimal requests: no switch');
    info.LastPlayerReload = 0;
    await breakEnd(info, 9310);
    // Opt-out, and the signed-out tokens off: no switch
    for (const [flag, value] of [['SwitchBackupLogin', false], ['BackupTokensSignedOut', false]]) {
        W[flag] = value;
        info = newTrackedStream();
        info.LastPlayerReload = 0;
        adTypes = new Set([...signedOutAds, ...signedOutAds.map((t) => t + '-in')]);
        requested.length = 0;
        requestedSignedOut.length = 0;
        await W.processM3U8(variantUrl, nativeAds(9400), realFetch);
        assertEq(new Set(requestedSignedOut).size, 1, flag + '=' + value + ': one kind of token only');
        assertEq(new Set(requested).size, requested.length, flag + '=' + value + ': every type is requested once (no second search)');
        assertEq(info.SignedInBackupMode, false, flag + '=' + value + ': no switch');
        W[flag] = !value;
        await breakEnd(info, 9410);
    }
    section('one backup search per stream at a time (68.21.4)');
    // Field log #36 (v131, midroll, every signed-out and signed-in type with ads): each search took 1-1.9s, the next poll
    // started its own while the previous one ran, and their login switches flipped each other: the log said
    // 'Signed-out backups have ads too — staying with signed-in backups', and the token kind changed on every poll
    info = newTrackedStream();
    info.LastPlayerReload = 0;
    adTypes = new Set([...signedOutAds, ...signedOutAds.map((t) => t + '-in')]);
    requested.length = 0;
    requestedSignedOut.length = 0;
    logs.length = 0;
    let outs = await Promise.all([W.processM3U8(variantUrl, nativeAds(9500), realFetch), W.processM3U8(variantUrl, nativeAds(9501), realFetch)]);
    assert(!logs.some((l) => l.includes('Signed-out backups have ads too')), 'two polls at once: no inverted login line');
    assertEq(logs.filter((l) => l.includes('Signed-in backups have ads too — staying with signed-out backups')).length, 1, 'two polls at once: the first search switches and comes back (logged once)');
    assertEq(info.SignedInBackupMode, false, 'two polls at once: the stream stays signed out');
    assertEq(info.ActiveBackupSignedOut, true, 'two polls at once: the committed backup is signed out');
    assert(outs.every((o) => !o.includes('-in.backup.invalid')), 'two polls at once: no poll gets a signed-in playlist');
    assertEq(logs.filter((l) => l.includes('Switch diag')).length, 1, 'two polls at once: one backup switch, not one per poll');
    assertEq(info.BackupSearch, null, 'two polls at once: no search left running');
    logs.length = 0;
    outs = await Promise.all([W.processM3U8(variantUrl, nativeAds(9502), realFetch), W.processM3U8(variantUrl, nativeAds(9503), realFetch), W.processM3U8(variantUrl, nativeAds(9504), realFetch)]);
    assertEq(info.ActiveBackupSignedOut, true, 'three more polls at once: still signed out');
    assert(!logs.some((l) => l.includes('Switch diag') || l.includes('Aligning backup media sequence')), 'three more polls at once: no new switch or alignment');
    await breakEnd(info, 9510);
    // beginBackupSearch / endBackupSearch on their own
    {
        const si = { BackupSearch: null };
        const first = await W.beginBackupSearch(si, 1000);
        assert(first && si.BackupSearch === first, 'begin: no running search, this one runs');
        let secondDone = false;
        const secondPromise = W.beginBackupSearch(si, 1000).then((t) => { secondDone = true; return t; });
        await new Promise((r) => setTimeout(r, 20));
        assertEq(secondDone, false, 'begin: the next one waits for the running search');
        const endedAt = Date.now();
        W.endBackupSearch(si, first);
        const second = await secondPromise;
        assert(Date.now() - endedAt < 200, 'end: the waiting one goes on at once');
        assert(second && second !== first && si.BackupSearch === second, 'begin: after the end the waiting one runs');
        W.endBackupSearch(si, first);
        assertEq(si.BackupSearch, second, 'end of an older search leaves the running one alone');
        const waitStart = Date.now();
        assertEq(await W.beginBackupSearch(si, 50), null, 'begin: the wait limit runs out, null (search alongside)');
        assert(Date.now() - waitStart >= 40 && Date.now() - waitStart < 500, 'begin: waited about the limit');
        W.endBackupSearch(si, null);
        assertEq(si.BackupSearch, second, 'end(null) changes nothing');
        // The limit counts from the poll's arrival: a third poll queued behind a second waiter gets no extra time
        W.endBackupSearch(si, second);
        const a = await W.beginBackupSearch(si, 200);
        const queued = [W.beginBackupSearch(si, 200), W.beginBackupSearch(si, 200)];
        setTimeout(() => W.endBackupSearch(si, a), 150);
        const queuedStart = Date.now();
        const [b, c] = await Promise.all(queued);
        assert(b && c === null, 'begin: of two waiters one runs after the end, the other runs out of time');
        assert(Date.now() - queuedStart < 300, 'begin: the second waiter does not wait a full limit again');
        W.endBackupSearch(si, b);
        // A search running past BackupSearchStaleMs is taken over
        si.BackupSearch = { startedAt: Date.now() - W.BackupSearchStaleMs, waiters: [] };
        const takeover = await W.beginBackupSearch(si, 1000);
        assert(takeover && si.BackupSearch === takeover, 'begin: a lost search (older than BackupSearchStaleMs) is taken over');
    }
    // A poll that arrives while a search runs longer than BackupSearchMaxWaitMs searches alongside it, without switching the kind
    info = newTrackedStream();
    info.LastPlayerReload = 0;
    const longSearch = { startedAt: Date.now() - W.BackupSearchMaxWaitMs, waiters: [] };
    info.BackupSearch = longSearch;
    requestedSignedOut.length = 0;
    logs.length = 0;
    const waitStart = Date.now();
    await W.processM3U8(variantUrl, nativeAds(9520), realFetch);
    assert(Date.now() - waitStart < 1000, 'search running past the wait limit: the poll does not wait');
    assert(requestedSignedOut.length > 0 && requestedSignedOut.every((v) => v === true), 'search running past the wait limit: no signed-in token (no switch)');
    assertEq(info.SignedInBackupMode, false, 'search running past the wait limit: the kind stays');
    assertEq(info.BackupSearch, longSearch, 'search running past the wait limit: the running search keeps its place');
    info.BackupSearch = null;
    await breakEnd(info, 9530);
    // A poll that waited says so in the Blocking line
    info = newTrackedStream();
    info.LastPlayerReload = 0;
    adTypes = new Set();
    const shortSearch = { startedAt: Date.now(), waiters: [] };
    info.BackupSearch = shortSearch;
    setTimeout(() => W.endBackupSearch(info, shortSearch), 150);
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9540), realFetch);
    assert(logs.some((l) => /Blocking midroll ads \(autoplay\).*after waiting \d+ms for the previous search/.test(l)), 'a poll that waited for the previous search: logged in the Blocking line');
    assertEq(info.BackupSearch, null, 'the waiting poll ended its own search');
    // A win at once in an earlier break does not keep a kind in a later one (BackupLoginWonAtOnce reset at break start)
    info.BackupLoginWonAtOnce = true;
    await breakEnd(info, 9550);
    await W.processM3U8(variantUrl, nativeAds(9560), realFetch);
    assertEq(info.BackupLoginWonAtOnce, false, 'break start: an earlier win at once is forgotten');
    await breakEnd(info, 9570);
    markSignedIn = false;
    W.SwitchBackupLogin = false;

    section('cycle-rescued break with a long freeze reloads at its end (68.21.4, from ryanbr 68.5.52)');
    // Field log #36 (v131): 34 all-stripped polls, then a clean backup; the teardown zeroed TotalAllStrippedPolls before
    // cycleRescuedCleanly read it, so the break was called rescued cleanly and the end-of-break reload was skipped
    for (const [polls, reloads] of [[34, true], [2, false]]) {
        info = newTrackedStream();
        info.LastPlayerReload = 0;
        adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
        await W.processM3U8(variantUrl, nativeAds(9600), realFetch);
        info.NumStrippedAdSegments = 34;// the test's ad segment URLs are already in AdSegmentCache from earlier sections
        info.CycleRescuedThisBreak = true;
        info.TotalAllStrippedPolls = polls;
        info.EarlyReloadCount = 0;
        logs.length = 0;
        const before = breakEndReloads.length;
        await breakEnd(info, 9610);
        assertEq(breakEndReloads.length > before, reloads, polls + ' all-stripped polls: end-of-break reload ' + (reloads ? 'runs' : 'skipped'));
        assertEq(logs.some((l) => l.includes('Cycle rescue handled the break cleanly')), !reloads, polls + ' all-stripped polls: cycle rescue line ' + (reloads ? 'not logged' : 'logged'));
    }

    section('picture-by-picture fast path (68.16.2)');
    // Field log #36 (v117): every other type ad-laden, picture-by-picture clean, found after 6.6s / 7 tokens
    const hostsFetched = [];
    const trackingFetch = (url) => { hostsFetched.push(new URL(url).hostname.split('.')[0]); return realFetch(url); };
    info = newTrackedStream();
    adTypes = new Set(allSourceTypes);
    await W.processM3U8(variantUrl, nativeAds(8500), trackingFetch);
    assertEq(info.ActiveBackupPlayerType, 'picture-by-picture', 'break 1: picture-by-picture is the clean backup');
    assertEq(info.LastBreakPictureByPictureWon, false, 'break 1: not a previous break yet (68.23.4)');
    await breakEnd(info, 8510);
    assertEq(info.LastBreakPictureByPictureWon, true, 'break 1: remembered at its end');
    info.LastPlayerReload = 0;// outside the post-reload minimal-requests window
    hostsFetched.length = 0;
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(8600), trackingFetch);
    const probed = hostsFetched.filter((h) => h !== 'usher');
    assertDeepEq(probed, ['autoplay', 'picture-by-picture'], 'break 2: picture-by-picture is probed right after autoplay, the Source types are skipped');
    assertEq(info.ActiveBackupPlayerType, 'picture-by-picture', 'break 2: picture-by-picture is committed');
    assertEq(logs.filter((l) => l.includes('Picture-by-picture probed right after autoplay')).length, 1, 'break 2: the fast path is logged once');
    await breakEnd(info, 8610);
    info.LastPlayerReload = 0;// outside the post-reload minimal-requests window
    // autoplay clean again: committed first, the fast path ends
    adTypes = new Set(['site', 'popout', 'mobile_web', 'embed']);
    await W.processM3U8(variantUrl, nativeAds(8700), trackingFetch);
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'break 3: a clean autoplay is committed');
    await breakEnd(info, 8710);
    assertEq(info.LastBreakPictureByPictureWon, false, 'break 3: autoplay was clean to the end, the fast path ends');
    info.LastPlayerReload = 0;// outside the post-reload minimal-requests window
    // A clean site-PS4 at a preroll leaves the flag as it is (it does not help on midrolls)
    info.LastBreakPictureByPictureWon = true;
    adTypes = new Set(allSourceTypes);
    W.fetch = async () => ({ blob: async () => null });
    await W.processM3U8(variantUrl, mediaPlaylist('native.invalid', 8800, ['Amazon|1', 'Amazon|1', 'Amazon|1'], 'PREROLL'), trackingFetch);
    assertEq(info.ActiveBackupPlayerType, 'site-PS4', 'preroll: site-PS4 is committed');
    await breakEnd(info, 8810);
    assertEq(info.LastBreakPictureByPictureWon, true, 'a break played on site-PS4 leaves the flag as it is');
    info.LastPlayerReload = 0;// outside the post-reload minimal-requests window
    // Opt-out (FastAutoplayFirstTry=false): the usual order
    W.FastAutoplayFirstTry = false;
    W.QuickMidrollSearch = false;
    info.LastBreakPictureByPictureWon = true;
    hostsFetched.length = 0;
    await W.processM3U8(variantUrl, nativeAds(8900), trackingFetch);
    assertEq(hostsFetched.filter((h) => h !== 'usher').pop(), 'picture-by-picture', 'opt-out: picture-by-picture is probed last');
    assert(hostsFetched.includes('site'), 'opt-out: the Source types are probed first');
    W.FastAutoplayFirstTry = true;
    W.QuickMidrollSearch = true;
    await breakEnd(info, 8910);

    section('midroll probe order (68.23.4, QuickMidrollSearch)');
    const orderInfo = W.createStreamInfo('chan', '', '');
    orderInfo.IsMidroll = true;
    const fullOrder = ['autoplay', 'site-android', 'site', 'popout', 'mobile_web', 'embed', 'picture-by-picture', 'picture-by-picture-android'];
    let order = [...fullOrder];
    assertEq(W.moveLateMidrollTypesBack(orderInfo, order), 3, 'midroll: three types come first');
    assertDeepEq(order, ['autoplay', 'site-android', 'picture-by-picture', 'site', 'popout', 'mobile_web', 'embed', 'picture-by-picture-android'], 'midroll: the web types and picture-by-picture-android go last, nothing is dropped');
    order = [...fullOrder];
    orderInfo.PinnedBackupPlayerType = 'popout';
    assertEq(W.moveLateMidrollTypesBack(orderInfo, order), 4, 'a pinned web type stays with the first ones');
    assertDeepEq(order.slice(0, 4), ['autoplay', 'site-android', 'popout', 'picture-by-picture'], 'a pinned web type keeps its place');
    orderInfo.PinnedBackupPlayerType = null;
    orderInfo.ActiveBackupPlayerType = 'site';
    order = ['site', 'autoplay', 'popout'];
    orderInfo.ActiveBackupWasClean = true;
    W.moveLateMidrollTypesBack(orderInfo, order);
    assertDeepEq(order, ['site', 'autoplay', 'popout'], 'the clean active backup stays first');
    orderInfo.ActiveBackupWasClean = false;
    W.moveLateMidrollTypesBack(orderInfo, order);
    assertDeepEq(order, ['autoplay', 'site', 'popout'], 'an ad-laden active web type goes back');
    order = ['site', 'popout'];
    assertEq(W.moveLateMidrollTypesBack(orderInfo, order), 2, 'only web types in the list: all are probed as before');
    orderInfo.IsMidroll = false;
    order = [...fullOrder];
    assertEq(W.moveLateMidrollTypesBack(orderInfo, order), 8, 'preroll: the whole list counts as first');
    assertDeepEq(order, fullOrder, 'preroll: the order is unchanged');
    W.QuickMidrollSearch = false;
    orderInfo.IsMidroll = true;
    W.moveLateMidrollTypesBack(orderInfo, order);
    assertDeepEq(order, fullOrder, 'opt-out: the order is unchanged');
    W.QuickMidrollSearch = true;

    // Field log 16.12. (v133, 14 breaks): the kept autoplay session is clean for the first polls of a midroll, then every
    // type but picture-by-picture has ads. Autoplay's commit cleared the picture-by-picture flag.
    W.AndroidBackups = true;
    const everyType = [...allSourceTypes, 'site-android', 'picture-by-picture', 'picture-by-picture-android'];
    info = newTrackedStream();
    for (const start of [12000, 12100]) {
        info.LastPlayerReload = 0;
        adTypes = new Set();
        await W.processM3U8(variantUrl, nativeAds(start), trackingFetch);
        assertEq(info.ActiveBackupPlayerType, 'autoplay', start + ': autoplay is clean on the first poll');
        adTypes = new Set(everyType.filter((t) => t !== 'picture-by-picture'));
        hostsFetched.length = 0;
        logs.length = 0;
        await W.processM3U8(variantUrl, nativeAds(start + 1), trackingFetch);
        assertEq(info.ActiveBackupPlayerType, 'picture-by-picture', start + ': picture-by-picture is committed once autoplay has ads');
        assertDeepEq(hostsFetched.filter((h) => h !== 'usher'), start === 12000 ? ['autoplay', 'site-android', 'picture-by-picture'] : ['autoplay', 'picture-by-picture'],
            start + (start === 12000 ? ': found without the web types' : ': the previous break is remembered past the clean autoplay poll'));
        await breakEnd(info, start + 10);
        assertEq(info.LastBreakPictureByPictureWon, true, start + ': remembered for the next break');
    }
    // The break's last polls have ads everywhere: the ad-laden last resort does not count as the clean backup
    info.LastPlayerReload = 0;
    adTypes = new Set(everyType.filter((t) => t !== 'picture-by-picture'));
    await W.processM3U8(variantUrl, nativeAds(12150), realFetch);
    adTypes = new Set(everyType);
    await W.processM3U8(variantUrl, nativeAds(12151), realFetch);
    info.ActiveBackupPlayerType = 'embed';
    await W.processM3U8(variantUrl, nativeAds(12152), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'embed', 'an ad-laden embed is the active backup at the end');
    await breakEnd(info, 12160);
    assertEq(info.LastBreakPictureByPictureWon, true, 'an ad-laden last resort does not end the fast path');
    // Right after a reload the search starts at a fixed place in the full order
    W.LowQualityFirst = false;
    const firstProbes = [];
    for (const quick of [true, false]) {
        W.QuickMidrollSearch = quick;
        info = newTrackedStream();
        info.LastPlayerReload = Date.now();
        adTypes = new Set();
        requested.length = 0;
        await W.processM3U8(variantUrl, nativeAds(12170), realFetch);
        firstProbes.push(requested[0]);
        await breakEnd(info, 12180);
    }
    W.QuickMidrollSearch = true;
    W.LowQualityFirst = true;
    assertDeepEq(firstProbes, ['mobile_web', 'mobile_web'], 'post-reload minimal requests: the first probe is unchanged');
    // Both kinds of token: first types signed out, then every type signed in, then the signed-out rest
    W.SwitchBackupLogin = true;
    markSignedIn = true;
    const probes = () => requested.map((t, i) => t + (requestedSignedOut[i] ? '' : '-in'));
    const quickTypes = ['autoplay', 'site-android', 'picture-by-picture'];
    const lateTypes = ['site', 'popout', 'mobile_web', 'embed', 'picture-by-picture-android'];
    info = newTrackedStream();
    adTypes = new Set([...everyType, 'autoplay-in', 'site-android-in']);
    requested.length = 0;
    requestedSignedOut.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(12200), realFetch);
    assertDeepEq(probes(), [...quickTypes, ...quickTypes.map((t) => t + '-in')], 'signed-in picture-by-picture clean: found after 6 tokens instead of 14');
    assert(out.includes('picture-by-picture-in.backup.invalid/live-'), 'the player gets the signed-in picture-by-picture segments');
    assertEq(info.SignedInBackupMode, true, 'the stream starts signed in from now on');
    await breakEnd(info, 12210);
    // Only a signed-out web type is clean: found in the last part, and it is no win of the other kind
    info = newTrackedStream();
    adTypes = new Set([...everyType.filter((t) => t !== 'popout'), ...everyType.map((t) => t + '-in')]);
    requested.length = 0;
    requestedSignedOut.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(12300), realFetch);
    assertDeepEq(probes(), [...quickTypes, ...[...quickTypes, ...lateTypes].map((t) => t + '-in'), 'site', 'popout'], 'the signed-out rest comes after every signed-in type');
    assertEq(info.ActiveBackupPlayerType, 'popout', 'a clean signed-out web type is still found');
    assert(out.includes('popout.backup.invalid/live-'), 'the player gets its segments');
    assertEq(info.ActiveBackupSignedOut, true, 'it is a signed-out backup');
    assertEq(info.SignedInBackupMode, false, 'the stream stays signed out');
    assertEq(info.AllBackupsAdLaden, false, 'not every backup carries ads');
    assert(logs.some((l) => l.includes('Signed-in backups have ads too — staying with signed-out')), 'the return is logged');
    assert(!logs.some((l) => l.includes('is clean where every')), 'no win of the other kind is logged');
    await breakEnd(info, 12310);
    // Everything has ads: every type of both kinds once, the search ends on the stream's own kind
    info = newTrackedStream();
    adTypes = new Set([...everyType, ...everyType.map((t) => t + '-in')]);
    requested.length = 0;
    requestedSignedOut.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(12400), realFetch);
    assertDeepEq(probes(), [...quickTypes, ...[...quickTypes, ...lateTypes].map((t) => t + '-in'), ...lateTypes], 'all ad-laden: every type of both kinds is requested once');
    assertEq(info.SignedInBackupMode, false, 'all ad-laden: the stream stays signed out');
    assertEq(info.ActiveBackupPlayerType, 'embed', 'all ad-laden: the last resort is embed as before');
    assert(!out.includes('-in.backup.invalid'), 'all ad-laden: the last resort is a signed-out playlist');
    assertEq(info.AllBackupsAdLaden, true, 'all ad-laden: the break is marked');
    requested.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(12401), realFetch);
    assertEq(requested.length, 0, 'all ad-laden, next poll: no new token');
    assertEq(info.ActiveBackupPlayerType, 'embed', 'all ad-laden, next poll: the active backup stays');
    assert(!out.includes('-in.backup.invalid'), 'all ad-laden, next poll: still the signed-out playlist');
    await breakEnd(info, 12410);
    // Signed-out only: the late types follow in the same kind
    W.SwitchBackupLogin = false;
    info = newTrackedStream();
    requested.length = 0;
    await W.processM3U8(variantUrl, nativeAds(12500), realFetch);
    assertDeepEq(requested, [...quickTypes, ...lateTypes], 'one kind of token: the late types follow directly');
    await breakEnd(info, 12510);
    markSignedIn = false;
    W.AndroidBackups = false;

    section('ad-laden backup sessions (68.13.0)');
    // Field logs since Nov 24: every backup type carries ads, each new backup session is in its own preroll
    // ("3 segs, seq 0..2" on every poll), and vaft requested a new token for every type on every poll.
    const lastBanner = () => [...messages].reverse().find((m) => m.key === 'UpdateAdBlockBanner');
    const earlyReloads = () => messages.filter((m) => m.key === 'ReloadPlayer' && m.kind === 'early').length;
    info = newTrackedStream();
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    requested.length = 0;
    logs.length = 0;
    messages.length = 0;
    await W.processM3U8(variantUrl, nativeAds(6000), realFetch);
    assertEq(requested.length, 6, 'poll 1: one access token per type');
    assertEq(info.ActiveBackupPlayerType, 'embed', 'poll 1: embed is the last resort');
    assert(info.PinnedBackupPlayerType !== 'embed', 'an ad-laden last resort is not pinned');
    assert(logs.some((l) => l.includes('Ad-laden backup committed (embed)')), 'an ad-laden commit says so');
    assert(!logs.some((l) => l.includes('Autoplay backup committed') || l.includes('Picture-by-picture backup committed')), 'no success message for an ad-laden commit');
    assertEq(info.AllBackupsAdLaden, true, 'the break is marked: every backup type carries ads');
    assertEq(lastBanner().allBackupsAdLaden, true, 'the main thread is told (no loading-circle reload)');
    assertEq(earlyReloads(), 0, 'no early reload while every backup type carries ads');
    assert(logs.some((l) => l.includes('Early reload skipped')), 'the skipped early reload is logged');
    requested.length = 0;
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(6001), realFetch);
    await W.processM3U8(variantUrl, nativeAds(6002), realFetch);
    assertEq(requested.length, 0, 'polls 2-3: the ad-laden sessions are kept, no new access token');
    assertEq(info.ActiveBackupPlayerType, 'embed', 'polls 2-3: the active backup type stays (no embed/mobile_web switching)');
    assert(!logs.some((l) => l.includes('Switch diag')), 'polls 2-3: no backup switch');
    assertEq(earlyReloads(), 0, 'polls 2-3: still no early reload');
    // The active type is kept even when another ad-laden type comes later in the order (field: embed <-> mobile_web)
    info.ActiveBackupPlayerType = 'mobile_web';
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(6002), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'mobile_web', 'every type ad-laden: the active backup type is kept, not the last one in the order');
    assert(!logs.some((l) => l.includes('last-resort fallback')), 'keeping the active type logs nothing');
    // A kept session's own preroll ends: it is used without a new token
    adTypes = new Set(['site', 'popout', 'mobile_web', 'embed', 'picture-by-picture']);
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(6003), realFetch);
    assert(logs.some((l) => /Backup session \(autoplay\) became clean after \d+s of ads \(session \d+s old\)/.test(l)), '68.15.2: a kept session turning clean is logged with its ad time and age');
    assertEq(requested.length, 0, 'the kept autoplay session turns clean: still no new access token');
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'the now clean autoplay session is committed');
    assert(out.includes('autoplay.backup.invalid/live-'), 'the player gets its live segments');
    assertEq(info.AllBackupsAdLaden, false, 'a clean commit clears the mark');
    assertEq(lastBanner().allBackupsAdLaden, false, 'the main thread is told');
    // Sessions that stay ad-laden longer than BackupSessionMaxAdAgeMs are replaced
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    for (const type of Object.keys(info.BackupSessionStartedAt)) {
        info.BackupSessionAdSince[type] = Date.now() - W.BackupSessionMaxAdAgeMs - 1000;
    }
    requested.length = 0;
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(6004), realFetch);
    assertEq(requested.length, 6, 'sessions that carried ads for longer than BackupSessionMaxAdAgeMs get a new token');
    assert(!logs.some((l) => l.includes('Fast-autoplay first-try')), '68.21.1: no "prior break" fast-autoplay line in the break that set it');
    assertEq(logs.filter((l) => /Backup session \(\S+\) replaced after 61s of ads/.test(l)).length, 6, '68.15.2: every replacement is logged with the ad time');
    assert(logs.some((l) => l.includes('New backup session (autoplay) after the replacement: has ads too')), "68.15.2: the new session's first playlist is logged");
    assertEq(Object.keys(info.BackupSessionReplacedAt).length, 0, 'the replacement marker is cleared by the first playlist of the new session');
    assertEq(W.BackupSessionMaxAdAgeMs, 60000, 'an ad-laden session is kept for up to 60s');
    // Post-reload minimal-requests window: an ad-laden first type no longer replaces the active backup
    info.ActiveBackupPlayerType = 'embed';
    info.LastPlayerReload = Date.now();
    await W.processM3U8(variantUrl, nativeAds(6005), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'embed', 'right after a reload the ad-laden autoplay does not replace the active backup');
    info.LastPlayerReload = 0;
    info.BackupSessionReplacedAt.embed = Date.now();
    await breakEnd(info, 6010);
    assertEq(info.AllBackupsAdLaden, false, 'break end clears the mark');
    assertEq(Object.keys(info.BackupSessionReplacedAt).length, 0, 'break end clears pending replacement markers');
    // Opt-out: a new token per type on every poll, as before 68.13.0
    W.KeepBackupSessions = false;
    info = newTrackedStream();
    requested.length = 0;
    await W.processM3U8(variantUrl, nativeAds(7000), realFetch);
    await W.processM3U8(variantUrl, nativeAds(7001), realFetch);
    assertEq(requested.length, 12, 'opt-out: every poll requests a new token per type');
    W.KeepBackupSessions = true;
    await breakEnd(info, 7010);

    section('staggered backup sessions (68.16.0)');
    // Field log #36 (v116): on a 130s midroll every 60s all six ad-laden sessions were replaced, each new one with its own ad
    assertEq(W.StaggeredBackupSessions, true, 'on by default');
    assertDeepEq([...W.WholeBreakSessionTypes], ['autoplay', 'picture-by-picture'], 'autoplay and picture-by-picture keep their session for the whole midroll');
    const keepNow = Date.now();
    const keepInfo = (over) => Object.assign(W.createStreamInfo('chan', '', ''), { IsMidroll: true, CreatedAt: keepNow - 600000, AdBreakStartedAt: keepNow - 62000 }, over);
    const adsFor = (ms) => ({ autoplay: keepNow - ms, site: keepNow - ms, 'picture-by-picture': keepNow - ms });
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(30000) }), 'site', keepNow), true, 'under 60s of ads every session is kept');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(61000) }), 'site', keepNow), false, 'midroll, 61s of ads: site is replaced');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(61000) }), 'autoplay', keepNow), true, 'midroll, 61s of ads: autoplay is kept');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(61000) }), 'picture-by-picture', keepNow), true, 'midroll, 61s of ads: picture-by-picture is kept');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ IsMidroll: false, BackupSessionAdSince: adsFor(61000) }), 'autoplay', keepNow), false, 'preroll: autoplay is replaced after 60s as before');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ CreatedAt: keepNow - 80000, BackupSessionAdSince: adsFor(61000) }), 'autoplay', keepNow), false, 'midroll within the cold-start window: replaced after 60s as before');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(70000) }), 'autoplay', keepNow), false, 'ads since before this break: replaced');
    assertEq(W.FreshProbeIntervalMs, 15000, '68.18.0: one fresh session every 15s');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(61000), LastFreshProbeAt: keepNow - 5000 }), 'site', keepNow), true, '68.18.0: 5s after the last replacement site is kept');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(61000), LastFreshProbeAt: keepNow - 16000 }), 'site', keepNow), false, '68.18.0: 16s after the last replacement site gets a new session');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ IsMidroll: false, BackupSessionAdSince: adsFor(61000), LastFreshProbeAt: keepNow - 5000 }), 'autoplay', keepNow), true, '68.18.0: preroll: autoplay waits its turn too');
    W.StaggeredBackupSessions = false;
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(61000) }), 'autoplay', keepNow), false, 'opt-out: autoplay is replaced after 60s');
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(61000), LastFreshProbeAt: keepNow - 5000 }), 'site', keepNow), false, 'opt-out: every session is replaced after 60s, no rate limit');
    W.StaggeredBackupSessions = true;
    W.KeepBackupSessions = false;
    assertEq(W.shouldKeepAdLadenSession(keepInfo({ BackupSessionAdSince: adsFor(1000) }), 'autoplay', keepNow), false, 'KeepBackupSessions off: nothing is kept');
    W.KeepBackupSessions = true;
    // The real processM3U8 through the field case
    info = newTrackedStream();
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    await W.processM3U8(variantUrl, nativeAds(7500), realFetch);
    info.AdBreakStartedAt = Date.now() - 62000;
    for (const type of Object.keys(info.BackupSessionAdSince)) {
        info.BackupSessionAdSince[type] = Date.now() - 61000;
    }
    requested.length = 0;
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(7501), realFetch);
    assertDeepEq(requested, ['site'], '68.18.0: midroll, every type ad-laden for 61s: one Source type gets a new session, autoplay and picture-by-picture are kept');
    assertEq(logs.filter((l) => l.includes('kept past 60s of ads')).length, 1, 'keeping past 60s is logged once per break');
    requested.length = 0;
    await W.processM3U8(variantUrl, nativeAds(7501), realFetch);
    assertEq(requested.length, 0, '68.18.0: within 15s of the last replacement no other session is replaced');
    info.LastFreshProbeAt = Date.now() - W.FreshProbeIntervalMs - 1000;
    await W.processM3U8(variantUrl, nativeAds(7501), realFetch);
    assertDeepEq(requested, ['popout'], '68.18.0: 15s later the next type gets a new session');
    adTypes = new Set(['site', 'popout', 'mobile_web', 'embed', 'picture-by-picture']);
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(7502), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'the kept autoplay session turns clean and is committed');
    assert(logs.some((l) => /Backup session \(autoplay\) became clean after \d+s of ads/.test(l)), 'its recovery is logged');
    await breakEnd(info, 7510);
    assertEq(info.LoggedWholeBreakKeepThisBreak, false, 'break end re-arms the log');

    section('break end and recovery replay (68.18.0)');
    // Field log (v120): ad-laden sessions of a preroll were kept 19 minutes and replaced only at the next break
    info = newTrackedStream();
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    await W.processM3U8(variantUrl, nativeAds(7700), realFetch);
    assert(Object.keys(info.BackupSessionAdSince).length >= 6, 'every ad-laden session is marked');
    await breakEnd(info, 7710);
    assertEq(Object.keys(info.BackupSessionAdSince).length, 0, 'break end clears the ad marks');
    assert(['site', 'popout', 'mobile_web', 'embed'].every((t) => !info.BackupEncodingsM3U8Cache[t]), 'break end drops the ad-laden sessions');
    // Field logs (v120): while every backup type carried ads, 3 cached live segments were replayed 19 times (a loop with sound)
    W.AdSegmentCache = new Map();
    const loop = newTrackedStream();
    W.stripAdSegments(mediaPlaylist('native.invalid', 600, ['live', 'live', 'Amazon|1']), false, loop);
    assertEq(loop.RecoverySegments.length, 2, 'live segments fill the recovery cache');
    loop.AllBackupsAdLaden = true;
    logs.length = 0;
    let looped = W.stripAdSegments(mediaPlaylist('native.invalid', 603, ['Amazon|1', 'Amazon|1']), false, loop);
    assert(!looped.includes('live-600.ts'), 'every backup ad-laden: the cached seconds are not replayed');
    assertDeepEq(loop.RecoverySegments, [], 'every backup ad-laden: the cache is dropped');
    assert(logs.some((l) => l.includes('Not replaying recovery segments')), 'it is logged');
    loop.AllBackupsAdLaden = false;
    W.stripAdSegments(mediaPlaylist('native.invalid', 605, ['live', 'live', 'Amazon|1']), false, loop);
    looped = W.stripAdSegments(mediaPlaylist('native.invalid', 608, ['Amazon|1', 'Amazon|1']), false, loop);
    assert(looped.includes('live-605.ts'), 'with a clean backup type somewhere the short replay works as before');

    section('clean active backup and warm backup (68.14.0)');
    // Field log (v112): clean site committed, then autoplay 2s later because autoplay is probed first
    // (every type was ad-laden first, so the contamination reorder does not move autoplay back)
    info = newTrackedStream();
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    await W.processM3U8(variantUrl, nativeAds(7999), realFetch);
    adTypes = new Set(['autoplay', 'popout', 'mobile_web', 'embed', 'picture-by-picture']);
    await W.processM3U8(variantUrl, nativeAds(8000), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'site', 'autoplay ad-laden, site clean: site is committed');
    adTypes = new Set(['popout', 'mobile_web', 'embed', 'picture-by-picture']);
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(8001), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'site', 'autoplay turns clean too: the clean active site stays');
    assert(!logs.some((l) => l.includes('Switch diag')), 'no switch while the active backup is clean');
    adTypes = new Set(['site', 'popout', 'mobile_web', 'embed', 'picture-by-picture']);
    await W.processM3U8(variantUrl, nativeAds(8002), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'the active site carries ads again: the clean autoplay takes over');
    await breakEnd(info, 8010);
    assertEq(info.ActiveBackupWasClean, false, 'break end clears the clean mark');

    // Warm backup: off by default, no background requests
    info = newTrackedStream();
    requested.length = 0;
    await W.processM3U8(variantUrl, nativeClean(9000), realFetch);
    await new Promise((resolve) => setImmediate(resolve));
    assertEq(requested.length, 0, 'warm backup off (default): no background token request');
    assertEq(W.WarmBackup, false, 'warm backup is off by default');
    // On: a clean native poll starts the background autoplay session (not awaited by processM3U8)
    W.WarmBackup = true;
    adTypes = new Set(['autoplay']);
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeClean(9001), realFetch);
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
    assertDeepEq(requested, ['autoplay'], 'warm backup on: one autoplay token in the background');
    assert(typeof info.BackupEncodingsM3U8Cache.autoplay === 'string', 'the session is cached for the probe loop');
    assert(logs.some((l) => l.includes('Warm backup: started a 360p (autoplay) session')), 'the start is logged');
    assert(logs.some((l) => l.includes('is in an ad (its own preroll)')), 'its own preroll is logged');
    await W.processM3U8(variantUrl, nativeClean(9002), realFetch);
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
    assertEq(requested.length, 1, 'within WarmBackupPollMs: no second request');
    adTypes = new Set();
    info.WarmBackupState.lastPollAt = 0;
    logs.length = 0;
    await W.warmBackupSession(info, variantUrl, realFetch);
    assertEq(requested.length, 1, 'the next poll reuses the session (no new token)');
    assert(logs.some((l) => l.includes('the autoplay session is clean')), 'the end of its preroll is logged');
    assertEq(W.WarmBackupPollMs, 30000, 'the warm session is polled every 30s');
    // A midroll: the warm session (started before the break) is clean and used without a new token
    info.BackupSessionStartedAt.autoplay = Date.now() - 120000;
    adTypes = new Set(['site', 'popout', 'mobile_web', 'embed', 'picture-by-picture']);
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(9100), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'midroll: the clean warm session is committed');
    assertEq(requested.length, 1, 'midroll: no new token');
    assert(out.includes('autoplay.backup.invalid/live-'), 'midroll: the player gets its live segments');
    assert(logs.some((l) => l.includes('Warm backup worked') && l.includes('120s before this break')), 'success is logged with the session age');
    await breakEnd(info, 9110);
    // The warm session carries the midroll too: logged once, and kept (60s of ads, not session age)
    info.WarmBackupState.lastPollAt = 0;
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    logs.length = 0;
    requested.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9200), realFetch);
    assert(logs.some((l) => l.includes('Warm backup did not help (yet)')), 'a warm session with ads is logged');
    assert(!requested.includes('autoplay'), 'the old warm session is kept instead of being replaced (a new one would start a preroll)');
    await breakEnd(info, 9210);
    // A dead session is dropped and replaced on the next warm poll
    const deadFetch = async (url) => (url.includes('autoplay.backup.invalid') ? { status: 404, text: async () => '' } : realFetch(url));
    info.WarmBackupState.lastPollAt = 0;
    logs.length = 0;
    await W.warmBackupSession(info, variantUrl, deadFetch);
    assertEq(info.BackupEncodingsM3U8Cache.autoplay, null, 'a 404 drops the warm session');
    assert(logs.some((l) => l.includes('Warm backup: playlist HTTP 404')), 'and is logged');
    W.WarmBackup = false;

    section('stale recovery segments (68.12.2)');
    // Field sequence: break 1 has a clean backup (its live segments fill the recovery cache), the break
    // ends, and break 2 has no clean source at all.
    info = newTrackedStream();
    adTypes = new Set(['site', 'popout', 'mobile_web', 'embed']);
    await W.processM3U8(variantUrl, nativeAds(1830), realFetch);
    assert(info.RecoverySegments.length > 0 && info.RecoverySegments[0].url.includes('autoplay.backup.invalid'), 'break 1: the recovery cache holds the autoplay segments');
    assert(info.RecoverySegmentsAt > 0, 'break 1: the cache time is recorded');
    await breakEnd(info, 1840);
    assertDeepEq(info.RecoverySegments, [], 'break end: the recovery cache is emptied');
    assertEq(info.RecoveryStartSeq, undefined, 'break end: the recovery sequence is cleared');
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    info.LastPlayerReload = Date.now() - 15 * 60 * 1000;// field: the next break came 15 minutes later
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(10244), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'embed', 'break 2: every source has ads, embed is the last resort');
    assert(!out.includes('autoplay.backup.invalid'), 'break 2: no segment from break 1 is replayed');
    assert(!out.includes('/live-'), 'break 2: no recovery segment is appended (the ad segment lines stay; the fetch hook answers them with a blank segment)');
    await breakEnd(info, 10260);

    // Within one break: a cache older than RecoverySegmentsMaxAgeMs is dropped instead of replayed
    W.AdSegmentCache = new Map();
    const strip = newTrackedStream();
    W.stripAdSegments(mediaPlaylist('native.invalid', 500, ['live', 'live', 'Amazon|1']), false, strip);
    assertEq(strip.RecoverySegments.length, 2, 'live segments fill the cache');
    let replay = W.stripAdSegments(mediaPlaylist('native.invalid', 503, ['Amazon|1', 'Amazon|1']), false, strip);
    assert(replay.includes('native.invalid/live-500.ts') && replay.includes('#EXT-X-MEDIA-SEQUENCE:500'), 'a fresh cache is replayed with its sequence number');
    strip.RecoverySegmentsAt = Date.now() - W.RecoverySegmentsMaxAgeMs - 1000;
    logs.length = 0;
    replay = W.stripAdSegments(mediaPlaylist('native.invalid', 505, ['Amazon|1', 'Amazon|1']), false, strip);
    assert(!replay.includes('live-500.ts') && !replay.includes('#EXT-X-MEDIA-SEQUENCE:500'), 'a stale cache is not replayed');
    assertDeepEq(strip.RecoverySegments, [], 'a stale cache is dropped');
    assert(logs.some((l) => l.includes('Recovery segments are') && l.includes('not replaying')), 'dropping a stale cache is logged');
    assertEq(W.RecoverySegmentsMaxAgeMs, 30000, 'recovery segments are replayed for at most 30s');

    section('Android backups (68.17.0, idea: Purple AdBlock 2.8.1)');
    W.AndroidBackups = true;
    assertEq(W.parseBackupCandidate('site-android').platform, 'android', "'site-android' is site on platform android");
    assertDeepEq(W.parseBackupCandidate('picture-by-picture-android'), { playerType: 'picture-by-picture', platform: 'android', hasPlatformSuffix: true }, "'picture-by-picture-android' is picture-by-picture on platform android");
    // every web type and autoplay ad-laden, site-android clean: probed right after autoplay, committed at full quality
    info = newTrackedStream();
    adTypes = new Set(allSourceTypes);
    requested.length = 0;
    usherRequests.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(9000), realFetch);
    assertDeepEq(requested, ['autoplay', 'site-android'], 'site-android is probed right after autoplay');
    assertEq(info.ActiveBackupPlayerType, 'site-android', 'a clean site-android is committed');
    assertEq(usherRequests[1].searchParams.get('player_type'), 'site', 'its usher request carries player_type=site');
    assert(logs.some((l) => l.includes('Android backups probed (test)') && l.includes('Purple AdBlock 2.8.1')), 'the probe is logged once with its origin');
    assert(logs.some((l) => l.includes('Android backup committed (site-android) — full quality')), 'the commit is logged');
    assert(info.PinnedBackupPlayerType !== 'site-android', 'site-android is never pinned');
    await breakEnd(info, 9010);
    info.LastPlayerReload = 0;
    // only picture-by-picture-android clean: tried last, committed at 360p
    adTypes = new Set([...allSourceTypes, 'site-android', 'picture-by-picture']);
    requested.length = 0;
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9100), realFetch);
    assertEq(requested[requested.length - 1], 'picture-by-picture-android', 'picture-by-picture-android is the last type');
    assertEq(info.ActiveBackupPlayerType, 'picture-by-picture-android', 'a clean picture-by-picture-android is committed');
    assert(logs.some((l) => l.includes('Android backup committed (picture-by-picture-android) — 360p')), 'its commit is logged');
    await breakEnd(info, 9110);
    info.LastPlayerReload = 0;
    // every type ad-laden: the last resort stays a web type, never picture-by-picture-android
    adTypes = new Set([...allSourceTypes, 'site-android', 'picture-by-picture', 'picture-by-picture-android']);
    await W.processM3U8(variantUrl, nativeAds(9200), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'embed', 'everything ad-laden: embed is the last resort as before');
    await breakEnd(info, 9210);
    info.LastPlayerReload = 0;
    // picture-by-picture moved up (68.16.2) stays ahead of site-android
    info.LastBreakPictureByPictureWon = true;
    adTypes = new Set([...allSourceTypes, 'site-android', 'picture-by-picture', 'picture-by-picture-android']);
    hostsFetched.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9250), trackingFetch);
    assertDeepEq(hostsFetched.filter((h) => h !== 'usher').slice(0, 3), ['autoplay', 'picture-by-picture', 'site-android'], 'with the picture-by-picture fast path: autoplay, picture-by-picture, site-android');
    await breakEnd(info, 9260);
    info.LastPlayerReload = 0;
    // opt-out
    W.AndroidBackups = false;
    adTypes = new Set(allSourceTypes);
    requested.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9300), realFetch);
    assert(!requested.some((t) => t.endsWith('-android')), 'opt-out: no Android type is requested');
    await breakEnd(info, 9310);
    W.AndroidBackups = false;

    section('codec swap on HEVC streams (68.19.2)');
    // Field log (v123, rumathra 1440p HEVC): the codec-swap reload and an early reload were requested together; the
    // early reload was dropped ("player is paused") and the soft codec swap ended in Error #4000
    assertEq(W.CodecSwapSettleMs, 3000, 'no early reload for 3s after the codec swap');
    const swapNow = Date.now();
    const swapInfo = W.createStreamInfo('chan', '', '');
    assertEq(W.isCodecSwapSettling(swapInfo, swapNow), false, 'no codec swap: not settling');
    swapInfo.CodecSwapAt = swapNow - 1000;
    logs.length = 0;
    assertEq(W.isCodecSwapSettling(swapInfo, swapNow), true, '1s after the codec swap: settling');
    assertEq(W.isCodecSwapSettling(swapInfo, swapNow), true, 'still settling on the next check');
    assertEq(logs.filter((l) => l.includes('Early reload skipped — the player is being reloaded onto the AVC variant list')).length, 1, 'logged once per break');
    swapInfo.CodecSwapAt = swapNow - 3500;
    assertEq(W.isCodecSwapSettling(swapInfo, swapNow), false, '3.5s after the codec swap: a freeze counts again');
    // the real processM3U8: an HEVC variant at ad detect posts the codec swap and stamps it
    info = newTrackedStream();
    const savedCodecs = resolution.Codecs;
    resolution.Codecs = 'hvc1.2.4.L153.B0';
    info.ModifiedM3U8 = '#EXTM3U';
    adTypes = new Set();
    messages.length = 0;
    await W.processM3U8(variantUrl, nativeAds(9500), realFetch);
    resolution.Codecs = savedCodecs;
    assertDeepEq(messages.filter((m) => m.key === 'ReloadPlayer').map((m) => m.kind), ['codec-swap'], 'an HEVC variant at ad detect posts one codec-swap reload and no early reload');
    assert(info.CodecSwapAt > 0 && Date.now() - info.CodecSwapAt < 1000, 'the codec swap is stamped');
    await breakEnd(info, 9510);
    assertEq(info.LoggedEarlyReloadAfterCodecSwapThisBreak, false, 'break end re-arms the log');

    section('break ends on the live marker (68.19.0, from ryanbr 68.5.76)');
    // After the last ad Twitch adds a twitch-stream-source DATERANGE with STREAM-SOURCE="live" but keeps the ad
    // block (and its markers) in the window for another 20-30s
    const adStart = Date.parse('2026-12-06T16:00:00.000Z');
    const markerPlaylist = (seq, ads, lives, opts = {}) => {
        const lines = ['#EXTM3U', '#EXT-X-TARGETDURATION:2', '#EXT-X-MEDIA-SEQUENCE:' + seq,
            '#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="' + new Date(adStart).toISOString() + '",DURATION=30.0,X-TV-TWITCH-AD-ROLL-TYPE="MIDROLL"'];
        if (opts.marker !== false) {
            lines.push('#EXT-X-DATERANGE:ID="source-' + seq + '",CLASS="twitch-stream-source",START-DATE="' + new Date(adStart + (opts.markerOffset ?? 30000)).toISOString() + '",STREAM-SOURCE="live"');
        }
        if (opts.laterAd) {
            lines.push('#EXT-X-DATERANGE:ID="stitched-ad-2",CLASS="twitch-stitched-ad",START-DATE="' + new Date(adStart + 60000).toISOString() + '",DURATION=30.0,X-TV-TWITCH-AD-ROLL-TYPE="MIDROLL"');
        }
        for (let k = 0; k < ads + lives; k++) {
            const isAd = k < ads;
            lines.push('#EXTINF:2.000,' + (isAd ? 'Amazon|1' : 'live'));
            lines.push('https://native.invalid/' + (isAd ? 'held' : 'live') + '-' + (seq + k) + '.ts');
        }
        return lines.join('\n');
    };
    assertEq(W.LiveMarkerBreakEnd, true, 'on by default');
    assertEq(W.getLiveResumeMs(markerPlaylist(10, 3, 4)), adStart + 30000, 'the live marker after the last ad is the return to live');
    assertEq(W.getLiveResumeMs(markerPlaylist(10, 3, 4, { markerOffset: -5000 })), 0, 'a live marker from before the ad does not count');
    assertEq(W.getLiveResumeMs(markerPlaylist(10, 3, 4, { laterAd: true })), 0, 'a later ad supersedes the return to live');
    assertEq(W.getLiveResumeMs(markerPlaylist(10, 3, 4, { marker: false })), 0, 'no marker: still in the ad');
    assertEq(W.getLiveMarkerAdOver(markerPlaylist(10, 3, 4), 4).over, true, 'marker and 4 live segments behind the held block: the ad is over');
    assertEq(W.getLiveMarkerAdOver(markerPlaylist(10, 3, 3), 4).over, false, 'only 3 live segments: not yet');
    assertDeepEq(W.getHeldAdSegmentUrls(markerPlaylist(10, 2, 4)), ['https://native.invalid/held-10.ts', 'https://native.invalid/held-11.ts'], 'the held ad segment URLs');
    // The real processM3U8: a break on a clean autoplay backup, then the live marker
    const markerBreak = async (opts) => {
        const markerInfo = newTrackedStream();
        adTypes = new Set();
        logs.length = 0;
        await W.processM3U8(variantUrl, markerPlaylist(20, 3, 0, { marker: false }), realFetch);
        for (let k = 1; k <= 3; k++) {
            await W.processM3U8(variantUrl, markerPlaylist(20, 3, 3 + k, opts), realFetch);
        }
        return markerInfo;
    };
    W.AdSegmentCache = new Map();
    let markerInfo = await markerBreak();
    assertEq(markerInfo.IsShowingAd, false, 'three polls with the live marker end the break while the ad markers are still there');
    assert(logs.some((l) => l.includes('Playlist marked live after the last ad') && l.includes('LiveMarkerBreakEnd')), 'it is logged once');
    assert(logs.some((l) => l.includes('Finished blocking ads')), 'the break finishes as usual');
    assert(W.AdSegmentCache.has('https://native.invalid/held-20.ts'), 'the held ad segments are answered with a blank segment');
    logs.length = 0;
    await W.processM3U8(variantUrl, markerPlaylist(20, 3, 7), realFetch);
    assertEq(markerInfo.IsShowingAd, false, 'the leftover markers after the break do not start a new break');
    assert(!logs.some((l) => l.includes('Ad detected')), 'no second break is detected');
    await W.processM3U8(variantUrl, markerPlaylist(20, 3, 7, { laterAd: true }), realFetch);
    assertEq(markerInfo.IsShowingAd, true, 'a new ad after the live marker is detected as usual');
    await breakEnd(markerInfo, 40);
    // without the marker (and with the opt-out) the break waits for the markers to go
    markerInfo = await markerBreak({ marker: false });
    assertEq(markerInfo.IsShowingAd, true, 'no live marker: the break goes on while the ad markers are there');
    await breakEnd(markerInfo, 50);
    W.LiveMarkerBreakEnd = false;
    markerInfo = await markerBreak();
    assertEq(markerInfo.IsShowingAd, true, 'opt-out: the break waits for the leftover markers as before');
    W.LiveMarkerBreakEnd = true;
    await breakEnd(markerInfo, 60);

    section('backup past its ad by the live marker (68.20.1)');
    assertEq(W.BackupLiveMarkerMinLive, 2, 'two live segments behind a backup\'s held ad block are enough');
    assertEq(W.backupPlaylistHasAds(markerPlaylist(10, 3, 2)), false, 'marker and 2 live segments: the backup counts as ad-free');
    assertEq(W.backupPlaylistHasAds(markerPlaylist(10, 3, 1)), true, 'only 1 live segment: still an ad');
    assertEq(W.backupPlaylistHasAds(markerPlaylist(10, 3, 4, { marker: false })), true, 'no marker: still an ad');
    assertEq(W.backupPlaylistHasAds(markerPlaylist(10, 3, 4, { laterAd: true })), true, 'a later ad: still an ad');
    assertEq(W.backupPlaylistHasAds(nativeClean(10)), false, 'a clean playlist has no ads');
    W.LiveMarkerBreakEnd = false;
    assertEq(W.backupPlaylistHasAds(markerPlaylist(10, 3, 2)), true, 'opt-out: the leftover markers count as an ad');
    W.LiveMarkerBreakEnd = true;
    const pastAdFetch = async (url) => {
        const parsed = new URL(url);
        if (parsed.hostname === 'usher.ttvnw.net') return realFetch(url);
        const host = parsed.hostname.split('.')[0];
        return { status: 200, text: async () => markerPlaylist(30, 3, 2).replace(/native\.invalid/g, host + '.backup.invalid') };
    };
    info = newTrackedStream();
    requested.length = 0;
    logs.length = 0;
    W.AdSegmentCache = new Map();
    out = await W.processM3U8(variantUrl, nativeAds(5000), pastAdFetch);
    assertDeepEq(requested, ['autoplay'], 'a backup past its ad is taken at once');
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'it is committed');
    assertEq(info.ActiveBackupWasClean, true, 'it counts as a clean commit');
    assert(out.includes('autoplay.backup.invalid/live-'), 'the player gets its live segments');
    assert(W.AdSegmentCache.has('https://autoplay.backup.invalid/held-30.ts'), 'its leftover ad segments are answered with a blank segment');
    assertEq(logs.filter((l) => l.includes('is past its ad')).length, 1, 'logged once');
    await W.processM3U8(variantUrl, nativeAds(5003), pastAdFetch);
    assertEq(logs.filter((l) => l.includes('is past its ad')).length, 1, 'only once per break');
    await breakEnd(info, 5010);
    assertEq(info.LoggedBackupAdOverThisBreak, false, 'the log is re-armed at break end');
    // Mid-break: every backup carried ads on the first poll, then one is past its ad
    info = newTrackedStream();
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    await W.processM3U8(variantUrl, nativeAds(6000), realFetch);
    assertEq(info.AllBackupsAdLaden, true, 'first poll: every backup carries ads');
    await W.processM3U8(variantUrl, nativeAds(6003), pastAdFetch);
    assertEq(info.AllBackupsAdLaden, false, 'a backup past its ad clears AllBackupsAdLaden');
    assertEq(info.ActiveBackupWasClean, true, 'and is a clean commit');
    adTypes = new Set();
    await breakEnd(info, 6010);

    // Fork 68.20.3 (field log v127, page opened during a preroll): the backup was renumbered onto main 0..2 at the
    // switch; main numbers its ad segments too and each ad ends on a short one, so after the ad main's live video
    // was numbered 2 higher than the same video on the backup and the player replayed it. Timing modeled on
    // ryanbr's fixture midroll-pageopen2 (30.231s + 30.241s ads, 32 segments, live at 32).
    section('return from a backup lines up with the numbering the player got (68.20.3)');
    {
        const adStart = Date.parse('2026-12-13T10:00:00.000Z');
        const iso = (ms) => new Date(ms).toISOString();
        const adDurs = [];
        for (let k = 0; k < 2; k++) {
            for (let j = 0; j < 15; j++) adDurs.push(2);
            adDurs.push(k === 0 ? 0.231 : 0.241);
        }
        const adEnd = adStart + Math.round(adDurs.reduce((a, b) => a + b, 0) * 1000);// 60.472s
        // Main playlist: the first `ads` ad segments from 0 (#EXT-X-START until Twitch releases the block), then `lives` live ones
        const mainPoll = (ads, lives) => {
            const lines = ['#EXTM3U', '#EXT-X-TARGETDURATION:2', '#EXT-X-START:TIME-OFFSET=0.000', '#EXT-X-MEDIA-SEQUENCE:0',
                '#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="' + iso(adStart) + '",DURATION=30.231,X-TV-TWITCH-AD-ROLL-TYPE="PREROLL"',
                '#EXT-X-DATERANGE:ID="stitched-ad-2",CLASS="twitch-stitched-ad",START-DATE="' + iso(adStart + 30231) + '",DURATION=30.241,X-TV-TWITCH-AD-ROLL-TYPE="PREROLL"'];
            if (lives > 0) {
                lines.push('#EXT-X-DATERANGE:ID="source-1",CLASS="twitch-stream-source",START-DATE="' + iso(adEnd) + '",STREAM-SOURCE="live"');
            }
            let at = adStart;
            for (let k = 0; k < ads; k++) {
                lines.push('#EXT-X-PROGRAM-DATE-TIME:' + iso(at), '#EXTINF:' + adDurs[k].toFixed(3) + ',Amazon|1', 'https://native.invalid/ad-' + k + '.ts');
                at += Math.round(adDurs[k] * 1000);
            }
            for (let k = 0; k < lives; k++) {
                lines.push('#EXT-X-PROGRAM-DATE-TIME:' + iso(adEnd + k * 2000), '#EXTINF:2.000,live', 'https://native.invalid/live-' + (32 + k) + '.ts');
            }
            return lines.join('\n');
        };
        // Backup: a session of its own numbered in the 800s, its segment `seq` dated adStart + 4s + (seq - 857) * 2s
        let backupLast = 857;
        const backupFetch = async (url) => {
            if (new URL(url).hostname === 'usher.ttvnw.net') return realFetch(url);
            const lines = ['#EXTM3U', '#EXT-X-TARGETDURATION:2', '#EXT-X-MEDIA-SEQUENCE:' + (backupLast - 13)];
            for (let s = backupLast - 13; s <= backupLast; s++) {
                lines.push('#EXT-X-PROGRAM-DATE-TIME:' + iso(adStart + 4000 + (s - 857) * 2000), '#EXTINF:2.000,live', 'https://backup.invalid/live-' + s + '.ts');
            }
            return { status: 200, text: async () => lines.join('\n') };
        };
        const seqOf = (playlistText, segUrl) => {
            let seq = parseInt(playlistText.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/)[1]);
            for (const line of playlistText.split('\n')) {
                if (line.startsWith('https://')) {
                    if (line === segUrl) return seq;
                    seq++;
                }
            }
            return null;
        };
        info = newTrackedStream();
        info.CreatedAt = Date.now();// page opened during the preroll
        logs.length = 0;
        messages.length = 0;
        W.AdSegmentCache = new Map();
        out = await W.processM3U8(variantUrl, mainPoll(3, 0), backupFetch);
        assert(logs.some((l) => l.includes('Aligning backup media sequence by -855')), 'the backup is renumbered onto main 0..2 at the switch');
        assertEq(seqOf(out, 'https://backup.invalid/live-857.ts'), 2, 'backup 857 is served as 2');
        backupLast = 885;
        out = await W.processM3U8(variantUrl, mainPoll(30, 0), backupFetch);
        assertEq(seqOf(out, 'https://backup.invalid/live-885.ts'), 30, 'the last backup playlist ends at 30 (' + iso(adStart + 60000).substring(11, 23) + ')');
        assertEq(info.ReturnSequenceOffset, 0, 'no return offset while the backup is served');
        out = await W.processM3U8(variantUrl, mainPoll(32, 4), backupFetch);
        assertEq(info.IsShowingAd, true, 'the first live-marker poll does not end the break yet');
        assertEq(info.ReturnSequenceOffset, -2, 'main is renumbered by -2');
        assertEq(seqOf(out, 'https://native.invalid/live-32.ts'), 30, 'main live 32 (dated 60.472s, the second the player already got as 30) is numbered 30, so the player skips it');
        assertEq(seqOf(out, 'https://native.invalid/live-33.ts'), 31, 'the next new number is main live 33 (62.472s): no video replayed');
        assert(logs.some((l) => l.includes('Back on the main stream after the') && l.includes('player got up to segment 30 (10:01:00.000)') && l.includes('main has 35 (10:01:06.472)') && l.includes('renumbering main by -2')), 'the return is logged with both numberings');
        assert(!/SEQUENCE:-/.test(out), 'no negative sequence number');
        assert(!out.includes('#EXT-X-START'), 'the leftover #EXT-X-START is dropped, so a reloaded player starts at the live edge');
        assert(logs.some((l) => l.includes('Playlist marked live after the last ad') && l.includes('dropping its #EXT-X-START')), 'and that is logged');
        logs.length = 0;
        out = await W.processM3U8(variantUrl, mainPoll(32, 5), backupFetch);
        assertEq(seqOf(out, 'https://native.invalid/live-36.ts'), 34, 'the next main poll keeps the renumbering');
        assert(!logs.some((l) => l.includes('Back on the main stream')), 'the return is logged once');
        out = await W.processM3U8(variantUrl, mainPoll(32, 6), backupFetch);
        assertEq(info.IsShowingAd, false, 'three live-marker polls end the break');
        assertEq(seqOf(out, 'https://native.invalid/live-37.ts'), 35, 'the break-end poll is renumbered too');
        assertDeepEq(messages.filter((m) => m.key === 'ReloadPlayer'), [{ key: 'ReloadPlayer', kind: 'early', endOfBreak: true }], 'the end-of-break reload is requested, marked as one (68.21.2)');
        out = await W.processM3U8(variantUrl, mainPoll(32, 7), backupFetch);
        assertEq(seqOf(out, 'https://native.invalid/live-38.ts'), 36, '68.21.2: until the player reloads (postponed in a hidden tab), main keeps the renumbering');
        W.HasTriggeredPlayerReload = true;
        out = await W.processM3U8(variantUrl, mainPoll(32, 7), backupFetch);
        assertEq(info.ReturnSequenceOffset, 0, 'the reloaded player gets main\'s own numbering');
        assertEq(seqOf(out, 'https://native.invalid/live-38.ts'), 38, 'main is served unchanged after the reload');
        // Opt-out: the return is left alone
        W.AlignBackupSequence = false;
        info = newTrackedStream();
        backupLast = 857;
        await W.processM3U8(variantUrl, mainPoll(3, 0), backupFetch);
        backupLast = 885;
        await W.processM3U8(variantUrl, mainPoll(30, 0), backupFetch);
        out = await W.processM3U8(variantUrl, mainPoll(32, 4), backupFetch);
        assert(info.ReturnSequenceOffset === 0 && seqOf(out, 'https://native.invalid/live-32.ts') === 32, 'alignBackupSequence=false: main is served unchanged');
        W.AlignBackupSequence = true;
        await breakEnd(info, 100);
    }

    section('end-of-break reloads are marked (68.21.2, #61)');
    assert(breakEndReloads.length > 0, 'the sections above end breaks with a reload');
    assertDeepEq(breakEndReloads.filter((m) => m.endOfBreak !== true), [], 'every end-of-break reload carries endOfBreak, so the main thread can postpone it in a hidden tab');

    section('site-PS4 backup (68.15.0)');
    // Since Dec 2 every web backup type can carry the preroll; site on platform ps4 was clean on prerolls
    const nativePreroll = (seq) => mediaPlaylist('native.invalid', seq, ['Amazon|1', 'Amazon|1', 'Amazon|1'], 'PREROLL');
    W.fetch = async () => ({ blob: async () => null });// a preroll requests one ad segment (upstream behaviour)
    assertEq(W.SitePs4Backup, true, 'site-PS4 is on by default');
    assertEq(W.ColdStartWindowMs, 90000, 'the cold-start window is 90s');
    info = newTrackedStream();
    adTypes = new Set([...allSourceTypes, 'picture-by-picture']);
    requested.length = 0;
    usherRequests.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativePreroll(11000), realFetch);
    assertDeepEq(requested, ['site-PS4'], 'preroll: site-PS4 is requested first and nothing else when it is clean');
    assertEq(info.ActiveBackupPlayerType, 'site-PS4', 'preroll: a clean site-PS4 is committed');
    assert(out.includes('site-PS4.backup.invalid/live-'), 'preroll: the player gets the site-PS4 segments');
    assertEq(usherRequests[0].searchParams.get('player_type'), 'site', 'the usher request for site-PS4 carries player_type=site');
    assert(logs.some((l) => l.includes('site-PS4 probed first — preroll')), 'the probe is logged');
    assert(logs.some((l) => l.includes('site-PS4 backup committed — full quality, clean on a preroll')), 'the commit is logged');
    assert(info.PinnedBackupPlayerType !== 'site-PS4', 'site-PS4 is never pinned');
    assertEq(info.AllBackupsAdLaden, false, 'a clean site-PS4 is not an all-ad-laden break');
    await breakEnd(info, 11010);

    // site-PS4 carries the preroll too: the usual order follows
    info = newTrackedStream();
    adTypes = new Set(['site-PS4', 'site', 'popout', 'mobile_web', 'embed']);
    requested.length = 0;
    usherRequests.length = 0;
    out = await W.processM3U8(variantUrl, nativePreroll(12000), realFetch);
    assertDeepEq(requested, ['site-PS4', 'autoplay'], 'preroll, site-PS4 ad-laden: autoplay is next');
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'preroll, site-PS4 ad-laden: autoplay is committed');
    assertEq(usherRequests[1].searchParams.get('player_type'), null, 'the usher request for a plain type is unchanged');
    await breakEnd(info, 12010);

    // Midroll long after the stream session started: site-PS4 is not requested
    info = newTrackedStream();
    adTypes = new Set(['site', 'popout', 'mobile_web', 'embed']);
    requested.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(13000), realFetch);
    assertDeepEq(requested, ['autoplay'], 'midroll: site-PS4 is not requested');
    await breakEnd(info, 13010);

    // A "midroll" seconds after opening the channel (field logs) counts as the stream-start ad
    info = newTrackedStream();
    info.CreatedAt = Date.now() - 5000;
    requested.length = 0;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(14000), realFetch);
    assertEq(requested[0], 'site-PS4', 'midroll within the cold-start window: site-PS4 is requested first');
    assertEq(info.ActiveBackupPlayerType, 'site-PS4', 'midroll within the cold-start window: a clean site-PS4 is committed');
    assert(logs.some((l) => l.includes('site-PS4 probed first — ad within 90s of the stream start')), 'the cold-start probe is logged');
    await breakEnd(info, 14010);

    // Fork 68.23.2 (field log v135, schradin): the stream-start ad outlasts the cold-start window. The clean site-PS4
    // stays (it was replaced by 360p autoplay), and when it does get an ad the next backup keeps the player's numbering
    info = newTrackedStream();
    info.CreatedAt = Date.now() - 5000;
    adTypes = new Set();
    requested.length = 0;
    logs.length = 0;
    await W.processM3U8(variantUrl, nativeAds(16000), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'site-PS4', 'stream-start ad: clean site-PS4 committed');
    info.CreatedAt = Date.now() - 100000;// the 90s window has run out mid-break
    requested.length = 0;
    out = await W.processM3U8(variantUrl, nativeAds(16001), realFetch);
    assertEq(info.ActiveBackupPlayerType, 'site-PS4', 'past the cold-start window the clean site-PS4 stays');
    assertDeepEq(requested, [], 'no new token (its session is cached), autoplay is not requested');
    assert(out.includes('site-PS4.backup.invalid/live-'), 'the player keeps getting the site-PS4 segments');
    assert(logs.some((l) => l.includes('Keeping the clean site-PS4 backup')), 'the keep is logged');
    assert(!logs.some((l) => l.includes('Switch diag — backup (autoplay)')), 'no switch to autoplay');
    // site-PS4 gets an ad; native runs 2 segments ahead of the backups' numbering (short ad segments)
    adTypes = new Set(['site-PS4']);
    pdtBase -= 4000;
    const nativeAhead = nativeAds(16004);
    pdtBase += 4000;
    logs.length = 0;
    out = await W.processM3U8(variantUrl, nativeAhead, realFetch);
    assertEq(info.ActiveBackupPlayerType, 'autoplay', 'site-PS4 with an ad: autoplay takes over');
    assertEq(info.BackupSequenceOffset, 0, 'autoplay keeps the numbering the player got from site-PS4 (native would give +2)');
    assert(out.includes('#EXT-X-MEDIA-SEQUENCE:100\n'), 'autoplay 100..102 is served as 100..102, like site-PS4 before');
    assert(logs.some((l) => l.includes('Backup numbering lines up with the previous site-PS4 backup up to 102')), 'the reference is logged');
    assertEq(W.getBackupSequenceOffset(nativeAhead, out).offset, 2, 'check: matched to native, autoplay would be numbered 2 higher (~4s replayed)');
    await breakEnd(info, 16010);
    assertEq(info.LoggedKeptActiveBackupThisBreak, false, 'break end re-arms the keep log');

    // Opt-out
    W.SitePs4Backup = false;
    info = newTrackedStream();
    requested.length = 0;
    out = await W.processM3U8(variantUrl, nativePreroll(15000), realFetch);
    assert(!requested.includes('site-PS4'), 'opt-out: site-PS4 is not requested on a preroll');
    W.SitePs4Backup = true;
    await breakEnd(info, 15010);
}

// ============================================================
// Fork 68.23.0 (#67): replays whose master lists Twitch's ad-stitched /v1/vod/ playlists play the plain
// index-dvr.m3u8 files of the same replay. Masters are shaped like the field report's (variant tokens shortened).
// ============================================================
async function replayDvrTests(format) {
    const W = format.loadWorker([
        'describeRequestUrl', 'isReplayPlaylist', 'getReplayMasterVideoId', 'getReplayDvrBase', 'rewriteReplayMaster', 'swapReplayAdPlaylists', 'noteServedSegments', 'noteSegmentFetch', 'armReloadPositionProbe', 'hookWorkerFetch'
    ]);
    const logs = [];
    W.console = { log: (m) => logs.push(String(m)), warn() {}, error() {} };
    Object.assign(W, { Response, Blob, atob });

    section('getReplayMasterVideoId');
    assertEq(W.getReplayMasterVideoId('https://usher.ttvnw.net/vod/v2/2948113516.m3u8?acmb=x&sig=y'), '2948113516', 'the v2 replay master gives its video id');
    assertEq(W.getReplayMasterVideoId('https://usher.ttvnw.net/vod/2948113516.m3u8?sig=y'), '2948113516', 'the older replay master path too');
    assertEq(W.getReplayMasterVideoId('https://usher.ttvnw.net/vod/v2948113516.m3u8'), '2948113516', 'a v-prefixed id is read without the v');
    assertEq(W.getReplayMasterVideoId('https://usher.ttvnw.net/api/channel/hls/somechannel.m3u8?sig=y'), null, 'a live master is not a replay master');
    assertEq(W.getReplayMasterVideoId('https://usher.ttvnw.net/api/v2/channel/hls/somechannel.m3u8?sig=y'), null, 'a v2 live master is not a replay master');
    assertEq(W.getReplayMasterVideoId('https://usher.ttvnw.net/api/channel/hls/12345678.m3u8?sig=y'), null, 'a live master of a channel named with digits only is not a replay master');
    assertEq(W.getReplayMasterVideoId('https://euc13.playlist.ttvnw.net/v1/vod/CrQIabc.m3u8'), null, 'a replay media playlist is not a master');
    assertEq(W.getReplayMasterVideoId('https://usher.ttvnw.net.example.com/vod/v2/1.m3u8'), null, 'a look-alike host is not usher');
    assertEq(W.getReplayMasterVideoId('not a url'), null, 'an unparsable URL gives null');

    section('getReplayDvrBase');
    const folder = '69e8225b22efca7b0988_lenagol0vach_317366679381_1796317756';
    assertEq(W.getReplayDvrBase('https://dgeft87wbj63p.cloudfront.net/' + folder + '/storyboards/2948113516-info.json'), 'https://dgeft87wbj63p.cloudfront.net/' + folder, 'the folder in front of storyboards');
    assertEq(W.getReplayDvrBase('https://cdn.example/a/b/storyboards/1-info.json'), 'https://cdn.example/a/b', 'a deeper folder is kept whole');
    assertEq(W.getReplayDvrBase('https://cdn.example/storyboards/1-info.json'), null, 'no folder in front of storyboards');
    assertEq(W.getReplayDvrBase('https://cdn.example/a/thumb.jpg'), null, 'no storyboards segment');
    assertEq(W.getReplayDvrBase('http://cdn.example/a/storyboards/1.json'), null, 'plain http is not used');
    assertEq(W.getReplayDvrBase(null), null, 'a missing URL gives null');

    const variant = (id, res, url) => '#EXT-X-STREAM-INF:BANDWIDTH=1,CODECS="avc1.4D401E,mp4a.40.2",RESOLUTION=' + res + ',FRAME-RATE=30.000,STABLE-VARIANT-ID="' + id + '",IVS-NAME="' + id + '",IVS-VARIANT-SOURCE="transcode"\n' + url;
    const stitchedMaster = ['#EXTM3U', '#EXT-X-SESSION-DATA:DATA-ID="MANIFEST-NODE-TYPE",VALUE="weaver_cluster"',
        variant('1080p60', '1920x1080', 'https://euc13.playlist.ttvnw.net/v1/vod/CrQIone.m3u8'),
        variant('720p60', '1280x720', 'https://euc13.playlist.ttvnw.net/v1/vod/CrIItwo.m3u8'),
        variant('360p30', '640x360', 'https://euc13.playlist.ttvnw.net/v1/vod/CrEIthree.m3u8')].join('\n');
    const base = 'https://dgeft87wbj63p.cloudfront.net/' + folder;
    const plainMaster = ['#EXTM3U', variant('1080p60', '1920x1080', base + '/1080p60/index-dvr.m3u8')].join('\n');

    section('rewriteReplayMaster');
    let result = W.rewriteReplayMaster(stitchedMaster, { '1080p60': base + '/1080p60/index-dvr.m3u8', '720p60': base + '/720p60/index-dvr.m3u8' });
    assertEq(result.swapped, 2, 'two variants swapped');
    assertEq(result.dropped, 1, 'the variant without a plain file is dropped');
    assert(!result.text.includes('/v1/vod/'), 'no ad-stitched playlist is left in the master');
    assert(result.text.includes('STABLE-VARIANT-ID="720p60"') && result.text.includes(base + '/720p60/index-dvr.m3u8'), 'a swapped variant keeps its STREAM-INF line');
    assert(!result.text.includes('STABLE-VARIANT-ID="360p30"'), 'the dropped variant loses its STREAM-INF line too');
    assert(result.text.includes('MANIFEST-NODE-TYPE'), 'other lines stay');
    assertEq(W.rewriteReplayMaster(plainMaster, {}).text, plainMaster, 'a master without /v1/vod/ variants is unchanged');

    section('isReplayPlaylist (68.23.0)');
    assertEq(W.isReplayPlaylist(base + '/1080p60/index-dvr.m3u8', '#EXTM3U\n#EXTINF:10.000,\n0.ts'), true, 'a plain replay file without end tag is a replay');
    assertEq(W.isReplayPlaylist('https://video-weaver.example/v1/playlist/index-dvr-like.m3u8', '#EXTM3U\n#EXTINF:2.000,live\n0.ts'), false, 'a live playlist is not');

    section('swapReplayAdPlaylists');
    const storyboard = base + '/storyboards/2948113516-info.json';
    let gqlCalls = [];
    let gqlAnswer = () => ({ status: 200, json: async () => ({ data: { video: { seekPreviewsURL: storyboard } } }) });
    W.gqlRequest = async (body) => { gqlCalls.push(body); return gqlAnswer(); };
    let fetched = [];
    let missing = new Set();
    const cdnFetch = async (url) => {
        fetched.push(url);
        if (missing.has(url)) return { status: 403, text: async () => '#EXTM3U\n#EXTINF:10.000,\n0.ts' };// a refusal is not used, whatever its body
        return { status: 200, text: async () => '#EXTM3U\n#EXT-X-PLAYLIST-TYPE:EVENT\n#EXTINF:10.000,\n0.ts' };
    };
    missing.add(base + '/360p30/index-dvr.m3u8');
    let out = await W.swapReplayAdPlaylists('2948113516', stitchedMaster, cdnFetch);
    assert(!out.includes('/v1/vod/'), 'the ad-stitched variants are gone');
    assert(out.includes(base + '/1080p60/index-dvr.m3u8') && out.includes(base + '/720p60/index-dvr.m3u8'), 'the plain replay files are used');
    assertEq(gqlCalls.length, 1, 'one GQL request');
    assert(gqlCalls[0].query.includes('video(id: "2948113516")') && gqlCalls[0].query.includes('seekPreviewsURL'), 'the GQL request asks for the replay\'s seek-preview URL');
    assertEq(fetched.length, 3, 'each plain file is checked once');
    assert(logs.some((l) => l.includes('Replay 2948113516: Twitch served ad-stitched playlists (/v1/vod/) — playing the plain replay files instead (2 of 3 qualities, 1 without a plain file left out, dgeft87wbj63p.cloudfront.net)')), 'the swap is logged');
    gqlCalls = [];
    out = await W.swapReplayAdPlaylists('2948113516', stitchedMaster, cdnFetch);
    assertEq(gqlCalls.length, 0, 'the folder of a replay is asked for once per worker');
    assert(!out.includes('/v1/vod/'), 'a master fetched again is swapped too');
    gqlCalls = [];
    fetched = [];
    assertEq(await W.swapReplayAdPlaylists('2948113516', plainMaster, cdnFetch), plainMaster, 'a plain master is returned unchanged');
    assertEq(gqlCalls.length + fetched.length, 0, 'and costs no request');
    // Nothing usable: the master stays as Twitch sent it
    logs.length = 0;
    gqlAnswer = () => ({ status: 200, json: async () => ({ data: { video: { seekPreviewsURL: null } } }) });
    assertEq(await W.swapReplayAdPlaylists('111', stitchedMaster, cdnFetch), stitchedMaster, 'no seek-preview URL: the master is unchanged');
    assert(logs.some((l) => l.includes('Replay 111:') && l.includes('no seek-preview URL') && l.includes('NOT blocked')), 'and the log says the ads are not blocked');
    gqlAnswer = () => ({ status: 200, json: async () => ({ data: { video: { seekPreviewsURL: 'https://cdn.example/f/storyboards/222-info.json' } } }) });
    missing = new Set(['https://cdn.example/f/1080p60/index-dvr.m3u8', 'https://cdn.example/f/720p60/index-dvr.m3u8', 'https://cdn.example/f/360p30/index-dvr.m3u8']);
    assertEq(await W.swapReplayAdPlaylists('222', stitchedMaster, cdnFetch), stitchedMaster, 'no plain file answers: the master is unchanged');
    assert(logs.some((l) => l.includes('Replay 222:') && l.includes('no plain replay file answered (cdn.example)')), 'and logged with the host');
    missing = new Set();
    const htmlFetch = async (url) => ({ status: 200, text: async () => '<html>not a playlist</html>' });
    assertEq(await W.swapReplayAdPlaylists('223', stitchedMaster, htmlFetch), stitchedMaster, 'a plain file without segments is not used');
    // 68.23.1: the source quality is archived under 'chunked' (field log #67: 4 of 5 qualities)
    const sourceMaster = ['#EXTM3U',
        variant('1080p60', '1920x1080', 'https://euc13.playlist.ttvnw.net/v1/vod/CrQIsrc.m3u8').replace('IVS-VARIANT-SOURCE="transcode"', 'IVS-VARIANT-SOURCE="source"'),
        variant('720p60', '1280x720', 'https://euc13.playlist.ttvnw.net/v1/vod/CrIItwo.m3u8')].join('\n');
    gqlAnswer = () => ({ status: 200, json: async () => ({ data: { video: { seekPreviewsURL: 'https://cdn.example/s/storyboards/500-info.json' } } }) });
    missing = new Set(['https://cdn.example/s/1080p60/index-dvr.m3u8', 'https://cdn.example/s/720p60/index-dvr.m3u8']);
    fetched = [];
    logs.length = 0;
    out = await W.swapReplayAdPlaylists('500', sourceMaster, cdnFetch);
    assert(out.includes('STABLE-VARIANT-ID="1080p60"') && out.includes('https://cdn.example/s/chunked/index-dvr.m3u8'), 'the source variant falls back to the chunked folder');
    assert(!out.includes('STABLE-VARIANT-ID="720p60"'), 'a transcoded variant without a plain file is still left out');
    assert(!fetched.includes('https://cdn.example/s/chunked/index-dvr.m3u8') || fetched.filter((u) => u.endsWith('/chunked/index-dvr.m3u8')).length === 1, 'chunked is tried once');
    assert(fetched.indexOf('https://cdn.example/s/1080p60/index-dvr.m3u8') < fetched.indexOf('https://cdn.example/s/chunked/index-dvr.m3u8'), 'the variant name is tried first');
    assertEq(fetched.length, 3, 'chunked is tried for the source variant only');
    assert(logs.some((l) => l.includes('Replay 500:') && l.includes('(1 of 2 qualities, 1 without a plain file left out')), 'logged as 1 of 2');
    missing = new Set();
    fetched = [];
    out = await W.swapReplayAdPlaylists('500', sourceMaster, cdnFetch);
    assert(out.includes('https://cdn.example/s/1080p60/index-dvr.m3u8') && !fetched.some((u) => u.includes('/chunked/')), 'a source file under its own name is used without trying chunked');
    gqlAnswer = () => { throw new Error('boom'); };
    assertEq(await W.swapReplayAdPlaylists('333', stitchedMaster, cdnFetch), stitchedMaster, 'a failing GQL request leaves the master unchanged');
    gqlAnswer = () => ({ status: 200, json: async () => ({ data: { video: { seekPreviewsURL: storyboard } } }) });
    missing = new Set();
    W.ReplayDvrPlaylists = false;
    gqlCalls = [];
    assertEq(await W.swapReplayAdPlaylists('444', stitchedMaster, cdnFetch), stitchedMaster, 'opt-out: the master is unchanged');
    assertEq(gqlCalls.length, 0, 'opt-out: no request');
    W.ReplayDvrPlaylists = true;

    section('hookWorkerFetch: replay masters (68.23.0)');
    const workerRequests = [];
    const untouchedMaster = new Response(stitchedMaster, { status: 200 });
    W.fetch = async (url) => {
        workerRequests.push(url);
        if (url.includes('/556.m3u8')) return untouchedMaster;
        if (url.startsWith('https://usher.ttvnw.net/vod/')) return new Response(stitchedMaster, { status: 200 });
        if (url.endsWith('/index-dvr.m3u8')) return new Response('#EXTM3U\n#EXTINF:10.000,\n0.ts', { status: 200 });
        return new Response('other', { status: 200 });
    };
    W.hookWorkerFetch();
    const masterResponse = await W.fetch('https://usher.ttvnw.net/vod/v2/555.m3u8?acmb=x&sig=y');
    const masterText = await masterResponse.text();
    assert(!masterText.includes('/v1/vod/') && masterText.includes(base + '/1080p60/index-dvr.m3u8'), 'the hooked worker fetch hands the player the swapped replay master');
    const otherResponse = await W.fetch('https://example.invalid/segment.ts');
    assertEq(await otherResponse.text(), 'other', 'other requests pass through');
    W.ReplayDvrPlaylists = false;
    assert((await W.fetch('https://usher.ttvnw.net/vod/v2/556.m3u8?sig=y')) === untouchedMaster, 'opt-out: the hooked fetch hands over Twitch\'s own response');
    W.ReplayDvrPlaylists = true;
    const hookSource = format.declarationSource('hookWorkerFetch');
    assert(hookSource.indexOf('getReplayMasterVideoId(url)') < hookSource.indexOf("url.includes('/channel/hls/')"), 'the replay check sits before the live master path and only acts on replay masters');

    // Fork 68.23.2: the hooked fetch feeds the reload position diagnostic (served playlists, segment requests)
    section('hookWorkerFetch: reload position diagnostic (68.23.2)');
    const mediaText = playlist(500, 3, '2026-12-20T16:43:26.163Z');
    W.processM3U8 = async (url, text) => text;// untracked playlists pass through unchanged
    W.ServedSegmentPdts = new Map();
    W.LastFetchedSegment = null;
    W.ReloadPositionProbe = null;
    W.fetch = async (url) => new Response(url.endsWith('.m3u8') ? mediaText : 'segment', { status: 200 });
    W.hookWorkerFetch();
    await (await W.fetch('https://video-weaver.invalid/v1/playlist/x.m3u8')).text();
    assertEq(W.ServedSegmentPdts.size, 3, 'the segments of a playlist handed to the player are remembered');
    await W.fetch('https://example.invalid/502.ts');
    assertEq(W.LastFetchedSegment && W.LastFetchedSegment.pdt, Date.parse('2026-12-20T16:43:26.163Z'), 'a segment request moves the fetch frontier');
}

(async () => {
for (const format of formats) {
    currentFormat = format.name;
    workerTests(format);
    await mainTests(format);
    await backupTests(format);
    await liveRecordingTests(format);
    await replayDvrTests(format);
}

// Both formats must carry the same code (CLAUDE.md: synced pair)
currentFormat = 'pair';
currentFormat = 'collapse-logs';
section('collapse long logs in issues and comments');
{
    const { collapseLogs, MIN_LINES, MARKER } = require('../.github/scripts/collapse-logs.js');
    const logLines = (n, prefix = '') => Array.from({ length: n }, (_, k) => prefix + '[AD DEBUG] line ' + k);
    assertEq(MIN_LINES, 30, 'logs from 30 lines on are collapsed');
    assertEq(collapseLogs('No log here, just text.'), null, 'no [AD DEBUG]: unchanged');
    assertEq(collapseLogs(logLines(10).join('\n')), null, 'a short log stays visible');
    assertEq(collapseLogs(null), null, 'an empty body is ignored');
    // Issue form: the console field is a ```shell block between headings
    const form = ['### What happened?', '', 'Black screen.', '', '### Console output ([AD DEBUG] lines)', '', '```shell', ...logLines(40), '```', '', '### Other Twitch extensions installed', '', '7TV'].join('\n');
    const formOut = collapseLogs(form);
    assert(formOut && formOut.includes('<details>\n<summary>[AD DEBUG] log, 40 lines (collapsed automatically by GitHub Actions)</summary>\n\n```shell\n'), 'issue form: the shell block is wrapped with the line count');
    assert(formOut && formOut.includes('```\n\n</details>\n\n### Other Twitch extensions installed'), 'issue form: the block is closed before the next heading');
    assert(formOut && formOut.startsWith('### What happened?\n\nBlack screen.'), 'issue form: the text before the log is unchanged');
    assertEq(formOut && (formOut.match(/\[AD DEBUG\] line \d+/g) || []).length, 40, 'issue form: every log line is kept');
    assertEq(collapseLogs(formOut), null, 'an already collapsed body is left alone');
    // Comment in the field case (#36): prose, a plain-text log with 7TV lines in between, prose, a second log
    const comment = ['With 68.15.2, I saw this issue randomly.', '', '**Here is the debug without 7tv:**', '', ...logLines(20, 'x:1 '), 'seventv.js:5 [7TV] [DEBUG] Ready', ...logLines(20), '', '', '**And with 7tv:**', '', ...logLines(35)].join('\n');
    const commentOut = collapseLogs(comment);
    assert(commentOut && commentOut.startsWith('With 68.15.2, I saw this issue randomly.\n\n**Here is the debug without 7tv:**\n\n<details>'), 'comment: the prose before the log is unchanged');
    assertEq(commentOut && commentOut.split(MARKER).length - 1, 2, 'comment: both logs are collapsed separately');
    assert(commentOut && commentOut.includes('[AD DEBUG] log, 41 lines'), 'comment: lines between [AD DEBUG] lines (7TV) belong to the log');
    assert(commentOut && commentOut.includes('</details>\n\n\n**And with 7tv:**'), 'comment: the prose between the logs stays outside');
    assert(commentOut && commentOut.includes('\n````text\n') && commentOut.includes('\n````\n'), 'comment: a plain-text log gets a code fence so its line breaks survive');
    // A short log next to a long one: only the long one is collapsed
    const mixed = ['```', ...logLines(5), '```', '', 'and the long one:', '', '```', ...logLines(31), '```'].join('\n');
    const mixedOut = collapseLogs(mixed);
    assertEq(mixedOut && mixedOut.split(MARKER).length - 1, 1, 'only the long block is collapsed');
    assert(mixedOut && mixedOut.startsWith('```\n[AD DEBUG] line 0'), 'the short block stays as it was');
    // A long code block without [AD DEBUG] is not touched
    assertEq(collapseLogs(['Some [AD DEBUG] mention', '', '```', ...Array.from({ length: 40 }, () => 'other'), '```'].join('\n')), null, 'a long code block without [AD DEBUG] stays');
    assertEq(collapseLogs('```\n' + logLines(40).join('\n')), null, 'an unclosed fence is left alone');
    // The workflow skips the owner, bots and pull requests, and runs once (created/opened only)
    const workflow = require('fs').readFileSync(require('path').join(__dirname, '..', '.github', 'workflows', 'collapse-logs.yml'), 'utf8');
    assert(/issues:\n\s+types: \[opened\]/.test(workflow) && /issue_comment:\n\s+types: \[created\]/.test(workflow), 'workflow: only new issues and new comments');
    assert(workflow.includes("user.login != github.repository_owner") && workflow.includes("user.type != 'Bot'") && workflow.includes('!github.event.issue.pull_request'), 'workflow: skips the owner, bots and pull requests');
    assert(!/\$\{\{\s*github\.event\.(issue|comment)\.body/.test(workflow.split('run: |')[1] || ''), 'workflow: the body never goes into the shell script');
}
section('vaft/version.json matches the scripts');
{
    const fs = require('fs');
    const path = require('path');
    const versionFile = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vaft', 'version.json'), 'utf8'));
    const userScript = fs.readFileSync(path.join(__dirname, '..', 'vaft', 'vaft.user.js'), 'utf8');
    const ublockScript = fs.readFileSync(path.join(__dirname, '..', 'vaft', 'vaft-ublock-origin.js'), 'utf8');
    assertEq(versionFile.version, (userScript.match(/^\/\/ @version\s+(\S+)/m) || [])[1], 'version.json "version" = @version');
    assertEq(versionFile.internal, Number((userScript.match(/const ourTwitchAdSolutionsVersion = (\d+);/) || [])[1]), 'version.json "internal" = ourTwitchAdSolutionsVersion (userscript)');
    assertEq(versionFile.internal, Number((ublockScript.match(/const ourTwitchAdSolutionsVersion = (\d+);/) || [])[1]), 'version.json "internal" = ourTwitchAdSolutionsVersion (uBlock)');
    for (const [name, text] of [['userscript', userScript], ['uBlock', ublockScript]]) {
        assertEq((text.match(/const ourTwitchAdSolutionsVersionName = '([^']+)';/) || [])[1], versionFile.version, 'version.json "version" = ourTwitchAdSolutionsVersionName (' + name + '), shown in the loading line (68.21.1)');
        assert(text.includes("'[AD DEBUG] TwitchAdSolutions vaft v' + ourTwitchAdSolutionsVersionName + ' (' + ourTwitchAdSolutionsVersion + ') loading'"), 'the loading line shows both versions (' + name + ')');
    }
}
section('vaft.user.js and vaft-ublock-origin.js in sync');
const pairDifferences = findPairDifferences();
assertDeepEq(pairDifferences, [], 'no code differences between the two formats');

// The break teardown resets its counters; a reset field read on a later line of the teardown reads 0 (68.21.4: from
// ryanbr 68.5.52, ryanbr/TwitchAdSolutions@6f14e0ae89f17945720fcb3333421cb9e612eccd, whose test this follows).
section('break teardown reads no field after resetting it (68.21.4, from ryanbr 68.5.52)');
for (const file of ['vaft.user.js', 'vaft-ublock-origin.js']) {
    const lines = require('fs').readFileSync(require('path').join(__dirname, '..', 'vaft', file), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.includes('const hadStrippedSegments = streamInfo.NumStrippedAdSegments > 0;'));
    let depth = 0;
    let end = -1;
    for (let i = start; start > 0 && i < lines.length; i++) {
        const code = lines[i].replace(/\/\/.*$/, '').replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '');
        for (const c of code) {
            depth += c === '{' ? 1 : c === '}' ? -1 : 0;
        }
        if (depth < 0) {
            end = i;
            break;
        }
    }
    assert(start > 0 && end > start, '[' + file + '] the teardown block is found');
    const resetAt = new Map();
    const bad = [];
    for (let i = start; i <= end; i++) {
        const code = lines[i].replace(/\/\/.*$/, '');
        const m = code.match(/^\s*streamInfo\.([A-Za-z]+) = (?:0|false|null|'')\s*;\s*$/);
        if (m) {
            if (!resetAt.has(m[1])) resetAt.set(m[1], i);
            continue;
        }
        for (const [field, at] of resetAt) {
            if (new RegExp('streamInfo\\.' + field + '\\b(?!\\s*=[^=])').test(code)) {
                bad.push(field + ' reset at line ' + (at + 1) + ', read at line ' + (i + 1));
            }
        }
    }
    assert(resetAt.size >= 15 && resetAt.has('TotalAllStrippedPolls'), '[' + file + '] the teardown resets are found (' + resetAt.size + ')');
    assertDeepEq(bad, [], '[' + file + '] no field is read after the teardown reset it (capture it beside hadStrippedSegments)');
}

// A worker option switched by localStorage on the main thread must be passed into the worker blob, or the switch
// only changes the main thread's copy (68.21.0).
section('localStorage options reach the worker (68.21.0)');
for (const file of ['vaft.user.js', 'vaft-ublock-origin.js']) {
    const text = require('fs').readFileSync(require('path').join(__dirname, '..', 'vaft', file), 'utf8');
    const switched = [...text.matchAll(/localStorage\.getItem\('twitchAdSolutions_\w+'\)\s*===\s*'(?:true|false)'\)\s*\{\s*(\w+)\s*=/g)].map((m) => m[1]);
    const workerOptions = switched.filter((name) => new RegExp('scope\\.' + name + '\\s*=').test(text));
    assert(workerOptions.includes('SwitchBackupLogin') && workerOptions.includes('BackupTokensSignedOut') && workerOptions.includes('ReplayDvrPlaylists'), '[' + file + '] the localStorage switches are found');
    assertDeepEq(workerOptions.filter((name) => !text.includes(name + ' = ${' + name + '};')), [], '[' + file + '] every switched worker option is injected into the worker blob');
    // 68.21.2 (#61), main thread only (the init block is not a function the tests can load)
    assert(/localStorage\.getItem\('twitchAdSolutions_deferHiddenReload'\) === 'false'\) \{\s*hiddenReloadState\.enabled = false;/.test(text), '[' + file + '] twitchAdSolutions_deferHiddenReload=false turns the hidden-tab postponing off');
}

// Every script function called from a function in the worker blob must be in the blob too: the blob is a
// separate script, so a missing one throws ReferenceError there (v68.20.0/68.20.1: every backup token failed).
// The unit tests load functions by name and cannot see this.
section('worker blob completeness (68.20.2)');
for (const format of formats) {
    const blob = new Set(format.blobFunctionNames());
    const missing = [];
    for (const name of blob) {
        if (!format.hasDeclaration(name)) continue;
        const code = format.declarationSource(name).replace(/\/\/[^\n]*/g, '');
        for (const fn of format.functionNames()) {
            if (!blob.has(fn) && new RegExp('(^|[^.\\w$])' + fn + '\\(').test(code)) {
                missing.push(name + ' calls ' + fn);
            }
        }
    }
    assert(blob.has('processM3U8') && blob.has('getAccessToken'), '[' + format.name + '] the blob list is found');
    assertDeepEq(missing, [], '[' + format.name + '] every function a worker function calls is in the worker blob');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
    console.log('FAIL test run crashed: ' + (err && err.stack || err));
    process.exit(1);
});
