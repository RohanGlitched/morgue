import { redirect } from "next/navigation";

/** The old coroner's manual was split into /method, /validation and /api. Old links go to the closest page. */
const MAP: Record<string, string> = {
  api: "/api",
  validation: "/validation",
  causes: "/method#causes",
  limits: "/method#limits",
  corrections: "/method#limits",
  changelog: "/method",
};

export default async function Docs({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  redirect(MAP[slug?.[0] ?? ""] ?? "/method");
}
