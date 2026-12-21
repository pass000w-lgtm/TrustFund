import { landscape } from "./art";
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
const poster = (
  sky,
  scene,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 420">
<defs><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".45" numOctaves="3"/></filter><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>
<rect width="900" height="420" fill="url(#sky)"/>${scene}
<rect width="100%" height="100%" filter="url(#grain)" opacity=".22" style="mix-blend-mode:multiply"/></svg>`;
function sea() {
  return poster(
    ["#76c8cc", "#fef6c9"],
    `
<circle cx="330" cy="133" r="75" fill="#fff4cd"/>
<path d="M0 158L160 135 290 180 502 146 680 166 900 131V240H0" fill="#82b9b5"/>
<path d="M0 194H900V420H0" fill="#318a99"/>
${repeat(36, (i) => `<path d="M${(i * 123) % 835} ${204 + ((i * 23) % 200)}h${20 + i * 3}" stroke="#b9f2e1" stroke-width="4" opacity=".6"/>`)}
<path d="M396 310L488 266 527 211 614 187 665 209 734 170 900 145V420H595Z" fill="#144c5a"/>
<path d="M479 268L527 211 614 187 665 209 734 170 900 145V193L773 206L699 251L589 229Z" fill="#528061"/>
<g transform="translate(605 40)"><path d="M-21 0h42l11 159h-64Z" fill="#fff6da"/><path d="M-24 41h48l4 43h-56Z" fill="#d95036"/><path d="M-32 0h64l-32 -27Z" fill="#214052"/><path d="M-9 109h18v48h-18Z" fill="#214052"/></g>
<path d="M0 329Q117 257 233 343T498 350Q582 319 695 355L900 308V420H0" fill="#74c9bc"/><path d="M0 361Q158 301 299 383T766 367L900 302V420H0" fill="#155668"/>
<path d="M140 96q18 -4 26 9q9 -19 28 -17M210 59q12 0 18 8q6 -9 22 -10M186 139q12 -7 22 4q12 -11 20 -8" stroke="#15455a" stroke-width="5" fill="none"/>`,
  );
}
function pottery() {
  return poster(
    ["#df956f", "#f6d1a0"],
    `
<circle cx="398" cy="146" r="111" fill="#ffe2a6"/>
<path d="M0 0H128V420H0ZM740 0H900V420H740Z" fill="#b6583d"/>
<path d="M0 330H900V420H0Z" fill="#9e4634"/><ellipse cx="429" cy="360" rx="295" ry="33" fill="#6f3128"/>
<g stroke="#274c43" stroke-width="6" fill="none"><path d="M300 243Q245 110 101 33M300 265Q294 126 370 2"/></g>
${repeat(7, (i) => `<ellipse cx="${142 + i * 21}" cy="${39 + i * 21}" rx="14" ry="43" fill="#214c40" transform="rotate(${i % 2 ? 12 : -80} ${142 + i * 21} ${39 + i * 21})"/>`)}
<path d="M247 117H356Q328 175 398 223Q446 279 373 352H232Q170 287 210 225Q274 160 247 117" fill="#f3ddb6"/><ellipse cx="301" cy="117" rx="55" ry="10" fill="#9d583e"/>
<path d="M200 253Q276 283 412 251L413 276Q313 316 195 276" fill="#c66642"/>
<path d="M393 217Q481 162 498 90H568Q564 177 655 226Q693 277 632 352H429Q376 323 393 217" fill="#2e5a50"/>
<ellipse cx="533" cy="91" rx="36" ry="9" fill="#122f2d"/>
${repeat(4, (i) => `<path d="M398 ${228 + i * 13}Q519 ${264 + i * 13} 656 ${231 + i * 13}" fill="none" stroke="#e0bc85" stroke-width="4"/>`)}
<path d="M530 283H770Q743 361 690 377H600Q556 361 530 283" fill="#df744b"/><ellipse cx="650" cy="283" rx="120" ry="17" fill="#ffe3bb"/>`,
  );
}
function night() {
  return poster(
    ["#181f4a", "#6877af"],
    `
${repeat(170, (i) => `<circle cx="${(i * 491) % 900}" cy="${(i * i * 13) % 336}" r="${(i % 3) + 1}" fill="#fff3ce"/>`)}
<circle cx="659" cy="114" r="66" fill="#ffda90"/><circle cx="630" cy="94" r="66" fill="#262d5a"/>
<path d="M0 300L148 224 285 288 421 271 582 306 712 202 900 236V420H0" fill="#2c4161"/>
<path d="M0 330Q224 234 435 331T900 286V420H0" fill="#152540"/>
<g transform="translate(430 223)" stroke="#08192b" stroke-width="18" fill="#e4a86f"><path d="M0 0L-83 158M0 0L86 158M0 0V175"/><g transform="rotate(-29)"><rect x="-140" y="-61" width="263" height="68" rx="11"/><path d="M-173 -27H-140M120 -81V26M23 -60V9"/></g></g>`,
  );
}
function garden() {
  return poster(
    ["#86b39d", "#dfdaa8"],
    `
<circle cx="416" cy="219" r="153" fill="#f7e2a5"/>
${repeat(
  16,
  (
    i,
  ) => `<g transform="translate(${42 + 55 * i} ${240 + Math.sin(i * 5) * 100})"><path d="M0 0Q45 85 0 325" fill="none" stroke="#1c5646" stroke-width="10"/>
${repeat(9, (j) => `<ellipse transform="rotate(${j * 40})" cy="36" rx="18" ry="35" fill="${["#e66b45", "#fff0b7", "#e9ad37"][i % 3]}"/>`)}<circle r="24" fill="#713d27"/></g>`,
)}
${repeat(27, (i) => `<ellipse cx="${i * 38}" cy="418" rx="33" ry="${50 + 39 * (i % 3)}" transform="rotate(${i % 2 ? 40 : -40} ${i * 38} 418)" fill="${i % 2 ? "#125543" : "#367358"}"/>`)}`,
  );
}
function film() {
  return poster(
    ["#51335e", "#ec7953"],
    `
<circle cx="331" cy="143" r="96" fill="#ffcb75"/><path d="M0 212H900V420H0Z" fill="#392843"/>
${repeat(17, (i) => `<rect x="${i * 55}" y="${151 + Math.cos(i) * 77}" width="54" height="340" fill="${i % 2 ? "#30263c" : "#4a314c"}"/>`)}
<path d="M193 153L690 105V420H193Z" fill="#a24547"/>
<path d="M215 174L668 133V420H215Z" fill="#282337"/>
<path d="M142 212L736 168V283L142 312Z" fill="#f1c27e" stroke="#dc5440" stroke-width="14"/>
${repeat(15, (i) => `<circle cx="${161 + i * 39}" cy="${213 - i * 2.9}" r="5" fill="#fff4ae"/>`)}
<text x="260" y="279" font-size="65" font-weight="bold" font-family="serif" letter-spacing="13" fill="#582738" transform="rotate(-4 260 279)">CINEMA</text>
${repeat(4, (i) => `<rect x="${254 + i * 98}" y="326" width="76" height="121" fill="#f8a45e"/>`)}`,
  );
}
const covers = [
  null,
  () =>
    landscape(1129).replace(
      "<svg ",
      '<svg xmlns="http://www.w3.org/2000/svg" ',
    ),
  sea,
  pottery,
  night,
  garden,
  film,
  library,
];
const cache = new Map();
export const validCID = (cid) => /^b[a-z2-7]{40,99}$/.test(cid);
export function cover(id, profile) {
  const index = covers[id] ? id : [1, 6, 5, 3, 4, 2][profile.category] || 1;
  if (!cache.has(index))
    cache.set(
      index,
      "data:image/svg+xml;charset=utf-8," + encodeURIComponent(covers[index]()),
    );
  const src = validCID(profile.coverCID)
    ? "/files/" + profile.coverCID
    : cache.get(index);
  return `<img class="picture" alt="" src="${src}">`;
}
document.addEventListener(
  "error",
  (e) => {
    if (e.target.matches?.("img.picture"))
      e.target.replaceWith(document.createTextNode("本地封面未載入"));
  },
  true,
);
function library() {
  return poster(
    ["#6abab9", "#ffedb8"],
    `<circle cx="589" cy="108" r="77" fill="#fff4c6"/>
 <path d="M0 221L109 189 201 203 294 181 447 224 705 184 809 209 900 162V420H0" fill="#589390"/>
 <path d="M0 240H900V420H0" fill="#23737e"/>
 ${repeat(24, (i) => `<path d="M${(i * 219) % 841} ${250 + ((i * 27) % 110)}h64" stroke="#8cd5c2" stroke-width="5"/>`)}
 <path d="M0 326L900 308V420H0" fill="#dba667"/>
 <ellipse cx="458" cy="364" rx="324" ry="24" fill="#a5734e"/>
 <rect x="170" y="108" width="410" height="228" fill="#d45738" rx="27"/>
 <path d="M565 150H666Q685 151 698 179L736 248Q776 257 776 278V331H565" fill="#d45738"/>
 <path d="M599 172H668L702 241H599Z" fill="#19474a"/>
 <path d="M170 270H775V301H170Z" fill="#f7d58a"/>
 <rect x="202" y="144" width="343" height="126" fill="#663831"/>
 <path d="M179 143L207 90H540L569 143Z" fill="#f1a23d"/>
 ${repeat(6, (i) => `<path d="M${207 + i * 55} 90h28l${(i - 3) * 7} 53h-32Z" fill="#fff0cc"/>`)}
 ${repeat(2, (j) => repeat(22, (i) => `<rect x="${211 + 15 * i}" y="${171 + j * 58 + (i % 3) * 5}" width="14" height="${38 - (i % 3) * 5}" fill="${["#548e86", "#f5c583", "#de633c", "#fff4ce", "#80bcbc"][i % 5]}"/>`))}
 <path d="M202 210H545" stroke="#f9d394" stroke-width="6"/>
 ${[276, 662].map((x) => `<circle cx="${x}" cy="330" r="50" fill="#213b3a"/><circle cx="${x}" cy="330" r="24" fill="#f6e0b0"/>`).join("")}
 <path d="M209 54q21 0 32 13q14 -19 36 -18M303 39q15 -1 24 11q10 -18 30 -17" stroke="#184952" stroke-width="5" fill="none"/>`,
  );
}
