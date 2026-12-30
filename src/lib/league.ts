// Liga semanal. La clasificación, los ascensos y las gemas se calculan en el servidor.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as cache from './cache';
import { supabase } from './supabase';

export interface LeagueTier {
  id: number;
  slug: string;
  name: string;
}

export interface LeagueMember {
  rank: number;
  username: string;
  initial: string;
  color: number; // 0–5: color del avatar
  xp: number;
  is_me: boolean;
  zone: 'promote' | 'relegate' | null;
}

export interface LeagueData {
  week_start: string;
  ends_at: string;
  tier: LeagueTier;
  tiers: LeagueTier[];
  joined: boolean;
  my_xp: number;
  promote: number;
  relegate: number;
  members: LeagueMember[];
  last_result: { week_start: string; rank: number; xp: number; outcome: 'promoted' | 'relegated' | 'stayed'; tier_name: string } | null;
}

export async function getLeague(): Promise<LeagueData> {
  const { data, error } = await supabase.rpc('get_league');
  if (error) throw new Error(error.message);
  cache.write('league', data);
  return data as LeagueData;
}

/** El efecto de ascenso suena una sola vez por semana ascendida (se recuerda en el dispositivo). */
export async function celebratePromotionOnce(last: LeagueData['last_result'], play: () => void): Promise<void> {
  if (!last || last.outcome !== 'promoted') return;
  const key = `ouioui:league_promoted:${last.week_start}`;
  try {
    if (await AsyncStorage.getItem(key)) return;
    await AsyncStorage.setItem(key, '1');
  } catch {
    return; // sin almacenamiento no se arriesga a repetirlo
  }
  play();
}
