import { NextRequest, NextResponse } from "next/server";
import { safeEqualHex } from "@/lib/crypto";
import { connectionStatuses } from "@/lib/integrations";

export const dynamic = "force-dynamic";

/** Ops check of data connections. Requires `Authorization: Bearer <AUTH_SECRET>`. Returns no secrets. */
export async function GET(req: NextRequest) {
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const secret = process.env.AUTH_SECRET ?? "";
  if (!secret || !safeEqualHex(given, secret)) return new NextResponse("Unauthorized", { status: 401 });
  return NextResponse.json({ checkedAt: new Date().toISOString(), connections: await connectionStatuses() });
}
