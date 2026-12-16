import html from "./index.html";
import robots from "./robots.txt";
import sitemap from "./sitemap.xml";
import favicon from "./favicon.svg";

const canonical = "https://kanish.in";
const security = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const head = request.method === "HEAD";
    const respond = (body, status, type, extra = {}) => new Response(head ? null : body, { status, headers: { ...security, "Content-Type": type, ...extra } });
    if (!["GET", "HEAD"].includes(request.method)) return respond("Method not allowed", 405, "text/plain; charset=utf-8", { Allow: "GET, HEAD" });
    if (url.pathname === "/index.html") return Response.redirect(canonical + "/" + url.search, 301);
    if (url.protocol !== "https:" || url.hostname !== "kanish.in") return Response.redirect(canonical + url.pathname + url.search, 301);
    const files = {
      "/": [html, "text/html; charset=utf-8", "public, max-age=60"],
      "/robots.txt": [robots, "text/plain; charset=utf-8", "public, max-age=3600"],
      "/sitemap.xml": [sitemap, "application/xml; charset=utf-8", "public, max-age=3600"],
      "/favicon.svg": [favicon, "image/svg+xml; charset=utf-8", "public, max-age=86400"]
    };
    if (!Object.hasOwn(files, url.pathname)) return respond("Not found", 404, "text/plain; charset=utf-8", {"Cache-Control":"no-store"});
    const [body, type, cache] = files[url.pathname];
    return respond(body, 200, type, {"Cache-Control":cache});
  }
};
