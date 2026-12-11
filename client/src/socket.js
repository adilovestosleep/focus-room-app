import { io } from 'socket.io-client';

export const API_BASE = (import.meta.env.VITE_SERVER_URL || '').replace(/\/+$/, '');

export const socket = io(API_BASE, {
  autoConnect: false,
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: 10,
  reconnectionDelay: 1000,
});
