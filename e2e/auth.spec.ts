import { expect, test } from '@playwright/test';
import { SEED_PASSWORD, SEED_USERS, signIn, signUp, uniqueEmail } from './helpers/auth';

test.describe('Authentication', () => {
	test('validates sign-in form fields and rejects wrong password', async ({ page }) => {
		await page.goto('/login', { waitUntil: 'networkidle' });

		await page.getByRole('button', { name: 'Sign in' }).click();
		await expect(page.getByText('Please enter a valid email address.')).toBeVisible();
		await expect(page.getByText('Please enter your password.')).toBeVisible();

		await page.getByLabel('Email').fill(SEED_USERS.maria.email);
		await page.getByLabel('Password', { exact: true }).fill('wrong-password!');
		await page.getByRole('button', { name: 'Sign in' }).click();

		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page).toHaveURL(/\/login$/);
	});

	test('seeded user can sign in, access dashboard, redirect from /login, and sign out', async ({
		page
	}) => {
		await signIn(page, SEED_USERS.maria.email, SEED_PASSWORD);

		await expect(
			page.getByRole('heading', { name: `Welcome, ${SEED_USERS.maria.name}` })
		).toBeVisible();

		// Visiting /login while signed in redirects straight back to /dashboard
		await page.goto('/login', { waitUntil: 'networkidle' });
		await expect(page).toHaveURL(/\/dashboard$/);

		// Header account menu shows user name and supports sign out
		await page.getByRole('button', { name: 'Account menu' }).click();
		await expect(page.getByText(SEED_USERS.maria.name, { exact: true })).toBeVisible();
		await page.getByRole('menuitem', { name: 'Sign out' }).click();

		await expect(page).toHaveURL(/\/login$/);

		// Protected dashboard now redirects back to /login
		await page.goto('/dashboard');
		await expect(page).toHaveURL(/\/login$/);
	});

	test('new user can sign up and reach their empty dashboard', async ({ page }) => {
		const email = uniqueEmail('signup');
		await signUp(page, { name: 'Taylor Brooks', email });

		await expect(page.getByRole('heading', { name: 'Welcome, Taylor Brooks' })).toBeVisible();
		await expect(
			page.getByRole('heading', { name: 'Start a campaign for your pet' })
		).toBeVisible();

		// Homepage greets the signed-in user by name
		await page.goto('/homepage');
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Taylor Brooks');
	});
});
