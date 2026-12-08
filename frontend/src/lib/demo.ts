/** Ready-made example lesson (water cycle) so a new user can try the app
 * before photographing anything. Files live in public/demo; audio is served
 * by the backend from /static/demo. Opening it does not count as an adapted page. */
import type { AdaptationResponse } from "./api";
import type { Lang } from "./i18n";

export const DEMO_IDS = new Set([
  "d3e0a1b2-0000-4000-8000-000000000001",
  "d3e0a1b2-0000-4000-8000-000000000002",
]);

export async function loadDemo(lang: Lang): Promise<AdaptationResponse> {
  const response = await fetch(`/demo/water-${lang}.json`);
  if (!response.ok) throw new Error(`demo ${response.status}`);
  return (await response.json()) as AdaptationResponse;
}
