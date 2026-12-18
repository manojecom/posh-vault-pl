import { NextRequest, NextResponse } from "next/server";
import { safeEqualHex } from "@/lib/crypto";
import { connectionStatuses } from "@/lib/integrations";

export const dynamic = "force-dynamic";

/** Ops check of data connections. Requires `Authorization: Bearer <AUTH_SECRET>`. Returns no secrets. */
export async function GET(req: NextRequest) {
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const secret = process.env.AUTH_SECRET ?? "";
  if (!secret || !safeEqualHex(given, secret)) return new NextResponse("Unauthorized", { status: 401 });
  let egress: unknown = null;
  if (req.nextUrl.searchParams.has("egress")) {
    egress = await fetch("https://ipinfo.io/json", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => ({ ip: j.ip, org: j.org, country: j.country, region: j.region }))
      .catch((e) => ({ error: String(e) }));
  }
  return NextResponse.json({ checkedAt: new Date().toISOString(), egress, connections: await connectionStatuses() });
}
