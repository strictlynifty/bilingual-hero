const HOST_ID = "bilingual-hero-overlay";

/** Notice when the player page drops the overlay, without creating another one. */
export function watchPlayerRebuild(doc: Document, onRebuild: () => void): () => void {
  const view = doc.defaultView;
  if (!view) return () => undefined;
  let timer = 0;
  const observer = new view.MutationObserver(() => {
    const host = doc.getElementById(HOST_ID);
    if (host?.isConnected) return;
    view.clearTimeout(timer);
    timer = view.setTimeout(onRebuild, 50);
  });
  observer.observe(doc, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    view.clearTimeout(timer);
  };
}
