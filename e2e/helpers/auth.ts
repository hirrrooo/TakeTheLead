import { expect, type Page } from '@playwright/test';

export const SEED_PASSWORD = 'password123!';

export const SEED_USERS = {
	maria: { email: 'seed_maria@takethelead.dev', name: 'Maria Alvarez' },
	james: { email: 'seed_james@takethelead.dev', name: 'James Alvarez' },
	pat: { email: 'seed_pat@takethelead.dev', name: 'Pat Nguyen' },
	moderator: { email: 'seed_mod@takethelead.dev', name: 'Dana Whitfield' }
} as const;

let counter = 0;

export function uniqueEmail(prefix: string): string {
	counter += 1;
	return `${prefix}-${Date.now()}-${counter}@example.com`;
}

export async function signIn(page: Page, email: string, password = SEED_PASSWORD) {
	await page.goto('/login', { waitUntil: 'networkidle' });
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/dashboard$/);
}

export async function signUp(page: Page, opts: { name: string; email: string; password?: string }) {
	const password = opts.password ?? 'StrongPass123!';
	await page.goto('/login?mode=signup', { waitUntil: 'networkidle' });
	await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

	await page.getByLabel('Full name').fill(opts.name);
	await page.getByLabel('Email').fill(opts.email);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByLabel('Confirm password').fill(password);
	await page.getByLabel('I agree to the Terms of Service and Privacy Policy').check();
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL(/\/dashboard$/);
}
