// Catalogs are JSON. Rebuild each record from allowed fields so extra keys,
// including client-supplied state, cannot survive a round trip through storage.
const ID = /^[A-Za-z0-9_-]{1,48}$/;
const ASSET = /^\/assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.(?:svg|webp|avif|png|jpe?g|gif|ico)$/;
const MEDIA = /^\/media\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:webp|avif|png|jpe?g|gif)$/i;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>]/u;
const SEAT = /^([1-9]\d?)-([1-9]\d?)$/;
const AGE = /^(?:[0-9]|1\d|2[01])\+$/;
const LANG = /^[A-Z]{2,8}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function record(value, label) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)), `${label} არასწორადაა შევსებული.`);
  return value;
}

function list(value, label, max, min = 0) {
  check(Array.isArray(value) && value.length >= min && value.length <= max,
    `${label} უნდა შეიცავდეს ${min}–${max} ჩანაწერს.`);
  return value;
}

function integer(value, label, min, max) {
  check(Number.isInteger(value) && value >= min && value <= max,
    `${label} უნდა იყოს მთელი რიცხვი ${min}-დან ${max}-მდე.`);
  return value;
}

function flag(value, label) {
  check(typeof value === 'boolean', `${label} უნდა იყოს ჩართული ან გამორთული.`);
  return value;
}

function choice(value, label, allowed) {
  check(allowed.includes(value), `${label} არასწორია. აირჩიეთ ${allowed.join(' / ')}.`);
  return value;
}

function matches(value, pattern, error) {
  check(typeof value === 'string' && pattern.test(value), error);
  return value;
}

function identifier(value, label) {
  check(typeof value === 'string' && ID.test(value) && !Object.hasOwn(Object.prototype, value) &&
    value !== 'prototype', `${label} არასწორია. გამოიყენეთ 1–48 ლათინური ასო, ციფრი, დეფისი ან ქვედა ტირე.`);
  return value;
}

// Store plain text. The UI still needs to escape text for its output context.
function text(value, label, max, optional = false) {
  check(typeof value === 'string' && !CONTROL.test(value), `${label} უნდა შეიცავდეს მხოლოდ ჩვეულებრივ ტექსტს.`);
  const clean = value.trim();
  check(optional || clean.length > 0, `${label} აუცილებელია.`);
  check(clean.length <= max, `${label} არ უნდა აღემატებოდეს ${max} სიმბოლოს.`);
  return clean;
}

function pair(value, label, max, optional = false) {
  check(Array.isArray(value) && value.length === 2, `${label} მიუთითეთ ქართულად და ინგლისურად.`);
  return [text(value[0], `${label} (ქართულად)`, max, optional),
    text(value[1], `${label} (ინგლისურად)`, max, optional)];
}

function url(value, label, image = false) {
  const raw = text(value, label, 2048);
  if (image && (ASSET.test(raw) || MEDIA.test(raw))) return raw;
  const message = image
    ? `${label} არასწორია. გამოიყენეთ ატვირთული სურათი ან HTTPS ბმული.`
    : `${label} არასწორია. მიუთითეთ სრული HTTPS ბმული.`;
  check(/^https:\/\/[^/?#]/i.test(raw) && !/[\s\\"'<>\x60]/u.test(raw), message);
  let parsed;
  try { parsed = new URL(raw); } catch { throw new Error(message); }
  check(parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password, message);
  // Image URLs may also be used inside CSS url(...).
  return image ? raw.replaceAll('(', '%28').replaceAll(')', '%29') : raw;
}

function validateSettings(input) {
  const s = record(input, 'საიტის პარამეტრები');
  const phone = text(s.phone, 'ტელეფონის ნომერი', 32);
  check(/^\+?[\d() -]+$/.test(phone) && /^\d{7,15}$/.test(phone.replace(/\D/g, '')),
    'ტელეფონის ნომერი უნდა შეიცავდეს 7–15 ციფრს.');
  return {
    brand: text(s.brand, 'კინოთეატრის სახელი', 120),
    phone,
    address: pair(s.address, 'მისამართი', 220),
    location: pair(s.location, 'მდებარეობა', 120),
    facebook: url(s.facebook, 'Facebook-ის ბმული'),
    instagram: url(s.instagram, 'Instagram-ის ბმული'),
    directions: url(s.directions, 'რუკის ბმული'),
    posterUrl: url(s.posterUrl, 'აფიშის ბმული'),
    logo: url(s.logo, 'ლოგო', true),
    roomImage: url(s.roomImage, 'მთავარი სურათი', true),
    hallImage: url(s.hallImage, 'დარბაზის სურათი', true),
    accent: matches(s.accent, /^#[0-9a-fA-F]{6}$/, 'ფერი მიუთითეთ ექვსნიშნა ფორმატით, მაგალითად #ffcd79.'),
    notice: pair(s.notice, 'შეტყობინება', 500, true),
    salesText: pair(s.salesText, 'ბილეთების ტექსტი', 1000),
    hallText: pair(s.hallText, 'დარბაზების აღწერა', 1000),
    heroMotion: flag(s.heroMotion, 'მთავარი ანიმაცია'),
    showGallery: flag(s.showGallery, 'გალერეა'),
    showHalls: flag(s.showHalls, 'დარბაზების სექცია'),
    ticketMode: choice(s.ticketMode, 'ბილეთების რეჟიმი', ['demo', 'info']),
    defaultLang: choice(s.defaultLang, 'ძირითადი ენა', ['ka', 'en'])
  };
}

function blocked(value, rows, label) {
  const keys = list(value, `${label} — დაკავებული ადგილების სია`, rows.reduce((n, count) => n + count, 0));
  const unique = new Set();
  for (const key of keys) {
    const match = typeof key === 'string' && SEAT.exec(key);
    check(match && Number(match[2]) <= rows[Number(match[1]) - 1],
      `${label} — მითითებული ადგილი დარბაზში არ არსებობს. შეამოწმეთ რიგი და ადგილის ნომერი.`);
    check(!unique.has(key), `${label} — ერთი და იგივე ადგილი ორჯერაა მონიშნული.`);
    unique.add(key);
  }
  return [...unique];
}

function movie(m, label) {
  return {
    id: identifier(m.id, `${label} — კოდი`),
    slug: identifier(m.slug, `${label} — ბმულის კოდი`),
    name: pair(m.name, `${label} — სათაური`, 120),
    story: pair(m.story, `${label} — აღწერა`, 2000, true),
    genre: pair(m.genre, `${label} — ჟანრი`, 80),
    age: matches(m.age, AGE, `${label} — ასაკი მიუთითეთ 0+ დან 21+ მდე, მაგალითად 13+.`),
    length: integer(m.length, `${label} — ხანგრძლივობა წუთებში`, 1, 600),
    hue: integer(m.hue, `${label} — ფერის ტონი`, 0, 359),
    poster: url(m.poster, `${label} — პოსტერი`, true),
    image: url(m.image, `${label} — სურათი`, true),
    trailer: matches(m.trailer, /^(?:[\w-]{11})?$/, `${label} — შეიყვანეთ YouTube-ის 11-სიმბოლოიანი კოდი ან დატოვეთ ველი ცარიელი.`),
    active: flag(m.active, `${label} — აქტიურობა`),
    featured: flag(m.featured, `${label} — მთავარ გვერდზე ჩვენება`)
  };
}

function hall(h, label) {
  const rows = Array.from(list(h.rows, `${label} — რიგების სია`, 15, 1),
    (count, i) => integer(count, `${label} — ადგილების რაოდენობა რიგში №${i + 1}`, 1, 20));
  return {
    id: identifier(h.id, `${label} — კოდი`),
    name: pair(h.name, `${label} — დასახელება`, 120),
    format: choice(h.format, `${label} — ფორმატი`, ['2D', '3D', 'IMAX', '4DX']),
    rows,
    blocked: blocked(h.blocked, rows, label),
    active: flag(h.active, `${label} — აქტიურობა`)
  };
}

function show(s, label, movies, halls) {
  const movieId = identifier(s.movieId, `${label} — ფილმის კოდი`);
  const hallId = identifier(s.hallId, `${label} — დარბაზის კოდი`);
  check(movies.has(movieId), `${label} — მითითებული ფილმი არ არსებობს.`);
  check(halls.has(hallId), `${label} — მითითებული დარბაზი არ არსებობს.`);
  const dateError = `${label} — თარიღი არასწორია. გამოიყენეთ ფორმატი წწწწ-თთ-დდ.`;
  const date = matches(s.date, DATE, dateError);
  // UTC here measures a Tbilisi wall-clock timeline, independent of the server's timezone.
  const day = new Date(date + 'T00:00:00Z');
  check(Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === date, dateError);
  const price = s.price;
  check(Number.isFinite(price) && price >= 0 && price <= 999.99 && Math.round(price * 100) / 100 === price,
    `${label} — ფასი უნდა იყოს 0-დან 999.99 ლარამდე, მაქსიმუმ ორი ციფრით ათწილადის შემდეგ.`);
  return {
    id: identifier(s.id, `${label} — კოდი`),
    movieId,
    hallId,
    date,
    time: matches(s.time, TIME, `${label} — დრო მიუთითეთ 24-საათიანი ფორმატით, მაგალითად 18:30.`),
    price,
    language: matches(s.language, LANG, `${label} — ენის კოდი უნდა იყოს 2–8 დიდი ლათინური ასო.`),
    blocked: blocked(s.blocked, halls.get(hallId).rows, label),
    active: flag(s.active, `${label} — აქტიურობა`)
  };
}

function index(items, label, max, validate) {
  const map = new Map();
  for (const [i, item] of list(items, label, max).entries()) {
    const context = `${label} №${i + 1}`;
    const clean = validate(record(item, context), context);
    check(!map.has(clean.id), `${context} — ამ კოდით ჩანაწერი უკვე არსებობს.`);
    map.set(clean.id, clean);
  }
  return map;
}

function ensureNoOverlaps(shows, movies, halls) {
  const calendar = new Map();
  for (const [i, s] of shows.entries()) {
    const m = movies.get(s.movieId);
    if (!s.active || !m.active || !halls.get(s.hallId).active) continue;
    const start = Date.parse(`${s.date}T${s.time}:00Z`) / 60000;
    if (!calendar.has(s.hallId)) calendar.set(s.hallId, []);
    calendar.get(s.hallId).push({ start, end: start + m.length, number: i + 1 });
  }
  for (const slots of calendar.values()) {
    slots.sort((a, b) => a.start - b.start);
    for (let i = 1; i < slots.length; i++) {
      const previous = slots[i - 1], current = slots[i];
      check(previous.end <= current.start,
        `სეანსები №${previous.number} და №${current.number} ერთსა და იმავე დარბაზში ერთმანეთს ემთხვევა. შეცვალეთ დრო ან დარბაზი.`);
    }
  }
}

export function validateCatalog(input) {
  const c = record(input, 'კატალოგი');
  const settings = validateSettings(c.settings);
  const movies = index(c.movies, 'ფილმი', 1000, movie);
  const slugs = new Set();
  for (const m of movies.values()) {
    check(!slugs.has(m.slug), 'ფილმის ბმულის კოდი მეორდება. მიუთითეთ უნიკალური კოდი.');
    slugs.add(m.slug);
  }
  const halls = index(c.halls, 'დარბაზი', 100, hall);
  const shows = [...index(c.shows, 'სეანსი', 10000, (s, label) => show(s, label, movies, halls)).values()];
  ensureNoOverlaps(shows, movies, halls);
  return { settings, movies: [...movies.values()], halls: [...halls.values()], shows };
}
