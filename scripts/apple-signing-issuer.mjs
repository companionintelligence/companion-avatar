#!/usr/bin/env node
/**
 * apple-signing-issuer.mjs: says who issued the certificate an Apple build was signed with, and
 * warns when a Developer ID certificate comes from Apple's original authority. Certificates from it
 * stop signing on 2027-02-01; replacements come from the G2 Sub-CA, which the issuer's OU names
 * (https://developer.apple.com/help/account/certificates/replace-developer-id-certificates/).
 *
 *   codesign -d --extract-certificates="$dir/cert" "Companion Avatar.app"
 *   node scripts/apple-signing-issuer.mjs "$dir/cert0"
 *
 * Only the issuer and the expiry date are printed. The subject names the account holder, and build
 * logs of this public repository are public.
 */
import { X509Certificate } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The issuer's fields of a DER or PEM certificate, and its expiry. */
export function readIssuer(bytes) {
  const certificate = new X509Certificate(bytes)
  const fields = {}
  for (const line of certificate.issuer.split('\n')) {
    const at = line.indexOf('=')
    if (at > 0) fields[line.slice(0, at)] = line.slice(at + 1)
  }
  return { fields, validTo: certificate.validTo }
}

/** The lines to print for a certificate: its issuer, then any warning. */
export function describeIssuer({ fields, validTo }) {
  const issuer = ['CN', 'OU', 'O'].filter((key) => fields[key]).map((key) => `${key}=${fields[key]}`).join(', ')
  const lines = [`Signing certificate issuer: ${issuer}; valid until ${validTo}.`]
  const developerId = /Developer ID/.test(fields.CN ?? '')
  const warning =
    developerId && fields.OU !== 'G2'
      ? 'This Developer ID certificate was not issued by the G2 authority (issuer OU is not G2). ' +
        'Certificates from the original authority stop signing on 2027-02-01: replace it with one from the G2 Sub-CA.'
      : null
  return { lines, warning }
}

// Compared by real path, so a run through a symlinked folder still runs (and still fails).
function runDirectly() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (runDirectly()) {
  try {
    const { lines, warning } = describeIssuer(readIssuer(readFileSync(process.argv[2])))
    for (const line of lines) console.log(line)
    if (warning) console.log(process.env.GITHUB_ACTIONS === 'true' ? `::warning::${warning}` : `warning: ${warning}`)
  } catch (error) {
    console.error(`apple-signing-issuer: could not read ${process.argv[2] ?? '(no file given)'}: ${error.message}`)
    process.exitCode = 2
  }
}
