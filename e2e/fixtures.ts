import { expect, test as base } from '@playwright/test';

const PLACEHOLDER_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="#e2e8f0"/></svg>';

export const test = base.extend({
	context: async ({ context }, use) => {
		await context.route('https://picsum.photos/**', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'image/svg+xml',
				body: PLACEHOLDER_SVG
			})
		);
		await use(context);
	}
});

export { expect };
