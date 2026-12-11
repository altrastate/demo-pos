/* ============================================================
   BRAND SETTINGS — the one place to rebrand for a new client.
   Change these values; both the marketplace (index.html) and
   the staff POS (admin.html) pick them up.
   ============================================================ */
window.BRAND = {
  name: "Hearth & Crumb",
  businessType: "Bakery & café",
  tagline: "Bread out of the oven at 6, coffee until close.",
  primary: "#e4610f",          // buttons, navigation, highlights
  accent: "#ffb23e",           // badges, featured marks
  dark: "#1a120d",             // promo banners
  logo: null,                  // a data: URI or file path (e.g. "logo.png"); null draws an initials mark
  currency: "USD",
  locale: "en-US",
  timeZone: "America/Chicago",
  taxRate: 0.0825,             // 8.25 %
  lowStock: 5,                 // at or below this count an item shows as low stock
  orderPrefix: "HC",
  posPayments: ["Card", "Cash", "Mobile wallet", "Gift card"],
  shopPayments: ["Pay at pickup", "Card (demo)"],
  pickupSlots: ["As soon as possible (about 20 min)", "In 1 hour", "In 2 hours", "Tomorrow morning"],
  contact: { phone: "(555) 014-2290", email: "hello@hearthandcrumb.example", address: "412 Market Street, Riverside" },
  hours: [
    ["Monday", "6:00 am – 6:00 pm"], ["Tuesday", "6:00 am – 6:00 pm"], ["Wednesday", "6:00 am – 6:00 pm"],
    ["Thursday", "6:00 am – 6:00 pm"], ["Friday", "6:00 am – 7:00 pm"], ["Saturday", "7:00 am – 5:00 pm"],
    ["Sunday", "8:00 am – 2:00 pm"]
  ],
  // Home-screen promo banners (product = an id from the catalogue, shown as the picture)
  promos: [
    { tag: "Hot & fresh", title: "Baked at dawn,", hl: "gone by noon", text: "Laminated croissants and naturally leavened loaves, out of the oven at 6.", product: "croissant", cta: "Order now" },
    { tag: "Weekend special", title: "Chocolate torte,", hl: "made to order", text: "Flourless, serves ten. Order a day ahead for pickup.", product: "torte", cta: "Order now" },
    { tag: "Skip the line", title: "Order ahead,", hl: "pick up warm", text: "Choose a pickup time at checkout and we'll have it bagged.", product: "sourdough", cta: "Start an order" }
  ],
  // Bundle deal: when every item is in the cart, `save` comes off those items
  deal: { tag: "Breakfast deal", title: "Croissant + flat white", items: ["croissant", "flatwhite"], save: 0.2, note: "Discount applies automatically at checkout" },
  // Staff PINs are no longer set here: the first person to open admin.html creates the manager
  // account and PIN, and managers add employees and change PINs from the Employees screen.
  storageKey: "hc-store-v1",

  // Supabase: fill these in when you host the app yourself (Vercel, Netlify…). Leave empty to use
  // Claude's database (inside the artifact) or this browser (local copy). Use the PUBLIC anon key only,
  // never the service_role key. Dashboard → Project Settings → API.
  supabase: {
    url: "https://mrljjyqvlcdzskvjheqc.supabase.co",
    anonKey: "sb_publishable_tqbIEk9mGhs3EwJsgtSCeA_i33-iodz"   // publishable (public) key: safe in the browser
  }
};
