export default {async fetch(request,env){
 const u=new URL(request.url),canonical='https://kanish.in';
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});
 if(u.hostname==='kanish.in'&&u.protocol!=='https:')return Response.redirect(canonical+u.pathname+u.search,301);
 if(u.pathname==='/index.html')return Response.redirect(canonical+'/'+u.search,301);
 const response=await env.ASSETS.fetch(request),headers=new Headers(response.headers);
 headers.set('X-Content-Type-Options','nosniff');headers.set('Referrer-Policy','strict-origin-when-cross-origin');headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");headers.set('X-Frame-Options','DENY');return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers});
}};
