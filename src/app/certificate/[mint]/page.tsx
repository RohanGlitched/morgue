import { redirect } from "next/navigation";

/** Certificates are now the record sheet at /case/{mint}. Old links keep working. */
export default async function Certificate({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  redirect(`/case/${mint}`);
}
