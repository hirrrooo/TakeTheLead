import { expect, test } from './fixtures';

test.describe('Help chat assistant', () => {
	test('opens, closes with Escape, and answers funding help requests', async ({ page }) => {
		await page.goto('/homepage', { waitUntil: 'networkidle' });

		const chatPanel = page.locator('#chat-panel');
		await expect(chatPanel).toBeHidden();

		await page.getByRole('button', { name: 'Ask for help' }).click();
		await expect(chatPanel).toBeVisible();
		await expect(chatPanel).toContainText('This is not veterinary advice.');

		// Escape closes the chat panel
		await page.keyboard.press('Escape');
		await expect(chatPanel).toBeHidden();

		// Reopen and request funding help
		await page.getByRole('button', { name: 'Ask for help' }).click();
		await chatPanel.getByRole('button', { name: 'Help paying my vet bill' }).click();

		await expect(chatPanel.getByText('Thinking…')).toBeHidden({ timeout: 15_000 });
		await expect(chatPanel).toContainText('To find the best matches, tell me your');
		await expect(chatPanel).toContainText('ZIP code');

		// Follow up with pet, care, cost, and ZIP to verify DB-backed funding sources render
		const input = chatPanel.locator('#chat-message');
		await input.fill('My dog needs surgery, about $2,500, ZIP 23666.');
		await input.press('Enter');

		await expect(chatPanel.getByText('Thinking…')).toBeHidden({ timeout: 15_000 });
		await expect(chatPanel).toContainText('Here are some places that may help with your vet bill');
		await expect(chatPanel.locator('a[href^="https://"]').first()).toBeVisible();
	});

	test('symptom checklist escalates emergency symptoms immediately', async ({ page }) => {
		await page.goto('/homepage', { waitUntil: 'networkidle' });

		await page.getByRole('button', { name: 'Ask for help' }).click();
		const chatPanel = page.locator('#chat-panel');

		await chatPanel.getByRole('button', { name: "My pet isn't well" }).click();
		await expect(chatPanel.getByText(/Question 1 of/)).toBeVisible();

		// First checklist item is an emergency symptom (breathing trouble)
		await chatPanel.getByRole('button', { name: 'Yes', exact: true }).click();

		await expect(chatPanel.getByText('Go to an emergency vet now', { exact: true })).toBeVisible();
	});

	test('typed chat messages persist across client-side page navigation', async ({ page }) => {
		await page.goto('/homepage', { waitUntil: 'networkidle' });

		await page.getByRole('button', { name: 'Ask for help' }).click();
		const chatPanel = page.locator('#chat-panel');

		const input = chatPanel.locator('#chat-message');
		await input.fill('hi');
		await input.press('Enter');

		await expect(chatPanel.getByText('hi', { exact: true })).toBeVisible();
		await expect(chatPanel.getByText('Thinking…')).toBeHidden({ timeout: 15_000 });

		// Close chat and navigate to another page via SvelteKit client navigation
		await chatPanel.getByRole('button', { name: 'Close chat' }).click();
		await page
			.getByRole('navigation', { name: 'Footer' })
			.getByRole('link', { name: 'About Us' })
			.click();
		await expect(page).toHaveURL(/\/about-us$/);

		// Reopen chat and verify conversation is still there
		await page.getByRole('button', { name: 'Ask for help' }).click();
		await expect(chatPanel.getByText('hi', { exact: true })).toBeVisible();
	});
});
