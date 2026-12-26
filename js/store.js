/* Emonium data layer — shared Supabase database.
   The UI (app.js) works on a synchronous in-memory cache shaped like the
   original local store. This layer loads profiles/articles/applications
   from Supabase, keeps a local backup on disk, and syncs changes back
   by diffing rows against the last-synced snapshot. Auth is Supabase
   email/password; the profiles table (created by a DB trigger on signup)
   carries name + role. */
(function () {
  var cfg = window.EMONIUM_CONFIG || {};
  var sb = null;
  try {
    if (window.supabase && cfg.url && cfg.key) sb = window.supabase.createClient(cfg.url, cfg.key);
  } catch (e) { sb = null; }

  var BACKUP_KEY = 'emonium_shared_v1';
  var db = { users: [], articles: [], applications: [] };
  var snapshot = null; /* {profiles:{id:json}, articles:{}, applications:{}} */
  var meId = null;
  var loadPromise = null;
  var syncQueue = Promise.resolve();
  var lastErrorAt = 0;

  var COVER_SETS = [
    ['#241a04', '#e6b34d', '#f6d68a', '#3a2c07'],
    ['#04231d', '#1d9e8a', '#3ddbc4', '#0d5c52'],
    ['#17102e', '#7a68e8', '#c0b5ff', '#2a1a4d'],
    ['#2b0811', '#e0445e', '#ff9aa8', '#4d0f1d'],
    ['#061a33', '#2b7fe0', '#7cc0ff', '#0b2a4d'],
    ['#241105', '#d97b36', '#f6c98a', '#3d220c']
  ];

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
  function iso(ts) { try { return ts ? new Date(ts).toISOString() : null; } catch (e) { return null; } }
  function ms(ts) { var t = ts ? Date.parse(ts) : null; return isNaN(t) ? null : t; }
  function arr(v) { return Array.isArray(v) ? v.slice() : []; }

  function mapProfile(r) {
    return { id: r.id, name: r.name || '', email: r.email || '', role: r.role || 'viewer', createdAt: ms(r.created_at) || Date.now() };
  }
  function rowProfile(u) {
    return { id: u.id, name: u.name || '', email: u.email || '', role: u.role || 'viewer', created_at: iso(u.createdAt) };
  }
  function mapArticle(r) {
    return {
      id: r.id, title: r.title || '', category: r.category || 'Essays', excerpt: r.excerpt || '',
      body: r.body || '', cover: (typeof r.cover === 'number' ? r.cover : 0), featured: !!r.featured,
      authorId: r.author_id || null, authorName: r.author_name || '',
      status: r.status || 'pending', rejectReason: r.reject_reason || '', decidedBy: r.decided_by || null,
      createdAt: ms(r.created_at) || Date.now(), publishedAt: ms(r.published_at),
      reads: r.reads || 0, likes: arr(r.likes), bookmarkedBy: arr(r.bookmarked_by)
    };
  }
  function rowArticle(a) {
    return {
      id: a.id, title: a.title || '', category: a.category || 'Essays', excerpt: a.excerpt || '',
      body: a.body || '', cover: a.cover || 0, featured: !!a.featured,
      author_id: a.authorId || null, author_name: a.authorName || '',
      status: a.status || 'pending', reject_reason: a.rejectReason || '', decided_by: a.decidedBy || null,
      reads: a.reads || 0, likes: arr(a.likes), bookmarked_by: arr(a.bookmarkedBy),
      created_at: iso(a.createdAt), published_at: iso(a.publishedAt)
    };
  }
  function mapApp(r) {
    return {
      id: r.id, userId: r.user_id || null, name: r.name || '', email: r.email || '',
      experience: r.experience || '', reason: r.reason || '', prevRole: r.prev_role || 'viewer',
      status: r.status || 'pending', createdAt: ms(r.created_at) || Date.now()
    };
  }
  function rowApp(a) {
    return {
      id: a.id, user_id: a.userId || null, name: a.name || '', email: a.email || '',
      experience: a.experience || '', reason: a.reason || '', prev_role: a.prevRole || 'viewer',
      status: a.status || 'pending', created_at: iso(a.createdAt)
    };
  }

  function snapshotTake() {
    snapshot = { profiles: {}, articles: {}, applications: {} };
    db.users.forEach(function (u) { snapshot.profiles[u.id] = JSON.stringify(rowProfile(u)); });
    db.articles.forEach(function (a) { snapshot.articles[a.id] = JSON.stringify(rowArticle(a)); });
    db.applications.forEach(function (a) { snapshot.applications[a.id] = JSON.stringify(rowApp(a)); });
  }
  function backupLocal() {
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify(db)); } catch (e) {}
  }
  function loadBackup() {
    try {
      var raw = localStorage.getItem(BACKUP_KEY) || localStorage.getItem('emonium_v1');
      var data = raw ? JSON.parse(raw) : null;
      if (data && data.articles && data.users && data.applications) {
        db = {
          users: data.users.map(function (u) { return { id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt }; }),
          articles: data.articles, applications: data.applications
        };
        snapshotTake();
      }
    } catch (e) {}
  }
  function notify() {
    try { window.dispatchEvent(new CustomEvent('emonium-data')); } catch (e) {}
  }
  function reportSyncError(table, message) {
    var now = Date.now();
    if (now - lastErrorAt < 8000) return;
    lastErrorAt = now;
    console.warn('[Emonium sync]', table, message);
    try { window.dispatchEvent(new CustomEvent('emonium-sync-error', { detail: { table: table, message: message } })); } catch (e) {}
  }

  function loadData() {
    if (loadPromise) return loadPromise;
    loadPromise = (async function () {
      try {
        if (!sb) throw new Error('Supabase client unavailable');
        var sess = await sb.auth.getSession();
        var user = sess && sess.data && sess.data.session ? sess.data.session.user : null;
        meId = user ? user.id : null;
        var artP = sb.from('articles').select('*').order('created_at', { ascending: false });
        var appP = sb.from('applications').select('*').order('created_at', { ascending: true });
        var profP = user ? sb.from('profiles').select('*') : Promise.resolve({ data: [], error: null });
        var res = await Promise.all([artP, appP, profP]);
        if (res[0].error) throw res[0].error;
        db = {
          articles: (res[0].data || []).map(mapArticle),
          applications: res[1].error ? [] : (res[1].data || []).map(mapApp),
          users: res[2].error ? [] : (res[2].data || []).map(mapProfile)
        };
        snapshotTake();
        backupLocal();
      } finally {
        loadPromise = null;
      }
    })();
    return loadPromise;
  }

  async function syncTable(table, rows, snap) {
    var cur = {};
    rows.forEach(function (r) { cur[r.id] = JSON.stringify(r); });
    var changed = rows.filter(function (r) { return snap[r.id] !== cur[r.id]; });
    var deletedIds = Object.keys(snap).filter(function (id) { return !cur.hasOwnProperty(id); });
    if (changed.length) {
      var up = await sb.from(table).upsert(changed);
      if (up.error) reportSyncError(table, up.error.message);
      else changed.forEach(function (r) { snap[r.id] = cur[r.id]; });
    }
    if (deletedIds.length) {
      var del = await sb.from(table).delete().in('id', deletedIds);
      if (del.error) reportSyncError(table, del.error.message);
      else deletedIds.forEach(function (id) { delete snap[id]; });
    }
  }

  async function syncDiff() {
    if (!sb || !snapshot || !meId) return;
    await syncTable('profiles', db.users.map(rowProfile), snapshot.profiles);
    await syncTable('articles', db.articles.map(rowArticle), snapshot.articles);
    await syncTable('applications', db.applications.map(rowApp), snapshot.applications);
  }

  function save() {
    backupLocal();
    syncQueue = syncQueue.then(syncDiff).catch(function (e) { reportSyncError('sync', e && e.message); });
    return syncQueue;
  }

  async function refresh() {
    try { await loadData(); } catch (e) { loadBackup(); }
    notify();
  }

  if (sb) {
    try {
      sb.auth.onAuthStateChange(function (event) {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
          loadData().catch(function () {}).then(notify);
        }
      });
    } catch (e) {}
  }

  var ready = (async function () {
    try { await loadData(); } catch (e) { loadBackup(); }
  })();

  window.Store = {
    covers: COVER_SETS,
    uid: uid,
    sb: sb,
    ready: ready,
    reload: refresh,
    resetDemo: refresh,
    db: function () { return db; },
    save: save,
    setSession: function (id) { meId = id; },
    userById: function (id) { return db.users.find(function (u) { return u.id === id; }) || null; },
    userByEmail: function (email) {
      email = (email || '').trim().toLowerCase();
      return db.users.find(function (u) { return (u.email || '').toLowerCase() === email; }) || null;
    },
    currentUser: function () {
      if (!meId) return null;
      return db.users.find(function (u) { return u.id === meId; }) || null;
    },
    addUser: function (u) { db.users.push(u); save(); return u; },
    addApplication: function (a) { db.applications.push(a); save(); return a; },
    addArticle: function (a) { db.articles.unshift(a); save(); return a; },
    articleById: function (id) { return db.articles.find(function (a) { return a.id === id; }) || null; },
    /* ---- Supabase auth wrappers used by app.js ---- */
    signIn: function (email, password) {
      return sb.auth.signInWithPassword({ email: email, password: password });
    },
    signUp: async function (opts) {
      var res = await sb.auth.signUp({
        email: opts.email,
        password: opts.password,
        options: { data: { name: opts.name, role: opts.profileRole || 'viewer' } }
      });
      if (res.error) return { error: res.error };
      var user = res.data && res.data.user ? res.data.user : null;
      var session = res.data && res.data.session ? res.data.session : null;
      if (session && user) meId = user.id;
      return { error: null, userId: user ? user.id : null, hasSession: !!session };
    },
    insertApplication: function (row) {
      return sb.from('applications').insert(row);
    },
    signOut: async function () {
      try { if (sb) await sb.auth.signOut(); } catch (e) {}
      meId = null;
    }
  };
})();
