import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  getNotificationPreferences,
  saveNotificationPreferences,
} from "@/lib/notification-preferences";

const updateSchema = z
  .object({
    newVideo: z.boolean().optional(),
    comments: z.boolean().optional(),
    replies: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Choose at least one preference to update.",
  });

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to see your notification settings." },
      { status: 401 },
    );
  }

  const preferences = await getNotificationPreferences(session.user.id);
  return NextResponse.json({ preferences });
}

export async function PATCH(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to change your notification settings." },
      { status: 401 },
    );
  }

  const parsed = updateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid preferences." },
      { status: 400 },
    );
  }

  const current = await getNotificationPreferences(session.user.id);
  const preferences = await saveNotificationPreferences(session.user.id, {
    ...current,
    ...parsed.data,
  });

  return NextResponse.json({ preferences });
}
