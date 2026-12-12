import { io, Socket } from 'socket.io-client';
import { useAuth } from '../store/auth';

let socket: Socket | null = null;
export function getSocket(): Socket | null {
  const token = useAuth.getState().accessToken;
  if (!token) return null;
  if (socket && (socket.auth as any)?.token === token) return socket;
  socket?.disconnect();
  const base = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/api$/, '') ?? undefined;
  socket = io(base, { auth: { token }, transports: ['websocket', 'polling'] });
  return socket;
}
export function closeSocket() { socket?.disconnect(); socket = null; }
