import { NextResponse } from "next/server";

export const dynamic = "force-static";

/** /bury is the Blink entry point mapped in actions.json. As a plain page it sends people to the wallet check. */
export function GET(req: Request) {
  return NextResponse.redirect(new URL("/wallet", req.url), 307);
}
