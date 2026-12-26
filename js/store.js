/* Emonium data layer — localStorage-backed store.
   Roles: owner | moderator | poster | viewer | mod-pending
   Article flow: poster submits -> pending -> moderator verifies ->
   published (or rejected with a reason). Mods themselves are verified
   by the owner from mod applications. */
(function () {
  var DB_KEY = 'emonium_v1';
  var SESSION_KEY = 'emonium_session_v1';

  /* every cover is [deep, main, light, shade] */
  var COVER_SETS = [
    ['#241a04', '#e6b34d', '#f6d68a', '#3a2c07'],
    ['#04231d', '#1d9e8a', '#3ddbc4', '#0d5c52'],
    ['#17102e', '#7a68e8', '#c0b5ff', '#2a1a4d'],
    ['#2b0811', '#e0445e', '#ff9aa8', '#4d0f1d'],
    ['#061a33', '#2b7fe0', '#7cc0ff', '#0b2a4d'],
    ['#241105', '#d97b36', '#f6c98a', '#3d220c']
  ];

  function daysAgo(n) { return Date.now() - n * 86400000; }
  function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function seed() {
    var users = [
      { id: 'u_owner', name: 'Elena Marlowe', email: 'owner@emonium.com', pass: 'owner1234', role: 'owner', createdAt: daysAgo(60) },
      { id: 'u_mod', name: 'Mara Voss', email: 'mod@emonium.com', pass: 'mod1234', role: 'moderator', createdAt: daysAgo(45) },
      { id: 'u_poster', name: 'Alex Rivera', email: 'poster@emonium.com', pass: 'poster1234', role: 'poster', createdAt: daysAgo(30) },
      { id: 'u_viewer', name: 'Sam Reader', email: 'viewer@emonium.com', pass: 'viewer1234', role: 'viewer', createdAt: daysAgo(12) },
      { id: 'u_pendingmod', name: 'Robin Chen', email: 'robin@emonium.com', pass: 'robin1234', role: 'mod-pending', createdAt: daysAgo(2) }
    ];

    var applications = [
      {
        id: 'app_seed1', userId: 'u_pendingmod', name: 'Robin Chen', email: 'robin@emonium.com',
        experience: 'I helped moderate a 40k-member reading community for three years, mainly checking submissions for quality and tone before they went live.',
        reason: 'I love Emonium\'s model — writers write, readers read, and mods quietly keep the standard high. I would like to be one of the quiet ones.',
        status: 'pending', createdAt: daysAgo(2)
      }
    ];

    var articles = [
      {
        id: 'a_memory_palace', title: 'The Memory Palace Is Real — And It\'s Older Than You Think',
        category: 'Science', cover: 1, featured: true,
        excerpt: 'Two thousand years before spaced repetition apps, Roman orators were walking through imaginary buildings to remember speeches. Neuroscience is now explaining why the trick works — and why it still beats flashcards.',
        body: '## A building you carry in your head\n\nIn the first century BC, the Roman rhetorician Cicero described a technique for remembering long speeches: imagine a large house, walk through its rooms in a fixed order, and place a vivid image of each thing you must remember in a specific spot. To recall, you simply walk the same route again.\n\nIt sounds like a parlour trick. It is not. Memory competitors still use memory palaces — also called loci journeys — to memorise shuffled decks of cards in under a minute and pi digits by the thousand.\n\n## Why place beats lists\n\nThe hippocampus does not store words well, but it stores **space** superbly. Evolutionarily, an animal that cannot remember where food was, where water was, and where the predator came from does not survive. Navigation is ancient machinery; vocabulary is new.\n\nWhen you bind an abstract item — the word *serendipity*, say — to a specific corner of a familiar kitchen jarred open to reveal a lucky coin, you are renting machinery that has been maintained by natural selection for hundreds of millions of years. Imaging studies show memory athletes activating navigation and scene-processing regions while recalling, even though they never move.\n\n## The modern evidence\n\n- Spaced retrieval practice reliably outperforms re-reading for long-term retention.\n- Distinctiveness matters: bizarre, interactive images are remembered far better than flat associations.\n- The method of loci scales: a single palace can hold hundreds of items if each station is distinct.\n\n## Try it tonight\n\nPick a route you know blindfolded — your home works. Choose five things you keep forgetting. At five fixed stations, place an exaggerated little scene. Tomorrow, walk the route in your head before coffee. If one item is missing, revisit the scene, not the route.\n\nThe Romans were not being poetic. They were being practical — and it turns out they were using the best filing system the brain ever built.',
        authorId: 'u_poster', authorName: 'Alex Rivera', status: 'published', rejectReason: '',
        createdAt: daysAgo(9), publishedAt: daysAgo(8), reads: 1284, likes: 214, likedBy: ['u_viewer', 'u_mod'], bookmarkedBy: []
      },
      {
        id: 'a_slow_reading', title: 'Slow Reading in a Fast Feed',
        category: 'Essays', cover: 0, featured: true,
        excerpt: 'The feed trains us to skim everything and finish nothing. Slow reading is not nostalgia — it is a skill, and like every skill it can be trained back.',
        body: '## The skim is not reading\n\nOpen any feed and watch your thumb. You are not reading articles; you are triaging them. Headline, first line, verdict, scroll. The average visit measures attention in seconds, and we have started to call that comprehension.\n\nIt is not. Skimming builds familiarity — the feeling of knowing — without the structure of knowing. You finish a feed full of topics able to start a sentence about each and unable to finish an argument about any.\n\n## What slow reading actually is\n\nSlow reading is a deliberate mismatch with the medium. One text. A timer if you must. A pencil. You read until you can **state the argument back in your own words**, then you argue with it in the margin before you are allowed to have an opinion about it.\n\nIt feels inefficient for exactly one reason: it is efficient at a different timescale. Ten slow articles a month leave more residue than four hundred skimmed headlines, because memory consolidates structure, not exposure.\n\n## A small practice\n\n1. Choose one article per day that earns a full read. Let the rest go.\n2. Set a single question before you start: *what would change my mind here?*\n3. After reading, write three sentences. Not a review — three sentences of your own thinking.\n\nThe feed will still be there tomorrow. It is designed to be. The question is whether you will be reading it, or merely passing through it.',
        authorId: 'u_poster', authorName: 'Alex Rivera', status: 'published', rejectReason: '',
        createdAt: daysAgo(5), publishedAt: daysAgo(5), reads: 932, likes: 167, likedBy: ['u_mod'], bookmarkedBy: ['u_viewer']
      },
      {
        id: 'a_hated_songs', title: 'Why We Remember Songs We Hate',
        category: 'Culture', cover: 2, featured: false,
        excerpt: 'That advert jingle from 2009 lives in your head rent-free while your own name sometimes does not. The earworm is not a bug — it is memory doing exactly what it was built to do.',
        body: '## The jingle outlives the song\n\nAsk a room of adults to sing a song from their wedding playlist and most will manage a hum. Ask them to sing a thirty-year-old advertising jingle and the whole room will manage the words — every syllable, in unison, with feeling.\n\nThis is not a failure of taste. It is a predictable consequence of how auditory memory works.\n\n## Repetition with a hook\n\nJingles are engineered the way memory likes: short, melodic, rhythmically predictable, and repeated hundreds of times in emotionally neutral contexts. The brain\'s auditory cortex rehearses loops almost automatically — the same machinery behind the "earworm" songs that cycle uninvited through a Tuesday afternoon.\n\nEmotion usually strengthens memory, but **sheer repetition builds a second, quieter road**. By the hundredth hearing, the melody is encoded procedurally, the way you know how to type your own address: no feeling required.\n\n## Use it on purpose\n\nWriters of mnemonics have known this forever. Set a fact to a rhythm and it sticks; set it to a melody you already know and it sticks faster. The hated song in your head is proof of concept — the machinery works even when the material is worthless.\n\nThe interesting question is not how to evict the jingle. It is what else you have been carelessly teaching your brain by accident.',
        authorId: 'u_poster', authorName: 'Alex Rivera', status: 'published', rejectReason: '',
        createdAt: daysAgo(3), publishedAt: daysAgo(2), reads: 641, likes: 98, likedBy: [], bookmarkedBy: []
      },
      {
        id: 'a_forgetting', title: 'A Field Guide to Forgetting on Purpose',
        category: 'Essays', cover: 4, featured: false,
        excerpt: 'We treat forgetting as failure, but a healthy memory is supposed to let go. On the strange relief of deliberate forgetting — and how to do it well.',
        body: '## Forgetting is a feature\n\nEvery archivist knows: a system that keeps everything keeps nothing well. Human memory follows the same rule. Forgetting is not the slow leaking of a broken vessel; it is active, regulated, and essential. Patients who cannot forget — in rare neurological cases — are overwhelmed by detail and unable to generalise.\n\n## How to forget on purpose\n\nDeliberate forgetting rarely means erasing. It means **demoting**: stop rehearsing, stop re-telling, change the cues that bring the memory back. Retrieval practice strengthens what it touches, which is why retelling a grievance weekly keeps it bright for years.\n\n- Starve the loop: decline the retellings that feel like rehearsals.\n- Change the context: new routes, new rooms, new associations.\n- Replace, do not suppress: suppression rebounds; substitution does not.\n\n## The relief\n\nTo forget on purpose is to decide what gets to stay in the small, bright room of attention. The archive can keep the rest. You do not have to carry the whole building — you only have to live in it.',
        authorId: 'u_poster', authorName: 'Alex Rivera', status: 'pending', rejectReason: '',
        createdAt: daysAgo(1), publishedAt: null, reads: 0, likes: 0, likedBy: [], bookmarkedBy: []
      }
    ];

    return { users: users, articles: articles, applications: applications };
  }

  var db;
  try {
    var raw = localStorage.getItem(DB_KEY);
    db = raw ? JSON.parse(raw) : seed();
    if (!db.users || !db.articles || !db.applications) db = seed();
  } catch (e) { db = seed(); }

  function save() {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) {}
  }
  save();

  function sessionUserId() {
    try { return localStorage.getItem(SESSION_KEY); } catch (e) { return null; }
  }
  function setSession(id) {
    try {
      if (id) localStorage.setItem(SESSION_KEY, id); else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  window.Store = {
    covers: COVER_SETS,
    uid: uid,
    db: function () { return db; },
    save: save,
    userById: function (id) { return db.users.find(function (u) { return u.id === id; }) || null; },
    userByEmail: function (email) {
      email = (email || '').trim().toLowerCase();
      return db.users.find(function (u) { return u.email.toLowerCase() === email; }) || null;
    },
    currentUser: function () {
      var id = sessionUserId();
      return id ? (db.users.find(function (u) { return u.id === id; }) || null) : null;
    },
    setSession: setSession,
    addUser: function (u) { db.users.push(u); save(); return u; },
    addApplication: function (a) { db.applications.push(a); save(); return a; },
    addArticle: function (a) { db.articles.unshift(a); save(); return a; },
    articleById: function (id) { return db.articles.find(function (a) { return a.id === id; }) || null; },
    resetDemo: function () {
      db = seed(); save(); setSession(null);
    }
  };
})();
