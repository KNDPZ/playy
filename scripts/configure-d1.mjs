import { readFileSync, writeFileSync } from 'node:fs';
const id = process.argv[2];
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id || '')) {
  console.error('Usage: node scripts/configure-d1.mjs <UUID_FROM_CLOUDFLARE_D1_DASHBOARD>');
  process.exit(1);
}
const path = 'wrangler.jsonc';
const config = JSON.parse(readFileSync(path, 'utf8'));
config.d1_databases[0].database_id = id;
writeFileSync(path, JSON.stringify(config, null, 2) + '\n');
console.log('D1 UUID configured for:', config.d1_databases[0].database_name);
