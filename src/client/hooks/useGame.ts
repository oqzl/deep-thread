import { useCallback, useEffect, useRef, useState } from 'react';
import type { DebugResponse, DigResponse, InitResponse } from '../../shared/api';
import type { LayerResult, LeaderboardEntry, PlayResult } from '../../shared/types';
import { STRINGS, useLang, type Lang } from '../i18n';

export type GameState = {
  loading: boolean;
  error: string | null;
  username: string;
  init: InitResponse | null;
  /** All layers dug so far, in order (resumed + newly dug). */
  dugLayers: LayerResult[];
  totalSoFar: number;
  result: PlayResult | null;
  leaderboard: LeaderboardEntry[];
  myRank: number | null;
  playerCount: number;
  digging: boolean;
  dig: (layer: number, position: number) => Promise<DigResponse | null>;
  /** UI language for labels (persisted in localStorage); content stays English. */
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Playtest-only debug menu state and actions. */
  debug: DebugResponse | null;
  loadDebug: () => Promise<void>;
  resetPlay: () => Promise<void>;
  refetchSite: () => Promise<void>;
};

export const useGame = (): GameState => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [init, setInit] = useState<InitResponse | null>(null);
  const [dugLayers, setDugLayers] = useState<LayerResult[]>([]);
  const [result, setResult] = useState<PlayResult | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [playerCount, setPlayerCount] = useState(0);
  const [digging, setDigging] = useState(false);
  const [debug, setDebug] = useState<DebugResponse | null>(null);
  const { lang, setLang } = useLang();
  // Error messages are produced inside stable callbacks, so read the
  // language through a ref instead of re-creating them on every switch.
  const langRef = useRef(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/init');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: InitResponse = await res.json();
      if (data.type !== 'init') throw new Error('Unexpected response');
      setInit(data);
      setDugLayers(data.dugLayers);
      setResult(data.result);
      setLeaderboard(data.leaderboard);
      setMyRank(data.myRank);
      setPlayerCount(data.playerCount);
    } catch (err) {
      console.error('Failed to load Deep Thread', err);
      setError(STRINGS[langRef.current].loadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial data fetch on mount; the setState calls happen after the await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const loadDebug = useCallback(async () => {
    try {
      const res = await fetch('/api/debug');
      if (!res.ok) return;
      const data: DebugResponse = await res.json();
      if (data.type === 'debug') setDebug(data);
    } catch (err) {
      console.error('Failed to load debug info', err);
    }
  }, []);

  const resetPlay = useCallback(async () => {
    await fetch('/api/reset', { method: 'POST' }).catch(() => undefined);
    setDebug(null);
    await load();
  }, [load]);

  const refetchSite = useCallback(async () => {
    await fetch('/api/refetch-site', { method: 'POST' }).catch(() => undefined);
    setDebug(null);
    await load();
  }, [load]);

  const dig = useCallback(
    async (layer: number, position: number): Promise<DigResponse | null> => {
      setDigging(true);
      try {
        const res = await fetch('/api/dig', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ layer, position }),
        });
        if (!res.ok) {
          const data: unknown = await res.json().catch(() => null);
          const message =
            data && typeof data === 'object' && 'message' in data
              ? String((data as { message: unknown }).message)
              : `HTTP ${res.status}`;
          setError(message);
          return null;
        }
        const data: DigResponse = await res.json();
        setDugLayers((prev) => [...prev, data.layerResult]);
        if (data.result) setResult(data.result);
        setLeaderboard(data.leaderboard);
        setMyRank(data.myRank);
        setPlayerCount(data.playerCount);
        return data;
      } catch (err) {
        console.error('Dig failed', err);
        setError(STRINGS[langRef.current].digError);
        return null;
      } finally {
        setDigging(false);
      }
    },
    []
  );

  return {
    loading,
    error,
    username: init?.username ?? '',
    init,
    dugLayers,
    totalSoFar: dugLayers.reduce((sum, layer) => sum + layer.points, 0),
    result,
    leaderboard,
    myRank,
    playerCount,
    digging,
    dig,
    lang,
    setLang,
    debug,
    loadDebug,
    resetPlay,
    refetchSite,
  };
};
