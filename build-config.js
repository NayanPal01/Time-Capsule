// build-config.js — Generates config.js from .env file
// Run: node build-config.js

const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '.env');
if (!fs.existsSync(envPath)) {
  console.error('❌ .env file not found! Copy .env.example to .env and fill in your values.');
  process.exit(1);
}

const env = {};
fs.readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
  line = line.trim();
  if (!line || line.startsWith('#')) return;
  const [key, ...rest] = line.split('=');
  env[key.trim()] = rest.join('=').trim();
});

if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_ANON_KEY in .env');
  process.exit(1);
}

const configContent = `// config.js — Auto-generated from .env (DO NOT EDIT MANUALLY)
// Run: node build-config.js

export const SUPABASE_URL = '${env.SUPABASE_URL}';
export const SUPABASE_ANON_KEY = '${env.SUPABASE_ANON_KEY}';
`;

fs.writeFileSync(path.join(__dirname, 'config.js'), configContent);
console.log('✅ config.js generated from .env');
