export function createShutdownManager() {
  let shuttingDown = false;
  const hooks: Array<() => Promise<void> | void> = [];

  return {
    isShuttingDown: () => shuttingDown,
    onShutdown(fn: () => Promise<void> | void) {
      hooks.push(fn);
    },
    async shutdown(): Promise<void> {
      if (shuttingDown) return;
      shuttingDown = true;
      for (const hook of hooks) {
        try {
          await hook();
        } catch {
          // Best-effort cleanup during shutdown
        }
      }
    },
  };
}
