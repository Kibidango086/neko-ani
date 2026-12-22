import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError, toErrorMessage } from '@/shared/errors';
import type { BangumiCollection, BangumiEpisode, CollectionType } from '@/shared/types';
import {
  getMe,
  getUserCollection,
  getUserSubjectEpisodes,
  setEpisodeProgress,
  updateCollectionType,
} from '@/data/bangumi/repository';

export interface WatchState {
  loading: boolean;
  error: string | null;
  username: string | null;
  collection: BangumiCollection | null;
  episodes: BangumiEpisode[];
}

const EMPTY_STATE: WatchState = {
  loading: false,
  error: null,
  username: null,
  collection: null,
  episodes: [],
};

interface WatchData {
  username: string;
  collection: BangumiCollection | null;
  episodes: BangumiEpisode[];
}

async function fetchWatchData(
  token: string,
  subjectId: number,
  signal?: AbortSignal,
): Promise<WatchData> {
  const me = await getMe(token, signal);
  const [collection, episodes] = await Promise.all([
    getUserCollection(token, me.username, subjectId, signal),
    getUserSubjectEpisodes(token, subjectId, signal).catch((error) => {
      if (isAbortError(error)) throw error;
      return [] as BangumiEpisode[];
    }),
  ]);
  return { username: me.username, collection, episodes };
}

/**
 * Bangumi 追番状态管理：读取收藏状态、切换收藏类型、更新看到第几集。
 * 未配置 Token 时返回空状态。
 */
export function useWatchStatus(subjectId: number | null, token: string) {
  const cleanToken = token.trim();
  const [state, setState] = useState<WatchState>(EMPTY_STATE);
  const [nonce, setNonce] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const tokenRef = useRef(cleanToken);
  tokenRef.current = cleanToken;

  useEffect(() => {
    if (!cleanToken || subjectId == null) {
      setState(EMPTY_STATE);
      return;
    }
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true, error: null }));

    fetchWatchData(cleanToken, subjectId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ loading: false, error: null, ...data });
      })
      .catch((error) => {
        if (isAbortError(error) || controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: toErrorMessage(error, '读取追番进度失败'),
        }));
      });

    return () => controller.abort();
  }, [cleanToken, subjectId, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  const ensureData = useCallback(async (): Promise<WatchData> => {
    const tok = tokenRef.current;
    if (!tok || subjectId == null) throw new Error('未配置 Bangumi Token');
    const current = stateRef.current;
    if (current.username) {
      return {
        username: current.username,
        collection: current.collection,
        episodes: current.episodes,
      };
    }
    const data = await fetchWatchData(tok, subjectId);
    setState((prev) => ({ ...prev, ...data, loading: false, error: null }));
    return data;
  }, [subjectId]);

  const setProgress = useCallback(
    async (target: number) => {
      const tok = tokenRef.current;
      if (!tok || subjectId == null) return;
      setState((prev) => ({ ...prev, error: null }));
      try {
        let { username, collection, episodes } = await ensureData();

        if (!collection) {
          if (target <= 0) return;
          await updateCollectionType(tok, username, subjectId, 3);
          collection = { subject_id: subjectId, type: 3, ep_status: 0 };
        }

        if (episodes.length === 0) {
          episodes = await getUserSubjectEpisodes(tok, subjectId);
        }
        if (episodes.length === 0) {
          throw new Error('无法获取章节信息，暂时无法更新进度');
        }

        const current = collection.ep_status ?? 0;
        const clamped = Math.max(0, Math.min(Math.floor(target), episodes.length));
        if (clamped !== current) {
          await setEpisodeProgress(tok, username, subjectId, episodes, current, clamped);
        }

        const updated: BangumiCollection = { ...collection, ep_status: clamped };
        setState((prev) => ({
          ...prev,
          username,
          collection: updated,
          episodes,
          error: null,
        }));
      } catch (error) {
        setState((prev) => ({
          ...prev,
          error: toErrorMessage(error, '更新观看进度失败'),
        }));
        throw error;
      }
    },
    [ensureData, subjectId],
  );

  const setType = useCallback(
    async (type: CollectionType) => {
      const tok = tokenRef.current;
      if (!tok || subjectId == null) return;
      setState((prev) => ({ ...prev, error: null }));
      try {
        const { username, collection, episodes } = await ensureData();
        await updateCollectionType(tok, username, subjectId, type);
        const updated: BangumiCollection = collection
          ? { ...collection, type }
          : { subject_id: subjectId, type, ep_status: 0 };
        setState((prev) => ({
          ...prev,
          username,
          collection: updated,
          episodes,
          error: null,
        }));
      } catch (error) {
        setState((prev) => ({
          ...prev,
          error: toErrorMessage(error, '更新收藏状态失败'),
        }));
        throw error;
      }
    },
    [ensureData, subjectId],
  );

  return {
    state,
    reload,
    setProgress,
    setType,
    hasToken: !!cleanToken,
  };
}

export type WatchController = ReturnType<typeof useWatchStatus>;
