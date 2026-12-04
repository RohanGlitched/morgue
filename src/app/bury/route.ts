export const dynamic = "force-static";

/** /bury is the Blink entry point mapped in actions.json. As a plain page it sends people to the wallet check. */
export function GET() {
  // relative Location: behind the proxy the request URL is not the public origin
  return new Response(null, { status: 307, headers: { Location: "/wallet" } });
}
