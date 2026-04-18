// build-config.js — Generates config.js from .env file
// Run: node build-config.js

const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '.env');
const env = {
  SUPABASE_URL: process.env.SUPABASE_URL || '',
  SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || ''
};

// Only try to read .env if the variables aren't already provided by Vercel
if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
  if (!fs.existsSync(envPath)) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_ANON_KEY, and .env file not found!');
    process.exit(1);
  }

  fs.readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
    line = line.trim();
    if (!line || line.startsWith('#')) return;
    const [key, ...rest] = line.split('=');
    env[key.trim()] = rest.join('=').trim();
  });
}

if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_ANON_KEY');
  process.exit(1);
}

const configContent = `// config.js — Auto-generated from .env (DO NOT EDIT MANUALLY)
// Run: node build-config.js

export const SUPABASE_URL = '${env.SUPABASE_URL}';
export const SUPABASE_ANON_KEY = '${env.SUPABASE_ANON_KEY}';
`;

fs.writeFileSync(path.join(__dirname, 'config.js'), configContent);
console.log('✅ config.js generated from .env');
