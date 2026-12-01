import { expect, test } from '@playwright/test';
import { bikeDescription } from '@/lib/seo';

const build = {
  brand: { slug: 'specialized', name: 'Specialized', name_ar: null },
  model_name: 'Stumpjumper 15 Comp  - SRAM S-1000 AXS, FOX Performance',
  year: 2025,
  year_label: '2025',
  sizes: [{}, {}, {}, {}, {}, {}],
};

test('la description garde le mot entier avant une espace a l index 159', () => {
  expect(bikeDescription('ar-sa', build)).toBe(
    'دراجة Specialized Stumpjumper 15 Comp  - SRAM S-1000 AXS, FOX Performance 2025: المواصفات الكاملة، الهندسة حسب المقاس (6 مقاسات)، المكونات، والمقارنة مع دراجات…',
  );
});

test('la description conserve les doubles espaces internes et retire ceux avant la coupe', () => {
  expect(bikeDescription('en-sa', {
    brand: { slug: 'test', name: 'Test', name_ar: null },
    model_name: 'Endurance Road Performance Edition Long Distance Carbon Frame Electronic Groupset Integrated Cockpit Lightweight Wheels Racing Saddle  Final  Model',
    year: null, year_label: 'Unknown', sizes: [],
  })).toBe(
    'Test Endurance Road Performance Edition Long Distance Carbon Frame Electronic Groupset Integrated Cockpit Lightweight Wheels Racing Saddle  Final  Model: full…',
  );
});

test('une description courte reste litteralement intacte', () => {
  expect(bikeDescription('en-sa', {
    brand: { slug: 'trek', name: 'Trek', name_ar: null },
    model_name: 'Marlin', year: null, year_label: 'Unknown', sizes: [],
  })).toBe('Trek Marlin: full specs, geometry by size, components and side-by-side comparison.');
});

/**
 * web #96 (décisions du fondateur du 30 novembre 2026) : la phrase de description que l'API sert (`build.summary`)
 * ouvre la description de la page ; la description d'avant suit, mot pour mot. Le site ne compose rien : la phrase
 * arrive prête à afficher, dans la langue de la page. Sans phrase, la description est celle d'avant — les trois
 * tests ci-dessus, inchangés, en sont la preuve.
 */
const marlin = {
  brand: { slug: 'trek', name: 'Trek', name_ar: 'تريك' },
  model_name: 'Marlin 6 Gen 3',
  year: 2027,
  year_label: '2027',
  sizes: [{}, {}, {}, {}, {}, {}],
};

test('la phrase servie par l API ouvre la description, la description d avant suit mot pour mot', () => {
  expect(bikeDescription('en-sa', { ...marlin, summary: 'A 27.5″ / 29″ cross-country mountain bike.' })).toBe(
    'A 27.5″ / 29″ cross-country mountain bike. Trek Marlin 6 Gen 3 2027: full specs, geometry by size (6 sizes), components and side-by-side comparison.',
  );
  expect(bikeDescription('en-sa', { ...marlin, summary: 'A road bike.' })).toBe(
    'A road bike. Trek Marlin 6 Gen 3 2027: full specs, geometry by size (6 sizes), components and side-by-side comparison.',
  );
});

test('sans phrase (nulle ou absente), la description est celle d avant', () => {
  const before = 'Trek Marlin 6 Gen 3 2027: full specs, geometry by size (6 sizes), components and side-by-side comparison.';

  expect(bikeDescription('en-sa', { ...marlin, summary: null })).toBe(before);
  expect(bikeDescription('en-sa', marlin)).toBe(before);
  expect(bikeDescription('ar-sa', { ...marlin, summary: null })).toBe(
    'دراجة Trek Marlin 6 Gen 3 2027: المواصفات الكاملة، الهندسة حسب المقاس (6 مقاسات)، المكونات، والمقارنة مع دراجات أخرى.',
  );
});

test('la phrase reste entiere : la coupe a 160 caracteres tombe apres elle', () => {
  const summary = 'A 27.5″ / 29″ aluminium frame hardtail cross-country mountain bike.';

  expect(bikeDescription('en-sa', { ...marlin, summary })).toBe(
    'A 27.5″ / 29″ aluminium frame hardtail cross-country mountain bike. Trek Marlin 6 Gen 3 2027: full specs, geometry by size (6 sizes), components and…',
  );

  // Un nom tres long : la description est coupee dans le nom, jamais dans la phrase.
  const long = bikeDescription('en-sa', { ...marlin, model_name: 'Modele '.repeat(30).trim(), summary });
  expect(long.length).toBeLessThanOrEqual(160);
  expect(long.startsWith(`${summary} Trek Modele`)).toBe(true);
  expect(long).toMatch(/Modele…$/);
});

test('la phrase s affiche telle que servie, dans la langue de la page', () => {
  // Le texte vient de l'API : le site ne le traduit pas, ne le met pas en minuscules, ne le complete pas.
  // (Texte d'essai : la phrase arabe n'existe pas encore, elle attend la relecture du fondateur.)
  expect(bikeDescription('ar-sa', { ...marlin, summary: 'جملة يرسلها الخادم.' })).toBe(
    'جملة يرسلها الخادم. دراجة Trek Marlin 6 Gen 3 2027: المواصفات الكاملة، الهندسة حسب المقاس (6 مقاسات)، المكونات، والمقارنة مع دراجات أخرى.',
  );
});
