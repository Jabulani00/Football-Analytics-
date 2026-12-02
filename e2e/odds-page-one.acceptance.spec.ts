import { expect, test, type Page } from '@playwright/test';

// Controlled provider responses exercise the deployed UI without changing provider data.
async function providers(page: Page, failListings = false) {
  const now = Date.now();
  const kickoff = new Date(now + 86_400_000).toISOString();
  const names = ['Preferred', 'Fallback', 'Unpriced', 'Stale', 'Removed', 'Ambiguous', 'Hollywoodonly'];
  const fixtures = names.map((name, index) => ({
    id: 1001 + index, home_name: `${name}home`, away_name: `${name}away`,
    home_id: 2001 + index * 2, away_id: 2002 + index * 2,
    competition_id: 10, competition_name: 'Test League', competition_country: 'South Africa',
    competition_type: 'League', season: '2026', season_id: 10, status: 'NS',
    unix: Math.floor(Date.parse(kickoff) / 1000), date: kickoff, has_odds: index !== 2,
    is_cup: false, is_friendly: false,
    odds: index === 2 ? {} : index === 1
      ? { pinnacle: { ft_result: { home: 2.1, draw: 3.3, away: 3.5 } } }
      : { betway: { ft_result: { home: 2.2, draw: 3.4, away: 3.6 } },
          pinnacle: { ft_result: { home: 2.1, draw: 3.3, away: 3.5 } } },
    probability: { home_win: 55, draw: 23, away_win: 22 },
  }));
  const hollywood = fixtures.filter((_, i) => [0, 3, 4, 5, 6].includes(i)).map(fixture => ({
    event_id: fixture.id, name: `${fixture.home_name} vs ${fixture.away_name}`,
    home_team: fixture.home_name, away_team: fixture.away_name,
    start_time: kickoff, country: 'South Africa', tournament: 'Test League',
    last_seen: new Date(now - (fixture.id === 1004 ? 3_600_000 : 0)).toISOString(),
    removed_at: fixture.id === 1005 ? new Date(now).toISOString() : null,
    odds_home: null, odds_draw: null, odds_away: null, market_open: false,
  }));
  hollywood.push({ ...hollywood.find(event => event.event_id === 1006)!, event_id: 9006 });
  const betway = fixtures.filter((_, i) => [0, 1, 3, 4, 5].includes(i)).map(fixture => ({
    provider_event_id: String(fixture.id), home_team: fixture.home_name, away_team: fixture.away_name,
    competition: 'Test League, South Africa', start_time: kickoff,
    fixture_status: 'active', lifecycle_state: 'active',
    last_seen_at: new Date(now - (fixture.id === 1004 ? 3_600_000 : 0)).toISOString(),
    removed_at: fixture.id === 1005 ? new Date(now).toISOString() : null,
    markets: [], odds_home: null, odds_draw: null, odds_away: null,
  }));
  betway.push({ ...betway.find(event => event.provider_event_id === '1006')!, provider_event_id: '9006' });
  const oddsRequests: string[] = [];
  await page.addInitScript(() => localStorage.setItem('scoreline.strategy-builder.help-seen.v2', '1'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) => route.fulfill({ status,
      contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'X-Cache': 'HIT' },
      body: JSON.stringify(body) });
    if (url.pathname.includes('oddalerts') || url.hostname === 'data.oddalerts.com') {
      const path = url.searchParams.get('path') ?? url.pathname.replace(/^\/api\//, '');
      if (path === 'bookmakers') return json({ data: [
        { id: 8, name: 'Betway', slug: 'betway' }, { id: 47, name: 'Pinnacle', slug: 'pinnacle' },
      ], info: {} });
      if (path === 'odds/markets') return json([{ id: 6, market_key: 'ft_result', title: 'Full Time Result' }]);
      if (path === 'fixtures/upcoming' && url.searchParams.has('bookmakers')) {
        oddsRequests.push(url.searchParams.get('bookmakers')!);
        return json({ data: fixtures, info: { total_pages: 1 } });
      }
      return json({ data: [], info: { total_pages: 1 } });
    }
    if (url.pathname.includes('hollywood-hunt')) return json(failListings ? { error: 'test outage' }
      : { currentEvents: hollywood, changes: [], crawlState: [], removedEvents: [] }, failListings ? 503 : 200);
    if (url.pathname === '/betway-hunt-status') return json(failListings ? { error: 'test outage' } : {
      bookmaker: 'Betway', historyAvailable: true, runs: [], currentEvents: betway,
      verifiedRemovals: [], pendingRemovals: [], changes: [], classifiedEvents: [],
    }, failListings ? 503 : 200);
    if (url.pathname === '/hollywood') return json({ data: [] });
    if (url.hostname.endsWith('supabase.co')) return json([]);
    return route.continue();
  });
  return oddsRequests;
}

async function section(page: Page, name: string) {
  await page.getByRole('button', { name: /^Section: / }).click();
  const search = page.getByPlaceholder('Search…');
  if (await search.count()) await search.fill(name);
  await page.getByRole('button', { name: `Section option: ${name}`, exact: true }).click();
}

async function pageOne(page: Page) {
  await page.goto('/analytics');
  await expect(page.getByText('BETTING INTELLIGENCE', { exact: true })).toBeVisible();
  await section(page, 'Strategy Builder');
  await page.getByRole('button', { name: 'Odds Fusion · Page 1', exact: true }).click();
  await expect(page.getByText(/OddAlerts scan: 7 fixtures/)).toBeVisible();
}

test('Page 1 fallback, independent bookmaker presence and cached preference changes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const requests = await providers(page);
  await pageOne(page);
  const card = (book: string, name: string) => page.getByText(`${book} - ${name}home vs ${name}away`, { exact: true }).locator('..');
  const preferred = card('Betway', 'Preferred');
  await expect(preferred.getByText('Odds source: Betway (preferred).', { exact: true })).toBeVisible();
  await expect(preferred.getByText(/^✓ Betway/)).toBeVisible();
  await expect(preferred.getByText(/^✓ Confirmed/)).toBeVisible();
  await expect(card('Pinnacle', 'Fallback').getByText(/^Fallback odds source: Pinnacle/)).toBeVisible();
  await expect(card('Pinnacle', 'Fallback').getByText(/^✓ Betway/)).toBeVisible();
  await expect(card('Pinnacle', 'Fallback').getByText('No fresh Hollywood pulled-fixture match confirmed.', { exact: true })).toBeVisible();
  await expect(card('Betway', 'Hollywoodonly').getByText(/^✓ Confirmed/)).toBeVisible();
  await expect(card('Betway', 'Hollywoodonly').getByText('Betway - no fresh fixture match confirmed.', { exact: true })).toBeVisible();
  await expect(card('Betway', 'Unpriced').getByText(/^No supported prices available/)).toBeVisible();
  for (const name of ['Stale', 'Removed', 'Ambiguous']) {
    await expect(card('Betway', name).getByText('Betway - no fresh fixture match confirmed.', { exact: true })).toBeVisible();
    await expect(card('Betway', name).getByText('No fresh Hollywood pulled-fixture match confirmed.', { exact: true })).toBeVisible();
  }
  expect(requests).toEqual(['betway,pinnacle']);
  await page.getByRole('button', { name: 'OddAlerts bookmaker: Betway', exact: true }).click();
  await page.getByRole('button', { name: 'OddAlerts bookmaker option: Pinnacle', exact: true }).click();
  await expect(card('Pinnacle', 'Preferred').getByText('Odds source: Pinnacle (preferred).', { exact: true })).toBeVisible();
  expect(requests).toEqual(['betway,pinnacle']);
  await page.getByRole('button', { name: 'Back to Strategy Builder', exact: true }).click();
  await page.getByRole('button', { name: 'Odds Fusion · Page 2', exact: true }).click();
  await expect(page.getByText('Odds Fusion - Hollywoodbets', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Strategy Builder', exact: true }).click();
  await section(page, 'Stats Tables');
  await expect(page.getByRole('button', { name: /^Section: Stats Tables/ })).toBeVisible();
  await section(page, 'Strategy Builder');
  await page.getByRole('button', { name: 'Power dynamics', exact: true }).click();
  await expect(page.getByText(/The same calls as the Power dynamics page/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('listing outages preserve OddAlerts fixtures and explicitly report unavailable presence', async ({ page }) => {
  await providers(page, true);
  await pageOne(page);
  await expect(page.getByText('Betway - Preferredhome vs Preferredaway', { exact: true })).toBeVisible();
  await expect(page.getByText('Betway presence unavailable - listing could not be loaded.').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Hollywood presence not confirmed - the pulled-fixture listing is unavailable.').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^✓ Betway/)).toHaveCount(0);
  await expect(page.getByText(/^✓ Confirmed/)).toHaveCount(0);
});
