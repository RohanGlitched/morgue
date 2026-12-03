"use client";
/**
 * The devnet demo wallet: a throwaway keypair made in the visitor's browser (32 random bytes kept in
 * sessionStorage). It can only ever hold devnet test tokens and devnet SOL, and it signs burial transactions
 * locally, the same way a wallet extension would. It is never used on mainnet.
 */
import { createKeyPairSignerFromPrivateKeyBytes, getTransactionDecoder, getTransactionEncoder, signTransaction } from "@solana/kit";

const KEY = "morgue-demo-seed";
export interface DemoWallet {
  address: string;
  signAll: (txs: Uint8Array[]) => Promise<Uint8Array[]>;
}

function seedBytes(): Uint8Array {
  try {
    const s = sessionStorage.getItem(KEY);
    if (s) return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {}
  const b = crypto.getRandomValues(new Uint8Array(32));
  try {
    sessionStorage.setItem(KEY, btoa(String.fromCharCode(...b)));
  } catch {}
  return b;
}

export async function peekDemoWallet(): Promise<DemoWallet | null> {
  try {
    if (!sessionStorage.getItem(KEY)) return null;
  } catch {
    return null;
  }
  return loadDemoWallet();
}

export async function loadDemoWallet(): Promise<DemoWallet> {
  const signer = await createKeyPairSignerFromPrivateKeyBytes(seedBytes());
  return {
    address: signer.address,
    async signAll(txs) {
      const dec = getTransactionDecoder();
      const enc = getTransactionEncoder();
      const out: Uint8Array[] = [];
      for (const t of txs) {
        const signed = await signTransaction([signer.keyPair], dec.decode(t));
        out.push(new Uint8Array(enc.encode(signed)));
      }
      return out;
    },
  };
}

export const forgetDemoWallet = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
};
