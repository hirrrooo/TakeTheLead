import { expect, test } from './fixtures';
import { signUp, uniqueEmail } from './helpers/auth';

test.describe('Owner dashboard campaign lifecycle', () => {
	test('create, edit, pause, resume, and withdraw a campaign with Promise to Pay', async ({
		page
	}) => {
		const email = uniqueEmail('owner');
		await signUp(page, { name: 'Jordan Casey', email });

		await expect(
			page.getByRole('heading', { name: 'Start a campaign for your pet' })
		).toBeVisible();

		// Fill pet & hospital fields
		await page.locator('input[name="petName"]').fill('Milo');
		await page.locator('input[name="petSpecies"]').fill('Dog');
		await page.locator('input[name="petBreed"]').fill('Beagle');

		const hospitalSelect = page.locator('select[name="vetHospitalId"]');
		await hospitalSelect.selectOption({ index: 1 });

		// Verify live Promise to Pay calculations update reactively
		await page.locator('input[name="billAmount"]').fill('1200');
		await expect(page.getByTestId('ptp-bill-amount')).toHaveText('$1,200.00');
		await expect(page.getByTestId('ptp-ttl-covers')).toHaveText('$1,200.00');
		await expect(page.getByTestId('ptp-owner-max')).toHaveText('$0.00');

		await page.locator('input[name="ttlCoversAmount"]').fill('900');
		await expect(page.getByTestId('ptp-ttl-covers')).toHaveText('$900.00');
		await expect(page.getByTestId('ptp-owner-max')).toHaveText('$300.00');

		// Fill campaign information and accept Promise to Pay
		const initialTitle = 'Milo Urgent Dental Surgery';
		await page.locator('input[name="title"]').fill(initialTitle);
		await page
			.locator('textarea[name="summary"]')
			.fill('Milo needs urgent dental extractions to relieve severe pain.');
		await page
			.locator('textarea[name="story"]')
			.fill(
				'Milo is a sweet 7-year-old beagle who developed an infected tooth and needs surgery this week.'
			);
		await page.locator('input[name="promiseAccepted"]').check();

		await page.getByRole('button', { name: 'Create and publish campaign' }).click();

		// Published & LIVE on dashboard
		await expect(page.getByRole('status')).toContainText('Campaign published and live.');
		await page.waitForLoadState('networkidle');
		await expect(page.getByRole('heading', { name: initialTitle })).toBeVisible();
		await expect(page.getByText('LIVE', { exact: true })).toBeVisible();
		await expect(page.getByText('Accepted', { exact: true })).toBeVisible();

		// Edit campaign details and confirm changes reflect on public page
		const updatedTitle = 'Milo Urgent Dental Surgery (Updated)';
		await page.getByRole('button', { name: 'Edit campaign' }).click();
		await page.locator('input[name="title"]').fill(updatedTitle);
		await page
			.locator('textarea[name="summary"]')
			.fill('Updated summary: Milo is scheduled for surgery on Friday.');
		await page.getByRole('button', { name: 'Save changes' }).click();

		await expect(page.getByRole('status')).toContainText('Campaign changes saved');
		await expect(page.getByRole('heading', { name: updatedTitle })).toBeVisible();

		// Verify public campaign page renders the updated title
		await page.getByRole('link', { name: 'View public page' }).click();
		await expect(page).toHaveURL(/\/campaign\//);
		await expect(page.getByRole('heading', { name: updatedTitle })).toBeVisible();

		// Return to dashboard to pause and resume
		await page.goto('/dashboard', { waitUntil: 'networkidle' });
		await page.getByRole('button', { name: 'Pause campaign' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Campaign paused.' })).toBeVisible();
		await expect(page.getByText('PAUSED', { exact: true })).toBeVisible();

		await page.getByRole('button', { name: 'Resume campaign' }).click();
		await expect(page.getByRole('status')).toContainText('Campaign resumed.');
		await page.waitForLoadState('networkidle');
		await expect(page.getByText('LIVE', { exact: true })).toBeVisible();

		// Withdraw campaign (confirm native dialog)
		page.once('dialog', (dialog) => dialog.accept());
		await page.getByRole('button', { name: 'Withdraw campaign' }).click();

		await expect(page.getByRole('status')).toContainText('Campaign withdrawn.');
		await expect(
			page.getByRole('heading', { name: 'Start a campaign for your pet' })
		).toBeVisible();
	});
});
