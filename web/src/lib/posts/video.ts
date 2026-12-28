// Turns a list of SVG frames into an H.264 MP4 in the browser: each frame is drawn with the cards' renderer (resvg),
// encoded with WebCodecs (Chrome, Edge, Safari 16.4+ incl. iPhone) and muxed with mp4-muxer. No server involved.

import { getRenderer } from "./render";

/** Whether this browser can make a video here. */
export const canMakeVideo = () => typeof window !== "undefined" && "VideoEncoder" in window && "VideoFrame" in window;

// High, then Main, then Baseline profile; all level 4.0 (enough for 1080 × 1920 at 30 fps)
const CODECS = ["avc1.640028", "avc1.4d0028", "avc1.420028"];

export async function makeVideo(frames: { count: number; svg: (i: number) => string }, w: number, h: number, fps: number,
  onProgress?: (done: number, total: number) => void, cancelled?: () => boolean): Promise<Blob> {
  if (!canMakeVideo()) throw new Error("this browser can't make videos (it needs WebCodecs: recent Chrome, Edge or Safari)");
  const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
  let config: VideoEncoderConfig | null = null;
  for (const codec of CODECS) {
    const c: VideoEncoderConfig = { codec, width: w, height: h, bitrate: 4_000_000, framerate: fps, avc: { format: "avc" } };
    if ((await VideoEncoder.isConfigSupported(c).catch(() => ({ supported: false }))).supported) { config = c; break; }
  }
  if (!config) throw new Error("this browser can't encode H.264 video");
  const r = await getRenderer();
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: "avc", width: w, height: h, frameRate: fps }, fastStart: "in-memory" });
  let failure: Error | null = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e as Error; } });
  let bmp: ImageBitmap | null = null, drawn = "";   // a frame that looks like the one before is encoded again, not drawn again
  try {
  enc.configure(config);
  const us = 1_000_000 / fps;
  for (let i = 0; i < frames.count; i++) {
    if (failure) throw failure;
    if (cancelled?.()) throw new Error("cancelled");
    const s = frames.svg(i);
    if (!bmp || s !== drawn) {
      const p = r.pixels(s);   // the cards' background is opaque, so premultiplied alpha makes no difference
      bmp?.close();
      bmp = await createImageBitmap(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height));
      drawn = s;
    }
    const frame = new VideoFrame(bmp, { timestamp: Math.round(i * us), duration: Math.round(us) });
    enc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    while (enc.encodeQueueSize > 4) await new Promise((res) => setTimeout(res, 5));   // keep memory flat on phones
    if (i % 4 === 0) { onProgress?.(i + 1, frames.count); await new Promise((res) => setTimeout(res, 0)); }
  }
  await enc.flush();
  if (failure) throw failure;
  } finally {
    bmp?.close();
    if (enc.state !== "closed") enc.close();   // also on failure, so a retry starts clean
  }
  muxer.finalize();
  onProgress?.(frames.count, frames.count);
  return new Blob([target.buffer], { type: "video/mp4" });
}
