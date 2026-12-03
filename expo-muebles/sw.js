/* Expomuebles desactivado. Reemplaza las copias instaladas sin tocar pedidos guardados. */
const CLOSED_HTML = "<!doctype html>\n<html lang=\"es\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n  <meta name=\"robots\" content=\"noindex,nofollow,noarchive\">\n  <meta http-equiv=\"Cache-Control\" content=\"no-store, no-cache, must-revalidate\">\n  <meta name=\"theme-color\" content=\"#080808\">\n  <title>Expomuebles desactivado | Lewar</title>\n  <style>\n    :root{font:16px Arial,sans-serif;color:#202a35;background:#f4f6f8}\n    *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px}\n    main{width:100%;max-width:560px;text-align:center;background:#fff;border:1px solid #dfe4e8;border-radius:16px;padding:40px 24px}\n    img{width:140px;height:110px;object-fit:contain}\n    .label{font-size:14px;font-weight:700;letter-spacing:.1em;color:#68727d}\n    h1{font-size:clamp(28px,6vw,36px);margin:18px 0 14px}\n    p{font-size:18px;line-height:1.6;margin:0}\n  </style>\n</head>\n<body>\n  <main data-expo-disabled=\"2026-12-03\">\n    <img src=\"./lewar-logo.png\" alt=\"Lewar LogDistributors\">\n    <div class=\"label\">EXPO MUEBLES</div>\n    <h1>Portal desactivado</h1>\n    <p>El acceso a esta página está deshabilitado.<br>No se aceptan pedidos por este portal.</p>\n  </main>\n</body>\n</html>\n";
const CLOSED_API = {"disabled":true,"code":"EXPO_MUEBLES_DISABLED","error":"El portal de Expomuebles está desactivado. No se aceptan pedidos ni accesos por este portal."};
const SCOPE = new URL(self.registration.scope);
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('lewar-expo-')).map(key => caches.delete(key)));
    await self.clients.claim();
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    await Promise.all(windows.filter(client => client.url.startsWith(SCOPE.href)).map(client =>
      client.navigate(new URL('./?desactivado=20261203', SCOPE).href).catch(()=>null)
    ));
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const inScope = url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname);
  if (inScope && event.request.mode === 'navigate') {
    event.respondWith(Promise.resolve(new Response(CLOSED_HTML, {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
    return;
  }
  if ((url.hostname === 'aznoakixjklsxuwuyshw.supabase.co' && url.pathname.startsWith('/functions/v1/registro')) ||
      (url.hostname === 'lewar-convencion-whirlpool.emmatowwerz15.chatgpt.site' && url.pathname.startsWith('/api/registro')) ||
      (inScope && url.pathname.endsWith('/catalogo.json'))) {
    event.respondWith(Promise.resolve(new Response(JSON.stringify(CLOSED_API), {status:410,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})));
  }
});
