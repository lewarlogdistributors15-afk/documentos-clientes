/* Expomuebles desactivado por administración el 2026-12-03. */
(() => {
  if (typeof window !== 'undefined') {
    try { ['lewar-pin','lewar-session','lewar-edit-order'].forEach(key=>sessionStorage.removeItem(key)); } catch {}
    window.location.replace(new URL('./?desactivado=20261203',window.location.href).href);
  }
})();
