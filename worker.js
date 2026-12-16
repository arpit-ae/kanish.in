export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== "https:" || url.hostname !== "kanish.in" || url.pathname === "/index.html") {
      return Response.redirect("https://kanish.in" + (url.pathname === "/index.html" ? "/" : url.pathname) + url.search, 301);
    }
    if (!["GET","HEAD"].includes(request.method)) return new Response("Method not allowed", {status:405,headers:{Allow:"GET, HEAD"}});
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    const headers = {
      "X-Content-Type-Options":"nosniff",
      "Referrer-Policy":"strict-origin-when-cross-origin",
      "Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'none'",
      "Permissions-Policy":"camera=(), microphone=(), geolocation=()",
      "X-Frame-Options":"DENY"
    };
    for (const [key,val] of Object.entries(headers)) out.headers.set(key,val);
    return out;
  }
};
