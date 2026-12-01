// One open swarm, kept fresh: GET /api/swarms/:id and the board every 1.5 s while the view is open and the
// browser tab is visible (CONTRACT.md "Page", v1). A timeout chain, not an interval: the next read waits for
// the last answer, so a slow server never stacks requests. Closing the view or hiding the tab stops it.
import { useCallback, useEffect, useRef, useState } from "react";

import type { Swarm, SwarmPost } from "../../shared/swarm.ts";
import { swarmApi } from "./api.ts";
import { mergePosts, POLL_MS, shouldPoll } from "./model.ts";

export interface SwarmPoll {
  swarm: Swarm | null;
  posts: SwarmPost[];
  /** the last read failed; the poll keeps trying */
  error: unknown;
  /** a change the owner made: its answer is shown at once, before the next read */
  apply: (swarm: Swarm) => void;
  addPost: (post: SwarmPost) => void;
}

/** The first read follows the board to its end: one page holds 500 posts at most. */
const MAX_CATCH_UP_PAGES = 20;

function pageHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

export function useSwarmPoll(swarmId: string, open: boolean): SwarmPoll {
  const [swarm, setSwarm] = useState<Swarm | null>(null);
  const [posts, setPosts] = useState<SwarmPost[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [hidden, setHidden] = useState(pageHidden);
  const lastSeq = useRef(0);

  useEffect(() => {
    const onVisibility = (): void => setHidden(pageHidden());
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // another swarm starts empty
  useEffect(() => { setSwarm(null); setPosts([]); setError(null); lastSeq.current = 0; }, [swarmId]);

  useEffect(() => {
    if (!shouldPoll({ open, hidden })) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const readBoard = async (): Promise<void> => {
      for (let page = 0; page < MAX_CATCH_UP_PAGES; page += 1) {
        const board = await swarmApi.board(swarmId, lastSeq.current, abort.signal);
        if (board.posts.length > 0) {
          lastSeq.current = Math.max(lastSeq.current, ...board.posts.map((post) => post.seq));
          setPosts((shown) => mergePosts(shown, board.posts));
        }
        if (board.posts.length === 0 || lastSeq.current >= board.last_seq) return;
      }
    };
    const round = async (): Promise<void> => {
      try {
        const [next] = await Promise.all([swarmApi.get(swarmId, abort.signal), readBoard()]);
        setSwarm(next);
        setError(null);
      } catch (failure) {
        if (abort.signal.aborted) return;
        setError(failure);
      }
      if (!abort.signal.aborted) timer = setTimeout(() => void round(), POLL_MS);
    };
    void round();
    return () => { abort.abort(); if (timer !== null) clearTimeout(timer); };
  }, [swarmId, open, hidden]);

  const apply = useCallback((next: Swarm) => { setSwarm(next); setError(null); }, []);
  // the cursor stays: posts between it and this one are still to be read, and the merge drops the repeat
  const addPost = useCallback((post: SwarmPost) => { setPosts((shown) => mergePosts(shown, [post])); }, []);
  return { swarm, posts, error, apply, addPost };
}
