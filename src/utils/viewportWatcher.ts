import OBR from "@owlbear-rodeo/sdk";

/**
 * Watches for Owlbear Rodeo viewport dimension changes caused by browser zoom
 * (Ctrl + Wheel / Ctrl + +/-) or window resize, and calls `onViewportChange`
 * only when CSS viewport width or height actually changes.
 */
export function watchViewportChanges(
  onViewportChange: (vw: number, vh: number) => void
): () => void {
  let stopped = false;
  let lastVw = -1;
  let lastVh = -1;
  let checking = false;
  let dprMedia: MediaQueryList | null = null;
  let debounceTimer: number | null = null;

  const checkNow = async () => {
    if (stopped || checking) return;
    checking = true;
    try {
      const [vw, vh] = await Promise.all([
        OBR.viewport.getWidth(),
        OBR.viewport.getHeight(),
      ]);
      if (stopped) return;
      if (lastVw < 0 || lastVh < 0) {
        lastVw = vw;
        lastVh = vh;
        return;
      }
      if (Math.abs(vw - lastVw) > 2 || Math.abs(vh - lastVh) > 2) {
        lastVw = vw;
        lastVh = vh;
        onViewportChange(vw, vh);
      }
    } catch {
      // Ignore if OBR not ready
    } finally {
      checking = false;
    }
  };

  const scheduleCheck = (delayMs = 80) => {
    if (stopped) return;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      void checkNow();
    }, delayMs);
  };

  const bindDprListener = () => {
    if (dprMedia) {
      dprMedia.removeEventListener("change", handleDprChange);
      dprMedia = null;
    }
    if (stopped || typeof window.matchMedia !== "function") return;
    dprMedia = window.matchMedia(
      `(resolution: ${window.devicePixelRatio}dppx)`
    );
    dprMedia.addEventListener("change", handleDprChange);
  };

  const handleDprChange = () => {
    bindDprListener();
    scheduleCheck(40);
  };

  const handleResize = () => {
    scheduleCheck(60);
  };

  // Capture initial viewport size
  void checkNow();
  bindDprListener();
  window.addEventListener("resize", handleResize);
  window.visualViewport?.addEventListener("resize", handleResize);

  // Light fallback interval catches parent window resize when iframe pixel size stays fixed
  const intervalId = window.setInterval(() => {
    void checkNow();
  }, 850);

  return () => {
    stopped = true;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    window.clearInterval(intervalId);
    window.removeEventListener("resize", handleResize);
    window.visualViewport?.removeEventListener("resize", handleResize);
    if (dprMedia) {
      dprMedia.removeEventListener("change", handleDprChange);
      dprMedia = null;
    }
  };
}
