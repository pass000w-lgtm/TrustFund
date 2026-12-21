// Original procedural landscape. Each layer uses a repeatable seed.
export function landscape(seed) {
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
  const ridge = (a, color, trees = 0) => {
    let path = "M0 420",
      forest = "";
    for (let x = 0; x <= 900; x += 3) {
      const pos = (x / 900) * (a.length - 1),
        i = Math.floor(pos),
        f = pos - i;
      const y =
        a[i] * (1 - f) +
        (a[i + 1] || 0) * f +
        Math.sin(x / 14) * 4 +
        Math.sin(x / 6) * 2 +
        rand() * 5;
      path += " L" + x + " " + y.toFixed(1);
      if (trees) forest += pine(x, y + 6, (0.1 + rand()) * trees, color);
    }
    return '<path fill="' + color + '" d="' + path + ' V420Z"/>' + forest;
  };
  function pine(x, y, h, c) {
    return `<g transform="translate(${x} ${y}) scale(${h / 100})" fill="${c}"><path d="M-2 0V-14L-19 -11L-10 -26L-17 -24L-8 -42L-14 -40L-6 -60L-10 -57L0 -100L10 -57L6 -60L14 -40L8 -42L17 -24L10 -26L19 -11L2 -14V0Z"/></g>`;
  }
  return `<svg viewBox="0 0 900 420" preserveAspectRatio="xMidYMid slice" role="img" aria-label="夕陽下層疊的山巒與松林">
  <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#f3b879"/><stop offset=".55" stop-color="#ffe4af"/></linearGradient>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".52" numOctaves="3" stitchTiles="stitch"/></filter></defs>
  <path fill="url(#sky)" d="M0 0H900V420H0Z"/><circle cx="598" cy="124" r="74" fill="#fff0c4"/>
  ${many(20, () => `<ellipse cx="${rand() * 900}" cy="${rand() * 185}" rx="${rand() * 120}" ry="${rand() * 3}" fill="#fff5cf" opacity=".36"/>`)}
  ${ridge([100, 94, 145, 114, 158, 144, 170, 127, 92, 116, 77], "#dd9763")}
  ${ridge([105, 135, 104, 145, 185, 154, 178, 215, 155, 142, 122, 85], "#b07c58")}
  ${ridge([132, 161, 208, 186, 212, 232, 198, 171, 137, 155], "#808266", 8)}
  ${ridge([120, 176, 189, 231, 265, 237, 249, 209, 228, 184], "#4f7566", 14)}
  ${ridge([171, 198, 259, 265, 306, 286, 260, 207, 179], "#285951", 27)}
  ${ridge([222, 263, 289, 318, 363, 332, 300, 271, 237], "#123e39", 55)}
  ${ridge([273, 296, 359, 392, 411, 371, 333, 297], "#092f2c", 68)}
  ${many(17, (i) => pine(i < 10 ? i * 23 : 900 - (i - 10) * 22, 450, 190 + rand() * 160 - Math.abs(i < 10 ? i : i - 10) * 20, "#082925"))}
  ${many(6, (i) => `<path d="M0 0Q8 -1 13 6Q17 -2 28 -3Q17 1 13 10Q8 3 0 0" transform="translate(${310 + i * 27} ${85 + Math.sin(i) * 18 - i * 4}) scale(${0.35 + rand() * 0.55})" fill="#283e31"/>`)}
  <rect width="100%" height="100%" filter="url(#grain)" opacity=".19" style="mix-blend-mode:multiply"/></svg>`;
}
