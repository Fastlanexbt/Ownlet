"use client";
// What the sender typed about each gift: who it's for, and the note before it was sealed.
// Kept only in the sender's browser; never on chain. Keys: "12" for gift #12, "d3" for group gift #3.
const KEY = "ownlet.giftNames";
export interface GiftMeta { name?: string; note?: string }
function all(): Record<string, string | GiftMeta> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
}
export function giftMeta(key: string | number): GiftMeta {
  const v = all()[String(key)];
  return typeof v === "string" ? { name: v } : v ?? {};
}
export const giftName = (id: number) => giftMeta(id).name;
export function setGiftMeta(key: string | number, m: GiftMeta) {
  const name = m.name?.trim().slice(0, 60), note = m.note?.trim();
  if (!name && !note) return;
  try {
    const a = all();
    a[String(key)] = { ...(name ? { name } : {}), ...(note ? { note } : {}) };
    localStorage.setItem(KEY, JSON.stringify(a));
  } catch { /* storage full or blocked */ }
}
