import { fetchText, useLoad } from "../data";

export interface Post { slug: string; title: string; summary: string; date: string; draft: boolean; html: string }

// blog.json starts with "[", so fetchText's missing-file check applies to it as to the CSVs
export const useBlog = () => useLoad("blog", async () => JSON.parse(await fetchText("blog.json")) as Post[]);
