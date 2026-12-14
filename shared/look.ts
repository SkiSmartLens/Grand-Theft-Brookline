// How a player looks (clothes and cosmetics), derived from what they have equipped.
// Shared so the server can send everyone's look in snapshots.
import { ITEM } from './catalog.ts';
import type { PlayerLook } from './protocol.ts';

export function lookFromEquip(equip: Record<string, string>, skin = 1): PlayerLook {
  const c = (slot: string, def: number) => { const it = ITEM[equip[slot]]; return (it?.data?.color as number) ?? def; };
  const hat = ITEM[equip.hat];
  return {
    top: c('top', 0x3b5f8a), legs: c('legs', 0x2a3550), shoes: c('shoes', 0x222222), skin,
    hat: hat?.data?.kind as string | undefined, hatColor: hat?.data?.color as number | undefined,
    face: ITEM[equip.face]?.data?.kind as string | undefined, neck: ITEM[equip.neck]?.data?.kind as string | undefined, back: ITEM[equip.back]?.data?.kind as string | undefined,
  };
}
