// A key the app derives from the machine it runs on: stable across reinstalls, unique enough
// per machine and user, and formatted so the gateway can tell it from a hand-made invite key.
// The raw UIDs never leave the machine — only the derived key is sent, once, to register.
import { createHash } from "node:crypto";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567"; // RFC 4648 base32, lowercase

/** The shape of a machine-derived key, e.g. "enc-abcde-fghij-klmno-pqrst". */
export const MACHINE_KEY_PATTERN = /^enc-[a-z2-7]{5}(?:-[a-z2-7]{5}){3}$/;

export function deriveMachineKey(parts: string[]): string {
  // sha256 of the UIDs, then the first 100 bits as 20 base32 characters, in four groups.
  const digest = createHash("sha256").update(parts.join("\n")).digest();
  let bits = "";
  for (const byte of digest) bits += byte.toString(2).padStart(8, "0");
  let chars = "";
  for (let i = 0; i < 20; i++) chars += ALPHABET[parseInt(bits.slice(i * 5, i * 5 + 5), 2)];
  return `enc-${chars.slice(0, 5)}-${chars.slice(5, 10)}-${chars.slice(10, 15)}-${chars.slice(15, 20)}`;
}
