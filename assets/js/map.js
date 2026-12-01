/* johnmola.com map engine
   Draws the topo background on every page. On pages with a flight track (home, speaking) it also
   draws the route, one wildflower per section, the overview inset, the sticky route bar, and the bee.
   Each page describes its sections in <script id="map-config" type="application/json">:
     {"order": [["about","About"], ...], "kinds": {"about": ["cone","#b0368a"], ...}}
   Flower kinds: cone, sun, aster, lupine, monarda, clover. */
{
  const map = document.getElementById("map");
  if (map) {
    const cfgEl = document.getElementById("map-config");
    const cfg = cfgEl ? JSON.parse(cfgEl.textContent) : {order: [], kinds: {}};
    const topo = document.getElementById("topo");
    const track = document.getElementById("track");
    const full = !!track;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, len = 0, fixes = [];

    // seeded random so the map looks the same on every visit
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    // Topo background: one smooth elevation surface, traced into evenly spaced contour lines
    // (marching squares), so lines never cross. Every fifth line is a darker index contour,
    // and the highest ground gets a faint vegetation tint.
    const cssColor = name => {
      const probe = document.createElement("i");
      probe.style.cssText = `position:absolute;visibility:hidden;color:var(${name})`;
      document.body.appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    };
    const drawTopo = () => {
      if (!W || !H) return;
      seed = 7;
      const hills = [];
      const count = Math.max(6, Math.round(W * H / 160000));
      for (let i = 0; i < count; i++) {
        const sx = 140 + rnd() * 260, sy = sx * (.6 + rnd() * .8);
        hills.push({x: rnd() * W, y: rnd() * H, a: (rnd() < .72 ? 1 : -.7) * (.6 + rnd()), sx: 2 * sx * sx, sy: 2 * sy * sy});
      }
      const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
      const elev = (x, y) => {
        let h = .18 * Math.sin(x / 310 + ph[0]) * Math.cos(y / 270 + ph[1]) + .1 * Math.sin((x + y) / 190 + ph[2]);
        for (const k of hills) { const dx = x - k.x, dy = y - k.y; h += k.a * Math.exp(-(dx * dx / k.sx + dy * dy / k.sy)); }
        return h;
      };
      const cell = 8, cols = Math.ceil(W / cell) + 1, rows = Math.ceil(H / cell) + 1;
      const g = new Float32Array(cols * rows);
      let lo = Infinity, hi = -Infinity;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const v = elev(c * cell, r * cell); g[r * cols + c] = v;
        if (v < lo) lo = v; if (v > hi) hi = v;
      }
      const step = (hi - lo) / 30;
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 16000 / H);
      topo.width = Math.round(W * dpr); topo.height = Math.round(H * dpr);
      const ctx = topo.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // vegetation tint on the higher ground, drawn small and scaled up so the edges stay soft
      const veg = document.createElement("canvas");
      veg.width = cols; veg.height = rows;
      const vctx = veg.getContext("2d"), img = vctx.createImageData(cols, rows);
      const vegAt = lo + (hi - lo) * .56;
      for (let i = 0; i < g.length; i++) if (g[i] > vegAt) { img.data[i * 4 + 3] = Math.min(255, 150 + (g[i] - vegAt) / (hi - vegAt) * 105); }
      vctx.putImageData(img, 0, 0);
      vctx.globalCompositeOperation = "source-in";
      vctx.fillStyle = cssColor("--veg"); vctx.fillRect(0, 0, cols, rows);
      ctx.imageSmoothingEnabled = true;
      ctx.filter = "blur(5px)";
      ctx.drawImage(veg, 0, 0, cols * cell, rows * cell);
      ctx.filter = "none";

      // contour lines
      const thin = new Path2D(), thick = new Path2D();
      const lerp = (a, b, lv) => (lv - a) / (b - a);
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const tl = g[r * cols + c], tr = g[r * cols + c + 1], br = g[(r + 1) * cols + c + 1], bl = g[(r + 1) * cols + c];
        const mn = Math.min(tl, tr, br, bl), mx = Math.max(tl, tr, br, bl);
        const x = c * cell, y = r * cell;
        for (let n = Math.ceil((mn - lo) / step); lo + n * step < mx; n++) {
          const lv = lo + n * step;
          const pts = [];
          if ((tl < lv) !== (tr < lv)) pts.push([x + lerp(tl, tr, lv) * cell, y]);
          if ((tr < lv) !== (br < lv)) pts.push([x + cell, y + lerp(tr, br, lv) * cell]);
          if ((bl < lv) !== (br < lv)) pts.push([x + lerp(bl, br, lv) * cell, y + cell]);
          if ((tl < lv) !== (bl < lv)) pts.push([x, y + lerp(tl, bl, lv) * cell]);
          const path = n % 5 === 0 ? thick : thin;
          for (let k = 0; k + 1 < pts.length; k += 2) { path.moveTo(pts[k][0], pts[k][1]); path.lineTo(pts[k + 1][0], pts[k + 1][1]); }
        }
      }
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = cssColor("--contour"); ctx.lineWidth = 1; ctx.stroke(thin);
      ctx.strokeStyle = cssColor("--index"); ctx.lineWidth = 1.8; ctx.stroke(thick);
    };
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => drawTopo());

    if (!full) {
      const ro = new ResizeObserver(() => { W = map.clientWidth; H = map.scrollHeight; drawTopo(); });
      ro.observe(map);
    } else {
      const ghost = document.getElementById("ghost");
      const trackSvg = document.getElementById("trackSvg");
      const beeSvg = document.getElementById("beeSvg");
      const bee = document.getElementById("bee");
      const pingsG = document.getElementById("pings");
      const flowersG = document.getElementById("flowers");
      const kinds = cfg.kinds, order = cfg.order;

      // pixel bumble bee with a rusty patch
      const art = ["......ww.ww.....", ".....wwwwwww....", "......wwwww.....", "...kkyyyykkyy...", ".kkkyyyyokkyyy..", "kkekyyyookkyyyk.", "kkkkyyyyokkyyyk.", ".kkkyyyykkkyyk..", "...kkyyyykkyy...", "....k..k..k....."];
      const pal = {k: "#12181b", y: "#f2c200", o: "#c65a1e", w: "#d4ecff", e: "#fff"};
      bee.innerHTML = `<g transform="translate(-24,-15) scale(3)">` + art.flatMap((r, y) => [...r].map((c, x) => pal[c] ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${pal[c]}"/>` : "")).join("") + "</g>";

      const R = n => n.toFixed(2);
      const head = (kind, c, s) => {
        let g = "";
        if (kind === "cone" || kind === "sun" || kind === "aster") {
          const n = kind === "aster" ? 18 : kind === "sun" ? 16 : 12, pl = kind === "aster" ? 15 : 24, pw = kind === "aster" ? 3.2 : 7;
          for (let i = 0; i < n; i++) g += `<ellipse cx="0" cy="${-pl * s * .75}" rx="${pw * s}" ry="${pl * s * .55}" fill="${c}" transform="rotate(${i * 360 / n})"/>`;
          g += `<circle r="${(kind === "sun" ? 14 : kind === "cone" ? 11 : 6) * s}" fill="${kind === "sun" ? "#5a3412" : kind === "cone" ? "#c9611a" : "#f2c200"}"/>`;
        } else if (kind === "thistle") {            // Carduus nutans: nodding head, spiny green bracts, purple brush
          g += `<g transform="rotate(-14)">`;
          for (let i = 0; i < 26; i++) {
            const a = (-78 + i * 156 / 25) * Math.PI / 180, r = (22 + (i % 3) * 3) * s;
            g += `<line x1="0" y1="${R(-2 * s)}" x2="${R(Math.sin(a) * r)}" y2="${R(-2 * s - Math.cos(a) * r)}" stroke="${i % 2 ? c : "#d469a9"}" stroke-width="${R(2.4 * s)}" stroke-linecap="round"/>`;
          }
          g += `<ellipse cx="0" cy="${R(-1 * s)}" rx="${R(12 * s)}" ry="${R(4 * s)}" fill="#8a2a6a"/>`;
          g += `<ellipse cx="0" cy="${R(8 * s)}" rx="${R(13 * s)}" ry="${R(11 * s)}" fill="#5f7d3a"/>`;
          for (let row = 0; row < 3; row++) for (let k = -3; k <= 3; k++) {
            const x = k * 4 * s + (row % 2) * 2 * s, y = (3 + row * 5) * s;
            if (Math.abs(x) > (12 - row * 2) * s) continue;
            g += `<path d="M${R(x - 2 * s)} ${R(y)} L${R(x)} ${R(y - 5 * s)} L${R(x + 2 * s)} ${R(y)} Z" fill="#7f9b50" stroke="#3f5a24" stroke-width="${R(.5 * s)}"/>`;
          }
          for (let k = 0; k < 9; k++) {
            const a = (110 + k * 17.5) * Math.PI / 180, x = Math.cos(a) * 13 * s, y = 8 * s + Math.sin(a) * 11 * s;
            g += `<line x1="${R(x)}" y1="${R(y)}" x2="${R(x * 1.35)}" y2="${R(8 * s + (y - 8 * s) * 1.35)}" stroke="#3f5a24" stroke-width="${R(1 * s)}" stroke-linecap="round"/>`;
          }
          g += `</g>`;
        } else if (kind === "bergamot") {    // Monarda fistulosa: ragged pom of lavender two-lipped tubes
          for (let i = 0; i < 6; i++) g += `<ellipse cx="0" cy="${R(-13 * s)}" rx="${R(4 * s)}" ry="${R(9 * s)}" fill="#cdb7c4" transform="rotate(${i * 60 + 30})"/>`;
          for (let i = 0; i < 16; i++) {
            const rot = i * 22.5 + (i % 2) * 6;
            g += `<g transform="rotate(${rot})"><path d="M0 0 Q ${R(5 * s)} ${R(-12 * s)} ${R(2 * s)} ${R(-23 * s)}" stroke="${c}" stroke-width="${R(3.6 * s)}" fill="none" stroke-linecap="round"/>`
              + `<path d="M${R(2 * s)} ${R(-23 * s)} q ${R(-4 * s)} ${R(-3 * s)} ${R(-6 * s)} ${R(1 * s)}" stroke="#a979c9" stroke-width="${R(1.6 * s)}" fill="none" stroke-linecap="round"/></g>`;
          }
          g += `<circle r="${R(8 * s)}" fill="#8b6b7f"/>`;
        } else if (kind === "rabbitbrush") { // Ericameria nauseosa: dome of tiny yellow heads on grey-green twigs
          for (let i = 0; i < 7; i++) { const x = (-15 + i * 5) * s; g += `<path d="M0 ${R(26 * s)} Q ${R(x * .3)} ${R(12 * s)} ${R(x)} ${R(-4 * s)}" stroke="#8a9a7b" stroke-width="${R(1.8 * s)}" fill="none" stroke-linecap="round"/>`; }
          for (let i = 0; i < 6; i++) { const x = (-14 + i * 5.6) * s; g += `<path d="M${R(x * .5)} ${R(12 * s)} l ${R((i % 2 ? 5 : -5) * s)} ${R(-3 * s)}" stroke="#a7b59a" stroke-width="${R(2.2 * s)}" stroke-linecap="round"/>`; }
          seed = 5;
          const pts = [];
          for (let i = 0; i < 46; i++) {
            const a = rnd() * Math.PI, rr = Math.sqrt(rnd());
            pts.push([Math.cos(a) * 21 * rr * s, (-2 - Math.sin(a) * 22 * rr) * s, (2.2 + rnd() * 1.4) * s]);
          }
          pts.sort((p, q) => p[1] - q[1]);
          for (const [x, y, r] of pts) g += `<circle cx="${R(x)}" cy="${R(y)}" r="${R(r)}" fill="${c}" stroke="#b98a10" stroke-width="${R(.5 * s)}"/>`;
        } else if (kind === "echinacea") {  // Echinacea purpurea: long drooping pink petals, spiny orange-brown cone
          for (let i = 0; i < 14; i++) g += `<g transform="rotate(${i * 360 / 14})"><path d="M0 ${R(-9 * s)} C ${R(-6 * s)} ${R(-16 * s)} ${R(-5 * s)} ${R(-26 * s)} 0 ${R(-30 * s)} C ${R(5 * s)} ${R(-26 * s)} ${R(6 * s)} ${R(-16 * s)} 0 ${R(-9 * s)}Z" fill="${c}"/><line x1="0" y1="${R(-11 * s)}" x2="0" y2="${R(-26 * s)}" stroke="#a54a86" stroke-width="${R(.6 * s)}"/></g>`;
          g += `<circle r="${R(12.5 * s)}" fill="#8f3f12"/>`;
          for (let i = 0; i < 44; i++) { const r = Math.sqrt(i / 44) * 11.5 * s, a = i * 2.39996; g += `<circle cx="${R(Math.cos(a) * r)}" cy="${R(Math.sin(a) * r)}" r="${R(1.25 * s)}" fill="${i % 3 ? "#e0741c" : "#f2a33a"}"/>`; }
        } else if (kind === "helianthus") { // Helianthus annuus: two rows of yellow rays, seed-spiral disk
          for (let i = 0; i < 20; i++) g += `<ellipse cx="0" cy="${R(-21 * s)}" rx="${R(5.4 * s)}" ry="${R(10.5 * s)}" fill="#d99a00" transform="rotate(${i * 18 + 9})"/>`;
          for (let i = 0; i < 20; i++) g += `<ellipse cx="0" cy="${R(-20 * s)}" rx="${R(5 * s)}" ry="${R(9.5 * s)}" fill="${c}" transform="rotate(${i * 18})"/>`;
          g += `<circle r="${R(14 * s)}" fill="#4a2a0f"/>`;
          for (let i = 0; i < 70; i++) { const r = Math.sqrt(i / 70) * 13 * s, a = i * 2.39996; g += `<circle cx="${R(Math.cos(a) * r)}" cy="${R(Math.sin(a) * r)}" r="${R(.95 * s)}" fill="${i < 20 ? "#9a6a1e" : "#6e4318"}"/>`; }
        } else if (kind === "cleome") {     // Cleome serrulata: pink four-petal flowers with long sweeping stamens
          const fl = [];
          for (let i = 0; i < 13; i++) { const r = Math.sqrt((i + .5) / 13) * 13 * s, a = i * 2.39996; fl.push([Math.cos(a) * r, Math.sin(a) * r]); }
          for (const [x, y] of fl) {
            const a0 = Math.atan2(y, x);
            for (let k = -1; k <= 1; k++) {
              const a = a0 + k * .35, L = (11 + Math.abs(k) * 2) * s;
              const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L;
              g += `<path d="M${R(x)} ${R(y)} Q ${R(x + Math.cos(a + .3) * L * .6)} ${R(y + Math.sin(a + .3) * L * .6)} ${R(ex)} ${R(ey)}" stroke="#a84d95" stroke-width="${R(.7 * s)}" fill="none"/><circle cx="${R(ex)}" cy="${R(ey)}" r="${R(1 * s)}" fill="#6b8f3a"/>`;
            }
          }
          for (const [x, y] of fl) for (let k = 0; k < 4; k++) g += `<ellipse cx="${R(x)}" cy="${R(y - 3 * s)}" rx="${R(1.9 * s)}" ry="${R(3.2 * s)}" fill="${k % 2 ? c : "#e9a6d8"}" transform="rotate(${k * 90 + 45} ${R(x)} ${R(y)})"/>`;
        } else if (kind === "agastache") {  // Agastache foeniculum: dense tapering purple spike
          g += `<line x1="0" y1="${R(29 * s)}" x2="0" y2="${R(16 * s)}" stroke="#5a7a3a" stroke-width="${R(2.4 * s)}" stroke-linecap="round"/>`;
          for (let i = 0; i < 11; i++) {
            const y = (18 - i * 4.2) * s, w = (8.5 - i * .55) * s;
            for (let j = -2; j <= 2; j++) {
              const x = j * w * .5;
              g += `<circle cx="${R(x)}" cy="${R(y + Math.abs(j) * .8 * s)}" r="${R((2.5 - i * .08) * s)}" fill="${(i + j) % 2 ? "#5d4fb0" : c}"/>`;
            }
            if (i % 2 === 0) g += `<line x1="${R(-w * .9)}" y1="${R(y - 1 * s)}" x2="${R(-w * 1.25)}" y2="${R(y - 3.5 * s)}" stroke="#c7b9f2" stroke-width="${R(.8 * s)}" stroke-linecap="round"/><line x1="${R(w * .9)}" y1="${R(y - 1 * s)}" x2="${R(w * 1.25)}" y2="${R(y - 3.5 * s)}" stroke="#c7b9f2" stroke-width="${R(.8 * s)}" stroke-linecap="round"/>`;
          }
        } else if (kind === "rose") {
          // wild rose: five broad rounded petals, pale centre, ring of yellow stamens
          for (let i = 0; i < 5; i++) g += `<circle cx="0" cy="${-12 * s}" r="${11 * s}" fill="${c}" stroke="#c45a80" stroke-width="${.7 * s}" transform="rotate(${i * 72})"/>`;
          g += `<circle r="${8 * s}" fill="#fbe3ec"/>`;
          for (let i = 0; i < 12; i++) g += `<circle cx="0" cy="${-6 * s}" r="${1.6 * s}" fill="#e0a800" transform="rotate(${i * 30})"/>`;
          g += `<circle r="${3 * s}" fill="#f2c200"/>`;
        } else if (kind === "columbine") {
          // Colorado blue columbine: five violet sepals behind five white petals, yellow centre
          for (let i = 0; i < 5; i++) g += `<ellipse cx="0" cy="${-16 * s}" rx="${6 * s}" ry="${13 * s}" fill="${c}" transform="rotate(${i * 72})"/>`;
          for (let i = 0; i < 5; i++) g += `<ellipse cx="0" cy="${-8 * s}" rx="${4.6 * s}" ry="${8 * s}" fill="#fbf8ff" stroke="${c}" stroke-width="${.6 * s}" transform="rotate(${i * 72 + 36})"/>`;
          g += `<circle r="${4.5 * s}" fill="#f2c200"/>`;
        } else if (kind === "lupine") {
          for (let i = 0; i < 7; i++) { const y = 20 * s - i * 8 * s, w = (9 - i * .9) * s; g += `<ellipse cx="${-w * .6}" cy="${y}" rx="${w * .6}" ry="${4.5 * s}" fill="${c}"/><ellipse cx="${w * .6}" cy="${y - 4 * s}" rx="${w * .6}" ry="${4.5 * s}" fill="${i % 2 ? "#7d8ce6" : c}"/>`; }
        } else if (kind === "monarda") {
          for (let i = 0; i < 16; i++) g += `<path d="M0 0 Q ${4 * s} ${-14 * s} ${2 * s} ${-24 * s}" stroke="${c}" stroke-width="${4 * s}" fill="none" stroke-linecap="round" transform="rotate(${i * 22.5})"/>`;
          g += `<circle r="${9 * s}" fill="#8f2230"/>`;
        } else {
          for (let i = 0; i < 34; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 15 * s; g += `<ellipse cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" rx="${3.6 * s}" ry="${7 * s}" fill="${i % 3 ? c : "#f6c3d8"}" transform="rotate(${(a * 57).toFixed(0)} ${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)})"/>`; }
        }
        return g;
      };
      const kindOf = id => kinds[id] || ["cone", "#b0368a"];
      // disc golf basket, centred on the chains; pole runs down to the ground
      const basket = () => {
        const P = n => n.toFixed(1);
        let g = "";
        // ground shadow and a few grass tufts
        g += `<ellipse cx="0" cy="58" rx="30" ry="6" fill="rgba(42,32,23,.2)"/>`;
        g += `<g stroke="#6f8f45" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M-22 58 l-3 -7 M-19 59 l1 -8 M-16 58 l4 -6 M15 58 l-3 -6 M18 59 l1 -8 M21 58 l4 -7"/></g>`;
        // chains: 12 around the ring, back half first, then the pole, then the front half
        const chain = (a, front) => {
          const c = Math.cos(a), sn = Math.sin(a);
          const x0 = 20 * c, y0 = -43 + 5 * sn, xm = 25 * c, ym = -19 + 4 * sn, x1 = 7 * c, y1 = 4 + 2 * sn;
          const d = `M${P(x0)} ${P(y0)} Q ${P(xm)} ${P(ym)} ${P(x1)} ${P(y1)}`;
          return `<path d="${d}" fill="none" stroke="${front ? "#4f565d" : "#6b737a"}" stroke-width="2.4" stroke-linecap="round"/>` +
                 `<path d="${d}" fill="none" stroke="${front ? "#d3d9de" : "#9aa2a9"}" stroke-width="1.5" stroke-dasharray="1.8 1.2" stroke-linecap="round"/>`;
        };
        const angles = Array.from({length: 12}, (_, i) => i * Math.PI / 6 + .13);
        for (const a of angles) if (Math.sin(a) < 0) g += chain(a, false);
        // pole with a highlight
        g += `<rect x="-2.6" y="-50" width="5.2" height="108" rx="1.5" fill="#5f666d"/><rect x="-1.4" y="-50" width="1.3" height="108" fill="#c9d0d6" opacity=".8"/>`;
        // yellow top band (a short cylinder)
        g += `<path d="M-24 -48 v6 A24 6 0 0 0 24 -42 v-6" fill="#d9a900" stroke="#7a5f00" stroke-width="1.2"/>`;
        g += `<ellipse cx="0" cy="-48" rx="24" ry="6" fill="#f2c200" stroke="#7a5f00" stroke-width="1.2"/>`;
        g += `<ellipse cx="0" cy="-48" rx="18.5" ry="4" fill="#b88d00"/>`;
        for (const a of angles) if (Math.sin(a) >= 0) g += chain(a, true);
        g += `<ellipse cx="0" cy="4.5" rx="8" ry="2.4" fill="none" stroke="#4f565d" stroke-width="2"/>`;
        // tray: dark inside, a disc resting in it, slatted wire body, yellow rim
        g += `<ellipse cx="0" cy="11" rx="30" ry="7" fill="#5b636a"/>`;
        g += `<g transform="translate(7 9.5) rotate(-9)"><ellipse rx="13" ry="4.2" fill="#e2451b" stroke="#8f2a0b" stroke-width="1"/><ellipse rx="8.5" ry="2.6" fill="#f2683a"/></g>`;
        g += `<path d="M-30 11 L-24 31 A24 6 0 0 0 24 31 L30 11 A30 7 0 0 1 -30 11 Z" fill="#a9b1b8" stroke="#4f565d" stroke-width="1.2" stroke-linejoin="round"/>`;
        for (let k = -5; k <= 5; k++) {
          const xt = k * 5.6, yt = 11 + 7 * Math.sqrt(Math.max(0, 1 - (xt / 30) ** 2));
          const xb = k * 4.5, yb = 31 + 6 * Math.sqrt(Math.max(0, 1 - (xb / 24) ** 2));
          g += `<line x1="${P(xt)}" y1="${P(yt)}" x2="${P(xb)}" y2="${P(yb)}" stroke="#6b737a" stroke-width="1.1"/>`;
        }
        g += `<path d="M-27 21 A27 6.5 0 0 0 27 21" fill="none" stroke="#6b737a" stroke-width="1"/>`;
        g += `<path d="M-30 11 A30 7 0 0 0 30 11" fill="none" stroke="#f2c200" stroke-width="3.6" stroke-linecap="round"/>`;
        g += `<path d="M-30 11 A30 7 0 0 0 30 11" fill="none" stroke="#7a5f00" stroke-width=".8" transform="translate(0 1.9)"/>`;
        return g;
      };

      // scroll progress along the planned route
      let prog = 0;
      const updateTrack = () => {
        if (!len) return;
        const mr = map.getBoundingClientRect();
        prog = Math.min(1, Math.max(0, (innerHeight * .55 - mr.top) / map.scrollHeight));
        track.style.strokeDashoffset = len - prog * len;
      };

      const B = {x: 0, y: 0, t: 0, dir: -1, init: false};
      const place = () => bee.setAttribute("transform", `translate(${B.x.toFixed(1)},${B.y.toFixed(1)}) scale(${B.dir},1)`);
      const placeStill = () => { if (!len) return; const p = track.getPointAtLength(prog * len); B.x = p.x; B.y = p.y - 30; B.dir = -1; place(); };

      const build = () => {
        W = map.clientWidth; H = map.scrollHeight;
        for (const el of [trackSvg, beeSvg]) el.setAttribute("viewBox", `0 0 ${W} ${H}`);
        drawTopo();
        const mr = map.getBoundingClientRect();
        const narrow = W < 760;
        const inset = document.getElementById("inset");
        const ir = inset ? inset.getBoundingClientRect() : {left: mr.left + W * .6, width: 0, bottom: mr.top + 200};
        const pts = [[narrow ? 30 : ir.left - mr.left + ir.width * .5, ir.bottom - mr.top + 18]];
        fixes = [];
        for (const p of map.querySelectorAll(".pin")) {
          const r = p.getBoundingClientRect();
          const x = r.left - mr.left + r.width / 2, y = r.top - mr.top + r.height / 2;
          pts.push([x, y]);
          fixes.push({id: p.closest(".stop").id, x, y});
        }
        // optional disc golf basket where the track ends (home page: "basket": true in map-config)
        let basketAt = null;
        const mark = cfg.basket && map.querySelector(".mark");
        if (mark) {
          const r = mark.getBoundingClientRect();
          basketAt = [narrow ? 30 : W * .5, r.top - mr.top - 74];
          pts.push(basketAt);
        }
        let d = `M${pts[0][0]},${pts[0][1]}`;
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          const dy = y1 - y0, wig = narrow ? 26 : 180, sgn = i % 2 ? 1 : -1;
          d += ` C${x0 + sgn * wig},${y0 + dy * .35} ${x1 - sgn * wig},${y1 - dy * .35} ${x1},${y1}`;
        }
        track.setAttribute("d", d); ghost.setAttribute("d", d);
        len = track.getTotalLength();
        track.style.strokeDasharray = len;
        seed = 11;
        const s = narrow ? .7 : .95;
        flowersG.innerHTML = fixes.map(f => {
          const [k, c] = kindOf(f.id);
          return `<g transform="translate(${f.x.toFixed(1)},${f.y.toFixed(1)})"><circle r="${34 * s}" fill="var(--bg)" stroke="var(--track)" stroke-width="2.5" stroke-dasharray="4 5"/>${head(k, c, s)}</g>`;
        }).join("") + (basketAt ? `<g transform="translate(${basketAt[0].toFixed(1)},${basketAt[1].toFixed(1)}) scale(${narrow ? .8 : 1.1})">${basket()}</g>` : "");
        updateTrack();
        if (!B.init && len) { const p = track.getPointAtLength(0); B.x = p.x; B.y = p.y; B.init = true; }
        if (reduce) placeStill();
      };

      // overview inset: every section on the first screen, laid out as a two-row route
      const mini = document.getElementById("mini");
      const n = order.length, top = Math.ceil(n / 2), bot = n - top;
      const step = top > 1 ? 276 / (top - 1) : 0;
      const topXs = Array.from({length: top}, (_, i) => top > 1 ? 62 + step * i : 200);
      const botXs = Array.from({length: bot}, (_, i) => top > 1 ? 62 + step * (i + (top - bot) / 2) : 200).reverse();
      const miniPos = [...topXs.map(x => [x, 70]), ...botXs.map(x => [x, 178])];
      let miniHover = null;
      const miniPoint = id => {
        const i = order.findIndex(o => o[0] === id), r = mini.getBoundingClientRect(), mr = map.getBoundingClientRect();
        const k = r.width / 400;
        return [r.left - mr.left + miniPos[i][0] * k, r.top - mr.top + miniPos[i][1] * k];
      };
      if (mini) {
        const last = topXs[topXs.length - 1];
        let path = `M${topXs[0]} 70 H${last}`;
        if (bot) path += ` C${last + 54} 70 ${last + 54} 178 ${botXs[0]} 178 H${botXs[botXs.length - 1]}`;
        seed = 23;
        mini.innerHTML = `<path d="${path}" fill="none" stroke="var(--track)" stroke-width="3" stroke-linecap="round"/>` +
          order.map(([id, name], i) => {
            const [x, y] = miniPos[i], [k, c] = kindOf(id);
            return `<a href="#${id}" data-id="${id}" aria-label="${name}"><g transform="translate(${x},${y})">
              <rect class="hit" x="-62" y="-36" width="124" height="82"/>
              <circle class="ring" r="27"/>${head(k, c, .62)}
              <text y="48" text-anchor="middle">${name}</text></g></a>`;
          }).join("");
        mini.addEventListener("pointerover", e => { const a = e.target.closest("a"); if (a) miniHover = a.dataset.id; });
        mini.addEventListener("pointerleave", () => miniHover = null);
        mini.addEventListener("focusin", e => { const a = e.target.closest("a"); if (a) miniHover = a.dataset.id; });
        mini.addEventListener("focusout", () => miniHover = null);
      }

      // route bar: appears once the inset scrolls away, highlights the current stop
      const bar = document.getElementById("routebar"), rl = document.getElementById("routeList");
      if (bar && rl) {
        rl.innerHTML = order.map(([id, name]) => `<li><a href="#${id}" data-id="${id}" style="--c:${kindOf(id)[1]}"><i></i>${name}</a></li>`).join("");
        const watch = document.getElementById("inset") || document.getElementById("start");
        const barIO = new IntersectionObserver(([e]) => bar.classList.toggle("show", !e.isIntersecting), {threshold: 0});
        barIO.observe(watch);
        const stops = [...map.querySelectorAll(".stop")];
        const markCurrent = () => {
          let cur = null;
          for (const st of stops) if (st.getBoundingClientRect().top < innerHeight * .5) cur = st.id;
          for (const a of rl.querySelectorAll("a")) {
            const on = a.dataset.id === cur;
            a.setAttribute("aria-current", on);
            if (on && bar.classList.contains("show")) a.scrollIntoView({block: "nearest", inline: "nearest"});
          }
        };
        addEventListener("scroll", () => requestAnimationFrame(markCurrent), {passive: true});
        markCurrent();
      }

      // the bee: flies the route, forages on flowers, chases what you point at, settles when you stop
      let hoverId = null, frame = 0, lastActive = performance.now(), calm = 0;
      const pings = [];
      const wake = () => { lastActive = performance.now(); };
      for (const ev of ["scroll", "pointermove", "pointerdown", "keydown", "touchstart", "wheel"]) addEventListener(ev, wake, {passive: true});
      for (const st of map.querySelectorAll(".stop")) {
        st.addEventListener("pointerenter", () => hoverId = st.id);
        st.addEventListener("pointerleave", () => { if (hoverId === st.id) hoverId = null; });
        st.addEventListener("focusin", () => hoverId = st.id);
        st.addEventListener("focusout", () => { if (hoverId === st.id) hoverId = null; });
      }
      const flowerGoal = () => {
        if (miniHover && mini) { const [mx, my] = miniPoint(miniHover); return {key: "m-" + miniHover, x: mx, y: my, r: 8}; }
        if (hoverId) { const f = fixes.find(x => x.id === hoverId); if (f) return {key: f.id, x: f.x, y: f.y, r: 13}; }
        const p = track.getPointAtLength(prog * len);
        let near = null, best = 90;
        for (const f of fixes) { const dd = Math.hypot(f.x - p.x, f.y - p.y); if (dd < best) { best = dd; near = f; } }
        return near ? {key: near.id, x: near.x, y: near.y, r: 13} : null;
      };
      const target = fl => {
        const r = 1 - calm;
        if (fl) return [fl.x + Math.cos(B.t * 1.5) * 40 * r, fl.y + Math.sin(B.t * 2) * 28 * r - 14 * calm];
        const p = track.getPointAtLength(prog * len);
        return [p.x + Math.sin(B.t * .9) * 26 * r, p.y + Math.cos(B.t * 1.3) * 18 * r];
      };
      const F = {key: null, on: 0, spot: null, next: 0, amt: 0};
      let chase = null;   // {x, y, until}: the bee goes after a thrown disc

      // easter egg: click the name to throw a disc across the map (right-hand backhand: slight turn, then fade)
      const thrower = document.querySelector(".thrower");
      let flying = false;
      if (thrower && !reduce) thrower.addEventListener("click", () => {
        if (flying || !len) return;
        flying = true;
        const mr = map.getBoundingClientRect(), tr = thrower.getBoundingClientRect();
        const sx = tr.right - mr.left + 10, sy = tr.top - mr.top + tr.height * .55;
        const reach = Math.min(W - sx - 70, Math.max(260, W * .6));
        const ex = sx + reach, ey = sy + 70;
        const p1 = [sx + reach * .35, sy - 70], p2 = [sx + reach * .85, sy - 95];
        const at = t => {
          const u = 1 - t;
          return [u*u*u*sx + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t*t*t*ex, u*u*u*sy + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t*t*t*ey];
        };
        const disc = document.createElementNS("http://www.w3.org/2000/svg", "g");
        disc.innerHTML = `<ellipse class="sh" rx="15" ry="5" fill="rgba(42,32,23,.22)"/><g class="d"><ellipse rx="15" ry="5.5" fill="#e2451b" stroke="#8f2a0b" stroke-width="1.2"/><ellipse rx="10" ry="3.4" fill="#f2683a"/><rect class="spin" x="-1.2" y="-4.5" width="2.4" height="9" rx="1" fill="#fff4ea"/></g>`;
        beeSvg.insertBefore(disc, bee);
        const sh = disc.querySelector(".sh"), body = disc.querySelector(".d"), spin = disc.querySelector(".spin");
        const T = 1700, start = performance.now();
        const step = now => {
          const k = Math.min(1, (now - start) / T), t = 1 - Math.pow(1 - k, 2.4);
          const [x, y] = at(t), lift = Math.sin(Math.PI * k) * 26;
          disc.setAttribute("transform", `translate(${x.toFixed(1)},${y.toFixed(1)})`);
          body.setAttribute("transform", `translate(0,${(-lift).toFixed(1)}) rotate(${(-10 + 18 * k).toFixed(1)}) scale(${(1 + lift / 60).toFixed(3)})`);
          sh.setAttribute("transform", `scale(${(1 - lift / 70).toFixed(3)})`);
          spin.setAttribute("transform", `translate(${(Math.sin(now / 35) * 11).toFixed(1)},0)`);
          chase = {x, y: y - lift, until: now + 1800};
          if (k < 1) requestAnimationFrame(step);
          else setTimeout(() => {
            disc.style.transition = "opacity .4s"; disc.style.opacity = "0";
            setTimeout(() => { disc.remove(); flying = false; }, 450);
          }, 2600);
        };
        requestAnimationFrame(step);
      });
      const tick = () => {
        requestAnimationFrame(tick);
        if (!len || !B.init) return;
        const now = performance.now();
        const idle = (now - lastActive) / 1000;
        const goal = Math.min(1, Math.max(0, (idle - 5) / 6));
        calm += (goal - calm) * (goal > calm ? .01 : .12);
        const fl = flowerGoal();
        if (!fl || fl.key !== F.key) { F.key = fl ? fl.key : null; F.on = 0; F.spot = null; }
        const close = fl && Math.hypot(fl.x - B.x, fl.y - 6 - B.y) < 55;
        F.on = close ? F.on + 1 : 0;
        F.amt += ((F.on > 12 ? 1 : 0) - F.amt) * .15;
        let tx, ty, ease;
        if (chase && now < chase.until) {
          tx = chase.x - 18; ty = chase.y - 22; ease = .06;
          F.amt = 0; F.on = 0;
        } else if (F.amt > .5) {
          if (!F.spot || now > F.next) {
            const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * fl.r;
            F.spot = [Math.cos(a) * d, Math.sin(a) * d * .7 - 6];
            F.next = now + 700 + Math.random() * 1400;
          }
          tx = fl.x + F.spot[0]; ty = fl.y + F.spot[1]; ease = .08;
        } else { [tx, ty] = target(fl); ease = .045; }
        const buzz = (1 - .92 * calm) * (1 - F.amt);
        B.t += .03 * Math.max(buzz, .15);
        const dx = tx - B.x, dy = ty - B.y;
        B.x += dx * ease + Math.sin(B.t * 5.3) * .9 * buzz;
        B.y += dy * ease + Math.cos(B.t * 4.1) * .9 * buzz + (F.amt > .5 ? Math.sin(now / 90) * .15 : 0);
        if (Math.abs(dx) > (F.amt > .5 ? 1.5 : 3) && calm < .8) B.dir = dx > 0 ? -1 : 1;
        place();
        const quiet = calm > .7 || F.amt > .5;
        if (++frame % 9 === 0 && (!quiet || pings.length)) {
          if (!quiet) pings.push([B.x, B.y]); else pings.shift();
          if (pings.length > 36) pings.shift();
          pingsG.innerHTML = pings.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="var(--track)" opacity="${((i + 1) / pings.length * .7).toFixed(2)}"/>`).join("");
        }
      };

      const ro = new ResizeObserver(build);
      ro.observe(map);
      addEventListener("scroll", () => requestAnimationFrame(() => { updateTrack(); if (reduce) placeStill(); }), {passive: true});
      if (document.fonts) document.fonts.ready.then(build);
      if (!reduce) requestAnimationFrame(tick);
    }
  }
}
