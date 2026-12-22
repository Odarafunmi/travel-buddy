import { spawn } from 'node:child_process'
import readline from 'node:readline'

const env = {
  ...process.env,
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_PUBLISHABLE_KEY: 'local-publishable-key',
}
const local = spawn(process.execPath, ['tools/local-supabase.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let app
let started = false
const stop = () => { app?.kill('SIGTERM'); local.kill('SIGTERM') }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
const lines = readline.createInterface({ input: local.stdout })
lines.on('line', (line) => {
  console.log(line)
  if (started || !line.includes('Local Supabase on')) return
  started = true
  console.log('Admin bootstrap code: LOCAL-CODE (local preview only)')
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--hostname', '0.0.0.0'], { env, stdio: 'inherit' })
  app.on('exit', (code) => { local.kill('SIGTERM'); process.exit(code ?? 0) })
})
local.on('exit', (code) => {
  if (!started) { console.error(`Local database exited before it was ready (${code}).`); process.exit(code || 1) }
})
