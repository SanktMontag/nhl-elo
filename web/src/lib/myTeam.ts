// The reader's own team, remembered on this device (one setting, like the confidence level).

const KEY = "greyarea:team";
const listeners = new Set<() => void>();
let team: string | null = (() => {
  try { return globalThis.localStorage?.getItem(KEY) ?? null; } catch { return null; }
})();

export const getTeam = () => team;
export function setTeam(code: string | null) {
  team = code;
  try {
    if (code) globalThis.localStorage?.setItem(KEY, code); else globalThis.localStorage?.removeItem(KEY);
  } catch { /* storage unavailable: keep it for this visit only */ }
  listeners.forEach((f) => f());
}
export function subscribeTeam(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
