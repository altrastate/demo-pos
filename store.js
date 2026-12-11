/* Shared store, helpers and components for the marketplace (index.html) and the staff POS (admin.html).
   DATA: both pages share one database with products, orders and staff, so a change on one shows on the other.
     - Supabase: when the files are hosted outside Claude and supabase.url + anonKey are set in config.js
       (run supabase/schema.sql first; see SUPABASE-SETUP.md)
     - Claude artifact database: when opened as the claude.ai artifact
     - this browser only: anything else, such as a local copy (the pages say so) */(function () {
  const B = window.BRAND;
  const root = document.documentElement.style;
  root.setProperty("--p", B.primary);
  root.setProperty("--a", B.accent);
  if (B.dark) root.setProperty("--dark", B.dark);
  document.title = document.title.replace("{name}", B.name);

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = new Intl.NumberFormat(B.locale, { style: "currency", currency: B.currency });
  const money = n => fmt.format(n);
  const when = t => new Date(t).toLocaleString(B.locale, { timeZone: B.timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const dayKey = t => new Date(t).toLocaleDateString("en-CA", { timeZone: B.timeZone });
  const r2 = n => Math.round(n * 100) / 100;

  const CATS = ["Bread", "Pastry", "Cake", "Cookies", "Drinks"];
  const BG = { Bread: "#f6e7d3", Pastry: "#fbe9c6", Cake: "#f8dde6", Cookies: "#efe3d6", Drinks: "#e3eef0" };
  // id, name, category, price, stock, art kind, colour, featured, description
  const SEED = [
    ["sourdough", "Country sourdough", "Bread", 8.5, 14, "loaf", "#c98a4b", 1, "48-hour fermented wheat and rye with a blistered crust and open crumb. 900 g loaf."],
    ["rye", "Seeded rye", "Bread", 7.75, 4, "loaf", "#7a4f32", 0, "Dense Danish-style rye packed with sunflower, flax and pumpkin seeds."],
    ["baguette", "Baguette", "Bread", 4.25, 22, "baguette", "#d79b55", 0, "Crisp shell, creamy crumb. Baked three times a day."],
    ["brioche", "Brioche loaf", "Bread", 9, 6, "loaf", "#e0a04a", 0, "Butter-rich and golden. Best for French toast."],
    ["croissant", "Butter croissant", "Pastry", 3.75, 30, "croissant", "#dc9a43", 1, "Laminated with cultured butter over three days. 81 layers."],
    ["painchoc", "Pain au chocolat", "Pastry", 4.25, 18, "croissant", "#b8742f", 0, "Two batons of 70 % dark chocolate inside croissant dough."],
    ["cardamom", "Cardamom bun", "Pastry", 4.5, 3, "bun", "#cf8d47", 1, "Swedish-style knot with freshly ground cardamom and pearl sugar."],
    ["almond", "Almond croissant", "Pastry", 4.95, 0, "croissant", "#e3b06a", 0, "Twice-baked with frangipane and toasted flaked almonds."],
    ["lemon", "Lemon drizzle slice", "Cake", 5.25, 9, "slice", "#f3d35c", 0, "Sharp lemon syrup soaked into a light sponge, crunchy sugar top."],
    ["carrot", "Carrot cake slice", "Cake", 5.5, 7, "slice", "#d8823a", 1, "Spiced carrot and walnut sponge with cream cheese frosting."],
    ["torte", "Chocolate torte (whole)", "Cake", 38, 2, "torte", "#4a2a20", 0, "Flourless dark chocolate torte, serves 10. Order ahead for weekends."],
    ["brownbutter", "Brown butter cookie", "Cookies", 2.95, 40, "cookie", "#c48a4e", 0, "Chewy middle, crisp edge, flaked sea salt."],
    ["oat", "Oat & raisin cookie", "Cookies", 2.75, 25, "cookie", "#b98d5d", 0, "Rolled oats, plump raisins and a little cinnamon."],
    ["flatwhite", "Flat white", "Drinks", 4.4, 99, "cup", "#8a5a3b", 0, "Double ristretto with silky steamed milk."],
    ["chai", "Chai latte", "Drinks", 4.8, 99, "cup", "#c79560", 0, "House chai brewed with whole spices and black tea."],
    ["oj", "Fresh orange juice", "Drinks", 4.95, 12, "glass", "#f39a1e", 0, "Pressed to order from Valencia oranges."]
  ];

  function seed() {
    const products = SEED.map(([id, name, cat, price, stock, kind, color, featured, desc], i) =>
      ({ id, sku: B.orderPrefix + "-" + String(101 + i), name, cat, price, stock, kind, color, featured: !!featured, desc, pos: i }));
    let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
    const people = ["Maya Chen", "Luis Ortega", "Priya Nair", "Sam Okafor", "Ella Brooks", "Jonah Weiss", "Aiko Tanaka"];
    const now = Date.now(); const orders = [];
    for (let i = 0; i < 28; i++) {
      const t = i < 7 ? now - (0.2 + rnd() * 4) * 36e5 : now - ((i - 7) % 6 + 1) * 864e5 - rnd() * 6 * 36e5;
      const items = [];
      for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) {
        const p = products[Math.floor(rnd() * products.length)];
        const ex = items.find(x => x.id === p.id);
        ex ? ex.qty++ : items.push({ id: p.id, name: p.name, price: p.price, qty: 1 + Math.floor(rnd() * 2) });
      }
      const online = rnd() < 0.35;
      const who = online || rnd() < 0.5 ? people[Math.floor(rnd() * people.length)] : "Walk-in";
      const tot = calc(items, null);
      orders.push({ ...tot, date: t, channel: online ? "Online" : "POS", customer: who,
        email: who === "Walk-in" ? "" : who.toLowerCase().replace(" ", ".") + "@example.com",
        payment: online ? B.shopPayments[Math.floor(rnd() * 2)] : B.posPayments[Math.floor(rnd() * 3)],
        status: "Completed", pickup: online ? B.pickupSlots[0] : "" });
    }
    orders.sort((a, b) => b.date - a.date);
    let firstOnline = 0;
    orders.forEach(o => { if (o.channel === "Online" && firstOnline < 2) o.status = ["Preparing", "Ready for pickup"][firstOnline++]; });
    orders[orders.length - 3].status = "Cancelled";
    let seq = 1001; [...orders].reverse().forEach(o => o.id = B.orderPrefix + "-" + seq++);
    return { products, orders, seq };
  }

  function calc(items, disc) {
    const sub = r2(items.reduce((a, i) => a + i.price * i.qty, 0));
    let d = 0;
    if (disc && disc.value > 0) d = disc.type === "%" ? sub * Math.min(disc.value, 100) / 100 : Math.min(disc.value, sub);
    d = r2(d);
    const tax = r2((sub - d) * B.taxRate);
    return { items, sub, disc: d, tax, total: r2(sub - d + tax) };
  }


  /* ---------- state + backends ----------
     Three backends, chosen automatically:
       "supabase" – hosted outside Claude with supabase.url + anonKey set in config.js
       "remote"   – inside the Claude artifact: the artifact's shared database
       "local"    – anything else (a local copy): this browser only            */
  const S = { products: [], orders: [], staff: [], sales: null, my: {}, needsSetup: null, me: null };
  const loaded = { products: false, orders: false, staff: false };
  let mode = "connecting", db = null, sb = null, slow = false, lastError = "";
  const listeners = [];
  const emit = () => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  const byPos = (a, b) => (a.pos ?? 999) - (b.pos ?? 999) || a.name.localeCompare(b.name);
  const clean = o => JSON.parse(JSON.stringify(o));
  const ss = { get: k => { try { return sessionStorage.getItem(k) || ""; } catch (e) { return ""; } },
               set: (k, v) => { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch (e) {} } };
  const SB = B.supabase || {};
  const inClaude = !!(window.claude && typeof window.claude.use === "function");
  const wantSB = !inClaude && !!(SB.url && SB.anonKey);
  let token = ss.get("hc-sb-token"), sessionId = ss.get("hc-staff-id");

  // Local fallback (one browser only)
  const LK = B.storageKey;
  function localLoad(fresh) {
    let d = null; try { d = JSON.parse(localStorage.getItem(LK)); } catch (e) {}
    if (!d || !d.products || fresh) { const s = seed(); d = { products: s.products, orders: [], staff: (d && d.staff) || [] }; }
    S.products = d.products.sort(byPos); S.orders = (d.orders || []).sort((a, b) => b.date - a.date); S.staff = d.staff || [];
    localSave();
  }
  function localSave() { try { localStorage.setItem(LK, JSON.stringify({ products: S.products, orders: S.orders, staff: S.staff })); } catch (e) {} }
  window.addEventListener("storage", e => { if (mode === "local" && e.key === LK) { localLoad(); emit(); } });

  function permMsg(e) {
    const c = e && e.code;
    if (c === "invalid_argument") return "You can't save changes here. Ask the owner to share this page with you as a Contributor.";
    if (c === "quota_exceeded") return "The database is full. Delete old orders or products, then try again.";
    if (c === "resource_exhausted") return "Too many changes at once. Wait a moment and try again.";
    return (e && e.message) || "Couldn't reach the database. Try again.";
  }

  /* --- Claude artifact database --- */
  const subs = {};
  function subscribe(key, q) {
    if (subs[key]) return;
    subs[key] = q.onSnapshot(snap => {
      const rows = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      S[key] = key === "products" ? rows.sort(byPos) : rows;
      if (!snap.metadata.fromCache) loaded[key] = true;
      emit();
    }, err => { loaded[key] = true; lastError = permMsg(err); emit(); });
  }
  const backend = {
    async put(col, id, data) {
      if (mode === "remote") return db.doc(col + "/" + id).set(clean(data));
      const list = S[col]; const i = list.findIndex(x => x.id === id);
      i < 0 ? list.unshift({ ...data, id }) : (list[i] = { ...data, id });
      if (col === "products") list.sort(byPos);
      localSave(); emit();
    },
    async patch(col, id, data) {
      if (mode === "remote") return db.doc(col + "/" + id).update(clean(data));
      const x = S[col].find(r => r.id === id); if (x) Object.assign(x, data); localSave(); emit();
    },
    async fresh(col, id) {
      if (mode === "remote") { const s = await db.doc(col + "/" + id).get(); return s.exists ? { ...s.data(), id } : null; }
      return S[col].find(x => x.id === id) || null;
    }
  };

  /* --- Supabase --- */
  const num = v => v == null ? v : Number(v);
  const normP = p => ({ ...p, price: num(p.price), stock: num(p.stock) });
  const normO = o => ({ ...o, sub: num(o.sub), disc: num(o.disc), tax: num(o.tax), total: num(o.total), tendered: num(o.tendered),
    items: (o.items || []).map(i => ({ ...i, price: num(i.price), qty: num(i.qty) })) });
  const loadScript = src => new Promise((ok, fail) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => fail(new Error("Couldn't load the Supabase library")); document.head.appendChild(s); });
  function dropSession() { token = ""; S.me = null; S.staff = []; S.orders = []; ss.set("hc-sb-token", ""); emit(); }
  async function rpc(fn, args) {
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) { if (/session has ended/i.test(error.message || "")) dropSession(); throw new Error(error.message || "Couldn't reach the database"); }
    return data;
  }
  let pTimer = 0;
  async function sbProducts() {
    const { data, error } = await sb.from("products").select("*").order("pos");
    if (error) lastError = error.message; else S.products = data.map(normP).sort(byPos);
    loaded.products = true; emit();
  }
  async function sbProduct(id) {          // refresh one product (cheaper than the whole menu with photos)
    const { data, error } = await sb.from("products").select("*").eq("id", id).maybeSingle();
    if (error || !data) return;
    const row = normP(data), i = S.products.findIndex(p => p.id === id);
    i < 0 ? S.products.push(row) : (S.products[i] = row); S.products.sort(byPos); emit();
  }
  async function sbSales() { try { S.sales = await rpc("product_sales"); emit(); } catch (e) {} }
  async function sbStaffData() {
    if (!token) return;
    const [st, os] = await Promise.all([rpc("staff_list", { p_token: token }), rpc("staff_orders", { p_token: token, p_limit: 500 })]);
    S.staff = st || []; S.orders = (os || []).map(normO); emit();
  }
  function setSession(r) { token = r.token; S.me = r.staff; S.needsSetup = false; ss.set("hc-sb-token", token); return sbStaffData().then(() => S.me); }
  async function connectSB() {
    await loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js");
    sb = window.supabase.createClient(SB.url, SB.anonKey, { auth: { persistSession: false } });
    mode = "supabase";
    await sbProducts();
    sb.channel("menu").on("postgres_changes", { event: "*", schema: "public", table: "products" },
      ch => {
        // Patch just the changed product; fall back to a full reload if the change arrives without its row.
        const row = ch.new && ch.new.id ? normP(ch.new) : null, old = ch.old && ch.old.id;
        if (ch.eventType === "DELETE" && old) { S.products = S.products.filter(p => p.id !== old); emit(); return; }
        if (row && row.name != null && "image" in row === "image" in (S.products[0] || row)) {
          const i = S.products.findIndex(p => p.id === row.id);
          i < 0 ? S.products.push(row) : (S.products[i] = row); S.products.sort(byPos); emit(); return;
        }
        clearTimeout(pTimer); pTimer = setTimeout(sbProducts, 250);
      }).subscribe();
    sbSales(); setInterval(sbSales, 60000);
    try { S.needsSetup = await rpc("staff_needs_setup"); } catch (e) { lastError = e.message; }
    if (token) { try { S.me = await rpc("staff_me", { p_token: token }); await sbStaffData(); } catch (e) { dropSession(); } }
    setInterval(() => { if (token && !document.hidden) sbStaffData().catch(() => {}); }, 5000);   // live-enough orders for staff
    loaded.orders = loaded.staff = true; emit();
  }

  async function connect() {
    // Inside a Claude artifact Supabase can't be reached, so always use Claude's database there.
    const claudeNow = !!(window.claude && typeof window.claude.use === "function");
    if (wantSB && !claudeNow) {
      try { await connectSB(); }
      catch (e) { mode = "supabase"; lastError = "Can't reach the shop database right now (" + e.message + "). Check your connection and reload."; loaded.products = loaded.orders = loaded.staff = true; emit(); }
      return;
    }
    let d = null;
    try { if (claudeNow) d =await Promise.race([window.claude.use("db").catch(() => null), new Promise(r => setTimeout(() => r(null), 20000))]); } catch (e) { d = null; }
    if (d) {
      db = d; mode = "remote";
      subscribe("products", db.collection("products"));
      subscribe("orders", db.collection("orders").orderBy("date", "desc").limit(500));
      if (wantStaff) subscribe("staff", db.collection("staff"));
      setTimeout(() => { if (!loaded.products) { slow = true; emit(); } }, 10000);
    } else {
      mode = "local"; localLoad(); loaded.products = loaded.orders = loaded.staff = true;
    }
    emit();
  }
  let wantStaff = false;
  setTimeout(connect, 0);

  const P = id => S.products.find(p => p.id === id);
  const newId = p => p + Date.now().toString(36).slice(-5).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();
  const isSB = () => mode === "supabase";
  // An older Supabase database has no photo column and quietly drops photos: say so instead.
  function photoCheck(id, patch) {
    if (patch.image && !(P(id) || {}).image)
      throw new Error("Saved, but the photo wasn't kept: the database needs the photo update. In Supabase, run supabase/schema.sql again.");
  }
  const myPending = {};

  // PIN hashing for the Claude/local backends (Supabase hashes on the server with bcrypt).
  function h53(str, seed) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  }
  function hashPin(pin, salt) { let h = salt + ":" + pin; for (let i = 0; i < 3000; i++) h = h53(h + salt, i); return h; }
  const validPin = pin => /^\d{4,8}$/.test(pin);
  const norm = t => String(t || "").trim().replace(/\s+/g, " ").toLowerCase();
  const pinTaken = (pin, exceptId) => S.staff.some(s => s.id !== exceptId && s.active !== false && s.pinHash === hashPin(pin, s.salt));

  const api = {
    products: () => S.products,
    orders: () => S.orders,
    staff: () => S.staff,
    product: P,
    onChange: f => listeners.push(f),
    mode: () => mode,
    isLoaded: k => loaded[k],
    isSlow: () => slow,
    error: () => lastError,
    watchStaff() { wantStaff = true; if (mode === "remote") subscribe("staff", db.collection("staff")); },
    errMsg: permMsg,

    async placeOrder(draft) {
      if (isSB()) {
        const o = normO(await rpc("place_order", { o: clean(draft), p_token: draft.channel === "POS" ? token || null : null }));
        if (token) { S.orders.unshift(o); emit(); }
        Promise.all(o.items.map(i => sbProduct(i.id))).catch(() => {}); sbSales(); return o;
      }
      const fresh = [];
      for (const i of draft.items) {
        const p = await backend.fresh("products", i.id);
        if (!p || p.stock < i.qty) throw new Error(`Only ${p ? p.stock : 0} × ${i.name} left in stock`);
        fresh.push([i, p.stock]);
      }
      try {
        for (const [i, stock] of fresh) await backend.patch("products", i.id, { stock: stock - i.qty });
        const o = { ...draft, id: B.orderPrefix + "-" + newId(""), date: Date.now() };
        await backend.put("orders", o.id, o);
        return o;
      } catch (e) { throw new Error(permMsg(e)); }
    },
    async saveProduct(id, patch) {
      if (isSB()) { await rpc("product_save", { p_token: token, p: { id, ...patch } }); await sbProduct(id); return photoCheck(id, patch); }
      await backend.patch("products", id, patch);
    },
    setStock(id, n) { return api.saveProduct(id, { stock: Math.max(0, Math.round(n) || 0) }); },
    setFeatured(id, v) { return api.saveProduct(id, { featured: !!v }); },
    setPrice(id, v) { return v >= 0 ? api.saveProduct(id, { price: r2(v) }) : Promise.resolve(); },
    async addProduct(p) {
      const id = (p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "item") + "-" + Math.random().toString(36).slice(2, 5);
      const doc = { sku: B.orderPrefix + "-" + (100 + S.products.length + 1), featured: false, pos: S.products.length, ...p };
      if (isSB()) { await rpc("product_save", { p_token: token, p: { id, ...doc } }); await sbProduct(id); photoCheck(id, doc); return id; }
      await backend.put("products", id, doc); return id;
    },
    async setStatus(id, st) {
      if (isSB()) { const o = normO(await rpc("order_status", { p_token: token, p_id: id, p_status: st }));
        const i = S.orders.findIndex(x => x.id === id); if (i >= 0) S.orders[i] = o; emit(); o.items.forEach(it => sbProduct(it.id).catch(() => {})); return; }
      const o = S.orders.find(x => x.id === id); if (!o || o.status === st) return;
      const sign = st === "Cancelled" ? 1 : o.status === "Cancelled" ? -1 : 0;
      for (const i of sign ? o.items : []) {
        const p = await backend.fresh("products", i.id);
        if (p) await backend.patch("products", i.id, { stock: Math.max(0, p.stock + sign * i.qty) });
      }
      await backend.patch("orders", id, { status: st });
    },
    reset() { if (mode === "local") { localLoad(true); emit(); } },

    /* customer order lookup */
    myOrders(email) {
      const e = norm(email); if (!e) return [];
      if (isSB()) return S.my[e] || null;          // null = not looked up yet
      return S.orders.filter(o => norm(o.email) === e);
    },
    async loadMyOrders(email) {
      const e = norm(email); if (!isSB() || !e || myPending[e]) return;
      myPending[e] = 1;
      try { S.my[e] = ((await rpc("my_orders", { p_email: e })) || []).map(normO); } catch (err) { S.my[e] = []; }
      delete myPending[e]; emit();
    },

    /* staff accounts + sign-in */
    validPin,
    staffReady: () => mode !== "connecting" && loaded.staff,
    needsSetup: () => isSB() ? S.needsSetup === true : S.staff.length === 0,
    currentStaff() {
      if (isSB()) return S.me ? (S.staff.find(s => s.id === S.me.id) || S.me) : null;
      return S.staff.find(s => s.id === sessionId && s.active !== false) || null;
    },
    async login(name, pin) {
      if (isSB()) return setSession(await rpc("staff_login", { p_name: name, p_pin: pin }));
      const s = S.staff.find(x => x.active !== false && norm(x.name) === norm(name) && x.pinHash === hashPin(pin, x.salt));
      if (!s) throw new Error("That name and PIN don't match an active account");
      sessionId = s.id; ss.set("hc-staff-id", s.id); backend.patch("staff", s.id, { lastLogin: Date.now() }).catch(() => {}); emit(); return s;
    },
    async setup(name, pin) {
      if (isSB()) return setSession(await rpc("staff_setup", { p_name: name, p_pin: pin }));
      if (S.staff.length) throw new Error("Setup is already done. Sign in instead.");
      const s = await api.addStaff({ name, role: "Manager", pin });
      sessionId = s.id; ss.set("hc-staff-id", s.id); backend.patch("staff", s.id, { lastLogin: Date.now() }).catch(() => {}); emit(); return s;
    },
    async logout() {
      if (isSB()) { const t = token; dropSession(); if (t) rpc("staff_logout", { p_token: t }).catch(() => {}); return; }
      sessionId = ""; ss.set("hc-staff-id", ""); emit();
    },
    async addStaff({ name, role, email, phone, pin }) {
      if (!validPin(pin)) throw new Error("PIN must be 4 to 8 digits");
      if (isSB()) { const s = await rpc("staff_save", { p_token: token, p: { name, role, email, phone, pin } }); await sbStaffData(); return s; }
      if (pinTaken(pin)) throw new Error("Another active employee already uses that PIN");
      const id = newId("s"), salt = Math.random().toString(36).slice(2, 10);
      const doc = { name, role, email: email || "", phone: phone || "", salt, pinHash: hashPin(pin, salt), active: true, created: Date.now(), lastLogin: 0 };
      try { await backend.put("staff", id, doc); } catch (e) { throw new Error(permMsg(e)); }
      return { ...doc, id };
    },
    async updateStaff(id, patch) {
      if (isSB()) { await rpc("staff_save", { p_token: token, p: { id, ...patch } }); return sbStaffData(); }
      try { await backend.patch("staff", id, patch); } catch (e) { throw new Error(permMsg(e)); }
    },
    async setPin(id, pin) {
      if (!validPin(pin)) throw new Error("PIN must be 4 to 8 digits");
      if (isSB()) return rpc("staff_set_pin", { p_token: token, p_staff: id, p_new: pin, p_current: null });
      if (pinTaken(pin, id)) throw new Error("Another active employee already uses that PIN");
      const salt = Math.random().toString(36).slice(2, 10);
      await api.updateStaff(id, { salt, pinHash: hashPin(pin, salt), pinChanged: Date.now() });
    },
    async changeMyPin(current, pin) {
      const me = api.currentStaff(); if (!me) throw new Error("Sign in again");
      if (!validPin(pin)) throw new Error("PIN must be 4 to 8 digits");
      if (isSB()) return rpc("staff_set_pin", { p_token: token, p_staff: me.id, p_new: pin, p_current: current });
      if (me.pinHash !== hashPin(current, me.salt)) throw new Error("Your current PIN isn't right");
      return api.setPin(me.id, pin);
    }
  };
  const sold = () => {
    if (isSB() && !token) return S.sales || {};
    const m = {}; S.orders.forEach(o => o.status !== "Cancelled" && o.items.forEach(i => m[i.id] = (m[i.id] || 0) + i.qty)); return m;
  };

  function filterProducts(f, extra) {
    const s = sold(); const q = (f.q || "").trim().toLowerCase();
    const ps = S.products.filter(p => (f.cat === "All" || p.cat === f.cat) && (!f.instock || p.stock > 0)
      && (!q || (p.name + " " + p.cat + " " + p.sku + " " + p.desc).toLowerCase().includes(q)) && (!extra || extra(p)));
    const by = { popular: (a, b) => (s[b.id] || 0) - (s[a.id] || 0), low: (a, b) => a.price - b.price, high: (a, b) => b.price - a.price, name: (a, b) => a.name.localeCompare(b.name) };
    return ps.sort(by[f.sort] || by.popular);
  }

  const stockBadge = p => p.stock <= 0 ? `<span class="badge out">Sold out</span>`
    : p.stock <= B.lowStock ? `<span class="badge low">Only ${p.stock} left</span>` : "";

  // Product illustration drawn in SVG, so the app looks complete with no photos.
  function shade(h, a) { const n = parseInt(h.slice(1), 16); const f = v => Math.round(a > 0 ? v + (255 - v) * a : v * (1 + a)); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; }
  // Product photo, when one has been uploaded: only an embedded image (data:image/...) or an https address.
  const safeImg = s => typeof s === "string" && (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(s) || /^https:\/\/[^\s"'<>()]+$/i.test(s)) ? s : "";
  // Shrink a chosen picture to a light JPEG (max 640 px) so it loads fast and fits in the database.
  function resizeImage(file) {
    return new Promise((ok, fail) => {
      if (!file || !/^image\//.test(file.type)) return fail(new Error("Choose a picture file (JPEG, PNG or WebP)"));
      if (file.size > 15e6) return fail(new Error("That picture is over 15 MB. Choose a smaller one."));
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => {
        URL.revokeObjectURL(url);
        let out = "";
        for (const [max, q] of [[640, .74], [520, .66], [420, .6]]) {
          const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
          const cv = document.createElement("canvas"); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
          const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(im, 0, 0, cv.width, cv.height);
          out = cv.toDataURL("image/jpeg", q); if (out.length < 170000) break;
        }
        ok(out);
      };
      im.onerror = () => { URL.revokeObjectURL(url); fail(new Error("That picture couldn't be opened. Try a JPEG or PNG.")); };
      im.src = url;
    });
  }
  function art(p, bare) {
    const photo = safeImg(p.image);
    if (photo) return `<img class="photo" src="${esc(photo)}" alt="" loading="lazy" decoding="async">`;
    const c = /^#[0-9a-f]{6}$/i.test(p.color || "") ? p.color : "#c98a4b", lt = shade(c, .28), dk = shade(c, -.3); let g = "";
    switch (p.kind) {
      case "loaf": g = `<ellipse cx="60" cy="56" rx="40" ry="21" fill="${dk}"/><ellipse cx="60" cy="50" rx="38" ry="19" fill="${c}"/><ellipse cx="54" cy="44" rx="24" ry="9" fill="${lt}" opacity=".7"/><path d="M36 46q9-9 18 0M52 41q9-9 18 0M68 46q9-9 18 0" stroke="${dk}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`; break;
      case "baguette": g = `<g transform="rotate(-14 60 50)"><rect x="10" y="40" width="100" height="22" rx="11" fill="${dk}"/><rect x="10" y="37" width="100" height="21" rx="10.5" fill="${c}"/><rect x="18" y="40" width="80" height="6" rx="3" fill="${lt}" opacity=".7"/>${[26, 44, 62, 80].map(x => `<path d="M${x} 52l12-10" stroke="${dk}" stroke-width="3.5" stroke-linecap="round"/>`).join("")}</g>`; break;
      case "croissant": g = [-2, -1, 0, 1, 2].map(i => { const a = Math.abs(i); return `<ellipse cx="${60 + i * 15}" cy="${46 + a * 6}" rx="${14 - a * 2.5}" ry="${19 - a * 4}" transform="rotate(${i * 24} ${60 + i * 15} ${46 + a * 6})" fill="${a % 2 ? c : lt}" stroke="${dk}" stroke-width="2"/>`; }).join(""); break;
      case "bun": g = `<circle cx="60" cy="50" r="25" fill="${dk}"/><circle cx="60" cy="47" r="24" fill="${c}"/><path d="M60 47m-4 0a4 4 0 1 1 8 0a9 9 0 1 1-18 0a14 14 0 1 1 28 0" stroke="${dk}" stroke-width="3.5" fill="none" stroke-linecap="round"/>${[[48, 32], [70, 34], [76, 52], [44, 60], [62, 66]].map(([x, y]) => `<rect x="${x}" y="${y}" width="4" height="4" rx="1" fill="#fff"/>`).join("")}`; break;
      case "slice": g = `<path d="M24 46 L88 34 L96 44 L32 58 Z" fill="#fff6e6"/><path d="M24 46 L32 58 L32 72 L24 60 Z" fill="${dk}"/><path d="M32 58 L96 44 L96 58 L32 72 Z" fill="${c}"/><path d="M32 64 L96 50" stroke="#fff6e6" stroke-width="4"/><path d="M24 46 L88 34 L96 44 L32 58 Z" fill="none" stroke="${lt}" stroke-width="2"/>`; break;
      case "torte": g = `<ellipse cx="60" cy="62" rx="40" ry="12" fill="${dk}"/><rect x="20" y="40" width="80" height="22" fill="${c}"/><ellipse cx="60" cy="40" rx="40" ry="12" fill="${shade(c, .15)}"/><path d="M30 38q10 6 20 0t20 0t20 0" stroke="${shade(c, .5)}" stroke-width="2.5" fill="none"/><circle cx="60" cy="36" r="4" fill="#d1314b"/>`; break;
      case "cookie": g = `<circle cx="60" cy="50" r="27" fill="${dk}"/><circle cx="60" cy="47" r="26" fill="${c}"/>${[[50, 38], [68, 40], [58, 54], [72, 56], [46, 56], [60, 30]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${shade(c, -.6)}"/>`).join("")}<ellipse cx="52" cy="40" rx="12" ry="6" fill="${lt}" opacity=".4"/>`; break;
      case "cup": g = `<ellipse cx="60" cy="66" rx="38" ry="8" fill="#e9e3dc"/><path d="M34 36 H86 L80 64 Q60 72 40 64 Z" fill="#fff"/><path d="M86 42 q14 2 8 14 q-4 6-12 4" stroke="#fff" stroke-width="5" fill="none"/><ellipse cx="60" cy="37" rx="26" ry="6" fill="${c}"/><path d="M60 33 q6 4 0 8 q-6-4 0-8z" fill="#f3e2cf"/>`; break;
      case "glass": g = `<path d="M38 22 H82 L76 70 H44 Z" fill="#ffffff" opacity=".7"/><path d="M41 34 H79 L75 68 H45 Z" fill="${c}"/><path d="M68 10 L60 50" stroke="#2c7a7b" stroke-width="4" stroke-linecap="round"/><circle cx="82" cy="26" r="11" fill="${c}"/><circle cx="82" cy="26" r="8" fill="${shade(c, .45)}"/>`; break;
    }
    return `<svg viewBox="0 0 120 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${bare ? "" : `<rect width="120" height="90" fill="${BG[p.cat] || "#eee"}"/>`}<ellipse cx="60" cy="76" rx="40" ry="5" fill="#000" opacity="${bare ? ".35" : ".12"}"/>${g}</svg>`;
  }

  // Bundle deal from config: discount on each complete set of deal items in the cart.
  function dealDisc(items) {
    const d = B.deal; if (!d || !d.items || !d.items.length) return 0;
    const sets = Math.min(...d.items.map(id => (items.find(i => i.id === id) || { qty: 0 }).qty));
    if (!sets) return 0;
    return r2(sets * d.items.reduce((a, id) => a + (P(id) ? P(id).price : 0), 0) * d.save);
  }

  const initials =B.name.split(/\s+/).filter(w => /\w/.test(w)).slice(0, 2).map(w => w[0]).join("");
  const logo = () => B.logo ? `<img class="logo" src="${esc(B.logo)}" alt="">` : `<span class="logo" aria-hidden="true">${esc(initials)}</span>`;

  // Small reusable components: toast and modal.
  function toast(msg, kind) {
    let t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.className = "toast show " + (kind || "");
    t.textContent = msg;
    clearTimeout(toast.h); toast.h = setTimeout(() => t.className = "toast", 3200);
  }
  function modal(html, cls) {
    closeModal();
    const m = document.createElement("div");
    m.className = "overlay"; m.id = "overlay";
    m.innerHTML = `<div class="sheet ${cls || ""}" role="dialog" aria-modal="true"><button class="x" data-act="close" aria-label="Close">×</button>${html}</div>`;
    m.addEventListener("click", e => { if (e.target === m || e.target.closest("[data-act=close]")) closeModal(); });
    document.body.appendChild(m);
    const f = m.querySelector("input,select,button:not(.x)"); if (f) f.focus();
    return m;
  }
  function closeModal() { const m = document.getElementById("overlay"); if (m) m.remove(); }
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

  function receipt(o) {
    return `<div class="receipt">
      <div class="rhead">${logo()}<div><b>${esc(B.name)}</b><small>${esc(B.contact.address)} · ${esc(B.contact.phone)}</small></div></div>
      <div class="rmeta"><span>Order <b>${esc(o.id)}</b></span><span>${esc(when(o.date))}</span></div>
      <div class="rmeta"><span>${esc(o.customer || "Walk-in")}</span><span>${esc(o.channel)} · ${esc(o.status)}</span></div>
      ${o.staffName ? `<div class="rmeta"><span>Served by ${esc(o.staffName)}</span></div>` : ""}
      <table class="rlines">${o.items.map(i => `<tr><td>${i.qty} × ${esc(i.name)}</td><td class="num">${money(i.price * i.qty)}</td></tr>`).join("")}</table>
      <table class="rtot"><tr><td>Subtotal</td><td class="num">${money(o.sub)}</td></tr>
      ${o.disc ? `<tr><td>Discount</td><td class="num">−${money(o.disc)}</td></tr>` : ""}
      <tr><td>Tax (${(B.taxRate * 100).toFixed(2)} %)</td><td class="num">${money(o.tax)}</td></tr>
      <tr class="grand"><td>Total</td><td class="num">${money(o.total)}</td></tr>
      <tr><td>Paid by</td><td class="num">${esc(o.payment)}</td></tr>
      ${o.tendered ? `<tr><td>Cash tendered</td><td class="num">${money(o.tendered)}</td></tr><tr><td>Change</td><td class="num">${money(o.tendered - o.total)}</td></tr>` : ""}
      ${o.pickup ? `<tr><td>Pickup</td><td class="num">${esc(o.pickup)}</td></tr>` : ""}</table>
      <p class="demo">Demo receipt: no payment was taken.</p></div>`;
  }
  const receiptText = o => [B.name, `Order ${o.id} · ${when(o.date)}`, ...o.items.map(i => `${i.qty} x ${i.name}  ${money(i.price * i.qty)}`),
    `Subtotal ${money(o.sub)}`, o.disc ? `Discount -${money(o.disc)}` : "", `Tax ${money(o.tax)}`, `Total ${money(o.total)}`, `Paid by ${o.payment}`].filter(Boolean).join("\n");

  window.App = { B, CATS, esc, money, when, dayKey, calc, api, sold, filterProducts, stockBadge, art, dealDisc, resizeImage, safeImg, logo, toast, modal, closeModal, receipt, receiptText, r2 };
})();
