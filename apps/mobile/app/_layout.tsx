import React, { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import notifee from "@notifee/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ensureNotificationChannels } from "@/notifications/channels";
import { handleNotificationEvent } from "@/notifications/actionHandler";

notifee.onBackgroundEvent(handleNotificationEvent);

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, retry: 1 } },
});

export default function RootLayout() {
  useEffect(() => {
    ensureNotificationChannels().catch(() => {});
    const unsubscribe = notifee.onForegroundEvent(handleNotificationEvent);
    return unsubscribe;
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#090D16" },
          headerTintColor: "#F1F5F9",
          contentStyle: { backgroundColor: "#090D16" },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
        <Stack.Screen
          name="attendance-gate"
          options={{ presentation: "modal", title: "Attendance Gate" }}
        />
      </Stack>
    </QueryClientProvider>
  );
}
