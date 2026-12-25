/**
 * One answer for everybody who asks within `ttlMs`, also for those who ask while
 * it is being worked out. For figures that are the same for every reader; never
 * for anything that depends on who is signed in.
 */
export function memo<T>(ttlMs: number, load: () => Promise<T>): () => Promise<T> {
  let kept: { at: number; answer: Promise<T> } | null = null;
  return () => {
    if (kept && Date.now() - kept.at < ttlMs) return kept.answer;
    const fresh = { at: Date.now(), answer: load() };
    kept = fresh;
    // An error is not worth remembering.
    fresh.answer.catch(() => {
      if (kept === fresh) kept = null;
    });
    return fresh.answer;
  };
}
