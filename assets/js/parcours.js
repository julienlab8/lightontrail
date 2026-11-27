/* =====================================================================
   LIGHT ON TRAIL - section « Carte & profil » d'un parcours
   Composant repris de LIGHT ON BIKE (assets/js/parcours.js).

   Utilisation, autant de fois que voulu dans une page :
     <figure class="route-map" data-route="17"> ... </figure>
   Données : assets/data/routes.js, généré par tools/build_routes.py à
   partir des GPX et de tools/parcours.json (points clés).
   Carte : Leaflet, chargé seulement quand la carte approche de l'écran.
   Le profil est dessiné à la largeur de l'écran ; survoler ou toucher le
   profil déplace un repère sur la carte, et inversement.
   ===================================================================== */
(function () {
  'use strict';
  var R = window.LOT_ROUTES;
  if (!R) return;

  var lang = (document.documentElement.lang || 'fr').slice(0, 2).toLowerCase();
  var T = ({
    fr: { dec: ',', sombre: 'Sombre', plan: 'Plan', sat: 'Satellite', fonds: 'Fond de carte', depArr: 'Départ et arrivée', dep: 'Départ', arr: 'Arrivée', ravito: 'Ravito', ravitoLong: 'Ravitaillement', alt: 'm d’altitude', aria: 'Profil altimétrique du parcours', legend: 'Points clés du parcours' },
    en: { dec: '.', sombre: 'Dark', plan: 'Map', sat: 'Satellite', fonds: 'Map background', depArr: 'Start and finish', dep: 'Start', arr: 'Finish', ravito: 'Aid station', ravitoLong: 'Aid station', alt: 'm elevation', aria: 'Elevation profile of the course', legend: 'Key points of the course' },
    de: { dec: ',', sombre: 'Dunkel', plan: 'Karte', sat: 'Satellit', fonds: 'Kartenhintergrund', depArr: 'Start und Ziel', dep: 'Start', arr: 'Ziel', ravito: 'Verpflegung', ravitoLong: 'Verpflegung', alt: 'm Höhe', aria: 'Höhenprofil der Strecke', legend: 'Wichtige Punkte der Strecke' }
  })[lang] || null;
  if (!T) return;

  /* Leaflet : chargé une seule fois, à la demande */
  var me = document.currentScript || document.querySelector('script[src*="parcours.js"]');
  var vendor = me ? me.src.replace(/js\/parcours\.js.*$/, 'vendor/leaflet/') : 'assets/vendor/leaflet/';
  var waiting = null;
  function withLeaflet(cb) {
    if (window.L) return cb();
    if (waiting) return waiting.push(cb);
    waiting = [cb];
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = vendor + 'leaflet.css';
    document.head.appendChild(css);
    var js = document.createElement('script'); js.src = vendor + 'leaflet.js';
    js.onload = function () { waiting.forEach(function (f) { f(); }); waiting = []; };
    document.head.appendChild(js);
  }

  function decode(str) {
    var out = [], i = 0, lat = 0, lng = 0;
    while (i < str.length) {
      for (var k = 0; k < 2; k++) {
        var shift = 0, res = 0, b;
        do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
        var d = (res & 1) ? ~(res >> 1) : (res >> 1);
        if (k === 0) lat += d; else lng += d;
      }
      out.push([lat / 1e5, lng / 1e5]);
    }
    return out;
  }
  function hav(a, b) {
    var r = Math.PI / 180, p1 = a[0] * r, p2 = b[0] * r, dl = (b[1] - a[1]) * r;
    var h = Math.pow(Math.sin((p2 - p1) / 2), 2) + Math.cos(p1) * Math.cos(p2) * Math.pow(Math.sin(dl / 2), 2);
    return 12742000 * Math.asin(Math.sqrt(h));
  }
  function num(n, d) { return n.toFixed(d).replace('.', T.dec); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  document.querySelectorAll('[data-route]').forEach(function (root) {
    var r = R[root.getAttribute('data-route')];
    if (!r) return;
    var pts = decode(r.line), cum = [0];
    for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hav(pts[i - 1], pts[i]));
    // le tracé affiché est allégé : on recale ses distances sur la longueur exacte du GPX
    var totalKm = r.km, scale = (totalKm * 1000) / cum[cum.length - 1];
    for (i = 0; i < cum.length; i++) cum[i] *= scale;
    var el = r.el, stepKm = r.step / 1000;

    function pointAt(km) {
      var d = km * 1000, lo = 0, hi = cum.length - 1;
      while (lo < hi) { var m = (lo + hi) >> 1; if (cum[m] < d) lo = m + 1; else hi = m; }
      return pts[lo];
    }
    function altAt(km) {
      var x = Math.min(Math.max(km / stepKm, 0), el.length - 1), a = Math.floor(x), b = Math.min(a + 1, el.length - 1);
      return el[a] + (el[b] - el[a]) * (x - a);
    }
    // libellés d'un point clé : sur le profil (court), dans l'infobulle et la légende (complet)
    function own(p) { return p['n_' + lang] || p.n; }   // nom traduit s'il existe (tools/parcours.json : nom_en, nom_de)
    function shortName(p) { return p.t === 'ravito' ? T.ravito : own(p); }
    function fullName(p) { return (p.t === 'ravito' ? T.ravitoLong : own(p)) + (p.l ? ' · ' + p.l : ''); }

    /* ---------- Carte (chargée quand elle approche de l'écran) ---------- */
    var mapEl = root.querySelector('.rm-map'), map = null, cursor = null;
    function buildMap() {
      var L = window.L;
      mapEl.innerHTML = '';
      map = L.map(mapEl, { scrollWheelZoom: true, wheelPxPerZoomLevel: 120, minZoom: 8, zoomSnap: 0.25 });   // la molette zoome dès que le pointeur est sur la carte
      // Trois fonds de carte au choix, de gauche à droite : sombre (par défaut), plan, satellite
      var osm = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
      var bases = [
        { id: 'sombre', label: T.sombre, layer: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: osm }) },
        { id: 'plan', label: T.plan, layer: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: osm }) },
        { id: 'satellite', label: T.sat, layer: L.tileLayer('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', { maxZoom: 17, attribution: '&copy; <a href="https://www.ign.fr/" target="_blank" rel="noopener">IGN</a>' }) }
      ];
      var current = null, buttons = [];
      var setBase = function (id, remember) {
        var next = bases.filter(function (x) { return x.id === id; })[0] || bases[0];
        if (current) map.removeLayer(current.layer);
        current = next; next.layer.addTo(map); next.layer.bringToBack();
        mapEl.setAttribute('data-fond', next.id);
        buttons.forEach(function (btn) { btn.setAttribute('aria-pressed', btn.getAttribute('data-fond') === next.id ? 'true' : 'false'); });
        if (remember) { try { localStorage.setItem('lot-fond', next.id); } catch (e) {} }
      };
      var Switch = L.Control.extend({
        options: { position: 'topright' },
        onAdd: function () {
          var box = L.DomUtil.create('div', 'rm-fonds');
          box.setAttribute('role', 'group'); box.setAttribute('aria-label', T.fonds);
          bases.forEach(function (x) {
            var btn = L.DomUtil.create('button', '', box);
            btn.type = 'button'; btn.textContent = x.label; btn.setAttribute('data-fond', x.id);
            L.DomEvent.on(btn, 'click', function (e) { L.DomEvent.stop(e); setBase(x.id, true); });
            buttons.push(btn);
          });
          L.DomEvent.disableClickPropagation(box);
          return box;
        }
      });
      map.addControl(new Switch());
      var saved = null; try { saved = localStorage.getItem('lot-fond'); } catch (e) {}
      setBase(saved || 'sombre', false);
      // Tracé : orange de marque bordé d'un fin liseré blanc, lisible sur les trois fonds
      var round = { lineJoin: 'round', lineCap: 'round', interactive: false };
      L.polyline(pts, L.extend({ color: '#fff', weight: 6.5 }, round)).addTo(map);   // liseré d'environ 1 px de chaque côté
      var line = L.polyline(pts, L.extend({ color: '#ed5f3e', weight: 4.5 }, round)).addTo(map);
      // marge autour du tracé ; en haut, on laisse la place du sélecteur de fonds sur les petites cartes
      map.fitBounds(line.getBounds(), { paddingTopLeft: [28, mapEl.clientHeight < 420 ? 60 : 28], paddingBottomRight: [28, 28] });
      var pin = function (ll, label, cls, tip) {
        L.marker(ll, { icon: L.divIcon({ className: '', html: '<span class="rm-pin ' + cls + '">' + label + '</span>', iconSize: [24, 24], iconAnchor: [12, 12] }), keyboard: false })
          .addTo(map).bindTooltip(tip, { className: 'rm-tip', direction: 'top', offset: [0, -12] });
      };
      r.pts.forEach(function (p, n) { pin(p.ll, n + 1, p.t === 'ravito' ? 'rav' : '', esc(fullName(p)) + ' · ' + p.alt + ' m · km ' + num(p.km, 1)); });
      if (hav(pts[0], pts[pts.length - 1]) < 150) {
        pin(pts[0], 'D', 'se', T.depArr);   // boucle : un seul repère
      } else {
        pin(pts[pts.length - 1], 'A', 'se', T.arr);
        pin(pts[0], 'D', 'se', T.dep);
      }
      cursor = L.circleMarker(pts[0], { radius: 7, color: '#ed5f3e', weight: 3, fillColor: '#fff', fillOpacity: 1, opacity: 0, interactive: false }).addTo(map);
      cursor.setStyle({ fillOpacity: 0 });
      // carte -> profil : le point du tracé le plus proche du pointeur s'affiche sur le profil
      map.on('mousemove', function (e) {
        var best = -1, bd = 1e12, m = map.latLngToContainerPoint(e.latlng);
        for (var j = 0; j < pts.length; j++) {
          var q = map.latLngToContainerPoint(pts[j]), dd = (q.x - m.x) * (q.x - m.x) + (q.y - m.y) * (q.y - m.y);
          if (dd < bd) { bd = dd; best = j; }
        }
        if (best >= 0 && bd < 28 * 28) showKm(cum[best] / 1000); else hide();
      });
      map.on('mouseout', hide);
    }
    if (mapEl) {
      var start = function () { withLeaflet(buildMap); };
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (en) {
          if (en.some(function (x) { return x.isIntersecting; })) { io.disconnect(); start(); }
        }, { rootMargin: '500px 0px' });
        io.observe(mapEl);
      } else start();
    }

    /* ---------- Profil ---------- */
    var profEl = root.querySelector('.rm-profile'), readEl = root.querySelector('.rm-read');
    if (!profEl) return;
    var readDefault = readEl ? readEl.innerHTML : '';
    var geom = null;

    // Légende des points clés : affichée quand le profil ne montre que les numéros (mobile)
    var legend = document.createElement('ol');
    legend.className = 'rm-legend'; legend.setAttribute('aria-label', T.legend);
    legend.innerHTML = r.pts.map(function (p, n) {
      return '<li><span class="rm-pin' + (p.t === 'ravito' ? ' rav' : '') + '">' + (n + 1) + '</span><span class="l-name">' + esc(fullName(p)) + '</span><span class="l-num">km ' + num(p.km, 1) + ' · ' + p.alt + ' m</span></li>';
    }).join('');
    (readEl || profEl).insertAdjacentElement('afterend', legend);

    function draw() {
      var W = Math.max(280, Math.round(profEl.clientWidth)), small = W < 620;
      var mL = small ? 34 : 46, mR = 8, mB = 24;
      var X = function (km) { return mL + (km / totalKm) * (W - mL - mR); };

      // Étiquettes : chacune prend la première ligne libre ; si elle déborde à droite, elle passe à gauche de son numéro
      var rows = [], maxRows = small ? 2 : 4, hidden = small;
      // largeur réelle de chaque nom, mesurée dans la police du site
      var ruler = null, widths = {};
      var measure = function (txt) {
        if (widths[txt]) return widths[txt];
        if (!ruler) {
          profEl.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute;visibility:hidden"><text class="p-name"></text></svg>');
          ruler = profEl.lastChild.firstChild;
        }
        ruler.textContent = txt;
        var w = 0; try { w = ruler.getComputedTextLength(); } catch (e) {}
        return (widths[txt] = w || txt.length * 7.4);
      };
      var free = function (row, a, b) { return !(rows[row] || []).some(function (s) { return a < s[1] && b > s[0]; }); };
      var lay = r.pts.map(function (p) {
        var x = X(p.km), label = shortName(p) + ' ' + p.alt + ' m', w = small ? 0 : measure(label) + 22;
        var o = { p: p, x: x, label: label, row: 0, side: 0 }, tries = small ? [[x - 11, x + 11, 0]] : [[x - 12, x + w, 1], [x - w, x + 12, -1]];
        if (!small && x + w > W) tries.reverse();
        for (var row = 0; row < maxRows && !o.side; row++) {
          for (var k = 0; k < tries.length && !o.side; k++) {
            var t = tries[k];
            if (t[0] >= 0 && t[1] <= W && free(row, t[0], t[1])) { (rows[row] = rows[row] || []).push(t); o.row = row; o.side = t[2] || 2; }
          }
        }
        if (!o.side) {   // plus de place pour le nom : le numéro seul, sur la première ligne où il tient
          hidden = true;
          for (row = 0; row < maxRows; row++) if (free(row, x - 11, x + 11)) break;
          o.row = Math.min(row, maxRows - 1); (rows[o.row] = rows[o.row] || []).push([x - 11, x + 11]);
        }
        return o;
      });
      var nRows = Math.max(1, rows.length);
      var mT = (small ? 10 : 26) + nRows * 20;
      var H = (small ? 150 : Math.min(234, Math.round(W * 0.19))) + mT + mB;
      root.classList.toggle('rm-legend-on', hidden);

      var eMin = Math.min.apply(null, el), eMax = Math.max.apply(null, el);
      var gStep = (eMax - eMin) > 500 ? 200 : (eMax - eMin) > 180 ? 100 : 50;
      var lo = Math.floor(eMin / gStep) * gStep, hi = Math.ceil((eMax + gStep * 0.1) / gStep) * gStep;
      var Y = function (a) { return mT + (1 - (a - lo) / (hi - lo)) * (H - mT - mB); };
      var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + T.aria + '">';
      for (var a = lo; a <= hi; a += gStep) {
        s += '<line class="p-grid" x1="' + mL + '" x2="' + (W - mR) + '" y1="' + Y(a) + '" y2="' + Y(a) + '"/>' +
             '<text class="p-axis" x="' + (mL - 6) + '" y="' + (Y(a) + 4) + '" text-anchor="end">' + a + '</text>';
      }
      var kStep = totalKm > 100 ? (small ? 40 : 20) : totalKm > 45 ? (small ? 10 : 5) : totalKm > 20 ? (small ? 10 : 5) : (small ? 5 : 2);
      for (var k = 0; k <= totalKm; k += kStep) {
        s += '<text class="p-axis" x="' + X(k) + '" y="' + (H - 6) + '" text-anchor="' + (k === 0 ? 'start' : 'middle') + '">' + (k === 0 ? '0 km' : k) + '</text>';
      }
      var d = '', n = el.length;
      for (var j = 0; j < n; j++) d += (j ? 'L' : 'M') + X(Math.min(j * stepKm, totalKm)).toFixed(1) + ' ' + Y(el[j]).toFixed(1);
      s += '<path class="p-area" d="' + d + 'L' + X(totalKm).toFixed(1) + ' ' + Y(lo) + 'L' + X(0) + ' ' + Y(lo) + 'Z"/><path class="p-line" d="' + d + '"/>';
      var top = function (o) { return mT - 26 - o.row * 20; };
      lay.forEach(function (o) {   // les pointillés d'abord, pour que les étiquettes passent par-dessus
        s += '<line class="p-col" x1="' + o.x + '" x2="' + o.x + '" y1="' + (top(o) + 18) + '" y2="' + Y(altAt(o.p.km)) + '"/>';
      });
      lay.forEach(function (o, idx) {
        var by = top(o);
        s += '<g class="p-badge' + (o.p.t === 'ravito' ? ' rav' : '') + '"><rect x="' + (o.x - 9) + '" y="' + by + '" width="18" height="18"/><text x="' + o.x + '" y="' + (by + 13) + '">' + (idx + 1) + '</text></g>';
        if (o.side === 1) s += '<text class="p-name" x="' + (o.x + 14) + '" y="' + (by + 13) + '">' + esc(o.label) + '</text>';
        if (o.side === -1) s += '<text class="p-name" x="' + (o.x - 14) + '" y="' + (by + 13) + '" text-anchor="end">' + esc(o.label) + '</text>';
      });
      s += '<line class="p-cur" x1="0" x2="0" y1="' + (mT - 8) + '" y2="' + (H - mB) + '" style="display:none"/><circle class="p-curdot" r="5" style="display:none"/></svg>';
      profEl.innerHTML = s;
      geom = { W: W, mL: mL, mR: mR, X: X, Y: Y };
    }

    function showKm(km) {
      if (!geom) return;
      var alt = altAt(km), cur = profEl.querySelector('.p-cur'), dot = profEl.querySelector('.p-curdot');
      cur.style.display = dot.style.display = '';
      cur.setAttribute('x1', geom.X(km)); cur.setAttribute('x2', geom.X(km));
      dot.setAttribute('cx', geom.X(km)); dot.setAttribute('cy', geom.Y(alt));
      if (readEl) readEl.innerHTML = '<b>km ' + num(km, 1) + '</b> · ' + Math.round(alt) + ' ' + T.alt;
      if (cursor) { cursor.setLatLng(pointAt(km)); cursor.setStyle({ opacity: 1, fillOpacity: 1 }); }
    }
    function show(clientX) {
      if (!geom) return;
      var box = profEl.getBoundingClientRect();
      var x = (clientX - box.left) * (geom.W / box.width);
      showKm(Math.min(Math.max((x - geom.mL) / (geom.W - geom.mL - geom.mR), 0), 1) * totalKm);
    }
    function hide() {
      var cur = profEl.querySelector('.p-cur'), dot = profEl.querySelector('.p-curdot');
      if (cur) cur.style.display = dot.style.display = 'none';
      if (readEl) readEl.innerHTML = readDefault;
      if (cursor) cursor.setStyle({ opacity: 0, fillOpacity: 0 });
    }
    profEl.addEventListener('pointermove', function (e) { show(e.clientX); });
    profEl.addEventListener('pointerdown', function (e) { show(e.clientX); });
    profEl.addEventListener('pointerleave', hide);

    draw();
    var t = null, lastW = profEl.clientWidth;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(function () { if (profEl.clientWidth !== lastW) { lastW = profEl.clientWidth; draw(); } if (map) map.invalidateSize(); }, 150);
    });
    // les polices du site arrivent parfois après le premier dessin : on redessine une fois chargées
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  });
})();
