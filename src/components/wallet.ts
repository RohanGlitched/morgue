"use client";
/** Minimal Wallet Standard connector (Phantom, Solflare, Backpack and any wallet that registers itself). */
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";

export interface Connected {
  wallet: Wallet;
  account: WalletAccount;
}

export function solanaWallets(): Wallet[] {
  try {
    return getWallets()
      .get()
      .filter((w) => "standard:connect" in w.features && "solana:signTransaction" in w.features);
  } catch {
    return [];
  }
}

export async function connect(w: Wallet): Promise<Connected | null> {
  const f: any = w.features["standard:connect"];
  const r = await f.connect();
  const account = (r.accounts ?? w.accounts)[0];
  return account ? { wallet: w, account } : null;
}

export async function signAll(c: Connected, txs: Uint8Array[], chain: string): Promise<Uint8Array[]> {
  const f: any = c.wallet.features["solana:signTransaction"];
  const out = await f.signTransaction(...txs.map((transaction) => ({ account: c.account, transaction, chain })));
  return out.map((o: any) => o.signedTransaction as Uint8Array);
}

export const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const bytesToB64 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
};
