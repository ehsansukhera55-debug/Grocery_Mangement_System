// src/utils/product.js — small display helpers shared by the product screens.

const TINTS = ['tint-blue', 'tint-teal', 'tint-purple', 'tint-amber', 'tint-pink', 'tint-green', 'tint-slate'];

// The same category always gets the same colour tile
export function tintFor(category) {
  const key = (category || '').trim().toLowerCase();
  if (!key) return 'tint-slate';
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[hash % TINTS.length];
}

// "Basmati Rice 5kg" -> "BR"
export function initialsOf(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
}
