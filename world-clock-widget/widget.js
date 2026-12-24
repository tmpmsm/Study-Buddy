const CITIES = Object.fromEntries(("London=Europe/London;Dublin=Europe/Dublin;Lisbon=Europe/Lisbon;Reykjavik=Atlantic/Reykjavik;Paris=Europe/Paris;Berlin=Europe/Berlin;Madrid=Europe/Madrid;Barcelona=Europe/Madrid;Rome=Europe/Rome;Milan=Europe/Rome;Monza=Europe/Rome;Monaco=Europe/Monaco;Amsterdam=Europe/Amsterdam;Brussels=Europe/Brussels;Zurich=Europe/Zurich;Geneva=Europe/Zurich;Vienna=Europe/Vienna;Prague=Europe/Prague;Warsaw=Europe/Warsaw;Budapest=Europe/Budapest;Stockholm=Europe/Stockholm;Oslo=Europe/Oslo;Copenhagen=Europe/Copenhagen;Helsinki=Europe/Helsinki;Athens=Europe/Athens;Istanbul=Europe/Istanbul;Kyiv=Europe/Kyiv;Moscow=Europe/Moscow;Manchester=Europe/London;Edinburgh=Europe/London;Silverstone=Europe/London;" +
  "New York=America/New_York;Boston=America/New_York;Washington=America/New_York;Miami=America/New_York;Atlanta=America/New_York;Toronto=America/Toronto;Montreal=America/Toronto;Chicago=America/Chicago;Austin=America/Chicago;Dallas=America/Chicago;Houston=America/Chicago;Denver=America/Denver;Phoenix=America/Phoenix;Las Vegas=America/Los_Angeles;Los Angeles=America/Los_Angeles;San Francisco=America/Los_Angeles;Seattle=America/Los_Angeles;Vancouver=America/Vancouver;Anchorage=America/Anchorage;Honolulu=Pacific/Honolulu;Mexico City=America/Mexico_City;Bogota=America/Bogota;Lima=America/Lima;Santiago=America/Santiago;Buenos Aires=America/Argentina/Buenos_Aires;Sao Paulo=America/Sao_Paulo;Rio de Janeiro=America/Sao_Paulo;" +
  "Cairo=Africa/Cairo;Lagos=Africa/Lagos;Nairobi=Africa/Nairobi;Johannesburg=Africa/Johannesburg;Cape Town=Africa/Johannesburg;Casablanca=Africa/Casablanca;Accra=Africa/Accra;" +
  "Dubai=Asia/Dubai;Abu Dhabi=Asia/Dubai;Doha=Asia/Qatar;Riyadh=Asia/Riyadh;Jeddah=Asia/Riyadh;Bahrain=Asia/Bahrain;Baku=Asia/Baku;Tel Aviv=Asia/Jerusalem;Jerusalem=Asia/Jerusalem;Tehran=Asia/Tehran;Karachi=Asia/Karachi;Delhi=Asia/Kolkata;Mumbai=Asia/Kolkata;Bangalore=Asia/Kolkata;Kathmandu=Asia/Kathmandu;Dhaka=Asia/Dhaka;Bangkok=Asia/Bangkok;Jakarta=Asia/Jakarta;Singapore=Asia/Singapore;Kuala Lumpur=Asia/Kuala_Lumpur;Hong Kong=Asia/Hong_Kong;Shanghai=Asia/Shanghai;Beijing=Asia/Shanghai;Manila=Asia/Manila;Seoul=Asia/Seoul;Tokyo=Asia/Tokyo;Suzuka=Asia/Tokyo;" +
  "Perth=Australia/Perth;Adelaide=Australia/Adelaide;Brisbane=Australia/Brisbane;Sydney=Australia/Sydney;Melbourne=Australia/Melbourne;Auckland=Pacific/Auckland;Wellington=Pacific/Auckland").split(";").map(s => { const [name, zone] = s.split("="); return [name.toLowerCase(), { name, zone }]; }));
if (CITIES["rio de janeiro"]) CITIES["rio de janeiro"].name = "Rio";
const EXTRAS = ["Los Angeles", "Dubai", "Singapore", "Sydney", "Paris", "Hong Kong"];

const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const FORMATS = new Map();
const formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
// The wall clock of a zone, as minutes since 1970.
const wall = (zone, now) => { const p = {}; for (const { type, value } of formatOf("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(now))) p[type] = +value; return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) / 60000; };

const pick = (typed, fallback) => { const asked = String(typed || "").trim() || fallback; const hit = CITIES[asked.split(",")[0].trim().toLowerCase()]; return hit ? { ...hit } : { name: asked.length > 12 ? "Unknown" : asked, zone: null }; };
// Every city, with what is true there now. The first is where the iPhone is.
const places = ctx => {
  const s = settingsOf(ctx), home = ctx.timeZone, mine = wall(home, ctx.now);
  const here = { name: home.split("/").pop().replace(/_/g, " "), zone: home, here: true };
  const all = [here, pick(s.city1, "New York"), pick(s.city2, "Tokyo"), ...EXTRAS.map(n => pick(n, n))];
  const seen = new Set();
  return all.filter(c => { const key = c.name.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 7).map(c => {
    if (!c.zone) return { ...c, night: false, line: "not found", tag: "?", short: "not found" };
    const there = wall(c.zone, ctx.now), hour = Math.floor(there / 60) % 24, days = Math.floor(there / 1440) - Math.floor(mine / 1440);
    const gap = (there - mine) / 60, diff = gap === 0 ? "Same time" : (gap > 0 ? "+" : "\u2212") + Math.abs(Math.round(gap * 100) / 100) + "h";
    const day = days ? formatOf(ctx.locale, { timeZone: c.zone, weekday: "short" }).format(new Date(ctx.now)) : "";
    return { ...c, tag: days ? day : c.here ? "Here" : diff, night: hour < 6 || hour >= 18, gap, off: there - Math.floor(ctx.now / 60000), line: c.here ? "Here" : gap === 0 ? "Same" : day ? diff + " " + day : diff, short: gap === 0 ? "Same time as you" : Math.abs(Math.round(gap * 100) / 100) + "h " + (gap > 0 ? "ahead" : "behind") };
  });
};

const GROUND = "#15171C", INK = "#F4F5F7", GRAY = "#F4F5F7B3", AMBER = "#FFB931", BLUE = "#9DB8FF";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const time = (ctx, c, font, o = {}) => c.zone
  ? Text(formatOf(ctx.locale, { timeZone: c.zone, hour: "numeric", minute: "2-digit", hour12: ctx.units.hours === 12 }).format(new Date(ctx.now)), { liveClock: c.zone, font, weight: "bold", color: AMBER, lineLimit: 1, accentable: true, ...o })
  : t("--:--", font, "bold", { color: GRAY, ...o });
const sky = (c, font = 17) => Icon(c.night ? "moon" : "sun", { font, style: "fill", color: c.night ? BLUE : AMBER, label: c.night ? "Night" : "Day" });
const title = (text, o = {}) => t(text, 17, "semibold", { ...LEFT, minScale: 0.8, ...o });
const root = { containerBackground: { linear: [GROUND, GROUND] }, tint: AMBER, color: INK, padding: 4, ...FULL };
const TOP = { top: 0, leading: 4, trailing: 4, bottom: 4 };

// A row of the board: city over its difference, the time at the right.
const row = (ctx, c, h) => HStack({ spacing: 6, height: h, maxWidth: "infinity" }, sky(c),
  VStack({ align: "leading", spacing: 6, ...LEFT }, t(c.name, 15, "semibold"), t(c.line, 15, "regular", { color: GRAY })),
  time(ctx, c, 15, { width: 92, textAlign: "trailing", frameAlign: "trailing" }));
// The short row: 1 line, with the weekday in place of the gap when the date differs there.
const short = (ctx, c, h) => HStack({ spacing: 6, height: h, maxWidth: "infinity" }, sky(c),
  t(c.name, 15, "semibold", LEFT),
  t(c.tag, 15, "regular", { color: GRAY, width: 52, frameAlign: "trailing", textAlign: "trailing" }),
  time(ctx, c, 15, { width: 92, textAlign: "trailing", frameAlign: "trailing" }));
const tile = (ctx, c, h) => VStack({ align: "leading", spacing: 4, height: h, ...LEFT },
  t(c.name, 15, "semibold", LEFT),
  HStack({ spacing: 4, ...LEFT }, time(ctx, c, 17, { width: 98, frameAlign: "leading" }), sky(c)));

const board = (ctx, list, rows) => List({ id: "cities", spacing: 0 }, rows.map(c => row(ctx, c, list)));
const hero = (ctx, c) => VStack({ align: "leading", spacing: 2, height: 78, ...LEFT },
  HStack({ spacing: 8, ...LEFT }, sky(c), t(c.name, 15, "semibold"), t(formatOf(ctx.locale, { timeZone: c.zone, weekday: "short", day: "numeric", month: "short" }).format(new Date(ctx.now)), 15, "regular", { color: GRAY, ...LEFT })),
  time(ctx, c, 48, LEFT));

// Your day from midnight to midnight, one mark per hour: bright is office hours there, faint is awake, empty is asleep.
const callHours = (ctx, list) => {
  const mine = wall(ctx.timeZone, ctx.now), start = Math.floor(mine / 1440) * 1440;
  return VStack({ align: "leading", spacing: 6, ...LEFT },
    t("Good time to call", 17, "semibold"),
    t("Your day. Bright = 9 to 5 there", 15, "regular", { color: GRAY }),
    list.filter(c => c.zone).slice(1, 3).map(c => VStack({ align: "leading", spacing: 4, ...LEFT },
      t(c.name, 13, "semibold"),
      Dots({ columns: 24, gap: 0.25, shape: "rounded", color: AMBER, maxWidth: "infinity", height: 12, label: "Office hours in " + c.name,
        data: Array.from({ length: 24 }, (_, i) => { const h = ((Math.floor((start + i * 60 + c.gap * 60) / 60) % 24) + 24) % 24; return h >= 9 && h < 17 ? 1 : h >= 7 && h < 22 ? 0.35 : 0; }) }))));
};

widget = {
  layout: 2,
  settings: {
    city1: { title: "City 1", type: "text", default: "New York" },
    city2: { title: "City 2", type: "text", default: "Tokyo" },
  },
  initialState: {},
  refreshMinutes: 720,
  // A new picture whenever a sun turns to a moon, or a date changes. The digits tick by themselves.
  timeline(ctx) {
    const sign = now => places({ ...ctx, now }).map(c => c.night + c.line).join() + Math.floor(wall(ctx.timeZone, now) / 1440);
    const step = 900000, out = [];
    let last = sign(ctx.now);
    for (let at = Math.floor(ctx.now / step) * step + step; at < ctx.now + 48 * 3600000 && out.length < 30; at += step) {
      const next = sign(at);
      if (next !== last) { out.push({ at, state: {} }); last = next; }
    }
    return out;
  },
  render(ctx) {
    const list = places(ctx), f = ctx.family, col = { ...root, align: "leading", spacing: 0 };
    if (f === "small") return VStack({ ...col, padding: TOP }, List({ id: "cities", spacing: 0 }, Header({ height: 30, spacing: 4 }, title("World")), list.map(c => tile(ctx, c, 48))));
    if (f === "medium") return VStack({ ...col, padding: TOP }, List({ id: "cities", spacing: 0 }, Header({ height: 30 }, title("World clock")), list.map(c => short(ctx, c, 32))));
    if (f === "large") return VStack(col, List({ id: "cities", spacing: 0 }, Header({ height: 32 }, title("World clock")), list.map(c => row(ctx, c, 56))));
    const [here, ...others] = list;
    if (f === "extraWide") return HStack({ ...root, spacing: 32, align: "top" },
      VStack({ align: "leading", spacing: 24, ...LEFT }, hero(ctx, here), callHours(ctx, list)),
      VStack({ align: "leading", spacing: 0, ...LEFT }, board(ctx, 56, others)));
    return VStack({ ...col, spacing: 16 }, hero(ctx, here), callHours(ctx, list), List({ id: "cities", spacing: 0 }, others.map(c => short(ctx, c, 40))));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const c = places(ctx)[1]; return VStack({ spacing: 0 },
      Text(c.name.includes(" ") ? c.name.split(" ").map(w => w[0]).join("") : c.name.slice(0, 3), { font: 13, weight: "semibold", lineLimit: 1 }),
      c.zone ? Text(formatOf(ctx.locale, { timeZone: c.zone, hour: "numeric", minute: "2-digit", hour12: ctx.units.hours === 12 }).format(new Date(ctx.now)), { liveClock: c.zone, font: 15, weight: "bold", lineLimit: 1, minScale: 0.6, textAlign: "center", maxWidth: "infinity" }) : Text("--", { font: 15 })); },
    rectangular: ctx => VStack({ align: "leading", spacing: 0, ...LEFT }, places(ctx).slice(1, 4).map((c, i) => HStack({ spacing: 4, maxWidth: "infinity" },
      Text(c.name, { font: 15, weight: i === 0 ? "semibold" : "regular", lineLimit: 1, ...LEFT }),
      c.zone ? Text(formatOf(ctx.locale, { timeZone: c.zone, hour: "numeric", minute: "2-digit", hour12: ctx.units.hours === 12 }).format(new Date(ctx.now)), { liveClock: c.zone, font: 15, weight: i === 0 ? "semibold" : "regular", lineLimit: 1, minScale: 0.6, width: 64, textAlign: "trailing", frameAlign: "trailing" }) : Text("--", { font: 15 })))),
    inline: ctx => { const c = places(ctx)[1]; return Text(c.name.slice(0, 11) + " " + (c.zone ? c.short.replace(" as you", "") : "?")); },
  },
}
