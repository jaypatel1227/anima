// Generates PWA icons from the Anima mark (scripts/logo.mjs) using sharp.
// Maskable icons keep the mark inside the 80% safe zone (mark ≈ 52% of canvas).
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
import { iconSvg, markSvg } from "./logo.mjs";

mkdirSync("public/icons", { recursive: true });
const out = async (s, file) => {
  const size = Number(s.match(/width="(\d+)"/)[1]);
  await sharp(Buffer.from(s), { density: 288 }).resize(size, size).png().toFile(file);
};
await out(iconSvg(192, 0.72), "public/icons/icon-192.png");
await out(iconSvg(512, 0.72), "public/icons/icon-512.png");
await out(iconSvg(192, 0.52), "public/icons/maskable-192.png");
await out(iconSvg(512, 0.52), "public/icons/maskable-512.png");
await out(iconSvg(180, 0.68), "public/apple-touch-icon.png");
writeFileSync("public/favicon.svg", iconSvg(64, 0.86, 14));
writeFileSync("public/anima-mark.svg", markSvg(64));
console.log("icons written");
