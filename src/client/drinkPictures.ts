/** The café's drinks as its menu shows them: photographs of the 3D ones (taken on /drink-preview.html, see dev/drinkPreview.ts). */
import type { DrinkId } from '../shared/protocol';
import boga from './assets/drinks/boga.webp';
import chicha from './assets/drinks/chicha.webp';
import express from './assets/drinks/express.webp';
import tea from './assets/drinks/tea.webp';

const PICTURES: Record<DrinkId, string> = { express, tea, chicha, boga };

export function drinkPicture(id: DrinkId): HTMLImageElement {
  const img = new Image();
  img.alt = '';
  img.src = PICTURES[id];
  return img;
}
