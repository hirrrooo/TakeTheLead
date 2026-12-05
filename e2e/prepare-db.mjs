import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';

const E2E_DB_PATH = path.resolve(process.cwd(), 'prisma', 'e2e.db');
const E2E_DATABASE_URL = 'file:./prisma/e2e.db';

for (const suffix of ['', '-wal', '-shm', '-journal']) {
	rmSync(`${E2E_DB_PATH}${suffix}`, { force: true });
}

const env = { ...process.env, DATABASE_URL: E2E_DATABASE_URL };
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function run(args) {
	execFileSync(npx, args, { stdio: 'inherit', env });
}

if (!existsSync(path.resolve(process.cwd(), '.svelte-kit/tsconfig.json'))) {
	run(['svelte-kit', 'sync']);
}

if (!existsSync(path.resolve(process.cwd(), 'src/generated/prisma/client.ts'))) {
	run(['prisma', 'generate']);
}

run(['prisma', 'migrate', 'deploy']);
run(['tsx', 'prisma/seed.ts']);
