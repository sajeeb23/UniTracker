import Constants from "expo-constants";
import { createApiClient } from "@unitracker/shared";
import { mobileTokenStorage } from "@/storage/secure";

export const API_URL =
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) || "http://10.0.2.2/api/v1";

export const api = createApiClient(API_URL, mobileTokenStorage);
