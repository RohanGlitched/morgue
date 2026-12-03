import { actionHeaders } from "@/lib/actions";

export const dynamic = "force-static";

/** Solana Actions discovery file: a link to /case/{mint} or /bury unfurls as a Blink. */
export async function GET() {
  return Response.json(
    {
      rules: [
        { pathPattern: "/case/*", apiPath: "/api/actions/case/*" },
        { pathPattern: "/bury", apiPath: "/api/actions/bury" },
        { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
      ],
    },
    { headers: actionHeaders() },
  );
}
export async function OPTIONS() {
  return new Response(null, { headers: actionHeaders() });
}
