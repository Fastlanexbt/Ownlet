"use client";
// Who each gift is for, as the sender typed it. Kept only in the sender's browser; never on chain.
const KEY = "ownlet.giftNames";
export function giftName(id: number): string | undefined {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}")[id]; } catch { return undefined; }
}
export function setGiftName(id: number, name: string) {
  if (!name.trim()) return;
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    m[id] = name.trim().slice(0, 60);
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch { /* storage full or blocked */ }
}
