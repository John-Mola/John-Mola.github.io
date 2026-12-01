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

      const head = (kind, c, s) => {
        let g = "";
        if (kind === "cone" || kind === "sun" || kind === "aster") {
          const n = kind === "aster" ? 18 : kind === "sun" ? 16 : 12, pl = kind === "aster" ? 15 : 24, pw = kind === "aster" ? 3.2 : 7;
          for (let i = 0; i < n; i++) g += `<ellipse cx="0" cy="${-pl * s * .75}" rx="${pw * s}" ry="${pl * s * .55}" fill="${c}" transform="rotate(${i * 360 / n})"/>`;
          g += `<circle r="${(kind === "sun" ? 14 : kind === "cone" ? 11 : 6) * s}" fill="${kind === "sun" ? "#5a3412" : kind === "cone" ? "#c9611a" : "#f2c200"}"/>`;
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
        }).join("");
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
        if (F.amt > .5) {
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
