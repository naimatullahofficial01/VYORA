/**
 * Verification for query indexes: every hot-path index exists and is usable by
 * the planner for its query shape.
 *
 * Run with: bun run verify:indexes
 */
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (!condition) failures += 1;
  console.log(
    `${condition ? "PASS" : "FAIL"} ${label}${condition ? "" : ` -> ${JSON.stringify(detail)}`}`,
  );
}

const EXPECTED_INDEXES = [
  "videos_feed_idx",
  "videos_channel_public_idx",
  "videos_category_idx",
  "videos_published_at_idx",
  "videos_tags_idx",
  "videos_series_id_idx",
  "comments_video_created_idx",
  "comments_video_status_idx",
  "comments_status_idx",
  "video_views_video_viewed_idx",
  "video_views_video_source_idx",
  "video_views_viewed_at_idx",
  "watch_history_video_id_idx",
  "watch_history_watched_at_idx",
  "notifications_user_created_idx",
  "notifications_user_read_idx",
  "series_channel_id_idx",
  "comment_reports_comment_id_idx",
  "subscriptions_channel_id_idx",
  "saved_videos_user_id_idx",
];

const presentRows = await db.execute<{ indexname: string }>(
  sql`select indexname from pg_indexes where schemaname = 'public'`,
);
const present = new Set(presentRows.rows.map((row) => row.indexname));

for (const index of EXPECTED_INDEXES) {
  check(`index exists: ${index}`, present.has(index));
}

check(
  "redundant single-column indexes are gone",
  !present.has("videos_channel_id_idx") &&
    !present.has("comments_video_id_idx") &&
    !present.has("video_views_video_id_idx"),
  [...present].filter((name) => name.endsWith("_id_idx")),
);

check(
  "tag index is a GIN index",
  (
    await db.execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where indexname = 'videos_tags_idx'`,
    )
  ).rows[0]?.indexdef.includes("USING gin") ?? false,
);

async function planUsesIndex(query: string, index: string) {
  const rows = await db.execute<{ "QUERY PLAN": string }>(
    sql.raw(
      `explain (costs off) ${query}`,
    ),
  );
  const plan = rows.rows.map((row) => row["QUERY PLAN"]).join("\n");
  return { usesIndex: plan.includes(index), plan };
}

// Small tables make the planner prefer sequential scans, so disable it for the
// structural check and confirm each index is actually selectable.
await db.execute(sql`set enable_seqscan = off`);

try {
  const feed = await planUsesIndex(
    `select id from videos where visibility = 'public' and status = 'ready' and format = 'long' order by published_at desc limit 24`,
    "videos_feed_idx",
  );
  check("feed query can use videos_feed_idx", feed.usesIndex, feed.plan);

  const channel = await planUsesIndex(
    `select id from videos where channel_id = 'x' and visibility = 'public' and status = 'ready' order by published_at desc limit 60`,
    "videos_channel_public_idx",
  );
  check("channel query can use videos_channel_public_idx", channel.usesIndex, channel.plan);

  const commentList = await planUsesIndex(
    `select id from comments where video_id = 'x' order by created_at asc`,
    "comments_video_created_idx",
  );
  check("comment list can use comments_video_created_idx", commentList.usesIndex, commentList.plan);

  const views = await planUsesIndex(
    `select count(*) from video_views where video_id = 'x' and viewed_at >= now() - interval '30 days'`,
    "video_views_video_viewed_idx",
  );
  check(
    "per-video views use an index scan",
    views.plan.includes("Index Scan") || views.plan.includes("Index Only Scan"),
    views.plan,
  );

  const notifications = await planUsesIndex(
    `select id from notifications where user_id = 'x' order by created_at desc limit 20`,
    "notifications_user_created_idx",
  );
  check(
    "notification list can use notifications_user_created_idx",
    notifications.usesIndex,
    notifications.plan,
  );

  const history = await planUsesIndex(
    `select coalesce(sum(position_seconds), 0) from watch_history where video_id = 'x'`,
    "watch_history_video_id_idx",
  );
  check("watch time sum can use watch_history_video_id_idx", history.usesIndex, history.plan);

  const tag = await planUsesIndex(
    `select id from videos where tags @> array['hls']::text[]`,
    "videos_tags_idx",
  );
  check("tag filter can use the GIN index", tag.usesIndex, tag.plan);
} finally {
  await db.execute(sql`reset enable_seqscan`);
}

const unusedIndexes = await db.execute<{ relname: string; indexrelname: string }>(sql`
  select relname, indexrelname
  from pg_stat_user_indexes
  where idx_scan = 0 and relname in ('videos', 'comments', 'video_views', 'watch_history')
  limit 5
`);
console.log(
  `\nnote: ${unusedIndexes.rows.length} hot-table index(es) have zero scans so far (expected on a small dataset).`,
);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
