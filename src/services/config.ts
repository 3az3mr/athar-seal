import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URL_STORAGE_KEY = 'athar_seal:api_base_url_v1';

const DEFAULT_API_URL =
  typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
    ? process.env.EXPO_PUBLIC_API_URL
    : 'http://localhost:4040';

export function normalizeApiUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (!/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(trimmed)) return null;
  return trimmed;
}

export async function getApiBaseUrl(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
    const normalized = saved ? normalizeApiUrl(saved) : null;
    if (normalized) return normalized;
  } catch {
    // Fall back to default URL when storage is unavailable.
  }
  return normalizeApiUrl(DEFAULT_API_URL) ?? 'http://localhost:4040';
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const normalized = normalizeApiUrl(url);
  if (!normalized) {
    throw new Error('أدخل رابط خادم صالح يبدأ بـ http:// أو https://');
  }
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, normalized);
  return normalized;
}
