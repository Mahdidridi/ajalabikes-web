import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Build, Locale } from '@/lib/api';
import { currentBuild, readBuild, readCatalog } from './helpers/catalog-api';

/**
 * La phrase de description de la fiche (web #96, décisions du fondateur du 30 novembre 2026) : chaque fiche dit, en
 * toutes lettres, quel vélo elle décrit — sous le nom du vélo, en tête de la description de la page et dans le
 * `Product` ; le `<title>` ne change pas.
 *
 * La phrase est écrite par l'API (`build.summary`) et le site l'affiche telle quelle : l'oracle de ces tests est donc
 * ce que l'API sert au moment du test, jamais un texte recopié ici — les phrases s'allongent quand les données
 * arrivent, sans que le site change.
 *
 * Décisions du 1er décembre 2026 : l'anglais d'abord, puis l'arabe. La phrase arabe porte les mêmes morceaux, le type
 * en tête ; ses textes ont été validés par le fondateur le même jour. Elle arrive de l'API prête à afficher, sans
 * lettre latine ni signe des pouces, et s'affiche comme l'anglaise : sous le nom, en tête de la description, dans le
 * `Product`. Le titre arabe ne change pas non plus (« دراجة », la marque en lettres arabes, le modèle, le millésime).
 */
const header = (page: Page) => page.locator('main > header');
const summaryLine = (page: Page) => page.getByTestId('bike-summary');
const description = (page: Page) => page.locator('meta[name="description"]').getAttribute('content');

/** Une famille de vélos par clé de catégorie : VTT, route, gravel, ville, enfants, électrique. */
const FAMILIES = ['cross_country', 'road', 'gravel', 'city', 'kids', 'e_mtb'] as const;

const pagePath = (build: Build) => {
  expect(build.model_path, 'La fiche choisie doit publier son adresse modele').not.toBeNull();

  return build.model_path!;
};

const yearSuffix = (build: Build) => (build.year === null ? '' : ` ${build.year_label}`);

/** Le titre d'avant la phrase : le nom et le millésime ; en arabe « دراجة » et la marque en lettres arabes. */
const title = (locale: Locale, build: Build) =>
  locale === 'ar-sa' && build.brand.name_ar
    ? `دراجة ${build.brand.name_ar} ${build.model_name}${yearSuffix(build)} · Darraja Bikes`
    : `${build.brand.name} ${build.model_name}${yearSuffix(build)} · Darraja Bikes`;

/** Ce qui suit la phrase dans la description : le nom du vélo, précédé de « دراجة » en arabe. */
const afterSummary = (locale: Locale, build: Build) =>
  locale === 'ar-sa' ? `دراجة ${build.brand.name} ${build.model_name}` : `${build.brand.name} ${build.model_name}`;

/** La forme de la phrase dans chaque langue : l'anglaise finit par « bike », l'arabe commence par le type. */
const SENTENCE: Record<Locale, RegExp> = {
  'en-sa': /^An? .+ bike[^.]*\.$/,
  'ar-sa': /^دراجة هوائية [^A-Za-z″"]*\.$/u,
};

const LOCALES = ['en-sa', 'ar-sa'] as const satisfies readonly Locale[];

type JsonLd = Record<string, unknown> & { '@type': string };

const product = async (page: Page): Promise<JsonLd> => {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const found = blocks.map((block) => JSON.parse(block) as JsonLd).find((block) => block['@type'] === 'Product');
  expect(found, 'La fiche doit porter un Product').toBeDefined();

  return found!;
};

/** La fiche d'une catégorie, lue dans l'API ; `readBuild` la relit dans la locale voulue. */
const subject = (request: APIRequestContext, locale: Locale, category: string) =>
  currentBuild(request, locale, { category, sort: 'year_desc' });

for (const locale of LOCALES) {
  for (const category of FAMILIES) {
    test(`${locale}, ${category} : la phrase de l’API est sous le nom, en tête de la description et dans le Product`, async ({ page, request }) => {
      const build = await subject(request, locale, category);
      expect(build.summary, 'L’API doit servir une phrase pour un vélo catégorisé').toBeTruthy();
      expect(build.summary).toMatch(SENTENCE[locale]);

      await page.goto(pagePath(build));

      // Sous le nom : la ligne suit immédiatement le <h1>, avec le texte exact de l'API.
      await expect(header(page).locator('h1 + [data-testid="bike-summary"]')).toHaveCount(1);
      await expect(summaryLine(page)).toBeVisible();
      await expect(summaryLine(page)).toHaveText(build.summary!);
      await expect(summaryLine(page).locator('a')).toHaveCount(0);

      // En tête de la description ; le nom du vélo suit, comme avant.
      const meta = await description(page);
      expect(meta!.startsWith(`${build.summary} ${afterSummary(locale, build)}`)).toBe(true);
      expect(meta!.length).toBeLessThanOrEqual(160);
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', meta!);

      // Le <title> ne change pas (décision du fondateur) : le nom, le millésime, le site — pas la phrase.
      await expect(page).toHaveTitle(title(locale, build));

      expect(await product(page)).toMatchObject({ description: build.summary });
    });
  }
}

test('ar-sa : la phrase arabe se lit de droite à gauche et n’emprunte rien à l’anglais', async ({ page, request }) => {
  for (const category of ['cross_country', 'road'] as const) {
    const arabic = await subject(request, 'ar-sa', category);
    const english = await readBuild(request, 'en-sa', arabic.brand.slug, arabic.slug);
    expect(arabic.summary).toMatch(SENTENCE['ar-sa']);
    // La même fiche, deux phrases : jamais la phrase anglaise sur la page arabe.
    expect(english.summary).toMatch(SENTENCE['en-sa']);
    expect(arabic.summary).not.toBe(english.summary);

    await page.goto(pagePath(arabic));

    await expect(summaryLine(page)).toHaveText(arabic.summary!);
    await expect(summaryLine(page)).toHaveCSS('direction', 'rtl');
    await expect(page.getByText(english.summary!, { exact: true })).toHaveCount(0);
  }
});

test('en-sa : un vélo sans catégorie n’a pas de phrase — fiche et description d’avant', async ({ page, request }) => {
  const catalog = await readCatalog(request, 'en-sa', { category: 'uncategorized' });
  const card = catalog.data.find((bike) => bike.model_path !== null);
  expect(card, 'Le catalogue doit fournir un vélo sans catégorie').toBeDefined();
  const build = await readBuild(request, 'en-sa', card!.brand.slug, card!.slug);
  expect(build.category).toBeNull();
  expect(build.summary).toBeNull();

  await page.goto(pagePath(build));

  await expect(header(page).getByRole('heading', { level: 1 })).toBeVisible();
  await expect(summaryLine(page)).toHaveCount(0);
  expect((await description(page))!.startsWith(`${build.brand.name} ${build.model_name}`)).toBe(true);
  expect(await product(page)).not.toHaveProperty('description');
});

/**
 * Une phrase longue est entre le nom et le millésime, tient à 320 px et ne déplace pas le prix dès 640 px. L'arabe
 * écrit ses morceaux en toutes lettres : ses phrases sont les plus longues, dans une page de droite à gauche.
 */
const longSentenceLayout = (locale: Locale) => async ({ page, request }: { page: Page; request: APIRequestContext }) => {
  // La phrase la plus longue d'un échantillon lu dans l'API (douze fiches par famille) : c'est une phrase longue
  // qui met la mise en page à l'épreuve.
  const candidates = await Promise.all(
    FAMILIES.map(async (category) => {
      const catalog = await readCatalog(request, locale, { category, per_page: '24' });
      return Promise.all(
        catalog.data.filter((bike) => bike.model_path !== null).slice(0, 12)
          .map((bike) => readBuild(request, locale, bike.brand.slug, bike.slug)),
      );
    }),
  );
  const longest = candidates.flat().filter((build) => build.summary !== null)
    .sort((a, b) => b.summary!.length - a.summary!.length)[0];
  expect(longest, 'Une fiche avec phrase est requise').toBeDefined();

  for (const width of [320, 640, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(pagePath(longest));

    const name = (await header(page).getByRole('heading', { level: 1 }).boundingBox())!;
    const line = (await summaryLine(page).boundingBox())!;
    const year = (await header(page).getByText(longest.year_label, { exact: true }).first().boundingBox())!;
    expect(line.y, `${width} px : sous le nom`).toBeGreaterThanOrEqual(name.y + name.height - 1);
    expect(year.y, `${width} px : au-dessus du millésime`).toBeGreaterThanOrEqual(line.y + line.height - 1);
    expect(line.x, `${width} px`).toBeGreaterThanOrEqual(0);
    expect(line.x + line.width, `${width} px : la ligne tient dans l’écran`).toBeLessThanOrEqual(width);

    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, `${width} px : aucun défilement en largeur`).toBeLessThanOrEqual(client);

    // La phrase ne décide pas de la place du prix : dès 640 px, il reste où il serait sans elle (à côté du nom
    // quand le nom le permet). Sur un téléphone, la phrase prend la largeur et le prix passe dessous.
    if (width >= 640) {
      const price = header(page).locator(':scope > div').nth(1);
      const withLine = (await price.boundingBox())!;
      await summaryLine(page).evaluate((line) => line.remove());
      const withoutLine = (await price.boundingBox())!;
      expect(Math.round(withLine.y), `${width} px : le prix ne change pas de ligne`).toBe(Math.round(withoutLine.y));
    }
  }
};

for (const locale of LOCALES) {
  test(
    `${locale} : une phrase longue est entre le nom et le millésime, tient à 320 px et ne déplace pas le prix dès 640 px`,
    longSentenceLayout(locale),
  );
}
