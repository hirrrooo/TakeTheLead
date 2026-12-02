import { expect, test } from '@playwright/test';

function parseUsdCents(text: string): number {
	const match = text.match(/\$([\d,]+\.\d{2})/);
	if (!match) throw new Error(`Could not parse USD amount from "${text}"`);
	return Math.round(Number(match[1].replaceAll(',', '')) * 100);
}

test.describe('Campaign browsing and donations', () => {
	test('lists public campaigns and supports search and clear', async ({ page }) => {
		await page.goto('/campaign');

		const campaignsSection = page.locator('section[aria-labelledby="campaigns-heading"]');

		await expect(page.getByRole('heading', { name: 'Pet care campaigns' })).toBeVisible();
		await expect(
			campaignsSection.getByRole('link', { name: 'Bella Needs ACL Surgery' })
		).toBeVisible();
		await expect(
			campaignsSection.getByRole('link', { name: 'Help Max Get His Insulin' })
		).toBeVisible();

		const searchInput = page.getByLabel('Search campaigns');
		await searchInput.fill('Bella');
		await page.getByRole('button', { name: 'Search' }).click();

		await expect(page).toHaveURL(/\/campaign\?q=Bella$/);
		await expect(page.getByRole('status')).toContainText('1 campaign matching');
		await expect(
			campaignsSection.getByRole('link', { name: 'Bella Needs ACL Surgery' })
		).toBeVisible();
		await expect(
			campaignsSection.getByRole('link', { name: 'Help Max Get His Insulin' })
		).toHaveCount(0);

		await page.getByRole('link', { name: 'Clear' }).click();
		await expect(page).toHaveURL(/\/campaign$/);
		await expect(
			campaignsSection.getByRole('link', { name: 'Help Max Get His Insulin' })
		).toBeVisible();

		// Empty search state
		await searchInput.fill('zzz-no-such-pet-campaign');
		await page.getByRole('button', { name: 'Search' }).click();
		await expect(page.getByText(/No campaigns match your search/)).toBeVisible();
	});

	test('guest can record a public donation and raised total updates', async ({ page }) => {
		await page.goto('/campaign/bella-needs-acl-surgery');
		await expect(page.getByRole('heading', { name: 'Bella Needs ACL Surgery' })).toBeVisible();

		const raisedCard = page
			.locator('article div')
			.filter({ has: page.getByText('Raised', { exact: true }) })
			.first();
		const beforeRaisedCents = parseUsdCents(await raisedCard.innerText());

		const donorName = 'Alex Supporter';
		const donorMessage = `Rooting for Bella! (${Date.now()})`;

		await page.getByLabel('Donation (USD)').fill('25.50');
		await page.getByLabel('Your name (optional)').fill(donorName);
		await page.getByLabel('Message (optional)').fill(donorMessage);
		await page.getByRole('button', { name: 'Record simulated donation' }).click();

		await expect(page.getByRole('status')).toContainText('Simulated donation recorded.');

		const afterRaisedCents = parseUsdCents(await raisedCard.innerText());
		expect(afterRaisedCents).toBe(beforeRaisedCents + 2550);

		const recentDonors = page.locator('section').filter({
			has: page.getByRole('heading', { name: 'Recent donors' })
		});
		await expect(recentDonors).toContainText(donorName);
		await expect(recentDonors).toContainText(donorMessage);
		await expect(recentDonors).toContainText('$25.50');
	});

	test('anonymous donation with private message hides donor name and private message publicly', async ({
		page
	}) => {
		await page.goto('/campaign/max-needs-insulin');
		await expect(page.getByRole('heading', { name: 'Help Max Get His Insulin' })).toBeVisible();

		const privateNote = `Private owner-only note ${Date.now()}`;

		await page.getByLabel('Donation (USD)').fill('15');
		await page.getByLabel('Your name (optional)').fill('Hidden Donor Name');
		await page.getByLabel('Message (optional)').fill(privateNote);
		await page.getByLabel('Only the campaign owner').check();
		await page.getByLabel('Show my donation as anonymous').check();
		await page.getByRole('button', { name: 'Record simulated donation' }).click();

		await expect(page.getByRole('status')).toContainText('Simulated donation recorded.');

		const recentDonors = page.locator('section').filter({
			has: page.getByRole('heading', { name: 'Recent donors' })
		});
		await expect(recentDonors).toContainText('Anonymous');
		await expect(recentDonors).toContainText('$15.00');
		await expect(recentDonors).not.toContainText('Hidden Donor Name');
		await expect(recentDonors).not.toContainText(privateNote);
	});

	test('closed campaign disables donations and unapproved/missing campaigns return 404', async ({
		page
	}) => {
		await page.goto('/campaign/senior-cat-hospice-fund');
		await expect(
			page.getByRole('heading', { name: 'Senior Cat Hospice Fund (Closed)' })
		).toBeVisible();
		await expect(page.getByText('Ended', { exact: true })).toBeVisible();
		await expect(
			page.getByText('This campaign has ended and is no longer accepting donations.')
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Record simulated donation' })).toHaveCount(0);

		const pendingResponse = await page.goto('/campaign/ghost-needs-hip-dysplasia-care');
		expect(pendingResponse?.status()).toBe(404);

		const missingResponse = await page.goto('/campaign/does-not-exist-campaign-slug');
		expect(missingResponse?.status()).toBe(404);
	});
});
