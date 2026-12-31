/* Calculator embeds inside prose post their content height. Only the frame that
   sent the message is resized, and the height is clamped to the page's range. */
let installed = false;

const MIN_HEIGHT = 120;
const MAX_HEIGHT = 3000;

export function installAssortedEmbedResize(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  window.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as { type?: unknown; height?: unknown } | null;
    if (!data || typeof data !== "object" || data.type !== "assorted-tool:resize") return;
    const height = Number(data.height);
    if (!Number.isFinite(height) || height <= 0) return;
    const clamped = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.ceil(height)));
    for (const frame of document.querySelectorAll<HTMLIFrameElement>(
      "iframe[data-assorted-embed]"
    )) {
      if (frame.contentWindow !== event.source) continue;
      frame.style.height = `${clamped}px`;
      break;
    }
  });
}
