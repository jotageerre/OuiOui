// Resuelve una tarjeta por id: banco original o tarjeta de verbo generada por el conjugador (vb:...).
import { cardById, type BankCard } from '../../content/cartes-bank.ts';
import { verbCardById } from '../conjugation/practice.ts';

export function resolveCard(id: string): BankCard | null {
  return cardById(id) ?? (verbCardById(id) as BankCard | null);
}
