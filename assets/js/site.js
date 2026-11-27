// UI strings by language (document.documentElement.lang)
  var SITE_LANG = (document.documentElement.lang || 'fr').slice(0, 2);
  var SITE_T = ({
    fr: {
      menuOpen: 'Ouvrir le menu',
      menuClose: 'Fermer le menu',
      filmTitle: 'Film du Trail Pierre-Percée',
      newsInvalid: 'Entrez une adresse e-mail valide.',
      newsThanks: 'Merci ! Vérifiez votre boîte mail pour confirmer votre inscription.'
    },
    en: {
      menuOpen: 'Open menu',
      menuClose: 'Close menu',
      filmTitle: 'LIGHT ON TRAIL Pierre-Percée film',
      newsInvalid: 'Enter a valid email address.',
      newsThanks: 'Thanks! Check your inbox to confirm your subscription.'
    },
    de: {
      menuOpen: 'Menü öffnen',
      menuClose: 'Menü schließen',
      filmTitle: 'Film LIGHT ON TRAIL Pierre-Percée',
      newsInvalid: 'Gib eine gültige E-Mail-Adresse ein.',
      newsThanks: 'Danke! Prüfe dein Postfach, um deine Anmeldung zu bestätigen.'
    }
  })[SITE_LANG] || null;
  function siteT(key, fallback) { return (SITE_T && SITE_T[key]) || fallback; }

  // Scroll reveal via IntersectionObserver (no scroll listeners)
  (function () {
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var els = document.querySelectorAll('.reveal');
    if (reduce || !('IntersectionObserver' in window)) {
      els.forEach(function (e) { e.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.16, rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (e) { io.observe(e); });
  })();

  // Mobile nav toggle
  (function () {
    var toggle = document.getElementById('navToggle');
    var links = document.getElementById('navLinks');
    function setOpen(open) {
      // un bandeau au-dessus du menu (promo) : on amène d'abord l'en-tête en haut de l'écran, sous lequel s'ouvre le menu
      var head = document.querySelector('header.nav'), top = head ? head.getBoundingClientRect().top : 0;
      if (open && top > 0) window.scrollBy({ top: top, behavior: 'instant' });
      links.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? siteT('menuClose', 'Fermer le menu') : siteT('menuOpen', 'Ouvrir le menu'));
    }
    // Raccourcis de la barre du haut, repris en tête du menu mobile
    var quick = document.querySelector('.topbar-links');
    if (quick) {
      var box = document.createElement('div');
      box.className = 'nav-quick';
      quick.querySelectorAll('a').forEach(function (a) { box.appendChild(a.cloneNode(true)); });
      links.insertBefore(box, links.firstChild);
    }
    toggle.addEventListener('click', function () {
      setOpen(!links.classList.contains('open'));
    });
    links.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') setOpen(false);
    });
  })();

  // Film: poster + custom play button, the YouTube player only loads on click
  (function () {
    var frame = document.querySelector('.film-frame');
    if (!frame) return;
    var btn = frame.querySelector('.film-play');
    btn.addEventListener('click', function () {
      var iframe = document.createElement('iframe');
      iframe.className = 'film-video';
      iframe.src = 'https://www.youtube-nocookie.com/embed/' + frame.dataset.youtube + '?autoplay=1&rel=0&playsinline=1';
      iframe.title = siteT('filmTitle', 'Film du Trail Pierre-Percée');
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      iframe.allowFullscreen = true;
      frame.querySelector('.film-video').replaceWith(iframe);
      frame.classList.add('playing');
    });
  })();

  // Countdown to race start (Sunday 4 April 2027, 07:30 local — départ du 54 KM***)
  (function () {
    var root = document.getElementById('countdown');
    if (!root) return;
    var target = new Date(2027, 3, 4, 7, 30, 0).getTime();
    var out = {
      d: root.querySelector('[data-cd="d"]'),
      h: root.querySelector('[data-cd="h"]'),
      m: root.querySelector('[data-cd="m"]'),
      s: root.querySelector('[data-cd="s"]')
    };
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function tick() {
      var diff = Math.max(0, target - Date.now());
      var sec = Math.floor(diff / 1000);
      out.d.textContent = Math.floor(sec / 86400);
      out.h.textContent = pad(Math.floor(sec % 86400 / 3600));
      out.m.textContent = pad(Math.floor(sec % 3600 / 60));
      out.s.textContent = pad(sec % 60);
    }
    tick();
    setInterval(tick, 1000);
  })();

  // Newsletter: submit to Brevo via hidden iframe, inline confirmation
  (function () {
    var form = document.getElementById('newsForm');
    if (!form) return;
    var note = document.getElementById('newsNote');
    form.addEventListener('submit', function (e) {
      var input = form.querySelector('input[type="email"]');
      if (!input.value || !input.checkValidity()) {
        e.preventDefault();
        note.textContent = siteT('newsInvalid', 'Entrez une adresse e-mail valide.');
        input.focus();
        return;
      }
      note.textContent = siteT('newsThanks', 'Merci ! Vérifiez votre boîte mail pour confirmer votre inscription.');
      setTimeout(function () { form.reset(); }, 200);
    });
  })();

  // Bandeau promo : un clic sur le code le copie
  (function () {
    var btn = document.querySelector('.pb-code');
    if (!btn) return;
    var label = btn.innerHTML, done = ({ fr: 'Copié', en: 'Copied', de: 'Kopiert' })[SITE_LANG] || 'Copié', t = null;
    btn.addEventListener('click', function () {
      var code = btn.getAttribute('data-copy');
      var ok = function () {
        btn.textContent = done; clearTimeout(t);
        t = setTimeout(function () { btn.innerHTML = label; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(ok, function () {});
      else {
        var ta = document.createElement('textarea'); ta.value = code; ta.setAttribute('readonly', ''); ta.style.position = 'absolute'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.select();
        try { if (document.execCommand('copy')) ok(); } catch (e) {}
        ta.remove();
      }
    });
  })();
