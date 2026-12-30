import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import type { TokenBundle } from "@unitracker/shared";
import { api } from "@/lib/api";
import { mobileTokenStorage } from "@/storage/secure";
import { syncLocalExactAlarms } from "@/notifications/alarmSync";

export default function MobileLoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const onLogin = async () => {
    setBusy(true);
    try {
      const bundle = await api.post<TokenBundle>("/auth/login", {
        email,
        password,
        device_label: "Android App",
      });
      await mobileTokenStorage.setTokens(bundle.access_token, bundle.refresh_token);
      syncLocalExactAlarms(48).catch(() => {});
      router.replace("/(tabs)");
    } catch (err) {
      Alert.alert("Sign in failed", err instanceof Error ? err.message : "Check credentials");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.brand}>UniTracker</Text>
      <Text style={styles.sub}>40/60 Academic Command Center</Text>

      <TextInput
        style={styles.input}
        placeholder="Email"
        placeholderTextColor="#64748B"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor="#64748B"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <Pressable style={styles.button} onPress={onLogin} disabled={busy}>
        <Text style={styles.buttonText}>{busy ? "Signing in..." : "Sign In"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", backgroundColor: "#090D16", padding: 24 },
  brand: { fontSize: 30, fontWeight: "800", color: "#FFFFFF" },
  sub: { fontSize: 13, color: "#94A3B8", marginBottom: 28, marginTop: 4 },
  input: {
    backgroundColor: "#111827",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    color: "#F1F5F9",
    marginBottom: 12,
  },
  button: {
    backgroundColor: "#6366F1",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8,
  },
  buttonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
});
