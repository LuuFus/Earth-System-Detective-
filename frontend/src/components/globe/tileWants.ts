// Which tiles the close-ups still want. While the camera zooms, each step asks for the tiles of
// its level; by the time they arrive the camera is often a level or two further on. A load that
// no close-up wants any more is cancelled, so it stops holding one of the browser's few
// connections per host while the tiles of the view on screen wait behind it. A load something
// else asked for (the global map, a composite) is pinned and always finishes.

export type Wants = {
  /** A close-up needs this tile. */
  want(url: string): void;
  /** A close-up no longer needs it: cancelled if nothing else does and it is still loading. */
  unwant(url: string): void;
  /** Wanted by something that is not a close-up: never cancelled while it loads. */
  pin(url: string): void;
  /** The tile started loading; `cancel` stops it. */
  loading(url: string, cancel: () => void): void;
  /** The tile finished loading (or failed): nothing left to cancel. */
  done(url: string): void;
};

export function createWants(): Wants {
  const counts = new Map<string, number>();
  const pinned = new Set<string>();
  const cancels = new Map<string, () => void>();
  return {
    want(url) {
      counts.set(url, (counts.get(url) ?? 0) + 1);
    },
    unwant(url) {
      const n = counts.get(url);
      if (!n) return;
      if (n > 1) {
        counts.set(url, n - 1);
        return;
      }
      counts.delete(url);
      if (pinned.has(url)) return;
      const cancel = cancels.get(url);
      if (!cancel) return;
      cancels.delete(url);
      cancel();
    },
    pin(url) {
      pinned.add(url);
    },
    loading(url, cancel) {
      cancels.set(url, cancel);
    },
    done(url) {
      cancels.delete(url);
      pinned.delete(url);
    },
  };
}
