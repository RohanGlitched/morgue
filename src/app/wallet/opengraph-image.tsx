import { ogCard, OG_SIZE } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Morgue wallet check";

export default async function Og() {
  return ogCard({
    kicker: "Wallet check",
    title: "Get the rent back from your dead tokens",
    sub: "Every token account locks a rent deposit. See which of your tokens died, how, and close the ones you pick. No fee. Devnet today.",
  });
}
