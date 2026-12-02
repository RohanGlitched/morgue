import { NextResponse } from "next/server";
import { getGold } from "@/server/data";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getGold(id);
  return p ? NextResponse.json(p) : NextResponse.json({ error: "No packet with that id." }, { status: 404 });
}
