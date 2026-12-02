/** The same renderer as the nightly build (resvg), in WebAssembly, loaded only when a card is drawn in the browser. */
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"];

export type Renderer = { render: (svg: string) => Uint8Array };
let renderer: Promise<Renderer> | null = null;
export function getRenderer(): Promise<Renderer> {
  renderer ??= (async () => {
    const [{ initWasm, Resvg }, wasm] = await Promise.all([
      import("@resvg/resvg-wasm"), import("@resvg/resvg-wasm/index_bg.wasm?url").then((m) => m.default),
    ]);
    await initWasm(fetch(wasm));
    const fontBuffers = await Promise.all(FONTS.map((f) => fetch(`/fonts/${f}.ttf`).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b))));
    return {
      render: (svg: string) => new Resvg(svg, { font: { fontBuffers, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng(),
    };
  })();
  return renderer;
}

