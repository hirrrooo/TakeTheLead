import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4273);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DATABASE_URL = 'file:./prisma/e2e.db';

export default defineConfig({
	testDir: './e2e',
	fullyParallel: false,
	workers: 1,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 2 : 0,
	reporter: process.env.CI
		? [['github'], ['html', { open: 'never' }]]
		: [['list'], ['html', { open: 'never' }]],
	use: {
		baseURL: BASE_URL,
		trace: 'on-first-retry',
		screenshot: 'only-on-failure'
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
	],
	webServer: {
		command: 'node e2e/prepare-db.mjs && npm run build && node build',
		url: `${BASE_URL}/homepage`,
		reuseExistingServer: false,
		timeout: 120_000,
		env: {
			...process.env,
			HOST: '127.0.0.1',
			PORT: String(PORT),
			DATABASE_URL,
			ORIGIN: BASE_URL,
			BETTER_AUTH_SECRET: 'e2e-test-secret-key-at-least-32-characters-long',
			LLM_BASE_URL: '',
			LLM_API_KEY: '',
			LLM_MODEL: ''
		}
	}
});
