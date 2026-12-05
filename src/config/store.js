// src/config/store.js
// APP_NAME is the product (Cartly). The shop profile is the business using it: each shop
// enters its own name / phone / address in Settings, and receipts print those.
import { useEffect, useState } from 'react';

export const APP_NAME = 'Cartly';

// Shown in Settings › About
export const DEVELOPER = {
  name: 'Muhammad Ehsan Umer',
  phone: '03047886272',
  email: 'ehsansukhera55@gmail.com',
};

// loaded: false until the saved details have been read (avoids flashing "not set up" messages)
const EMPTY_PROFILE = { name: '', phone: '', address: '', receiptFooter: 'Thank You For Shopping!', loaded: false };

let profile = { ...EMPTY_PROFILE };
const listeners = new Set();

function publish(next) {
  profile = { ...EMPTY_PROFILE, ...next, loaded: true };
  listeners.forEach(listener => listener(profile));
  return profile;
}

// Current shop details (for code outside React, e.g. receipt printing)
export function getStoreProfile() {
  return profile;
}

export async function loadStoreProfile() {
  if (!window.api?.settings?.getStoreProfile) return profile;
  return publish(await window.api.settings.getStoreProfile());
}

export async function saveStoreProfile(next) {
  return publish(await window.api.settings.updateStoreProfile(next));
}

// React hook: re-renders the component whenever the shop details are saved
export function useStoreProfile() {
  const [value, setValue] = useState(profile);
  useEffect(() => {
    listeners.add(setValue);
    setValue(profile);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
