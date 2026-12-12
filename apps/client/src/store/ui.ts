import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UiState { palette: 'purple' | 'blue'; setPalette: (p: 'purple' | 'blue') => void; theme: 'light' | 'dark'; lang: 'en' | 'ar'; setTheme: (t: 'light' | 'dark') => void; setLang: (l: 'en' | 'ar') => void }
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      palette: 'purple' as const,
      setPalette: (palette) => set({ palette }),
      theme: window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      lang: navigator.language?.startsWith('ar') ? 'ar' : 'en',
      setTheme: (theme) => set({ theme }),
      setLang: (lang) => set({ lang }),
    }),
    { name: 'rentgo-ui' },
  ),
);
