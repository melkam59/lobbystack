// Digital Construct Call Center's own staging admin. Its APP_BASE_URL names this host, so no
// separate setting has to tell staging from production.
const STAGING_HOSTNAME = "staging.callcenter.srv1912542.hstgr.cloud";

function hostname(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

/**
 * Names the deployment, such as `production` or `staging`, for error reports.
 * Railway sets `RAILWAY_ENVIRONMENT_NAME`. On Dokploy, staging is the admin at
 * staging.callcenter.srv1912542.hstgr.cloud. Any other deployment falls back to `NODE_ENV`, which
 * a production build sets to `production`.
 */
export function deploymentEnvironment(env: Record<string, string | undefined> = process.env): string {
  if (env.RAILWAY_ENVIRONMENT_NAME) return env.RAILWAY_ENVIRONMENT_NAME;
  if (hostname(env.APP_BASE_URL) === STAGING_HOSTNAME) return "staging";
  return env.NODE_ENV || "development";
}
