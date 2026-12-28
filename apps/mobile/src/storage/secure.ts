import * as SecureStore from "expo-secure-store";
import type { ClientStorageAdapter } from "@unitracker/shared";

const ACCESS_KEY = "unitracker_access_token";
const REFRESH_KEY = "unitracker_refresh_token";

export const mobileTokenStorage: ClientStorageAdapter = {
  getAccessToken: () => SecureStore.getItemAsync(ACCESS_KEY),
  getRefreshToken: () => SecureStore.getItemAsync(REFRESH_KEY),
  setTokens: async (access: string, refresh: string) => {
    await SecureStore.setItemAsync(ACCESS_KEY, access);
    await SecureStore.setItemAsync(REFRESH_KEY, refresh);
  },
  clearTokens: async () => {
    await SecureStore.deleteItemAsync(ACCESS_KEY);
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  },
};
