import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Role = 'CUSTOMER' | 'RENTAL_OWNER' | 'PLATFORM_ADMIN';
export interface User { id: string; fullName: string; email?: string | null; phone?: string | null; role: Role; locale?: string }
interface AuthState {
  user: User | null; accessToken: string | null; refreshToken: string | null;
  setSession: (s: { user?: User; accessToken: string; refreshToken: string }) => void;
  logout: () => void;
}
export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      user: null, accessToken: null, refreshToken: null,
      setSession: (s) => set((p) => ({ user: s.user ?? p.user, accessToken: s.accessToken, refreshToken: s.refreshToken })),
      logout: () => set({ user: null, accessToken: null, refreshToken: null }),
    }),
    { name: 'rentgo-auth' },
  ),
);
