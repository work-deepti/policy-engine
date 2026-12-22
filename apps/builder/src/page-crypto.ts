// A page doesn't need a real fingerprint of the rules, only one that changes
// when they do. The service makes the real one when a release goes live.
export function createHash() {
  let a = 0x811c9dc5, b = 0x1b873593;
  const it = {
    update(s: string) { for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 13); } return it; },
    digest: () => [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join(""),
  };
  return it;
}
