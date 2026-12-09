/** Reverse proxies may give Next.js an internal hostname; trust only explicit configuration. */
export function publicOrigin(requestUrl: string, configuredUrl = process.env.APP_URL) {
  const url = new URL(configuredUrl || requestUrl);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("APP_URL inválida.");
  return url.origin;
}

/** Exact, instance-specific aliases retained during a domain migration. */
export function legacyOrigins(value = process.env.APP_LEGACY_ORIGINS) {
  return (value || "").split(",").map(value => value.trim()).filter(value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.origin === value && !url.username && !url.password;
    } catch { return false; }
  });
}

/** Move browser pages only; webhook POSTs, OAuth callbacks and files keep working. */
export function primaryPageRedirect(requestUrl: string, method: string, configuredUrl = process.env.APP_URL, aliases = process.env.APP_LEGACY_ORIGINS) {
  if (!["GET", "HEAD"].includes(method) || !configuredUrl) return null;
  const url = new URL(requestUrl);
  if (!legacyOrigins(aliases).includes(url.origin) || url.origin === publicOrigin(requestUrl, configuredUrl)) return null;
  if (/^\/(?:api|_next|material-storage)(?:\/|$)/.test(url.pathname) || /\.[a-z0-9]+$/i.test(url.pathname)) return null;
  return new URL(url.pathname + url.search, publicOrigin(requestUrl, configuredUrl));
}
