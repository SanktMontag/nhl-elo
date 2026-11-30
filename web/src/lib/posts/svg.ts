// Small SVG helpers for the post cards: brand colours, the mark, header and footer, text that fits its width.
// Text width is estimated (no layout engine), so long strings are shrunk with fit() rather than wrapped.

export const C = {
  ice: "#F5F8FB", ink: "#13202F", text2: "#3B4752", grey: "#5F6B76", greyMark: "#6B7782", line: "#DCE2E8",
  zone: "#C9D0D7", mid: "#8A949E", blue: "#1D5FD1", red: "#C8252C", white: "#FFFFFF",
};
export const HEAD = "Barlow Semi Condensed";
export const BODY = "Barlow";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Rough text width in px: average advance per character for the two families, by weight. */
export function width(s: string, size: number, family = BODY, weight = 400): number {
  const per = family === HEAD ? (weight >= 700 ? 0.5 : 0.47) : weight >= 600 ? 0.54 : 0.5;
  let w = 0;
  for (const ch of s) w += /[ .,:;'!|·]/.test(ch) ? 0.28 : /[MWmw—–]/.test(ch) ? 0.8 : /[0-9]/.test(ch) ? 0.55 : 1;
  return w * size * per;
}

/** The largest size up to `size` at which `s` fits in `max` px. */
export const fit = (s: string, max: number, size: number, family = BODY, weight = 400) =>
  Math.max(10, Math.min(size, Math.floor(size * (max / Math.max(width(s, size, family, weight), 1)))));

export function text(x: number, y: number, s: string, o: { size: number; family?: string; weight?: number; fill?: string; anchor?: "start" | "middle" | "end"; max?: number } ) {
  const family = o.family ?? BODY, weight = o.weight ?? 400;
  const size = o.max ? fit(s, o.max, o.size, family, weight) : o.size;
  return `<text x="${x}" y="${y}" font-family="${family}" font-weight="${weight}" font-size="${size}" fill="${o.fill ?? C.ink}" text-anchor="${o.anchor ?? "start"}">${esc(s)}</text>`;
}

/** Several runs on one line (e.g. a bold word inside a sentence), as tspans so the renderer does the spacing. */
export function runs(x: number, y: number, parts: { s: string; weight?: number; fill?: string; family?: string }[], size: number) {
  const spans = parts.filter((p) => p.s).map((p) =>
    `<tspan font-family="${p.family ?? BODY}" font-weight="${p.weight ?? 400}" fill="${p.fill ?? C.ink}">${esc(p.s)}</tspan>`).join("");
  return `<text x="${x}" y="${y}" font-size="${size}" xml:space="preserve">${spans}</text>`;
}

export function mark(x: number, y: number, w = 40) {
  const k = w / 64;
  return `<g transform="translate(${x},${y}) scale(${k})">
    <rect x="1" y="1" width="62" height="38" rx="9" fill="${C.white}" stroke="${C.ink}" stroke-width="2"/>
    <rect x="19" y="2" width="26" height="36" fill="${C.zone}"/>
    <rect x="14" y="2" width="5" height="36" fill="${C.blue}"/><rect x="45" y="2" width="5" height="36" fill="${C.blue}"/>
    <rect x="31.25" y="2" width="1.5" height="36" fill="${C.red}"/></g>`;
}

/** Mark + wordmark on the left, a kicker on the right. */
export function header(W: number, pad: number, kicker: string) {
  return mark(pad, pad, 40)
    + `<text x="${pad + 50}" y="${pad + 21}" font-family="${HEAD}" font-weight="600" font-size="24" fill="${C.ink}">Grey <tspan fill="${C.greyMark}">Area</tspan></text>`
    + text(W - pad, pad + 19, kicker, { size: 16, fill: C.grey, anchor: "end" });
}

export function footer(W: number, H: number, pad: number, note: string) {
  return `<line x1="${pad}" x2="${W - pad}" y1="${H - pad - 22}" y2="${H - pad - 22}" stroke="${C.line}" stroke-width="1"/>`
    + text(pad, H - pad, note, { size: 13, fill: C.grey, max: W - 2 * pad - 190 })
    + text(W - pad, H - pad, "greyareahockey.com", { size: 13, fill: C.grey, anchor: "end" });
}

export const svg = (W: number, H: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${C.ice}"/>${body}</svg>`;

export const signed = (v: number, d = 1) => {
  const s = Math.abs(v).toFixed(d);
  return Number(s) === 0 ? s : `${v > 0 ? "+" : "−"}${s}`;
};
export const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
export const day = (iso: string, long = false) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US",
  { weekday: long ? "long" : "short", month: "short", day: "numeric", timeZone: "UTC" });
