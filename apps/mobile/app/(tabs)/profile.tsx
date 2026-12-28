import React, { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { CgpaSummary, UserProfile } from "@unitracker/shared";
import { api } from "@/lib/api";
import { mobileTokenStorage } from "@/storage/secure";
import { syncLocalExactAlarms } from "@/notifications/alarmSync";

export default function ProfileScreen() {
  const [alarmStatus, setAlarmStatus] = useState<string | null>(null);
  const { data: user } = useQuery({ queryKey: ["me"], queryFn: () => api.get<UserProfile>("/me") });
  const { data: cgpa } = useQuery({
    queryKey: ["cgpa-summary"],
    queryFn: () => api.get<CgpaSummary>("/transcripts/cgpa/summary"),
  });

  const handleSyncAlarms = async () => {
    try {
      const count = await syncLocalExactAlarms(48);
      setAlarmStatus(`Armed ${count} exact Android alarm(s) for the next 48h.`);
    } catch (err) {
      Alert.alert("Alarm Sync Error", err instanceof Error ? err.message : "Failed to sync alarms");
    }
  };

  const handleLogout = async () => {
    await mobileTokenStorage.clearTokens();
    router.replace("/(auth)/login");
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.name}>{user?.full_name || "Student"}</Text>
        <Text style={styles.meta}>
          ID: {user?.student_id} · TZ: {user?.timezone}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Effective CGPA</Text>
        <Text style={styles.cgpa}>{cgpa?.effective_cgpa?.toFixed(2) ?? "—"}</Text>
        {cgpa?.is_manual_override && (
          <Text style={styles.override}>Manual Override: {cgpa.manual_override_reason}</Text>
        )}
      </View>

      <Pressable style={styles.primaryBtn} onPress={handleSyncAlarms}>
        <Text style={styles.btnText}>Sync Exact Local Alarms (48h)</Text>
      </Pressable>
      {alarmStatus && <Text style={styles.status}>{alarmStatus}</Text>}

      <Pressable style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.btnText}>Sign Out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090D16" },
  content: { padding: 16, gap: 12 },
  card: { backgroundColor: "#111827", borderColor: "#1E293B", borderWidth: 1, borderRadius: 14, padding: 16 },
  name: { color: "#FFF", fontSize: 18, fontWeight: "800" },
  meta: { color: "#94A3B8", fontSize: 12, marginTop: 4 },
  label: { color: "#94A3B8", fontSize: 11, textTransform: "uppercase" },
  cgpa: { color: "#FFF", fontSize: 34, fontWeight: "900", marginTop: 4 },
  override: { color: "#FCD34D", fontSize: 12, marginTop: 4 },
  primaryBtn: { backgroundColor: "#6366F1", borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  logoutBtn: { backgroundColor: "#334155", borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 8 },
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 14 },
  status: { color: "#34D399", fontSize: 12, textAlign: "center" },
});
