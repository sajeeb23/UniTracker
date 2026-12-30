import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api } from "@/lib/api";

const REASONS = ["Workload / Office", "Health", "Transit / Traffic", "Tech / Net Issue", "Other"];

export default function AttendanceGateModal() {
  const { slot_id, class_date, log_id } = useLocalSearchParams<{
    slot_id: string;
    class_date: string;
    log_id: string;
  }>();

  const submit = async (status: "attended" | "missed", reason?: string) => {
    if (slot_id && class_date) {
      await api.post("/attendance/log", { slot_id, class_date, status, reason }).catch(() => {});
    }
    if (log_id) {
      await api.post(`/notifications/${log_id}/action`, { action: status, reason }).catch(() => {});
    }
    router.back();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Log Attendance</Text>
      <Text style={styles.sub}>
        {class_date || "Class slot"} — Tap once to clear the gate.
      </Text>

      <Pressable style={styles.attendedBtn} onPress={() => submit("attended")}>
        <Text style={styles.attendedText}>Attended</Text>
      </Pressable>

      <Text style={styles.label}>Or log Missed with reason:</Text>
      {REASONS.map((r) => (
        <Pressable key={r} style={styles.reasonBtn} onPress={() => submit("missed", r)}>
          <Text style={styles.reasonText}>Missed — {r}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090D16", padding: 20, gap: 10 },
  title: { color: "#FFF", fontSize: 22, fontWeight: "800" },
  sub: { color: "#94A3B8", fontSize: 13, marginBottom: 12 },
  attendedBtn: { backgroundColor: "#10B981", padding: 16, borderRadius: 12, alignItems: "center" },
  attendedText: { color: "#FFF", fontWeight: "800", fontSize: 16 },
  label: { color: "#CBD5E1", fontSize: 12, marginTop: 12, fontWeight: "600" },
  reasonBtn: { backgroundColor: "#1E293B", padding: 14, borderRadius: 10 },
  reasonText: { color: "#FCA5A5", fontWeight: "600", fontSize: 14 },
});
