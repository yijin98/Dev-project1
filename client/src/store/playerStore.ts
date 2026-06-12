import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface PlayerStats {
  games: number;
  wins: number;
  score: number;
}

interface PlayerStore {
  nickname: string;
  sessionToken: string | null;
  stats: PlayerStats;
  setNickname: (n: string) => void;
  setSessionToken: (t: string) => void;
  recordResult: (won: boolean, delta: number) => void;
}

export const usePlayerStore = create<PlayerStore>()(
  persist(
    (set) => ({
      nickname: '',
      sessionToken: null,
      stats: { games: 0, wins: 0, score: 0 },
      setNickname: (nickname) => set({ nickname }),
      setSessionToken: (sessionToken) => set({ sessionToken }),
      recordResult: (won, delta) =>
        set((s) => ({
          stats: {
            games: s.stats.games + 1,
            wins: s.stats.wins + (won ? 1 : 0),
            score: s.stats.score + delta,
          },
        })),
    }),
    { name: 'ddz-player' },
  ),
);
