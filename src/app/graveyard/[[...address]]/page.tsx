import { redirect } from "next/navigation";

/** The wallet check used to live at /graveyard. Old links keep working. */
export default async function Graveyard({ params, searchParams }: { params: Promise<{ address?: string[] }>; searchParams: Promise<{ cluster?: string }> }) {
  const { address } = await params;
  const sp = await searchParams;
  redirect(`/wallet${address?.[0] ? `/${address[0]}` : ""}${sp.cluster === "devnet" ? "?cluster=devnet" : ""}`);
}
