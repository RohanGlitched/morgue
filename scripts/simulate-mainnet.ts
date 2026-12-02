/**
 * Read-only check of the burial builder against real mainnet token accounts: builds the unsigned
 * transactions for a public wallet and runs simulateTransaction (sigVerify off). Nothing is signed or sent.
 * Usage: tsx scripts/simulate-mainnet.ts <wallet> [n=8]
 */
import { getTransactionDecoder, getCompiledTransactionMessageDecoder } from "@solana/kit";
import { buildBurial, ineligible, scanTokenAccounts } from "../src/core/solana";

async function main() {
  const owner = process.argv[2];
  const n = Number(process.argv[3] || 8);
  const all = await scanTokenAccounts(owner, "mainnet-beta");
  const spl = all.filter((a) => a.program === "spl" && !ineligible(a, owner));
  const t22 = all.filter((a) => a.program === "token-2022" && !ineligible(a, owner));
  console.log(`accounts: ${all.length} (spl ${spl.length} eligible, token-2022 ${t22.length} eligible); withheld fees on ${all.filter((a) => a.withheld).length}`);
  const pick = [...spl.slice(0, Math.ceil(n / 2)), ...t22.slice(0, Math.floor(n / 2))];
  const built = await buildBurial({ owner, cluster: "mainnet-beta", accounts: pick, register: process.env.MORGUE_REGISTER_ADDRESS || null, memoCases: pick.map((_, i) => `sim-${i}`) });
  for (const [i, b64] of built.transactions.entries()) {
    const bytes = Buffer.from(b64, "base64");
    const tx = getTransactionDecoder().decode(bytes);
    const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as any;
    console.log(`tx ${i}: ${bytes.length} bytes (limit 1232), ${msg.staticAccounts.length} keys, ${msg.instructions.length} instructions; simulation ${built.simulation[i].ok ? "ok" : built.simulation[i].err}`);
    if (!built.simulation[i].ok) console.log(built.simulation[i].logs.join("\n"));
  }
  console.log(`rent that would return: ${built.lamportsReturned / 1e9} SOL; fee estimate ${built.feeLamportsEstimate} lamports`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
