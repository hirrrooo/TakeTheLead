import { expect, test } from '@playwright/test';

test.describe('Navigation and public pages', () => {
	test('root redirects unauthenticated visitors to login', async ({ page }) => {
		await page.goto('/');
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	});

	test('homepage shows live seeded campaigns and links to campaign detail', async ({ page }) => {
		await page.goto('/homepage');

		await expect(page.getByRole('heading', { level: 1 })).toContainText(
			/Good (morning|afternoon|evening)!/
		);
		await expect(page.getByRole('heading', { name: 'What is Take The Lead?' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Live Campaigns' })).toBeVisible();

		const bellaLink = page.getByRole('link', { name: 'View Bella Needs ACL Surgery' });
		await expect(bellaLink).toBeVisible();
		await bellaLink.click();

		await expect(page).toHaveURL(/\/campaign\/bella-needs-acl-surgery$/);
		await expect(page.getByRole('heading', { name: 'Bella Needs ACL Surgery' })).toBeVisible();
	});

	test('header, footer, and educational resource links resolve cleanly', async ({ page }) => {
		const pageErrors: Error[] = [];
		page.on('pageerror', (err) => pageErrors.push(err));

		await page.goto('/homepage');

		// Resource links from homepage
		await page.getByRole('link', { name: 'Veterinary Costs and Why' }).click();
		await expect(page).toHaveURL(/\/vetcosts$/);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

		await page.goto('/homepage');
		await page.getByRole('link', { name: 'Pet Insurance' }).click();
		await expect(page).toHaveURL(/\/petinsurance$/);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

		await page.goto('/homepage');
		await page.getByRole('link', { name: 'Pet Credit Cards' }).click();
		await expect(page).toHaveURL(/\/creditcards$/);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

		// Footer links
		const footerNav = page.getByRole('navigation', { name: 'Footer' });
		await footerNav.getByRole('link', { name: 'About Us' }).click();
		await expect(page).toHaveURL(/\/about-us$/);
		await expect(page.getByRole('heading', { name: 'About Us' })).toBeVisible();

		await footerNav.getByRole('link', { name: 'Privacy Policy' }).click();
		await expect(page).toHaveURL(/\/privacy-policy$/);
		await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();

		await footerNav.getByRole('link', { name: 'Contact Us' }).click();
		await expect(page).toHaveURL(/\/contact-us$/);
		await expect(page.getByRole('heading', { name: 'Contact Us' })).toBeVisible();

		expect(pageErrors).toEqual([]);
	});

	test('contact form validates input, submits, and FAQ accordion expands', async ({ page }) => {
		await page.goto('/contact-us', { waitUntil: 'networkidle' });

		// Submit empty form to trigger validation
		await page.getByRole('button', { name: 'Send message' }).click();
		await expect(page.getByText('Please tell us your name.')).toBeVisible();
		await expect(page.getByText('Please enter a valid email address.')).toBeVisible();
		await expect(page.getByText('Please choose what your message is about.')).toBeVisible();
		await expect(
			page.getByText('Please write at least a sentence or two (10+ characters).')
		).toBeVisible();

		// Fill valid details
		await page.getByLabel('Your name').fill('Jamie Rivera');
		await page.getByLabel('Email').fill('jamie@example.com');
		await page.locator('#contact-topic').click();
		await page.getByRole('option', { name: 'Fundraising support' }).click();
		await page
			.getByLabel('Message', { exact: true })
			.fill('We need help setting up a campaign for our dog.');
		await page.getByRole('button', { name: 'Send message' }).click();

		await expect(page.getByText('Message sent — thank you!')).toBeVisible();
		await expect(page.getByText('jamie@example.com')).toBeVisible();

		// FAQ accordion
		await page.getByRole('button', { name: 'Where does the money go?' }).click();
		await expect(page.getByText(/100% of donations reach/)).toBeVisible();
	});
});
