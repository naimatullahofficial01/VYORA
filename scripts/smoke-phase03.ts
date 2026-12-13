/**
 * Live smoke test for Phase 03 surfaces.
 *
 * Requires the dev server to be running on http://localhost:4000.
 * Run with: bun run smoke:phase03
 */
const BASE = process.env.SMOKE_BASE ?? "http://localhost:4000";
const DEMO_VIDEO_ID = "020192db-bb0c-4539-9795-c3fa072750c8";

export {};

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

async function fetchText(path: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      const response = await fetch(`${BASE}${path}`, { redirect: "manual" });
      return {
        status: response.status,
        body: await response.text().catch(() => ""),
        location: response.headers.get("location"),
        contentType: response.headers.get("content-type") ?? "",
      };
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  throw lastError;
}

const home = await fetchText("/");
check("home page returns 200", home.status === 200, home.status);
check("home page renders the brand", home.body.includes("VYORA"));

const watch = await fetchText(`/watch/${DEMO_VIDEO_ID}`);
check("watch page returns 200", watch.status === 200, watch.status);
check("watch page has OpenGraph title", watch.body.includes("og:title"), watch.status);
check("watch page renders the player", watch.body.includes("video"));

const embed = await fetchText(`/embed/${DEMO_VIDEO_ID}`);
check("embed page returns 200", embed.status === 200, embed.status);
check("embed page links back to VYORA", embed.body.includes("Watch on VYORA"));

const channel = await fetchText("/channel/vyora-studio");
check("channel page returns 200", channel.status === 200, channel.status);
check("channel page renders the channel", channel.body.includes("vyora-studio"));

const sitemap = await fetchText("/sitemap.xml");
check("sitemap returns 200", sitemap.status === 200, sitemap.status);
check("sitemap is XML", sitemap.body.includes("<urlset"), sitemap.contentType);

const robots = await fetchText("/robots.txt");
check("robots.txt returns 200", robots.status === 200, robots.status);
check("robots.txt points at the sitemap", robots.body.includes("Sitemap:"));

const feed = await fetchText("/feed.xml");
check("RSS feed returns 200", feed.status === 200, feed.status);
check("RSS feed is XML", feed.body.includes("<rss"), feed.contentType);

const playlists = await fetchText("/playlists");
check(
  "playlists redirects anonymous visitors to sign-in",
  playlists.status === 307 || playlists.status === 302,
  playlists.status,
);
check(
  "the redirect targets sign-in",
  (playlists.location ?? "").includes("/auth/sign-in"),
  playlists.location,
);

const trending = await fetchText("/trending");
check("trending page returns 200", trending.status === 200, trending.status);
check(
  "trending page renders its heading",
  trending.body.includes("Trending this week"),
);

const techCategory = await fetchText("/?category=technology");
check("category browse returns 200", techCategory.status === 200, techCategory.status);
check(
  "category browse renders the category heading",
  techCategory.body.includes("Technology"),
);

const paged = await fetchText("/?page=1");
check("paginated home returns 200", paged.status === 200, paged.status);

const watchTags = await fetchText(`/watch/${DEMO_VIDEO_ID}`);
check(
  "watch page shows the category chip",
  watchTags.body.includes("Technology") || watchTags.body.includes("technology"),
);
check("watch page shows related videos", watchTags.body.includes("Related videos"));

console.log(
  failures === 0 ? "\nLIVE SMOKE PASSED" : `\n${failures} LIVE CHECK(S) FAILED`,
);
process.exit(failures === 0 ? 0 : 1);
