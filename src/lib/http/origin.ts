export function allowsAppOrigin(request: Request, siteOrigin?: string | null) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const url = new URL(request.url);
  // Next can normalize the URL hostname to localhost while keeping the browser's Host.
  return origin === url.protocol + "//" + (request.headers.get("host") ?? url.host) || origin === siteOrigin;
}
