import { track } from "hardal";

export async function serverTrack() {
  return track("ssr_probe");
}
