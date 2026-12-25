#!/usr/bin/env node
import { spawnSync } from 'node:child_process'

const command = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
const result = spawnSync(command, ['--filter', '@ci-avatar/web', 'build'], {
  env: { ...process.env, VITE_MOBILE_STORE_BUILD: 'true' },
  stdio: 'inherit'
})

if (result.error) throw result.error
process.exitCode = result.status ?? 1
