// Vidas, gemas y racha. Todo se calcula y se guarda en el servidor (RPC security
// definer): la app solo pide el estado o una compra concreta.
import * as cache from './cache';
import { userMessage } from './errors';
import { gameErrorMessage } from './game-format';
import { supabase } from './supabase';
import type { GameStatus } from './types';

export class GameError extends Error {
  constructor(public code: string) {
    super(gameErrorMessage(code) ?? userMessage(new Error(code), 'saveResult'));
    this.name = 'GameError';
  }
}

async function call<T>(fn: string): Promise<T> {
  const { data, error } = await supabase.rpc(fn);
  if (error) throw gameErrorMessage(error.message) ? new GameError(error.message) : new Error(error.message);
  if (data === null) throw new Error('Respuesta vacía del servidor');
  return data as T;
}

/** Estado actual (regenera vidas, aplica protectores y entrega recompensas pendientes). */
export async function getGameStatus(): Promise<GameStatus> {
  const status = await call<GameStatus>('get_game_status');
  cache.write('game', status);
  return status;
}

export const buyStreakFreeze = () => call<GameStatus>('buy_streak_freeze');
export const refillHeartWithGems = () => call<GameStatus>('refill_heart_with_gems');
