// Types for scripts/report-endpoint.mjs, which is plain JavaScript so that `vite build` (apps/vision-pro/vite.config.ts) and `node` can both run it.

/** The REPORT_ENDPOINT build key, trimmed: '' when it is empty and the build is not a release. Throws when it cannot be used. */
export function checkReportEndpoint(value: string | undefined, options?: { release?: boolean }): string
