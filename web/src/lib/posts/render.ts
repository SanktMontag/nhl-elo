/** The same renderer as the nightly build (resvg), in WebAssembly, loaded only when a card is drawn in the browser. */
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"];

export type Renderer = { render: (svg: string) => Uint8Array;
  /** The picture as raw RGBA, for video frames: skips making and reading a PNG. */
  pixels: (svg: string) => { data: Uint8Array; width: number; height: number } };
let renderer: Promise<Renderer> | null = null;
export function getRenderer(): Promise<Renderer> {
  renderer ??= (async () => {
    const [{ initWasm, Resvg }, wasm] = await Promise.all([
      import("@resvg/resvg-wasm"), import("@resvg/resvg-wasm/index_bg.wasm?url").then((m) => m.default),
    ]);
    await initWasm(fetch(wasm));
    const fontBuffers = await Promise.all(FONTS.map((f) => fetch(`/fonts/${f}.ttf`).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b))));
    // Free the WebAssembly memory after each picture: a video draws hundreds.
    const draw = <T,>(svg: string, read: (image: { asPng(): Uint8Array; pixels: Uint8Array; width: number; height: number }) => T): T => {
      const r = new Resvg(svg, { font: { fontBuffers, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } });
      try { const image = r.render(); try { return read(image); } finally { image.free(); } } finally { r.free(); }
    };
    return {
      render: (svg: string) => draw(svg, (i) => i.asPng()),
      pixels: (svg: string) => draw(svg, (i) => ({ data: i.pixels, width: i.width, height: i.height })),
    };
  })();
  return renderer;
}

