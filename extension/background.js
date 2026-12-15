// Inyecta Mermaid (≈3,5 MB) solo en las pestañas cuyo Markdown tiene diagramas,
// en el mismo mundo aislado que content.js, para no cargarlo en cada .md.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'mdv:load-mermaid' || !sender.tab) return false;
  chrome.scripting
    .executeScript({
      target: { tabId: sender.tab.id, frameIds: [sender.frameId ?? 0] },
      files: ['lib/mermaid.min.js'],
    })
    .then(
      () => sendResponse({ ok: true }),
      (err) => sendResponse({ ok: false, error: String(err && err.message ? err.message : err) })
    );
  return true; // respuesta asíncrona
});
