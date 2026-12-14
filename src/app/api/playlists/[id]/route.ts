import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { playlistVideos, playlists, videos } from "@/lib/db/schema/app-schema";
import {
  getPlaylist,
  isVideoInPlaylist,
  listPlaylistVideos,
  movePlaylistVideo,
  nextPlaylistPosition,
} from "@/lib/queries";

const updateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  visibility: z.enum(["private", "unlisted", "public"]).optional(),
  addVideoId: z.string().trim().min(1).optional(),
  removeVideoId: z.string().trim().min(1).optional(),
  reorderVideoId: z.string().trim().min(1).optional(),
  direction: z.enum(["up", "down"]).optional(),
  moveToEdgeVideoId: z.string().trim().min(1).optional(),
  edge: z.enum(["top", "bottom"]).optional(),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const playlist = await getPlaylist(id);
  if (!playlist) {
    return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
  }

  const session = await auth.api.getSession({ headers: request.headers });
  const isOwner = session?.user.id === playlist.channel.userId;
  if (playlist.visibility !== "public" && !isOwner) {
    return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
  }

  const items = await listPlaylistVideos(id);
  return NextResponse.json({ playlist, items });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to edit playlists." },
      { status: 401 },
    );
  }

  const playlist = await getPlaylist(id);
  if (!playlist || playlist.channel.userId !== session.user.id) {
    return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
  }

  const parsed = updateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid playlist update." },
      { status: 400 },
    );
  }

  const { addVideoId, removeVideoId, reorderVideoId, direction, moveToEdgeVideoId, edge, ...fields } = parsed.data;

  if (Object.keys(fields).length > 0) {
    await db
      .update(playlists)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(playlists.id, id));
  }

  if (addVideoId) {
    const video = await db.query.videos.findFirst({
      where: eq(videos.id, addVideoId),
      with: { channel: true },
    });
    if (!video) {
      return NextResponse.json({ error: "Video not found." }, { status: 404 });
    }
    if (video.visibility !== "public" && video.channel.userId !== session.user.id) {
      return NextResponse.json({ error: "Video not found." }, { status: 404 });
    }

    const existing = await isVideoInPlaylist(id, addVideoId);
    if (!existing) {
      const position = await nextPlaylistPosition(id);
      await db.insert(playlistVideos).values({
        playlistId: id,
        videoId: addVideoId,
        position,
      });
    }
  }

  if (removeVideoId) {
    await db
      .delete(playlistVideos)
      .where(
        and(
          eq(playlistVideos.playlistId, id),
          eq(playlistVideos.videoId, removeVideoId),
        ),
      );
  }

  if (reorderVideoId && direction) {
    const items = await listPlaylistVideos(id);
    const index = items.findIndex((item) => item.id === reorderVideoId);
    if (index === -1) {
      return NextResponse.json(
        { error: "Video is not in this playlist." },
        { status: 404 },
      );
    }

    const targetIndex = direction === "up" ? index - 1 : index + 1;
    const current = items[index];
    const neighbor = items[targetIndex];
    if (!neighbor) {
      return NextResponse.json({ playlist, items }, { status: 200 });
    }

    await db
      .update(playlistVideos)
      .set({ position: -1 })
      .where(eq(playlistVideos.id, current.playlistVideoId));
    await db
      .update(playlistVideos)
      .set({ position: current.position })
      .where(eq(playlistVideos.id, neighbor.playlistVideoId));
    await db
      .update(playlistVideos)
      .set({ position: neighbor.position })
      .where(eq(playlistVideos.id, current.playlistVideoId));
  }

  if (moveToEdgeVideoId && edge) {
    const result = await movePlaylistVideo(id, moveToEdgeVideoId, edge);
    if (!result.moved) {
      return NextResponse.json(
        { error: "Video is not in this playlist." },
        { status: 404 },
      );
    }
  }

  await db
    .update(playlists)
    .set({ updatedAt: new Date() })
    .where(eq(playlists.id, id));

  const updated = await getPlaylist(id);
  const items = await listPlaylistVideos(id);
  return NextResponse.json({ playlist: updated, items });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to delete playlists." },
      { status: 401 },
    );
  }

  const playlist = await getPlaylist(id);
  if (!playlist || playlist.channel.userId !== session.user.id) {
    return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
  }

  await db.delete(playlists).where(eq(playlists.id, id));
  return NextResponse.json({ ok: true });
}
