import test from "node:test";
import assert from "node:assert/strict";
import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from "@solana/kit";
import { getSetComputeUnitLimitInstruction, getSetComputeUnitPriceInstruction } from "@solana-program/compute-budget";
import { getAddMemoInstruction } from "@solana-program/memo";
import { getTransferSolInstruction } from "@solana-program/system";
import { getBurnCheckedInstruction, getCloseAccountInstruction } from "@solana-program/token";
import { decodeBurial, verifyAll } from "./burialDecode";

const OWNER: Address = address("Stake11111111111111111111111111111111111111");
const OTHER = address("Vote111111111111111111111111111111111111111");
const ACCT = address("SysvarRent111111111111111111111111111111111");
const MINT = address("SysvarC1ock11111111111111111111111111111111");
const REG = address("SysvarS1otHashes111111111111111111111111111");
import { createNoopSigner } from "@solana/kit";
const owner = createNoopSigner(OWNER);

function wire(ixs: Instruction[]) {
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(OWNER, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4" as any, lastValidBlockHeight: 1n }, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  return new Uint8Array(getTransactionEncoder().encode(compileTransaction(msg)));
}
const base = (): Instruction[] => [getSetComputeUnitLimitInstruction({ units: 200000 }), getSetComputeUnitPriceInstruction({ microLamports: 1000n })];
const burn = () => getBurnCheckedInstruction({ account: ACCT, mint: MINT, authority: owner, amount: 5n, decimals: 6 }) as Instruction;
const close = (dest = OWNER) => getCloseAccountInstruction({ account: ACCT, destination: dest, owner }) as Instruction;
const memo = (m = "morgue bury v1 n=1") => getAddMemoInstruction({ memo: m }) as Instruction;

test("a plain burial passes", () => {
  const d = decodeBurial(wire([...base(), burn(), close(), memo()]));
  assert.equal(d.ok, true, d.problems.join("; "));
  assert.equal(d.burns.length, 1);
  assert.equal(d.closes.length, 1);
});
test("register key on the close is allowed when read-only", () => {
  const c = close();
  const withReg = { ...c, accounts: [...(c.accounts ?? []), { address: REG, role: 0 }] } as Instruction;
  assert.equal(decodeBurial(wire([...base(), burn(), withReg, memo()])).ok, true);
});
test("a SOL transfer is refused", () => {
  const d = decodeBurial(wire([...base(), burn(), close(), getTransferSolInstruction({ source: owner, destination: OTHER, amount: 1n }) as Instruction, memo()]));
  assert.equal(d.ok, false);
});
test("rent sent to someone else is refused", () => {
  assert.equal(decodeBurial(wire([...base(), burn(), close(OTHER), memo()])).ok, false);
});
test("a burn without a close is refused", () => {
  assert.equal(decodeBurial(wire([...base(), burn(), memo()])).ok, false);
});
test("a transfer plus a Morgue-looking memo alone is refused", () => {
  assert.equal(decodeBurial(wire([getTransferSolInstruction({ source: owner, destination: OTHER, amount: 1n }) as Instruction, memo()])).ok, false);
});
test("a foreign memo is refused", () => {
  assert.equal(decodeBurial(wire([...base(), burn(), close(), memo("hello")])).ok, false);
});
test("an extreme priority fee is refused", () => {
  assert.equal(decodeBurial(wire([getSetComputeUnitLimitInstruction({ units: 200000 }), getSetComputeUnitPriceInstruction({ microLamports: 10_000_000n }), burn(), close(), memo()])).ok, false);
});
test("verifyAll checks the fee payer and the expected accounts", () => {
  const w = wire([...base(), burn(), close(), memo()]);
  assert.equal(verifyAll([w], OWNER, [ACCT]).ok, true);
  assert.equal(verifyAll([w], OTHER, [ACCT]).ok, false);
  assert.equal(verifyAll([w], OWNER, [MINT]).ok, false);
});
