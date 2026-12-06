/**
 * Tests for the release helpers in src/data/album.ts: release-day logic,
 * listen/store link selection, and duration formatting.
 *
 * Run with `npm test`. Every test builds its own plain `Release` and passes
 * `now` or `released` explicitly, so nothing depends on today's date or on the
 * real SECOND_NATURE/AFTER_TONIGHT data. Dates use the same local-midnight
 * constructor as `releaseDay()`, so the assertions hold in any time zone.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { SocialLink } from "../config/site.ts";
import {
	albumLinks,
	formatDuration,
	formatReleaseDate,
	isReleased,
	listenLinks,
	releaseRuntime,
	releaseStatus,
	spotifyAlbumId,
	type Release,
	type Track,
} from "./album.ts";

type StoreProfile = SocialLink & { href: string };

const SPOTIFY_URL = "https://open.spotify.com/album/test";
const APPLE_URL = "https://music.apple.com/us/album/test/1";
const HYPERFOLLOW_URL = "https://distrokid.com/hyperfollow/test/test";

const makeRelease = (overrides: Partial<Release> = {}): Release => ({
	slug: "second-nature",
	title: "Test Release",
	kind: "Album",
	releaseDate: "2026-11-06",
	releaseDateConfirmed: true,
	blurb: "Test blurb.",
	spotifyUrl: null,
	appleMusicUrl: null,
	hyperfollowUrl: null,
	tracks: [],
	...overrides,
});

const track = (n: number, duration: string): Track => ({ n, title: `Track ${n}`, duration, note: "" });

const SPOTIFY_PROFILE: StoreProfile = {
	label: "Spotify",
	href: "https://open.spotify.com/artist/test",
	icon: "simple-icons:spotify",
	streaming: true,
};
const APPLE_PROFILE: StoreProfile = {
	label: "Apple Music",
	href: "https://music.apple.com/us/artist/test/1",
	icon: "simple-icons:applemusic",
	streaming: true,
};
const YOUTUBE_PROFILE: StoreProfile = {
	label: "YouTube",
	href: "https://www.youtube.com/@test",
	icon: "simple-icons:youtube",
	streaming: true,
};
const INSTAGRAM_PROFILE: StoreProfile = {
	label: "Instagram",
	href: "https://www.instagram.com/test/",
	icon: "simple-icons:instagram",
};
const ALL_PROFILES = [SPOTIFY_PROFILE, APPLE_PROFILE, YOUTUBE_PROFILE, INSTAGRAM_PROFILE];

describe("isReleased", () => {
	const release = makeRelease({ releaseDate: "2026-11-06" });

	test("is false the moment before local midnight on the release date", () => {
		assert.equal(isReleased(release, new Date("2026-11-05T23:59:59")), false);
	});

	test("is true at local midnight on the release date", () => {
		assert.equal(isReleased(release, new Date("2026-11-06T00:00:00")), true);
	});

	test("is true after the release date", () => {
		assert.equal(isReleased(release, new Date("2026-11-07T12:00:00")), true);
	});
});

describe("formatReleaseDate", () => {
	test("long US date", () => {
		assert.equal(formatReleaseDate(makeRelease({ releaseDate: "2026-11-06" })), "November 6, 2026");
	});
});

describe("releaseStatus", () => {
	// releaseStatus() takes no `now`, so use dates far from today either way.
	test("a past release is out now", () => {
		assert.equal(releaseStatus(makeRelease({ releaseDate: "2000-01-01" })), "Out now");
	});

	test("a future release names its month and day", () => {
		assert.equal(releaseStatus(makeRelease({ releaseDate: "2999-01-01" })), "Out January 1");
	});
});

describe("listenLinks", () => {
	test("before release with a HyperFollow link: one primary pre-save", () => {
		const release = makeRelease({ spotifyUrl: SPOTIFY_URL, appleMusicUrl: APPLE_URL, hyperfollowUrl: HYPERFOLLOW_URL });
		assert.deepEqual(listenLinks(release, { released: false, profiles: ALL_PROFILES }), [
			{ label: "Pre-save on Spotify", href: HYPERFOLLOW_URL, primary: true, albumPage: false },
		]);
	});

	test("before release with no HyperFollow link: no links", () => {
		const release = makeRelease({ spotifyUrl: SPOTIFY_URL, appleMusicUrl: APPLE_URL });
		assert.deepEqual(listenLinks(release, { released: false, profiles: ALL_PROFILES }), []);
	});

	test("released with Spotify and Apple Music: Spotify first, both album pages", () => {
		const release = makeRelease({ spotifyUrl: SPOTIFY_URL, appleMusicUrl: APPLE_URL, hyperfollowUrl: HYPERFOLLOW_URL });
		assert.deepEqual(listenLinks(release, { released: true }), [
			{ label: "Listen on Spotify", href: SPOTIFY_URL, primary: true, albumPage: true },
			{ label: "Listen on Apple Music", href: APPLE_URL, primary: false, albumPage: true },
		]);
	});

	test("released with only HyperFollow: one primary Listen now", () => {
		const release = makeRelease({ hyperfollowUrl: HYPERFOLLOW_URL });
		assert.deepEqual(listenLinks(release, { released: true }), [
			{ label: "Listen now", href: HYPERFOLLOW_URL, primary: true, albumPage: false },
		]);
	});

	test("profiles: skips Spotify, non-streaming, and Apple Music when the album has its own Apple link", () => {
		const release = makeRelease({ spotifyUrl: SPOTIFY_URL, appleMusicUrl: APPLE_URL });
		assert.deepEqual(listenLinks(release, { released: true, profiles: ALL_PROFILES }), [
			{ label: "Listen on Spotify", href: SPOTIFY_URL, primary: true, albumPage: true },
			{ label: "Listen on Apple Music", href: APPLE_URL, primary: false, albumPage: true },
			{ label: "YouTube", href: YOUTUBE_PROFILE.href, primary: false, albumPage: false, profile: YOUTUBE_PROFILE },
		]);
	});

	test("profiles: falls back to the Apple Music profile when the album has no Apple link", () => {
		const release = makeRelease({ spotifyUrl: SPOTIFY_URL });
		assert.deepEqual(listenLinks(release, { released: true, profiles: ALL_PROFILES }), [
			{ label: "Listen on Spotify", href: SPOTIFY_URL, primary: true, albumPage: true },
			{ label: "Apple Music", href: APPLE_PROFILE.href, primary: false, albumPage: false, profile: APPLE_PROFILE },
			{ label: "YouTube", href: YOUTUBE_PROFILE.href, primary: false, albumPage: false, profile: YOUTUBE_PROFILE },
		]);
	});
});

describe("albumLinks", () => {
	test("returns only the album pages, even before the release date", () => {
		const release = makeRelease({
			releaseDate: "2999-01-01",
			spotifyUrl: SPOTIFY_URL,
			appleMusicUrl: APPLE_URL,
			hyperfollowUrl: HYPERFOLLOW_URL,
		});
		assert.deepEqual(albumLinks(release), [
			{ label: "Listen on Spotify", href: SPOTIFY_URL, primary: true, albumPage: true },
			{ label: "Listen on Apple Music", href: APPLE_URL, primary: false, albumPage: true },
		]);
	});

	test("leaves out the HyperFollow fallback, which is not an album page", () => {
		const release = makeRelease({ releaseDate: "2999-01-01", hyperfollowUrl: HYPERFOLLOW_URL });
		assert.deepEqual(albumLinks(release), []);
	});
});

describe("formatDuration", () => {
	test("minutes and seconds", () => {
		assert.deepEqual(formatDuration("4:23"), { iso: "PT4M23S", spoken: "4 minutes 23 seconds" });
	});

	test("whole minutes drop the seconds", () => {
		assert.deepEqual(formatDuration("4:00"), { iso: "PT4M0S", spoken: "4 minutes" });
	});

	test("under a minute drops the minutes", () => {
		assert.deepEqual(formatDuration("0:45"), { iso: "PT0M45S", spoken: "45 seconds" });
	});

	test("singular units", () => {
		assert.deepEqual(formatDuration("1:01"), { iso: "PT1M1S", spoken: "1 minute 1 second" });
	});
});

describe("releaseRuntime", () => {
	test("under an hour: minutes only", () => {
		const release = makeRelease({ tracks: [track(1, "3:50"), track(2, "4:00")] });
		assert.equal(releaseRuntime(release), "8m");
	});

	test("over an hour: hours and rounded minutes", () => {
		// 20 tracks x 3:30 = 4,200 s = 1 h 10 m.
		const tracks = Array.from({ length: 20 }, (_, i) => track(i + 1, "3:30"));
		assert.equal(releaseRuntime(makeRelease({ tracks })), "1h 10m");
	});
});

describe("spotifyAlbumId", () => {
	const ID = "58vAqxS5rcvZA5tt9TjVEG";
	const idFor = (spotifyUrl: string | null) => spotifyAlbumId(makeRelease({ spotifyUrl }));

	test("reads the ID from a plain album URL", () => {
		assert.equal(idFor(`https://open.spotify.com/album/${ID}`), ID);
	});

	test("ignores a query string", () => {
		assert.equal(idFor(`https://open.spotify.com/album/${ID}?si=abc`), ID);
	});

	test("accepts an intl-xx segment", () => {
		assert.equal(idFor(`https://open.spotify.com/intl-de/album/${ID}`), ID);
		assert.equal(idFor(`https://open.spotify.com/intl-pt-br/album/${ID}?si=abc`), ID);
	});

	test("returns null without a URL", () => {
		assert.equal(idFor(null), null);
	});

	test("returns null for a non-album Spotify URL", () => {
		assert.equal(idFor("https://open.spotify.com/artist/abc123"), null);
		assert.equal(idFor("https://open.spotify.com/intl-de/track/abc123"), null);
	});
});
