/* Emonium.com — app shell: hash router + views for all four ends.
   Viewer (reads) · Poster (writes) · Moderator (verifies articles,
   applies first, approved by owner) · Owner (runs the house). */
(function () {
  'use strict';
  var Store = window.Store;
  var CATS = ['All', 'Science', 'Culture', 'Essays', 'Technology', 'Fiction', 'Life'];
  var state = { cat: 'All', query: '', sort: 'latest', cover: 0, signupRole: 'viewer' };
  var flash = null;
  var revealIO = null;

  /* ---------------- helpers ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function user() { return Store.currentUser(); }
  function isMod(u) { return u && (u.role === 'moderator' || u.role === 'owner'); }
  function canWrite(u) { return u && (u.role === 'poster' || u.role === 'moderator' || u.role === 'owner'); }
  function initials(name) {
    return String(name || '?').split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();
  }
  function avatar(name, cls) { return '<span class="avatar ' + (cls || '') + '">' + esc(initials(name)) + '</span>'; }
  function fmtDate(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function ago(ts) {
    if (!ts) return '';
    var d = Math.floor((Date.now() - ts) / 86400000);
    if (d <= 0) return 'today';
    if (d === 1) return 'yesterday';
    if (d < 30) return d + ' days ago';
    return fmtDate(ts);
  }
  function compact(n) {
    n = n || 0;
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }
  function roleLabel(r) {
    return { owner: 'Owner', moderator: 'Moderator', poster: 'Poster', viewer: 'Viewer', 'mod-pending': 'Mod applicant' }[r] || r;
  }
  function coverStyle(i) {
    var c = Store.covers[((i % Store.covers.length) + Store.covers.length) % Store.covers.length];
    return 'background:radial-gradient(120% 120% at 18% 8%,' + c[2] + '59,transparent 52%),' +
      'radial-gradient(110% 110% at 88% 95%,' + c[3] + ',transparent 62%),' +
      'linear-gradient(135deg,' + c[1] + ',' + c[0] + ')';
  }
  function statusBadge(a) {
    if (a.status === 'published') return '<span class="badge badge-published">Published</span>';
    if (a.status === 'rejected') return '<span class="badge badge-rejected">Rejected</span>';
    return '<span class="badge badge-pending">Pending review</span>';
  }
  function toast(msg, type) {
    var box = $('#toasts');
    var t = document.createElement('div');
    t.className = 'toast' + (type ? ' ' + type : '');
    t.innerHTML = '<span>' + esc(msg) + '</span>';
    box.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 360); }, 3400);
  }
  function go(hash) { location.hash = hash; }

  var SVG = {
    heart: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
    bookmark: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    eye: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    arrow: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>',
    check: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    x: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
  };

  function renderBody(text) {
    var blocks = String(text || '').split(/\n{2,}/);
    return blocks.map(function (b) {
      b = b.trim();
      if (!b) return '';
      if (b.indexOf('### ') === 0) return '<h3>' + esc(b.slice(4)) + '</h3>';
      if (b.indexOf('## ') === 0) return '<h2>' + esc(b.slice(3)) + '</h2>';
      if (b.indexOf('# ') === 0) return '<h2>' + esc(b.slice(2)) + '</h2>';
      var html = esc(b)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');
      return '<p>' + html + '</p>';
    }).join('');
  }
  function plainPreview(text, n) {
    var t = String(text || '').replace(/#{1,3}\s/g, '').replace(/\*\*/g, '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n) + '…' : t;
  }
  function wordCount(text) {
    var m = String(text || '').trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  /* ---------------- data queries ---------------- */
  function allArticles() { return Store.db().articles; }
  function published() {
    return allArticles().filter(function (a) { return a.status === 'published'; })
      .sort(function (a, b) { return (b.publishedAt || b.createdAt) - (a.publishedAt || a.createdAt); });
  }
  function pending() {
    return allArticles().filter(function (a) { return a.status === 'pending'; })
      .sort(function (a, b) { return a.createdAt - b.createdAt; });
  }
  function mine(u) { return u ? allArticles().filter(function (a) { return a.authorId === u.id; }) : []; }
  function pendingApps() {
    return Store.db().applications.filter(function (a) { return a.status === 'pending'; })
      .sort(function (a, b) { return a.createdAt - b.createdAt; });
  }
  function myApplication(u) {
    if (!u) return null;
    var list = Store.db().applications.filter(function (a) { return a.userId === u.id; });
    return list.length ? list[list.length - 1] : null;
  }
  function filterArticles(list) {
    var q = state.query.trim().toLowerCase();
    return list.filter(function (a) {
      if (state.cat !== 'All' && a.category !== state.cat) return false;
      if (!q) return true;
      var hay = (a.title + ' ' + a.excerpt + ' ' + a.authorName + ' ' + a.body).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }
  function sortedArticles(list) {
    var arr = list.slice();
    if (state.sort === 'read') arr.sort(function (a, b) { return b.reads - a.reads; });
    else if (state.sort === 'liked') arr.sort(function (a, b) { return b.likes.length - a.likes.length; });
    else arr.sort(function (a, b) { return (b.publishedAt || b.createdAt) - (a.publishedAt || a.createdAt); });
    return arr;
  }

  /* ---------------- shared fragments ---------------- */
  function likeBtn(a, u, big) {
    var on = u && a.likes.indexOf(u.id) !== -1;
    return '<button class="icon-btn' + (on ? ' liked' : '') + '" data-action="like" data-id="' + a.id + '" aria-label="Like article">' +
      SVG.heart + '<span data-like-count="' + a.id + '">' + a.likes.length + '</span></button>';
  }
  function bookmarkBtn(a, u) {
    var on = u && a.bookmarkedBy.indexOf(u.id) !== -1;
    return '<button class="icon-btn' + (on ? ' bookmarked' : '') + '" data-action="bookmark" data-id="' + a.id + '" aria-label="Bookmark article">' +
      SVG.bookmark + '<span>' + (on ? 'Saved' : 'Save') + '</span></button>';
  }
  function articleCard(a, u, delay) {
    return '<article class="card reveal' + (delay ? ' ' + delay : '') + '">' +
      '<a class="cover" href="#/read/' + a.id + '" aria-label="' + esc(a.title) + '">' +
      '<span class="cover-art" style="' + coverStyle(a.cover) + '"></span>' +
      '<span class="tag">' + esc(a.category) + '</span>' +
      (a.status !== 'published' ? statusBadge(a) : '') +
      '</a>' +
      '<div class="card-body">' +
      '<h3><a href="#/read/' + a.id + '">' + esc(a.title) + '</a></h3>' +
      '<p class="excerpt">' + esc(a.excerpt) + '</p>' +
      '<div class="card-meta">' + avatar(a.authorName) + '<span><b style="color:var(--text)">' + esc(a.authorName) + '</b></span><span>·</span><span>' + fmtDate(a.publishedAt || a.createdAt) + '</span></div>' +
      '<div class="card-foot">' +
      '<span class="icon-btn" style="cursor:default">' + SVG.eye + compact(a.reads) + '</span>' +
      likeBtn(a, u) + bookmarkBtn(a, u) +
      '<a class="icon-btn" href="#/read/' + a.id + '" style="margin-left:auto">Read ' + SVG.arrow + '</a>' +
      '</div></div></article>';
  }
  function featuredCard(a, u) {
    return '<article class="featured reveal in">' +
      '<a class="cover" href="#/read/' + a.id + '"><span class="cover-art" style="' + coverStyle(a.cover) + '"></span><span class="tag">' + esc(a.category) + ' · Featured</span></a>' +
      '<div class="card-body">' +
      '<span class="eyebrow">Editor\'s pick</span>' +
      '<h3><a href="#/read/' + a.id + '">' + esc(a.title) + '</a></h3>' +
      '<p class="excerpt" style="-webkit-line-clamp:4">' + esc(a.excerpt) + '</p>' +
      '<div class="card-meta">' + avatar(a.authorName) + '<b style="color:var(--text)">' + esc(a.authorName) + '</b><span>·</span><span>' + fmtDate(a.publishedAt || a.createdAt) + '</span><span>·</span><span>' + compact(a.reads) + ' reads</span></div>' +
      '<div style="margin-top:22px;display:flex;gap:10px;flex-wrap:wrap"><a class="btn btn-gold btn-sm" href="#/read/' + a.id + '">Read the article ' + SVG.arrow + '</a>' + likeBtn(a, u) + bookmarkBtn(a, u) + '</div>' +
      '</div></article>';
  }

  /* ---------------- header ---------------- */
  function renderHeader(route) {
    var u = user();
    var nav = '<a href="#/" class="' + (route === 'home' || route === 'read' ? 'active' : '') + '">Home</a>';
    if (canWrite(u)) nav += '<a href="#/write" class="' + (route === 'write' ? 'active' : '') + '">Write</a>';
    if (isMod(u)) nav += '<a href="#/queue" class="' + (route === 'queue' ? 'active' : '') + '">Mod queue' + (pending().length ? ' (' + pending().length + ')' : '') + '</a>';
    if (u && u.role === 'owner') nav += '<a href="#/owner" class="' + (route === 'owner' ? 'active' : '') + '">Owner</a>';
    if (u && u.role !== 'moderator' && u.role !== 'owner') {
      nav += '<a href="#/apply" class="' + (route === 'apply' ? 'active' : '') + '">' + (u.role === 'mod-pending' ? 'My mod application' : 'Apply to be a mod') + '</a>';
    }
    if (!u) nav += '<a href="#/apply" class="' + (route === 'apply' ? 'active' : '') + '">Apply to be a mod</a>';

    var right;
    if (u) {
      var badgeCls = u.role === 'owner' ? 'badge-owner' : (u.role === 'moderator' ? 'badge-role' : '');
      right = '<a class="user-chip" href="#/dashboard" title="Your dashboard">' + avatar(u.name) +
        '<span class="who"><b>' + esc(u.name.split(' ')[0]) + '</b><span>' + esc(roleLabel(u.role)) + '</span></span></a>' +
        (u.role === 'owner' ? '<span class="badge ' + badgeCls + '">Owner</span>' : '') +
        '<button class="btn btn-sm" data-action="logout">Log out</button>';
    } else {
      right = '<a class="btn btn-sm" href="#/login">Log in</a><a class="btn btn-gold btn-sm" href="#/signup">Sign up</a>';
    }

    $('#siteHeader').innerHTML =
      '<div class="header-in">' +
      '<a class="logo" href="#/">EMONIUM<span class="logo-dot">.</span><span class="logo-tld">com</span></a>' +
      '<nav class="main-nav" id="mainNav">' + nav + '</nav>' +
      '<div class="header-right">' + right +
      '<button class="burger" data-action="menu" aria-label="Menu">☰</button></div>' +
      '</div>';
  }

  /* ---------------- views: home ---------------- */
  function heroWord(word, i, em) {
    return '<span class="word" style="animation-delay:' + (0.15 + i * 0.13) + 's">' + (em ? '<em>' + word + '</em>' : word) + '</span>';
  }
  function viewHome(u) {
    var pub = published();
    var totalReads = pub.reduce(function (s, a) { return s + a.reads; }, 0);
    var people = Store.db().users;
    var nPosters = people.filter(function (x) { return x.role === 'poster' || x.role === 'moderator'; }).length;
    var nMods = people.filter(function (x) { return x.role === 'moderator'; }).length;

    var tickerItems = pub.slice(0, 6).map(function (a) {
      return '<a class="ticker-item" href="#/read/' + a.id + '"><i></i>' + esc(a.title) + '</a>';
    }).join('');
    if (!tickerItems) tickerItems = '<span class="ticker-item"><i></i>Emonium — ideas worth keeping</span>';

    var feat = pub.find(function (a) { return a.featured; }) || pub[0];
    var chips = CATS.map(function (c) {
      return '<button class="cat-chip' + (state.cat === c ? ' on' : '') + '" data-action="filter-cat" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
    }).join('');

    return '' +
    '<section class="hero">' +
      '<div class="hero-fallback-bg"></div>' +
      '<canvas id="glCanvas" aria-hidden="true"></canvas>' +
      '<div class="hero-shade"></div>' +
      '<div class="wrap hero-in">' +
        '<div class="gl-chip" data-gl-chip><span class="ok"></span> WebGL2 motion graphics · live shader</div>' +
        '<h1>' + heroWord('Ideas', 0) + ' ' + heroWord('worth', 1) + ' ' + heroWord('keeping.', 2, true) + '</h1>' +
        '<p class="hero-sub"><span class="live-dot"></span>Emonium is a magazine with three ends: <b>posters</b> write, <b>moderators</b> verify every article, and <b>viewers</b> read the result — all overseen by the owner.</p>' +
        '<div class="hero-ctas">' +
          '<button class="btn btn-gold" data-action="scroll-latest">Start reading ' + SVG.arrow + '</button>' +
          '<a class="btn" href="' + (u ? '#/write' : '#/signup') + '">Post the first article</a>' +
        '</div>' +
        '<div class="hero-stats">' +
          '<div class="hstat"><b><span data-count="' + pub.length + '">0</span></b><span>Published articles</span></div>' +
          '<div class="hstat"><b><span data-count="' + nPosters + '">0</span></b><span>Writers &amp; mods</span></div>' +
          '<div class="hstat"><b><span data-count="' + totalReads + '">0</span></b><span>Total reads</span></div>' +
          '<div class="hstat"><b><span data-count="' + Math.max(nMods, 1) + '">0</span></b><span>Guardians on duty</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="scroll-hint">Scroll</div>' +
    '</section>' +

    '<div class="ticker" aria-hidden="true"><div class="ticker-track">' + tickerItems + tickerItems + '</div></div>' +

    '<section class="section wrap" id="latest">' +
      '<div class="section-head reveal in">' +
        '<div><span class="eyebrow">The reading room</span><h2>Latest from the floor</h2></div>' +
        '<p>Only verified, published articles reach this page. Everything here passed a moderator first.</p>' +
      '</div>' +
      '<div class="toolbar reveal in">' +
        '<label class="search-box"><span aria-hidden="true">⌕</span><input id="homeSearch" type="search" placeholder="Search titles, authors, topics…" value="' + esc(state.query) + '" autocomplete="off"></label>' +
        '<select class="select" id="homeSort" style="width:auto;min-width:170px" aria-label="Sort articles">' +
          '<option value="latest"' + (state.sort === 'latest' ? ' selected' : '') + '>Latest first</option>' +
          '<option value="read"' + (state.sort === 'read' ? ' selected' : '') + '>Most read</option>' +
          '<option value="liked"' + (state.sort === 'liked' ? ' selected' : '') + '>Most liked</option>' +
        '</select>' +
      '</div>' +
      '<div class="cat-chips reveal in" style="margin-bottom:26px">' + chips + '</div>' +
      '<div id="homeFeatured">' + (state.cat === 'All' && !state.query.trim() && feat ? featuredCard(feat, u) : '') + '</div>' +
      '<div id="articleGrid">' + gridHTML(u) + '</div>' +
    '</section>' +

    '<section class="section wrap">' +
      '<div class="section-head reveal">' +
        '<div><span class="eyebrow">How Emonium works</span><h2>Four ends, one house</h2></div>' +
        '<p>Every article travels the same short road: written, verified, published, read.</p>' +
      '</div>' +
      '<div class="ends">' +
        '<div class="end-card end-poster reveal"><div class="num">01</div><span class="who-tag" style="color:var(--gold)">The poster end</span><h3>Posters write</h3><p>Sign up as a poster, draft an article, and send it in. Nothing goes live on a poster\'s say-so alone.</p><a class="btn btn-sm" href="' + (u ? '#/write' : '#/signup') + '">Become a poster</a></div>' +
        '<div class="end-card end-mod reveal d1"><div class="num">02</div><span class="who-tag" style="color:var(--teal)">The moderator end</span><h3>Mods verify</h3><p>Apply to join the mod team. The owner approves your application, then you verify — or reject with a reason — every submission.</p><a class="btn btn-sm" href="#/apply">Apply to be a mod</a></div>' +
        '<div class="end-card end-viewer reveal d2"><div class="num">03</div><span class="who-tag" style="color:var(--violet)">The viewer end</span><h3>Viewers read</h3><p>Everything on the reading-room floor has been checked. Like, save, and follow the writers you love.</p><button class="btn btn-sm" data-action="scroll-latest">Browse articles</button></div>' +
        '<div class="end-card end-owner reveal d3"><div class="num">04</div><span class="who-tag" style="color:var(--rose)">The owner end</span><h3>The owner oversees</h3><p>One owner keeps the keys: approving moderators, managing accounts, and having the final word on the whole floor.</p>' + (u && u.role === 'owner' ? '<a class="btn btn-sm" href="#/owner">Open owner console</a>' : '<a class="btn btn-sm" href="#/login">Owner sign-in</a>') + '</div>' +
      '</div>' +
    '</section>' +

    '<section class="wrap" style="padding:70px 24px 90px">' +
      '<div class="block reveal" style="text-align:center;padding:48px 34px;background:linear-gradient(140deg,var(--panel2),var(--panel));margin:0">' +
        '<span class="eyebrow">Your turn</span>' +
        '<h2 style="font-family:var(--serif);font-size:clamp(1.7rem,4vw,2.5rem);margin:10px 0 12px">Have something worth keeping?</h2>' +
        '<p class="muted" style="max-width:540px;margin:0 auto 26px">Post your first article as a poster and a moderator will verify it for the reading room. Rather keep watch? Apply to be a mod.</p>' +
        '<div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">' +
          '<a class="btn btn-gold" href="' + (u ? '#/write' : '#/signup') + '">Post an article ' + SVG.arrow + '</a>' +
          '<a class="btn" href="#/apply">Apply to be a moderator</a>' +
        '</div>' +
      '</div>' +
    '</section>';
  }
  function gridHTML(u) {
    var list = sortedArticles(filterArticles(published()));
    /* when showing the featured card above, don't repeat it in the grid */
    if (state.cat === 'All' && !state.query.trim()) {
      var feat = published().find(function (a) { return a.featured; }) || published()[0];
      if (feat) list = list.filter(function (a) { return a.id !== feat.id; });
    }
    if (!list.length) {
      return '<div class="empty"><p class="big">Nothing on this shelf yet</p><p>No published articles match. Try another search — or be the first to post one.</p><p style="margin-top:18px"><a class="btn btn-gold btn-sm" href="#/write">Post an article</a></p></div>';
    }
    var delays = ['', 'd1', 'd2', 'd3', 'd4'];
    return '<div class="grid">' + list.map(function (a, i) { return articleCard(a, u, i < 5 ? delays[i] : ''); }).join('') + '</div>' +
      '<p class="muted small" style="margin-top:18px" data-result-count>' + list.length + ' article' + (list.length === 1 ? '' : 's') + ' found</p>';
  }

  /* ---------------- views: read ---------------- */
  function viewRead(u, id) {
    var a = Store.articleById(id);
    if (!a) return notFound('This article could not be found. It may have been removed.');
    var isAuthor = u && u.id === a.authorId;
    var canPreview = a.status === 'published' || isAuthor || isMod(u);
    if (!canPreview) return notFound('This article is still waiting for a moderator and is not public yet.');
    if (a.status === 'published') { a.reads++; Store.save(); }
    var related = published().filter(function (x) { return x.id !== a.id; }).slice(0, 3);
    return '' +
    '<section class="read-hero"><span class="cover-art" style="' + coverStyle(a.cover) + '"></span>' +
      '<div class="wrap read-hero-inner">' +
        '<a class="back-link" href="#/">&larr; Back to the reading room</a>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="tag">' + esc(a.category) + '</span>' + statusBadge(a) + '</div>' +
        '<h1>' + esc(a.title) + '</h1>' +
        '<p class="excerpt">' + esc(a.excerpt) + '</p>' +
        '<div class="card-meta" style="font-size:.9rem">' + avatar(a.authorName) +
          '<b style="color:var(--text)">' + esc(a.authorName) + '</b><span>·</span><span>' + fmtDate(a.publishedAt || a.createdAt) + '</span><span>·</span><span>' + compact(a.reads) + ' reads</span><span>·</span><span>' + wordCount(a.body) + ' words</span></div>' +
        (a.status === 'rejected' && a.rejectReason ? '<div class="alert alert-err" style="margin-top:20px"><b>Rejected by a moderator:</b> ' + esc(a.rejectReason) + '</div>' : '') +
      '</div></section>' +
    '<article class="article-body">' +
      renderBody(a.body) +
      '<div class="read-actions">' + likeBtn(a, u) + bookmarkBtn(a, u) +
        '<button class="icon-btn" data-action="copy-link">' + SVG.check + '<span>Copy link</span></button>' +
        (isAuthor || (u && u.role === 'owner') ? '<a class="icon-btn" href="#/write?id=' + a.id + '">Edit article</a>' : '') +
      '</div>' +
      '<p class="muted small">Published on Emonium.com after moderator verification.</p>' +
    '</article>' +
    (related.length ? '<section class="wrap" style="padding-bottom:90px"><div class="section-head"><div><span class="eyebrow">Keep reading</span><h2>More from the floor</h2></div></div><div class="grid">' +
      related.map(function (r, i) { return articleCard(r, u, ['d1', 'd2', 'd3'][i] || ''); }).join('') + '</div></section>' : '');
  }

  function notFound(msg) {
    return '<div class="page wrap"><div class="narrow"><div class="empty"><p class="big">Not here</p><p>' + esc(msg) + '</p><p style="margin-top:18px"><a class="btn btn-gold" href="#/">Back to the reading room</a></p></div></div></div>';
  }

  /* ---------------- views: auth ---------------- */
  function demoBox() {
    return '<div class="demo-box"><h4>Shared database is live</h4>' +
      '<p class="hint" style="margin:0">One account works on every device. <a href="#/signup" style="color:var(--gold2);font-weight:700">Sign up free</a> — posters post for moderator review, moderators apply and are approved by the owner. The first account created can be promoted to Owner from the Supabase SQL Editor.</p></div>';
  }
  function viewLogin(u) {
    if (u) { setTimeout(function () { go('#/dashboard'); }, 0); return '<div class="page wrap"></div>'; }
    return '<div class="page wrap"><div class="narrow"><div class="panel view-enter">' +
      '<span class="eyebrow">Welcome back</span><h1 style="font-size:2.1rem">Log in to Emonium</h1>' +
      '<p class="muted" style="margin:0 0 24px">Posters, moderators, viewers and the owner all sign in here.</p>' +
      '<div class="tabs"><a class="on" href="#/login">Log in</a><a href="#/signup">Sign up</a></div>' +
      '<form id="loginForm" novalidate>' +
        '<div class="field"><label for="liEmail">Email</label><input class="input" id="liEmail" type="email" required placeholder="you@emonium.com" autocomplete="email"></div>' +
        '<div class="field"><label for="liPass">Password</label><input class="input" id="liPass" type="password" required placeholder="••••••••" autocomplete="current-password"></div>' +
        '<button class="btn btn-gold" type="submit" style="width:100%">Log in ' + SVG.arrow + '</button>' +
      '</form>' +
      demoBox() +
      '<p class="small muted" style="margin-top:20px;text-align:center">New here? <a href="#/signup" style="color:var(--gold2);font-weight:700">Create an account</a> · <a href="#/apply" style="color:var(--gold2);font-weight:700">Apply to be a mod</a></p>' +
      '</div></div></div>';
  }
  function viewSignup(u) {
    if (u) { setTimeout(function () { go('#/dashboard'); }, 0); return '<div class="page wrap"></div>'; }
    var roleOpts = [
      ['viewer', '👁', 'Viewer', 'Read, like & save'],
      ['poster', '✍', 'Poster', 'Post articles for review'],
      ['moderator', '🛡', 'Moderator', 'Apply — owner approves']
    ];
    return '<div class="page wrap"><div class="narrow"><div class="panel view-enter">' +
      '<span class="eyebrow">Join the house</span><h1 style="font-size:2.1rem">Create your account</h1>' +
      '<p class="muted" style="margin:0 0 24px">Pick your end of Emonium. Moderators apply here and are approved by the owner before they can verify anything.</p>' +
      '<div class="tabs"><a href="#/login">Log in</a><a class="on" href="#/signup">Sign up</a></div>' +
      '<form id="signupForm" novalidate>' +
        '<div class="field"><label>I want to be a…</label><div class="role-pick">' +
          roleOpts.map(function (r, i) {
            return '<div class="role-opt' + (i === 0 ? ' on' : '') + '" data-action="pick-role" data-role="' + r[0] + '"><span class="ic">' + r[1] + '</span><b>' + r[2] + '</b><span>' + r[3] + '</span></div>';
          }).join('') +
        '</div><input type="hidden" id="suRole" value="viewer"></div>' +
        '<div class="field"><label for="suName">Display name</label><input class="input" id="suName" type="text" required placeholder="Your name, as readers will see it" autocomplete="name"></div>' +
        '<div class="field"><label for="suEmail">Email</label><input class="input" id="suEmail" type="email" required placeholder="you@emonium.com" autocomplete="email"></div>' +
        '<div class="field"><label for="suPass">Password</label><input class="input" id="suPass" type="password" required minlength="6" placeholder="At least 6 characters" autocomplete="new-password"></div>' +
        '<div id="modFields" style="display:none">' +
          '<div class="alert alert-info">Moderator applications are reviewed by the owner. Until you are approved you can read and draft, but you cannot verify articles.</div>' +
          '<div class="field"><label for="suExp">Moderation experience</label><textarea class="input" id="suExp" rows="3" placeholder="Where have you kept watch before? School, community, work — anything honest."></textarea></div>' +
          '<div class="field"><label for="suReason">Why do you want to be a mod?</label><textarea class="input" id="suReason" rows="3" placeholder="Why Emonium, why now…"></textarea></div>' +
        '</div>' +
        '<button class="btn btn-gold" type="submit" style="width:100%">Create account ' + SVG.arrow + '</button>' +
      '</form>' +
      '<p class="small muted" style="margin-top:20px;text-align:center">Already have an account? <a href="#/login" style="color:var(--gold2);font-weight:700">Log in</a></p>' +
      '</div></div></div>';
  }

  /* ---------------- views: write (poster end) ---------------- */
  function viewWrite(u, editId) {
    if (!u) {
      setTimeout(function () { flash = 'Log in (or sign up as a poster) to post your first article.'; go('#/login'); }, 0);
      return '<div class="page wrap"></div>';
    }
    var editing = editId ? Store.articleById(editId) : null;
    if (editId && !editing) return notFound('That draft could not be found.');
    if (editing && editing.authorId !== u.id && u.role !== 'owner') return notFound('You can only edit your own articles.');
    if (editing && editing.status === 'published' && u.role !== 'owner') {
      return '<div class="page wrap"><div class="narrow"><div class="empty"><p class="big">Already published</p><p>Published articles are locked so readers always see the verified text. Your moderators can unpublish from the queue if a fix is needed.</p><p style="margin-top:18px"><a class="btn btn-gold" href="#/read/' + editing.id + '">View article</a></p></div></div></div>';
    }
    if (!canWrite(u) && !editing) {
      return '<div class="page wrap"><div class="narrow"><div class="panel" style="text-align:center">' +
        '<span class="eyebrow">The poster end</span><h1 style="font-size:2rem">Become a poster to write</h1>' +
        '<p class="muted">You are signed in as a viewer. Upgrade to a poster to post articles for moderator verification — it takes one click, no re-signup.</p>' +
        '<button class="btn btn-gold" data-action="become-poster" style="margin-top:10px">Become a poster ' + SVG.arrow + '</button>' +
        '<p style="margin-top:16px"><button class="btn btn-sm" data-action="goto-apply">Rather moderate? Apply to be a mod</button></p>' +
        '</div></div></div>';
    }
    state.cover = editing ? editing.cover : 0;
    var swatches = Store.covers.map(function (c, i) {
      return '<button type="button" class="swatch' + (state.cover === i ? ' on' : '') + '" data-action="pick-cover" data-cover="' + i + '" style="' + coverStyle(i) + '" aria-label="Cover theme ' + (i + 1) + '"></button>';
    }).join('');
    var catOpts = CATS.slice(1).map(function (c) {
      return '<option' + (editing && editing.category === c ? ' selected' : '') + '>' + c + '</option>';
    }).join('');

    return '<div class="page wrap wide">' +
      '<span class="eyebrow">Poster end · ' + esc(roleLabel(u.role)) + '</span>' +
      '<h1 style="font-family:var(--serif);font-size:clamp(2rem,4.5vw,3rem);margin:8px 0 6px;font-weight:600">' + (editing ? 'Revise your article' : 'Post an article') + '</h1>' +
      '<p class="muted" style="max-width:620px;margin:0 0 30px">Your article goes to the moderator queue first. Once a mod verifies it, it appears in the reading room for viewers.</p>' +
      (editing && editing.status === 'rejected' && editing.rejectReason ? '<div class="alert alert-err"><b>A moderator sent this back:</b> ' + esc(editing.rejectReason) + ' — fix it up and resubmit below.</div>' : '') +
      '<form id="writeForm" data-edit-id="' + (editing ? editing.id : '') + '" novalidate><div class="write-grid">' +
        '<div class="panel" style="padding:30px">' +
          '<div class="field"><label for="wTitle">Title</label><input class="input" id="wTitle" type="text" required placeholder="A title worth keeping…" value="' + esc(editing ? editing.title : '') + '"></div>' +
          '<div class="field"><label for="wCat">Category</label><select class="select" id="wCat">' + catOpts + '</select></div>' +
          '<div class="field"><label for="wExcerpt">Standfirst (short summary)</label><textarea class="input" id="wExcerpt" rows="3" maxlength="280" placeholder="One or two sentences that make a viewer stop and click. Leave blank and we will derive one from your opening.">' + esc(editing ? editing.excerpt : '') + '</textarea><p class="hint">Max 280 characters. Shown on cards and at the top of the article.</p></div>' +
          '<div class="field"><label>Cover artwork</label><div class="swatches">' + swatches + '</div><p class="hint">Abstract cover themes, generated live in the browser.</p></div>' +
          '<div class="field" style="margin-bottom:6px"><label for="wBody">Article body</label>' +
          '<textarea class="input body-input" id="wBody" required placeholder="Write your article here…&#10;&#10;Start a new paragraph with ## for a heading, **bold** for emphasis.">' + esc(editing ? editing.body : '') + '</textarea>' +
          '<div class="wordcount"><span id="wCount">' + wordCount(editing ? editing.body : '') + '</span> words · minimum 150</div></div>' +
        '</div>' +
        '<div>' +
          '<div class="block"><h2 style="font-size:1.25rem">Before you send it in</h2>' +
          '<ul class="guide">' +
            '<li>A moderator reads every word before publication.</li>' +
            '<li>Clear title, honest summary, real paragraphs.</li>' +
            '<li>Use <b>## headings</b> so viewers can skim the shape.</li>' +
            '<li>Rejected? You will get a reason and can resubmit.</li>' +
          '</ul></div>' +
          '<div class="block"><h2 style="font-size:1.25rem">Where it goes</h2><p class="sub" style="margin-bottom:14px">Pending → moderator verifies → published for viewers. You can track it anytime on your dashboard.</p>' +
          '<button class="btn btn-gold" type="submit" style="width:100%">' + (editing ? 'Resubmit for review ' + SVG.arrow : 'Send to moderators ' + SVG.arrow) + '</button>' +
          '<p style="text-align:center;margin:14px 0 0"><a class="small muted" href="#/dashboard">Back to dashboard</a></p></div>' +
        '</div>' +
      '</div></form></div>';
  }

  /* ---------------- views: apply (moderator application) ---------------- */
  function viewApply(u) {
    if (u && isMod(u)) {
      return '<div class="page wrap"><div class="narrow"><div class="panel" style="text-align:center">' +
        '<span class="eyebrow">Moderator end</span><h1 style="font-size:2rem">You are already on the team</h1>' +
        '<p class="muted">Signed in as <b style="color:var(--text)">' + esc(u.name) + '</b> (' + esc(roleLabel(u.role)) + '). Head to the verification queue.</p>' +
        '<a class="btn btn-gold" href="#/queue" style="margin-top:8px">Open the mod queue ' + SVG.arrow + '</a></div></div></div>';
    }
    var app = myApplication(u);
    if (app && app.status === 'pending') {
      return '<div class="page wrap"><div class="narrow"><div class="panel">' +
        '<span class="eyebrow">Moderator end</span><h1 style="font-size:2rem">Application with the owner</h1>' +
        '<div class="alert alert-info">Your application is <b>pending</b>. The owner reviews every mod application personally. When approved, your account becomes a moderator and the queue opens to you.</div>' +
        '<p><b>Experience</b></p><p class="muted">' + esc(app.experience || '—') + '</p>' +
        '<p><b>Why Emonium</b></p><p class="muted">' + esc(app.reason || '—') + '</p>' +
        '<p class="small muted">Applied ' + fmtDate(app.createdAt) + ' · ' + esc(app.email) + '</p>' +
        '</div></div></div>';
    }
    var loggedFields = u
      ? '<p class="muted small">Applying as <b style="color:var(--text)">' + esc(u.name) + '</b> (' + esc(u.email) + ') · ' + esc(roleLabel(u.role)) + '</p>'
      : '<div class="field"><label for="apName">Your name</label><input class="input" id="apName" type="text" placeholder="Display name readers will see"></div>' +
        '<div class="field"><label for="apEmail">Email</label><input class="input" id="apEmail" type="email" placeholder="you@emonium.com"></div>' +
        '<div class="field"><label for="apPass">Choose a password</label><input class="input" id="apPass" type="password" placeholder="At least 6 characters — this creates your account"></div>';
    return '<div class="page wrap"><div class="narrow"><div class="panel view-enter">' +
      '<span class="eyebrow">Moderator end · Applications open</span>' +
      '<h1 style="font-size:2.1rem">Apply to be a mod</h1>' +
      '<p class="muted" style="margin:0 0 22px">Mods are the verification end of Emonium: you read poster submissions and publish — or send back with a reason — what viewers see. The <b style="color:var(--text)">owner</b> approves every application personally.</p>' +
      (app && app.status === 'rejected' ? '<div class="alert alert-err">Your previous application was not approved. You are welcome to apply again with more detail below. <span class="muted">(' + fmtDate(app.createdAt) + ')</span></div>' : '') +
      '<form id="applyForm" novalidate>' + loggedFields +
        '<div class="field"><label for="apExp">Moderation experience</label><textarea class="input" id="apExp" rows="4" placeholder="Where have you kept watch before? Communities, classrooms, group chats with rules — honest beats fancy."></textarea></div>' +
        '<div class="field"><label for="apReason">Why do you want to moderate Emonium?</label><textarea class="input" id="apReason" rows="4" placeholder="What would you protect here? What standard would you hold?"></textarea></div>' +
        '<button class="btn btn-gold" type="submit" style="width:100%">Submit application to the owner ' + SVG.arrow + '</button>' +
        '<p class="hint" style="text-align:center">Approval flips your account to Moderator. Until then you can still read — and posters can still post.</p>' +
      '</form>' +
      (u ? '' : demoBox()) +
      '</div></div></div>';
  }

  /* ---------------- shared dashboard fragments ---------------- */
  function statCard(value, label, sub) {
    return '<div class="stat"><b>' + value + '</b><span>' + label + '</span>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div>';
  }
  function articleRow(a, u, opts) {
    opts = opts || {};
    var actions = '';
    if (opts.mine) {
      if (a.status === 'published') actions += '<a class="btn btn-sm" href="#/read/' + a.id + '">View</a>';
      else actions += '<a class="btn btn-sm" href="#/write?id=' + a.id + '">Edit &amp; resubmit</a>';
    }
    if (opts.manage) {
      if (a.status === 'pending') actions += '<button class="btn btn-teal btn-sm" data-action="approve-article" data-id="' + a.id + '">' + SVG.check + ' Publish</button>';
      if (a.status === 'published') actions += '<button class="btn btn-sm" data-action="unpublish-article" data-id="' + a.id + '">Unpublish</button>';
    }
    if (opts.owner) {
      actions += '<button class="btn btn-sm" data-action="feature-article" data-id="' + a.id + '">' + (a.featured ? 'Unfeature' : 'Feature') + '</button>';
    }
    if (opts.mine || opts.owner || opts.manage) {
      actions += '<button class="btn btn-rose btn-sm" data-action="delete-article" data-id="' + a.id + '">Delete</button>';
    }
    return '<div class="row-item"><div class="grow">' +
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:5px"><span class="tag">' + esc(a.category) + '</span>' + statusBadge(a) + (a.featured ? '<span class="badge badge-owner">Featured</span>' : '') + '</div>' +
      '<h4><a href="#/read/' + a.id + '">' + esc(a.title) + '</a></h4>' +
      '<p>' + esc(a.authorName) + ' · ' + compact(a.reads) + ' reads · ' + a.likes.length + ' likes · ' + fmtDate(a.publishedAt || a.createdAt) + '</p>' +
      (a.status === 'rejected' && a.rejectReason ? '<p style="color:var(--rose);margin-top:5px">Mod\'s reason: ' + esc(a.rejectReason) + '</p>' : '') +
      '<div class="reject-slot"></div>' +
      '</div><div class="row-actions">' + actions + '</div></div>';
  }
  function queueCard(a, u) {
    return '<div class="queue-card reveal in">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="tag">' + esc(a.category) + '</span>' + statusBadge(a) +
      '<span class="small muted" style="margin-left:auto">Submitted ' + ago(a.createdAt) + ' · ' + wordCount(a.body) + ' words</span></div>' +
      '<h3><a href="#/read/' + a.id + '">' + esc(a.title) + '</a></h3>' +
      '<div class="card-meta">' + avatar(a.authorName) + '<b style="color:var(--text)">' + esc(a.authorName) + '</b><span>poster</span></div>' +
      '<p class="muted" style="margin:12px 0 0">' + esc(a.excerpt) + '</p>' +
      '<div class="preview">' + esc(plainPreview(a.body, 520)) + '</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
        '<button class="btn btn-teal btn-sm" data-action="approve-article" data-id="' + a.id + '">' + SVG.check + ' Verify &amp; publish</button>' +
        '<button class="btn btn-rose btn-sm" data-action="reject-toggle" data-id="' + a.id + '">Reject…</button>' +
        '<a class="btn btn-sm" href="#/read/' + a.id + '">Full preview</a>' +
      '</div>' +
      '<div class="reject-slot"></div>' +
      '</div>';
  }
  function rejectBoxHTML(id) {
    return '<div class="reject-box"><label style="display:block;font-weight:700;font-size:.86rem;margin-bottom:8px">Reason this article is being rejected <span class="muted">(the poster will see this)</span></label>' +
      '<textarea class="input" data-reject-reason="' + id + '" rows="3" placeholder="Be specific and kind: what to fix, what standard it missed…"></textarea>' +
      '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">' +
      '<button class="btn btn-rose btn-sm" data-action="reject-confirm" data-id="' + id + '">Confirm rejection</button>' +
      '<button class="btn btn-sm" data-action="reject-cancel">Cancel</button></div></div>';
  }
  function applicationRow(app) {
    var target = Store.userById(app.userId);
    return '<div class="row-item"><div class="grow">' +
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' + avatar(app.name) +
      '<b>' + esc(app.name) + '</b><span class="muted small">' + esc(app.email) + '</span>' +
      '<span class="badge badge-pending">Pending</span>' +
      (target ? '<span class="badge" style="color:var(--muted)">currently: ' + esc(roleLabel(target.role)) + '</span>' : '') + '</div>' +
      '<p style="margin-top:10px"><b style="color:var(--text)">Experience:</b> ' + esc(app.experience || '—') + '</p>' +
      '<p style="margin-top:6px"><b style="color:var(--text)">Why Emonium:</b> ' + esc(app.reason || '—') + '</p>' +
      '<p class="small" style="color:var(--muted2);margin-top:8px">Applied ' + fmtDate(app.createdAt) + ' (' + ago(app.createdAt) + ')</p>' +
      '</div><div class="row-actions">' +
      '<button class="btn btn-teal btn-sm" data-action="approve-mod" data-id="' + app.id + '">' + SVG.check + ' Approve mod</button>' +
      '<button class="btn btn-rose btn-sm" data-action="reject-mod" data-id="' + app.id + '">Decline</button>' +
      '</div></div>';
  }

  /* ---------------- views: dashboard ---------------- */
  function viewDashboard(u) {
    if (!u) {
      setTimeout(function () { flash = 'Log in to open your dashboard.'; go('#/login'); }, 0);
      return '<div class="page wrap"></div>';
    }
    var db = Store.db();
    var head = '<span class="eyebrow">Dashboard · ' + esc(roleLabel(u.role)) + ' end</span>' +
      '<h1>Good to see you, ' + esc(u.name.split(' ')[0]) + '.</h1>' +
      '<p class="muted" style="margin:0">Signed in as ' + esc(u.email) + ' · member since ' + fmtDate(u.createdAt) + '</p>';

    if (u.role === 'mod-pending') {
      var app = myApplication(u);
      return '<div class="page wrap">' +
        '<div class="dash-head"><div>' + head + '</div></div>' +
        '<div class="alert alert-info"><b>Your mod application is with the owner.</b> ' + (app ? 'Applied ' + fmtDate(app.createdAt) + '. ' : '') + 'The owner approves moderators personally — check back soon, or take a look at <a href="#/apply" style="text-decoration:underline">your application</a>.</div>' +
        '<div class="stats">' + statCard(0, 'Articles verified', 'opens once approved') + statCard(pending().length, 'In the queue', 'waiting for mods') + statCard(published().length, 'Published', 'on the reading floor') + '</div>' +
        '<div class="block"><h2>While you wait</h2><p class="sub">You can still read everything published, and browse the blog below.</p><a class="btn btn-gold btn-sm" href="#/">Browse the reading room ' + SVG.arrow + '</a></div>' +
        '</div>';
    }

    if (u.role === 'viewer') {
      var saved = allArticles().filter(function (a) { return a.bookmarkedBy.indexOf(u.id) !== -1; });
      var liked = allArticles().filter(function (a) { return a.likes.indexOf(u.id) !== -1; });
      return '<div class="page wrap">' +
        '<div class="dash-head"><div>' + head + '</div><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-gold btn-sm" data-action="become-poster">Become a poster</button><a class="btn btn-sm" href="#/apply">Apply to be a mod</a></div></div>' +
        '<div class="stats">' + statCard(saved.length, 'Saved articles', 'your bookmarks') + statCard(liked.length, 'Liked articles', 'your applause') + statCard(published().length, 'Published', 'on the reading floor') + '</div>' +
        '<div class="block"><h2>Your saved shelf</h2><p class="sub">Articles you bookmarked from the reading room.</p>' +
        (saved.length ? saved.map(function (a) { return articleRow(a, u, {}); }).join('') : '<p class="muted">Nothing saved yet — tap <b>Save</b> on any article.</p>') +
        '</div>' +
        (liked.length ? '<div class="block"><h2>Liked by you</h2><p class="sub">Everything you have applauded.</p>' + liked.map(function (a) { return articleRow(a, u, {}); }).join('') + '</div>' : '') +
        '<div class="block"><h2>Move to another end?</h2><p class="sub">Viewers can become posters in one click, or apply to join the moderators (the owner approves mod applications).</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-gold btn-sm" data-action="become-poster">Become a poster</button><a class="btn btn-sm" href="#/apply">Apply to be a mod</a></div></div>' +
        '</div>';
    }

    if (u.role === 'poster') {
      var arts = mine(u).sort(function (a, b) { return b.createdAt - a.createdAt; });
      var myReads = arts.reduce(function (s, a) { return s + a.reads; }, 0);
      var myLikes = arts.reduce(function (s, a) { return s + a.likes.length; }, 0);
      return '<div class="page wrap">' +
        '<div class="dash-head"><div>' + head + '</div><a class="btn btn-gold" href="#/write">+ New article</a></div>' +
        '<div class="stats">' +
          statCard(arts.length, 'My articles', arts.filter(function (a) { return a.status === 'published'; }).length + ' published') +
          statCard(arts.filter(function (a) { return a.status === 'pending'; }).length, 'Pending review', 'with the mods') +
          statCard(compact(myReads), 'Total reads', 'across all my writing') +
          statCard(myLikes, 'Total likes', 'from viewers') +
        '</div>' +
        '<div class="block"><h2>My articles</h2><p class="sub">Pending articles are with the moderators. Rejected ones come back here with a reason — edit and resubmit.</p>' +
        (arts.length ? arts.map(function (a) { return articleRow(a, u, { mine: true }); }).join('') : '<p class="muted">No articles yet. Your first one is one click away.</p><p style="margin-top:14px"><a class="btn btn-gold btn-sm" href="#/write">Post your first article ' + SVG.arrow + '</a></p>') +
        '</div></div>';
    }

    if (u.role === 'moderator') {
      var q = pending();
      var decided = allArticles().filter(function (a) { return a.decidedBy === u.id; }).length;
      return '<div class="page wrap">' +
        '<div class="dash-head"><div>' + head + '</div><a class="btn btn-gold" href="#/queue">Open verification queue (' + q.length + ')</a></div>' +
        '<div class="stats">' +
          statCard(q.length, 'Waiting in queue', 'oldest first') +
          statCard(decided, 'Verified by you', 'your decisions') +
          statCard(published().length, 'Published total', 'on the reading floor') +
          statCard(pendingApps().length, 'Mod applications', 'the owner reviews these') +
        '</div>' +
        '<div class="block"><h2>Next in the queue</h2><p class="sub">Verify and publish, or reject with a reason the poster can act on.</p>' +
        (q.length ? q.slice(0, 3).map(function (a) { return queueCard(a, u); }).join('') + '<p style="margin-top:6px"><a class="btn btn-sm" href="#/queue">See the full queue ' + SVG.arrow + '</a></p>' : '<p class="muted">Queue is clear. Nothing is waiting for verification.</p>') +
        '</div></div>';
    }

    /* owner lands here only via header chip; main owner home is #/owner */
    setTimeout(function () { go('#/owner'); }, 0);
    return '<div class="page wrap"></div>';
  }

  /* ---------------- views: mod queue ---------------- */
  function viewQueue(u) {
    if (!u || !isMod(u)) {
      return '<div class="page wrap"><div class="narrow"><div class="empty"><p class="big">Moderators only</p><p>The verification queue belongs to the moderator end. ' + (u ? 'Your account is a <b>' + esc(roleLabel(u.role)) + '</b>.' : 'Log in with a moderator (or owner) account to get here.') + '</p><p style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><a class="btn btn-gold" href="#/login">Log in</a><a class="btn" href="#/apply">Apply to be a mod</a></p></div></div></div>';
    }
    var q = pending();
    var pub = published();
    return '<div class="page wrap">' +
      '<div class="dash-head"><div><span class="eyebrow">Moderator end · Verification queue</span><h1>The waiting desk</h1><p class="muted" style="margin:0">Read each submission, then verify it for viewers — or reject it with a reason the poster can fix.</p></div>' +
      '<span class="badge badge-pending" style="font-size:.8rem;padding:8px 16px">' + q.length + ' pending</span></div>' +
      (q.length ? q.map(function (a) { return queueCard(a, u); }).join('') : '<div class="empty"><p class="big">Queue clear</p><p>No articles are waiting. Posters send new work to this desk first.</p><p style="margin-top:16px"><a class="btn btn-gold btn-sm" href="#/write">Post an article yourself</a></p></div>') +
      '<div class="block" style="margin-top:34px"><h2>Recently published</h2><p class="sub">Moderators (and the owner) can unpublish anything from here if it needs another look.</p>' +
      (pub.length ? pub.slice(0, 6).map(function (a) { return articleRow(a, u, { manage: true }); }).join('') : '<p class="muted">Nothing published yet.</p>') +
      '</div></div>';
  }

  /* ---------------- views: owner console ---------------- */
  function viewOwner(u) {
    if (!u || u.role !== 'owner') {
      return '<div class="page wrap"><div class="narrow"><div class="empty"><p class="big">Owner only</p><p>The owner console holds the house keys: mod approvals, accounts, and every article. Log in as the owner to open it.</p><p style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><a class="btn btn-gold" href="#/login">Owner sign-in</a><a class="btn" href="#/apply">Apply to be a mod</a></p></div></div></div>';
    }
    var db = Store.db();
    var apps = pendingApps();
    var decidedApps = db.applications.filter(function (a) { return a.status !== 'pending'; }).slice().sort(function (a, b) { return b.createdAt - a.createdAt; }).slice(0, 4);

    var userRows = db.users.map(function (x) {
      var xArts = allArticles().filter(function (a) { return a.authorId === x.id; }).length;
      var acts = '';
      if (x.role !== 'owner') {
        if (x.role !== 'poster') acts += '<button class="btn btn-sm" data-action="set-role" data-id="' + x.id + '" data-role="poster">Make poster</button>';
        if (x.role !== 'moderator') acts += '<button class="btn btn-sm" data-action="set-role" data-id="' + x.id + '" data-role="moderator">Make mod</button>';
        if (x.role !== 'viewer') acts += '<button class="btn btn-sm" data-action="set-role" data-id="' + x.id + '" data-role="viewer">Make viewer</button>';
        acts += '<button class="btn btn-rose btn-sm" data-action="remove-user" data-id="' + x.id + '">Remove</button>';
      }
      var badge = x.role === 'owner' ? '<span class="badge badge-owner">Owner</span>'
        : x.role === 'moderator' ? '<span class="badge badge-role">Moderator</span>'
        : x.role === 'mod-pending' ? '<span class="badge badge-pending">Mod applicant</span>'
        : '<span class="badge" style="color:var(--muted)">' + esc(roleLabel(x.role)) + '</span>';
      return '<tr><td><span class="mini-avatar">' + esc(initials(x.name)) + '</span><b>' + esc(x.name) + '</b></td>' +
        '<td style="color:var(--muted)">' + esc(x.email) + '</td><td>' + badge + '</td>' +
        '<td style="color:var(--muted)">' + xArts + ' article' + (xArts === 1 ? '' : 's') + '</td>' +
        '<td style="color:var(--muted)">' + fmtDate(x.createdAt) + '</td>' +
        '<td><div style="display:flex;gap:6px;flex-wrap:wrap">' + acts + '</div></td></tr>';
    }).join('');

    var allRows = allArticles().slice().sort(function (a, b) { return b.createdAt - a.createdAt; })
      .map(function (a) { return articleRow(a, u, { manage: true, owner: true }); }).join('');

    return '<div class="page wrap">' +
      '<div class="dash-head"><div><span class="eyebrow">Owner end · The console</span><h1>The whole house, ' + esc(u.name.split(' ')[0]) + '.</h1><p class="muted" style="margin:0">Approve moderators, manage every account, and keep a final hand on every article.</p></div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn btn-sm" href="#/queue">Mod queue (' + pending().length + ')</a><a class="btn btn-gold btn-sm" href="#/write">Write as owner</a></div></div>' +
      '<div class="stats">' +
        statCard(allArticles().length, 'Articles total', published().length + ' published · ' + pending().length + ' pending') +
        statCard(db.users.length, 'Accounts', db.users.filter(function (x) { return x.role === 'poster'; }).length + ' posters · ' + db.users.filter(function (x) { return x.role === 'viewer'; }).length + ' viewers') +
        statCard(apps.length, 'Mod applications', 'waiting for you') +
        statCard(compact(published().reduce(function (s, a) { return s + a.reads; }, 0)), 'Total reads', 'across the reading room') +
      '</div>' +

      '<div class="block"><h2>Moderator applications</h2><p class="sub">This is the mod end\'s front door. Approve to flip an applicant into a moderator who can verify articles — or decline.</p>' +
      (apps.length ? apps.map(applicationRow).join('') : '<p class="muted">No applications waiting. The front door is quiet.</p>') +
      (decidedApps.length ? '<h3 style="font-family:var(--serif);margin:26px 0 4px">Recent decisions</h3>' + decidedApps.map(function (a) {
        return '<div class="row-item"><div class="grow"><b>' + esc(a.name) + '</b> <span class="muted small">' + esc(a.email) + '</span><p>' + (a.status === 'approved' ? 'Approved as moderator' : 'Declined') + ' · ' + fmtDate(a.createdAt) + '</p></div>' + (a.status === 'approved' ? '<span class="badge badge-role">Moderator</span>' : '<span class="badge badge-rejected">Declined</span>') + '</div>';
      }).join('') : '') +
      '</div>' +

      '<div class="block"><h2>Accounts</h2><p class="sub">Promote, demote or remove anyone except the owner. “Make mod” here is the owner\'s direct key — applications above are the usual road.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Person</th><th>Email</th><th>Role</th><th>Writing</th><th>Joined</th><th>Manage</th></tr></thead><tbody>' + userRows + '</tbody></table></div></div>' +

      '<div class="block"><h2>Every article</h2><p class="sub">Publish, unpublish, feature or delete anything on the floor. Featuring puts a piece in the hero slot of the reading room.</p>' +
      allRows +
      '</div>' +

      '<div class="block"><h2>Housekeeping</h2><p class="sub">Pull the latest shared data from the database (useful to see other devices\' changes without a full page reload).</p>' +
      '<button class="btn btn-sm" data-action="reset-demo">Reload shared data</button></div>' +
      '</div>';
  }

  /* ---------------- router / render ---------------- */
  function parseRoute() {
    var h = (location.hash || '#/').replace(/^#/, '');
    var qIndex = h.indexOf('?');
    var path = qIndex >= 0 ? h.slice(0, qIndex) : h;
    var qs = {};
    if (qIndex >= 0) {
      h.slice(qIndex + 1).split('&').forEach(function (pair) {
        var kv = pair.split('=');
        if (kv[0]) qs[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
      });
    }
    var parts = path.split('/').filter(Boolean);
    return { parts: parts, qs: qs };
  }

  function render(preserveScroll) {
    var keepY = preserveScroll ? window.scrollY : 0;
    var r = parseRoute();
    var seg = r.parts[0] || '';
    var u = user();
    var routeName = 'home';
    var html;

    if (window.EmoniumGL) window.EmoniumGL.stop();

    if (seg === '' ) { routeName = 'home'; html = viewHome(u); }
    else if (seg === 'read') { routeName = 'read'; html = viewRead(u, r.parts[1] || ''); }
    else if (seg === 'login') { routeName = 'login'; html = viewLogin(u); }
    else if (seg === 'signup') { routeName = 'signup'; html = viewSignup(u); }
    else if (seg === 'write') { routeName = 'write'; html = viewWrite(u, r.qs.id || ''); }
    else if (seg === 'apply') { routeName = 'apply'; html = viewApply(u); }
    else if (seg === 'dashboard') { routeName = 'dashboard'; html = viewDashboard(u); }
    else if (seg === 'queue') { routeName = 'queue'; html = viewQueue(u); }
    else if (seg === 'owner') { routeName = 'owner'; html = viewOwner(u); }
    else { routeName = 'home'; html = notFound('That page does not exist in the house.'); }

    renderHeader(routeName);
    var app = $('#app');
    app.innerHTML = '<div class="view-enter">' + html + '</div>';

    if (routeName === 'home') {
      var canvas = $('#glCanvas');
      if (canvas && window.EmoniumGL) window.EmoniumGL.init(canvas);
      animateCounters();
    }
    observeReveals();
    window.scrollTo(0, keepY);
    if (flash) { toast(flash, 'ok'); flash = null; }
    var nav = $('#mainNav');
    if (nav) nav.classList.remove('open');
  }

  function observeReveals() {
    if (revealIO) revealIO.disconnect();
    if (!('IntersectionObserver' in window)) {
      $$('.reveal').forEach(function (el) { el.classList.add('in'); });
      return;
    }
    revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); revealIO.unobserve(en.target); }
      });
    }, { threshold: 0.1 });
    $$('.reveal:not(.in)').forEach(function (el) { revealIO.observe(el); });
  }

  function animateCounters() {
    $$('[data-count]').forEach(function (el) {
      var target = parseInt(el.getAttribute('data-count'), 10) || 0;
      var t0 = null;
      function step(ts) {
        if (!t0) t0 = ts;
        var p = Math.min((ts - t0) / 1300, 1);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = compact(Math.round(target * eased));
        if (p < 1) requestAnimationFrame(step);
        else el.textContent = compact(target);
      }
      requestAnimationFrame(step);
    });
  }

  function refreshGrid() {
    var grid = $('#articleGrid');
    var featBox = $('#homeFeatured');
    var u = user();
    if (featBox) {
      var showFeat = state.cat === 'All' && !state.query.trim();
      var feat = published().find(function (a) { return a.featured; }) || published()[0];
      featBox.innerHTML = showFeat && feat ? featuredCard(feat, u) : '';
    }
    if (grid) grid.innerHTML = gridHTML(u);
    observeReveals();
  }

  function refreshLikeUI(id) {
    var a = Store.articleById(id);
    var u = user();
    if (!a) return;
    $$('[data-like-count="' + id + '"]').forEach(function (el) { el.textContent = a.likes.length; });
    $$('[data-action="like"][data-id="' + id + '"]').forEach(function (btn) {
      btn.classList.toggle('liked', !!(u && a.likes.indexOf(u.id) !== -1));
    });
    $$('[data-action="bookmark"][data-id="' + id + '"]').forEach(function (btn) {
      var on = u && a.bookmarkedBy.indexOf(u.id) !== -1;
      btn.classList.toggle('bookmarked', !!on);
      var span = btn.querySelector('span');
      if (span) span.textContent = on ? 'Saved' : 'Save';
    });
  }

  /* ---------------- actions ---------------- */
  function requireLogin(msg) {
    if (user()) return true;
    flash = msg || 'Log in to do that.';
    go('#/login');
    return false;
  }

  document.addEventListener('click', function (e) {
    var menuBtn = e.target.closest ? e.target.closest('[data-action="menu"]') : null;
    if (menuBtn) {
      var nav = $('#mainNav');
      if (nav) nav.classList.toggle('open');
      return;
    }
    var el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    var action = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');
    var u = user();

    if (action === 'logout') {
      flash = 'You have been logged out. See you soon.';
      Store.signOut().then(function () { go('#/'); render(); });
      return;
    }
    if (action === 'scroll-latest') {
      var t = $('#latest');
      if (t) t.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (action === 'demo-fill') {
      var em = $('#liEmail'), pw = $('#liPass');
      if (em) em.value = el.getAttribute('data-email');
      if (pw) pw.value = el.getAttribute('data-pass');
      var apE = $('#apEmail'), apP = $('#apPass');
      if (apE) apE.value = el.getAttribute('data-email');
      if (apP) apP.value = el.getAttribute('data-pass');
      toast('Demo credentials filled — hit Log in.');
      return;
    }
    if (action === 'filter-cat') {
      state.cat = el.getAttribute('data-cat');
      $$('.cat-chip').forEach(function (c) { c.classList.toggle('on', c.getAttribute('data-cat') === state.cat); });
      refreshGrid();
      return;
    }
    if (action === 'pick-role') {
      state.signupRole = el.getAttribute('data-role');
      $$('.role-opt').forEach(function (o) { o.classList.toggle('on', o.getAttribute('data-role') === state.signupRole); });
      var hidden = $('#suRole'); if (hidden) hidden.value = state.signupRole;
      var mf = $('#modFields'); if (mf) mf.style.display = state.signupRole === 'moderator' ? 'block' : 'none';
      return;
    }
    if (action === 'pick-cover') {
      state.cover = parseInt(el.getAttribute('data-cover'), 10) || 0;
      $$('.swatch').forEach(function (s) { s.classList.toggle('on', parseInt(s.getAttribute('data-cover'), 10) === state.cover); });
      return;
    }
    if (action === 'become-poster') {
      if (!requireLogin('Log in to become a poster.')) return;
      u.role = 'poster'; Store.save();
      flash = 'You are now a poster. Post your first article — a moderator will verify it.';
      go('#/write'); render();
      return;
    }
    if (action === 'goto-apply') { go('#/apply'); return; }
    if (action === 'like' || action === 'bookmark') {
      if (!requireLogin('Log in to ' + (action === 'like' ? 'applaud articles' : 'save articles') + '.')) return;
      var a = Store.articleById(id);
      if (!a) return;
      var arr = action === 'like' ? a.likes : a.bookmarkedBy;
      var ix = arr.indexOf(u.id);
      if (ix >= 0) arr.splice(ix, 1); else arr.push(u.id);
      Store.save();
      refreshLikeUI(id);
      return;
    }
    if (action === 'copy-link') {
      var url = location.href;
      function done() { toast('Link copied to clipboard.', 'ok'); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () { toast(url); });
      } else { toast(url); }
      return;
    }
    if (action === 'approve-article') {
      var art = Store.articleById(id);
      if (!art) return;
      art.status = 'published';
      art.publishedAt = art.publishedAt || Date.now();
      art.decidedBy = u ? u.id : null;
      art.rejectReason = '';
      Store.save();
      flash = '“' + art.title + '” is live in the reading room.';
      render(true);
      toast('Article verified and published.', 'ok');
      return;
    }
    if (action === 'unpublish-article') {
      var art2 = Store.articleById(id);
      if (!art2) return;
      art2.status = 'pending'; art2.publishedAt = null; art2.decidedBy = u ? u.id : null;
      Store.save();
      flash = '“' + art2.title + '” sent back to the queue.';
      render(true);
      return;
    }
    if (action === 'feature-article') {
      var art3 = Store.articleById(id);
      if (!art3) return;
      art3.featured = !art3.featured;
      Store.save();
      render(true);
      toast(art3.featured ? 'Featured in the hero slot.' : 'Removed from featured.', 'ok');
      return;
    }
    if (action === 'reject-toggle') {
      var card = el.closest('.queue-card, .row-item');
      var slot = card ? card.querySelector('.reject-slot') : null;
      if (slot) { slot.innerHTML = rejectBoxHTML(id); var ta = slot.querySelector('textarea'); if (ta) ta.focus(); }
      return;
    }
    if (action === 'reject-cancel') {
      var slot2 = el.closest('.reject-box');
      if (slot2) slot2.parentNode.innerHTML = '';
      return;
    }
    if (action === 'reject-confirm') {
      var art4 = Store.articleById(id);
      if (!art4) return;
      var ta2 = document.querySelector('[data-reject-reason="' + id + '"]');
      var reason = ta2 ? ta2.value.trim() : '';
      if (!reason) { toast('Give the poster a reason to act on.', 'err'); if (ta2) ta2.focus(); return; }
      art4.status = 'rejected';
      art4.rejectReason = reason;
      art4.decidedBy = u ? u.id : null;
      Store.save();
      flash = 'Article rejected with your reason. The poster can revise and resubmit.';
      render(true);
      return;
    }
    if (action === 'delete-article') {
      if (!el.dataset.armed) {
        el.dataset.armed = '1';
        el.textContent = 'Confirm delete?';
        setTimeout(function () { if (el.isConnected) { el.dataset.armed = ''; el.textContent = 'Delete'; } }, 3000);
        return;
      }
      var art5 = Store.articleById(id);
      Store.db().articles = Store.db().articles.filter(function (x) { return x.id !== id; });
      Store.save();
      render(true);
      toast('Deleted' + (art5 ? ' “' + art5.title + '”.' : '.'), 'ok');
      return;
    }
    if (action === 'approve-mod') {
      var appRec = Store.db().applications.find(function (x) { return x.id === id; });
      if (!appRec) return;
      var target = Store.userById(appRec.userId);
      appRec.status = 'approved';
      if (target) target.role = 'moderator';
      Store.save();
      flash = appRec.name + ' is now a moderator and can verify articles.';
      render(true);
      return;
    }
    if (action === 'reject-mod') {
      var appRec2 = Store.db().applications.find(function (x) { return x.id === id; });
      if (!appRec2) return;
      var target2 = Store.userById(appRec2.userId);
      appRec2.status = 'rejected';
      if (target2 && target2.role === 'mod-pending') target2.role = appRec2.prevRole === 'poster' ? 'poster' : 'viewer';
      Store.save();
      flash = 'Application declined. ' + appRec2.name + ' remains a ' + (target2 ? roleLabel(target2.role).toLowerCase() : 'viewer') + '.';
      render(true);
      return;
    }
    if (action === 'set-role') {
      var target3 = Store.userById(id);
      if (!target3 || target3.role === 'owner') return;
      target3.role = el.getAttribute('data-role');
      Store.save();
      render(true);
      toast(target3.name + ' is now a ' + roleLabel(target3.role).toLowerCase() + '.', 'ok');
      return;
    }
    if (action === 'remove-user') {
      if (!el.dataset.armed) {
        el.dataset.armed = '1';
        el.textContent = 'Confirm remove?';
        setTimeout(function () { if (el.isConnected) { el.dataset.armed = ''; el.textContent = 'Remove'; } }, 3000);
        return;
      }
      var target4 = Store.userById(id);
      if (!target4 || target4.role === 'owner') return;
      if (u && target4.id === u.id) { toast('You cannot remove yourself.', 'err'); return; }
      Store.db().users = Store.db().users.filter(function (x) { return x.id !== id; });
      Store.db().applications = Store.db().applications.filter(function (x) { return x.userId !== id; });
      Store.save();
      render(true);
      toast(target4.name + ' removed from the house.', 'ok');
      return;
    }
    if (action === 'reset-demo') {
      Store.reload().then(function () { flash = 'Shared data reloaded from the database.'; render(true); });
      return;
    }
  });

  /* ---------------- forms ---------------- */
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.id) return;
    var D = Store.db();

    if (form.id === 'loginForm') {
      e.preventDefault();
      var email = ($('#liEmail').value || '').trim().toLowerCase();
      var pass = $('#liPass').value || '';
      Store.signIn(email, pass).then(async function (res) {
        if (res.error) {
          toast(res.error.message && res.error.message.indexOf('Email not confirmed') !== -1
            ? 'Please confirm your email first — check your inbox for the link, then log in.'
            : 'Email or password does not match our records.', 'err');
          return;
        }
        await Store.reload();
        var usr = Store.currentUser();
        if (!usr) { toast('Signed in, but your profile could not be loaded. Please reload the page.', 'err'); return; }
        flash = 'Welcome back, ' + usr.name.split(' ')[0] + ' (' + roleLabel(usr.role) + ').';
        if (usr.role === 'owner') go('#/owner');
        else if (usr.role === 'moderator') go('#/queue');
        else go('#/dashboard');
        render();
      }).catch(function () { toast('Could not reach the database. Check your connection and try again.', 'err'); });
      return;
    }

    if (form.id === 'signupForm') {
      e.preventDefault();
      var name = ($('#suName').value || '').trim();
      var semail = ($('#suEmail').value || '').trim().toLowerCase();
      var spass = $('#suPass').value || '';
      var role = $('#suRole').value || 'viewer';
      if (name.length < 2) { toast('Please enter your display name.', 'err'); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(semail)) { toast('That email does not look complete.', 'err'); return; }
      if (spass.length < 6) { toast('Password needs at least 6 characters.', 'err'); return; }
      var profileRole = role === 'moderator' ? 'mod-pending' : role;
      Store.signUp({ name: name, email: semail, password: spass, profileRole: profileRole }).then(async function (res) {
        if (res.error) {
          toast(res.error.message && res.error.message.indexOf('already') !== -1
            ? 'An account with that email already exists — log in instead.'
            : (res.error.message || 'Signup failed. Please try again.'), 'err');
          return;
        }
        if (!res.hasSession) {
          flash = 'Account created — check your email and click the confirmation link, then log in.';
          go('#/login'); render(); return;
        }
        await Store.reload();
        if (role === 'moderator') {
          var meNow = Store.currentUser();
          if (meNow) {
            var ins = await Store.insertApplication({
              user_id: meNow.id, name: name, email: semail,
              experience: ($('#suExp').value || '').trim(), reason: ($('#suReason').value || '').trim(),
              prev_role: 'viewer', status: 'pending'
            });
            if (ins.error) console.warn('[Emonium] application insert', ins.error.message);
            await Store.reload();
          }
          flash = 'Account created and mod application filed with the owner.';
          go('#/dashboard'); render(); return;
        }
        if (role === 'poster') {
          flash = 'Welcome, poster. Your first article goes to the moderators first.';
          go('#/write');
        } else {
          flash = 'Welcome to Emonium, ' + name.split(' ')[0] + '.';
          go('#/');
        }
        render();
      }).catch(function () { toast('Could not reach the database. Check your connection and try again.', 'err'); });
      return;
    }

    if (form.id === 'applyForm') {
      e.preventDefault();
      var u = user();
      var exp = ($('#apExp').value || '').trim();
      var reason = ($('#apReason').value || '').trim();
      if (exp.length < 10) { toast('Tell the owner a little about your experience (a sentence or two).', 'err'); return; }
      if (reason.length < 10) { toast('Tell the owner why you want this — it matters.', 'err'); return; }
      if (!u) {
        var aname = ($('#apName').value || '').trim();
        var aemail = ($('#apEmail').value || '').trim().toLowerCase();
        var apass = $('#apPass').value || '';
        if (aname.length < 2) { toast('Please enter your name.', 'err'); return; }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(aemail)) { toast('That email does not look complete.', 'err'); return; }
        if (apass.length < 6) { toast('Choose a password of at least 6 characters.', 'err'); return; }
        Store.signUp({ name: aname, email: aemail, password: apass, profileRole: 'mod-pending' }).then(async function (res) {
          if (res.error) {
            toast(res.error.message && res.error.message.indexOf('already') !== -1
              ? 'That email already has an account — log in, then apply.'
              : (res.error.message || 'Signup failed. Please try again.'), 'err');
            return;
          }
          if (!res.hasSession) {
            flash = 'Account created — confirm your email, log in, then submit your application.';
            go('#/login'); render(); return;
          }
          await Store.reload();
          var meNow = Store.currentUser();
          if (meNow) {
            Store.addApplication({
              id: Store.uid(), userId: meNow.id, name: meNow.name, email: meNow.email,
              experience: exp, reason: reason, prevRole: 'viewer', status: 'pending', createdAt: Date.now()
            });
            await Store.save();
            await Store.reload();
          }
          flash = 'Application submitted. The owner will review it — approval makes you a moderator.';
          go('#/apply'); render();
        }).catch(function () { toast('Could not reach the database. Check your connection and try again.', 'err'); });
        return;
      }
      if (myApplication(u) && myApplication(u).status === 'pending') { toast('Your application is already with the owner.', 'err'); return; }
      var prevRole = (u.role === 'poster') ? 'poster' : 'viewer';
      if (u.role === 'viewer' || u.role === 'poster') { u.role = 'mod-pending'; Store.save(); }
      Store.addApplication({
        id: Store.uid(), userId: u.id, name: u.name, email: u.email,
        experience: exp, reason: reason,
        prevRole: prevRole,
        status: 'pending', createdAt: Date.now()
      });
      flash = 'Application submitted. The owner will review it — approval makes you a moderator.';
      go('#/apply'); render();
      return;
    }

    if (form.id === 'writeForm') {
      e.preventDefault();
      var writer = user();
      if (!writer) { flash = 'Log in to post.'; go('#/login'); return; }
      var title = ($('#wTitle').value || '').trim();
      var body = ($('#wBody').value || '').trim();
      var excerpt = ($('#wExcerpt').value || '').trim();
      var cat = $('#wCat').value;
      if (title.length < 8) { toast('Give it a clearer title (at least 8 characters).', 'err'); return; }
      if (wordCount(body) < 150) { toast('A little more, please — articles need at least 150 words.', 'err'); return; }
      if (!excerpt) excerpt = plainPreview(body, 190);
      var editId = form.getAttribute('data-edit-id') || '';
      if (editId) {
        var ex = Store.articleById(editId);
        if (!ex) { toast('That draft is gone.', 'err'); return; }
        ex.title = title; ex.category = cat; ex.excerpt = excerpt; ex.body = body;
        ex.cover = state.cover; ex.status = 'pending'; ex.rejectReason = ''; ex.publishedAt = null;
        Store.save();
        flash = 'Resubmitted — it is back in the moderator queue.';
      } else {
        Store.addArticle({
          id: Store.uid('a'), title: title, category: cat, excerpt: excerpt, body: body,
          cover: state.cover, featured: false,
          authorId: writer.id, authorName: writer.name,
          status: 'pending', rejectReason: '', decidedBy: null,
          createdAt: Date.now(), publishedAt: null, reads: 0, likes: [], bookmarkedBy: []
        });
        flash = 'Sent to the moderators. Track it on your dashboard.';
      }
      go('#/dashboard'); render();
      return;
    }
  });

  /* search + sort + word count (delegated, focus-safe) */
  var searchTimer = null;
  document.addEventListener('input', function (e) {
    if (e.target.id === 'homeSearch') {
      state.query = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(refreshGrid, 160);
    }
    if (e.target.id === 'wBody') {
      var c = $('#wCount');
      if (c) c.textContent = wordCount(e.target.value);
    }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'homeSort') { state.sort = e.target.value; refreshGrid(); }
  });

  /* reading progress bar */
  window.addEventListener('scroll', function () {
    var bar = $('#readProgress');
    if (!bar) return;
    var segm = (parseRoute().parts[0] || '');
    if (segm !== 'read') { bar.style.width = '0'; return; }
    var h = document.documentElement;
    var max = h.scrollHeight - h.clientHeight;
    bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + '%';
  }, { passive: true });

  window.addEventListener('hashchange', function () { render(); });
  window.addEventListener('emonium-data', function () {
    var a = document.activeElement;
    var typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
    if (!typing) render(true);
  });
  window.addEventListener('emonium-sync-error', function (e) {
    toast('A change could not be saved to the shared database' + (e.detail && e.detail.message ? ': ' + e.detail.message : '') + '.', 'err');
  });
  if (Store.ready && Store.ready.then) Store.ready.then(function () { render(); });
  else render();
})();
