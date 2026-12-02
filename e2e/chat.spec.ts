import { expect, test } from '@playwright/test';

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
		// Bot responds with funding guidance/options (works deterministically without LLM)
		await expect(chatPanel).toContainText(/vet|bill|care|help|cost|funding/i);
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
