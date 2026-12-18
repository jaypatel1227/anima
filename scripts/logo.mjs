// Anima mark: two overlapping translucent orbs (inhale / exhale) whose
// overlap is a bright lens, an echo of the breathing background. Hand-built
// on a 64-unit grid; every icon and the in-app mark come from this file.
export const BG = "#09090C";

/** Mark only (transparent), drawn in a 64×64 box. `id` keeps gradient ids unique. */
export function markSvgInner(id = "a") {
  // Orb A (periwinkle, lower-left, larger) and orb B (ice-teal, rising upper-right).
  const A = { x: 27.5, y: 36, r: 19 };
  const B = { x: 42.5, y: 21.5, r: 12.5 };
  return `
  <defs>
    <linearGradient id="${id}ga" x1="0.15" y1="0.1" x2="0.85" y2="0.95">
      <stop offset="0" stop-color="#B9C0FF"/><stop offset="1" stop-color="#6F78F2"/>
    </linearGradient>
    <linearGradient id="${id}gb" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#B8EEF5"/><stop offset="1" stop-color="#4FB4CC"/>
    </linearGradient>
    <linearGradient id="${id}gl" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DCE6FF"/>
    </linearGradient>
    <radialGradient id="${id}hi" cx="0.32" cy="0.28" r="0.75">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.35"/><stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${id}sh" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0.7" stop-color="#1A1F66" stop-opacity="0"/><stop offset="1" stop-color="#1A1F66" stop-opacity="0.35"/>
    </radialGradient>
    <clipPath id="${id}ca"><circle cx="${A.x}" cy="${A.y}" r="${A.r}"/></clipPath>
  </defs>
  <circle cx="${A.x}" cy="${A.y}" r="${A.r}" fill="url(#${id}ga)"/>
  <circle cx="${A.x}" cy="${A.y}" r="${A.r}" fill="url(#${id}sh)"/>
  <circle cx="${A.x}" cy="${A.y}" r="${A.r}" fill="url(#${id}hi)"/>
  <circle cx="${B.x}" cy="${B.y}" r="${B.r}" fill="url(#${id}gb)" fill-opacity="0.92"/>
  <circle cx="${B.x}" cy="${B.y}" r="${B.r}" fill="url(#${id}hi)"/>
  <circle cx="${B.x}" cy="${B.y}" r="${B.r}" fill="url(#${id}gl)" clip-path="url(#${id}ca)"/>
  <circle cx="${B.x}" cy="${B.y}" r="${B.r - 0.6}" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1.2"
    stroke-dasharray="22 200" transform="rotate(-150 ${B.x} ${B.y})" stroke-linecap="round"/>
  <circle cx="${A.x}" cy="${A.y}" r="${A.r - 0.6}" fill="none" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="1.2"
    stroke-dasharray="20 200" transform="rotate(-160 ${A.x} ${A.y})" stroke-linecap="round"/>`;
}

export function markSvg(size = 64) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${markSvgInner("m")}\n</svg>`;
}

/** App icon: mark on the dark base with a faint glow. scale = mark size / canvas. */
export function iconSvg(size, scale, radius = 0) {
  const s = size * scale;
  const o = (size - s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="glow" cx="0.5" cy="0.45" r="0.6">
      <stop offset="0" stop-color="#6C78FF" stop-opacity="0.28"/><stop offset="1" stop-color="#6C78FF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="${BG}"/>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#glow)"/>
  <g transform="translate(${o} ${o}) scale(${s / 64})">${markSvgInner("i")}</g>
</svg>`;
}
