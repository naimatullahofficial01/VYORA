import { NextResponse } from "next/server";
import { z } from "zod";
import { searchSuggestions } from "@/lib/queries";

const querySchema = z.object({
  q: z.string().trim().min(2).max(120),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

export async function GET(request: Request) {
  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json({ suggestions: [] });
  }

  const suggestions = await searchSuggestions(parsed.data.q, parsed.data.limit);
  return NextResponse.json({ suggestions });
}
