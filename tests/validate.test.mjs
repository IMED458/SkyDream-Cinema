import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCatalog } from '../core/validate.js';

function fixture() {
  return {
    settings: {
      brand: 'Test Cinema', phone: '+995 555 01 23 45',
      address: ['ქუჩა 1', 'Street 1'], location: ['თელავი', 'Telavi'],
      facebook: 'https://example.com/fb/', instagram: 'https://example.com/ig/',
      directions: 'https://example.com/maps?q=A+B&key=C', posterUrl: 'https://example.com/post',
      logo: '/assets/logo.svg', roomImage: '/assets/room.webp',
      hallImage: '/media/13ab4567-1234-4222-aaaa-9876543210ab.jpg',
      accent: '#ffcd79', notice: ['', ''], salesText: ['სალარო', 'Box office'],
      hallText: ['ორი დარბაზი', 'Two halls'], heroMotion: false, showGallery: true, showHalls: true,
      ticketMode: 'demo', defaultLang: 'ka'
    },
    movies: [{
      id: 'film-1', slug: 'test-film', name: ['ფილმი', 'A film'], story: ['', ''],
      genre: ['დრამა', 'Drama'], age: '13+', length: 120, hue: 0, poster: '/assets/f-p.webp',
      image: 'https://example.com/poster?id=123', trailer: 'abc_ABC-012', active: true, featured: true
    }],
    halls: [{ id: '1', name: ['დარბაზი 1', 'Hall 1'], format: '3D', rows: [3, 4], blocked: ['2-1'], active: true }],
    shows: [{
      id: 'show1', movieId: 'film-1', hallId: '1', date: '2026-12-31',
      time: '22:30', price: 8.05, language: 'GEO', blocked: ['2-4'], active: true
    }]
  };
}

function invalid(value, pattern = /[ა-ჰ]/) {
  assert.throws(() => validateCatalog(value), error => {
    assert.equal(error.constructor, Error);
    assert.match(error.message, pattern);
    assert.doesNotMatch(error.message, /[<>]|script|onerror|payload|javascript/i);
    return true;
  });
}

function badField(section, field, values) {
  for (const value of values) {
    const c = fixture();
    (section === 'settings' ? c.settings : c[section][0])[field] = value;
    invalid(c);
  }
}

function twoShows(overrides = {}) {
  const c = fixture();
  c.movies.push({ ...c.movies[0], id: 'second', slug: 'another-movie', length: 70 });
  c.shows.unshift({ ...c.shows[0], id: 'show2', movieId: 'second', date: '2027-01-01', time: '00:30', ...overrides });
  return c;
}

test('returns a clean detached snapshot with stable ordering and allows empty archive', () => {
  const c = fixture();
  const clean = validateCatalog(c);
  assert.deepEqual(clean, c);
  assert.deepEqual(validateCatalog(clean), clean);
  clean.halls[0].rows.pop();
  clean.movies[0].name[0] = 'edited';
  clean.shows[0].blocked.pop();
  clean.settings.address.pop();
  assert.deepEqual(c, fixture());
  c.extra = 1;
  c.settings.brand = '   Test Cinema   ';
  c.movies[0].html = '<script>payload()</script>';
  c.halls[0].derived = false;
  c.shows[0].occupied = 'anything';
  assert.deepEqual(validateCatalog(c), fixture());
  const empty = { ...fixture(), shows: [], movies: [], halls: [] };
  assert.deepEqual(validateCatalog(empty), empty);
});

test('rejects invalid JSON shapes, missing fields, sparse arrays and oversized collections', () => {
  for (const v of [null, false, 'data', 0, [], {}, new Date()]) invalid(v);
  for (const [key, max] of [['movies', 1000], ['halls', 100], ['shows', 10000]]) {
    for (const value of [null, undefined, {}, '', Array(1), Array(max + 1)]) invalid({ ...fixture(), [key]: value });
  }
  for (const section of ['settings', 'movies', 'halls', 'shows']) {
    const c = fixture();
    const item = section === 'settings' ? c.settings : c[section][0];
    for (const key of Object.keys(item)) {
      const previous = item[key];
      delete item[key];
      invalid(c);
      item[key] = previous;
    }
  }
});

test('requires real booleans, allowed modes, RGB hex and displayable telephone numbers', () => {
  for (const key of ['heroMotion', 'showGallery', 'showHalls']) badField('settings', key, ['true', 1, null]);
  for (const key of ['movies', 'halls', 'shows']) badField(key, 'active', [1, 'false', null]);
  badField('movies', 'featured', ['false', null, 1]);
  badField('settings', 'accent', ['red', '#abc', '#FFFFEEFF', '123456', '#ffffzz', '#fff;']);
  badField('settings', 'phone', ['+1', '1234567890123456', 'abc1234567', '555+002334', 'tel:555003366']);
  badField('settings', 'defaultLang', ['KA', 'fr', '']);
  badField('settings', 'ticketMode', ['live', null, '']);
  const c = fixture();
  Object.assign(c.settings, { ticketMode: 'info', defaultLang: 'en', phone: '+995 (555) 01-23-45' });
  assert.deepEqual(validateCatalog(c), c);
});

test('validates both localized values, trims text, rejects markup and never echoes payloads', () => {
  for (const [section, field, max] of [
    ['settings', 'address', 220], ['settings', 'location', 120], ['settings', 'hallText', 1000],
    ['settings', 'salesText', 1000], ['movies', 'name', 120], ['movies', 'genre', 80], ['halls', 'name', 120]
  ]) {
    badField(section, field, [['ka'], ['ka', 'en', 'fr'], ['ka', '  '], [' ', 'en'], ['ka', null],
      [false, 'en'], 'ka', ['ka', 'x'.repeat(max + 1)], ['<img onerror=payload>', 'en']]);
  }
  badField('settings', 'notice', [['a'.repeat(501), ''], [[], ''], ['a', '\x01']]);
  badField('movies', 'story', [['', 'b'.repeat(2001)], [null, null], ['a\u202e', 'b']]);
  badField('settings', 'brand', [' ', 'x'.repeat(121), '<script>payload()</script>']);
  const c = fixture();
  c.movies[0].story = ['  ამბავი  ', '  A & B\nAct II   '];
  assert.deepEqual(validateCatalog(c).movies[0].story, ['ამბავი', 'A & B\nAct II']);
});

test('only accepts HTTPS destinations and trusted local image paths', () => {
  const bad = ['http://example.org', 'data:image/png;base64,xxx', 'javascript:payload', '//example.org',
    'https:///bad', 'https://user:pass@example.org', 'https://example.org/"onerror="payload',
    'https://foo\\bar', 'https://exa\nmple.org/', 'https://[nope', 'https://example.org/' + 'x'.repeat(2048)];
  for (const key of ['directions', 'facebook', 'instagram', 'posterUrl']) {
    badField('settings', key, [...bad, '/assets/image.webp']);
  }
  for (const [section, key] of [['movies', 'image'], ['movies', 'poster'], ['settings', 'logo'],
    ['settings', 'hallImage'], ['settings', 'roomImage']]) {
    badField(section, key, [...bad, '/assets/../photo.webp', '/assets/%2e%2e/photo.webp',
      '/assets/x.html', '/media/x.jpg', '/media/13ab4567-1234-4222-aaaa-9876543210ab.svg',
      '/assets/x.webp?query', '/other/path.jpg', '/assets/test.jpg#link']);
  }
  const c = fixture();
  c.movies[0].image = 'https://example.org/photo(4).jpg';
  assert.equal(validateCatalog(c).movies[0].image, 'https://example.org/photo%284%29.jpg');
});

test('rejects ambiguous identifiers, duplicate keys and duplicate film slugs', () => {
  for (const key of ['movies', 'halls', 'shows']) {
    badField(key, 'id', ['', 'a'.repeat(49), 'bad/key', 'a b', 1, '__proto__', 'constructor', 'prototype']);
    const c = fixture();
    c[key].push({ ...c[key][0], active: false });
    invalid(c, /კოდით/);
  }
  badField('movies', 'slug', ['<script>', 'not a slug', '', 'a'.repeat(49)]);
  const c = twoShows();
  c.movies[1].slug = c.movies[0].slug;
  invalid(c, /ბმულის/);
});

test('checks age, duration, hue, YouTube IDs and hall format', () => {
  badField('movies', 'age', ['0', '3', '3 +', '00+', '22+', '-1+', 13]);
  badField('movies', 'length', [0, 601, -1, 12.5, '120', Infinity, NaN]);
  badField('movies', 'hue', [360, -1, 80.6, '0']);
  badField('movies', 'trailer', ['https://youtu.be/abc_ABC-012', 'x', 'a'.repeat(12), '1234567890!']);
  badField('halls', 'format', ['4D', '2d', '', 2]);
  for (const format of ['2D', '3D', 'IMAX', '4DX']) {
    const c = fixture();
    c.halls[0].format = format;
    Object.assign(c.movies[0], { trailer: '', age: '0+', length: 600, hue: 359 });
    assert.deepEqual(validateCatalog(c), c);
  }
});

test('validates row-specific seat bounds, duplicates, and new layouts against every show', () => {
  badField('halls', 'rows', [[], [21], [0], [1.5], ['3'], Array(16).fill(4), Array(2)]);
  for (const section of ['shows', 'halls']) {
    badField(section, 'blocked', ['1-1', null, ['1-1', '1-1'], ['1-4'], ['2-5'], ['3-1'], ['1-0'],
      ['0-1'], ['1-01'], ['01-1'], ['1.0-1'], [null], [1], [['1-1']]]);
  }
  const c = fixture();
  c.halls[0].rows = [3, 3];
  c.shows[0].active = false;
  invalid(c, /ადგილი/);
  c.halls[0].rows = Array(15).fill(20);
  c.shows[0].blocked = ['15-20'];
  c.halls[0].blocked = [];
  assert.deepEqual(validateCatalog(c), c);
});

test('checks calendar validity, exact times, price precision, references and language', () => {
  badField('shows', 'date', ['2026-02-29', '2027-04-31', '2026-13-01', '0000-01-01', '2026-01-00', '2026-2-03']);
  badField('shows', 'time', ['0:09', '12:5', '24:00', '-1:00', '14:60', '12:10:00']);
  badField('shows', 'price', [1000, 9.999, 0.001, -0.01, '10', null, NaN, Infinity, 1e-30]);
  badField('shows', 'language', ['G', 'GEO1', 'en', 'ABCDEFGHI', 'ქარ']);
  for (const key of ['movieId', 'hallId']) {
    const c = fixture();
    c.shows[0].active = false;
    c.shows[0][key] = 'unknown';
    invalid(c, /არ არსებობს/);
  }
  for (const price of [0, 0.01, 0.29, 18, 18.95, 999.99]) {
    const c = fixture();
    Object.assign(c.shows[0], { price, date: '2024-02-29', time: '00:00', language: 'EN' });
    assert.deepEqual(validateCatalog(c), c);
  }
});

test('detects active overlaps across movies, midnight and year-end regardless of ordering', () => {
  const conflict = /ერთმანეთს ემთხვევა/;
  invalid(twoShows({ time: '00:29' }), conflict);
  invalid(twoShows({ date: '2026-12-31', time: '22:30' }), conflict);
  invalid(twoShows({ movieId: 'film-1', date: '2026-12-31', time: '23:30' }), conflict);
  const reversed = twoShows({ time: '00:00' });
  reversed.shows.reverse();
  invalid(reversed, conflict);
  const adjacent = twoShows();
  assert.deepEqual(validateCatalog(adjacent), adjacent);
  adjacent.movies[0].length++;
  invalid(adjacent, conflict);
});

test('different halls and disabled show, movie or hall do not create conflicts', () => {
  const c = twoShows({ hallId: '2', time: '00:29' });
  c.halls.push({ ...c.halls[0], id: '2' });
  assert.deepEqual(validateCatalog(c), c);
  for (const section of ['movies', 'shows', 'halls']) {
    const d = twoShows({ time: '00:10' });
    d[section][0].active = false;
    assert.deepEqual(validateCatalog(d), d);
    d[section][0].active = true;
    invalid(d, /ერთმანეთს ემთხვევა/);
  }
});
