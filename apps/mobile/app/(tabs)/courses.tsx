import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import type { CourseLane, CourseMetrics } from "@unitracker/shared";
import { api } from "@/lib/api";

interface CourseItem {
  id: string;
  code: string;
  title: string;
  lane: CourseLane;
  is_cleared: boolean;
  metrics: CourseMetrics;
}

export default function CoursesScreen() {
  const { data: courses = [] } = useQuery({
    queryKey: ["courses"],
    queryFn: () => api.get<CourseItem[]>("/courses"),
  });

  const active = courses.filter((c) => c.lane === "active");
  const recovery = courses.filter((c) => c.lane === "recovery");

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Active Courses ({active.length})</Text>
      {active.map((c) => (
        <View key={c.id} style={styles.card}>
          <Text style={styles.code}>{c.code}</Text>
          <Text style={styles.title}>{c.title}</Text>
          <Text style={styles.meta}>
            Earned {c.metrics.earned_ca.toFixed(1)}/{c.metrics.ca_weight} · Buffer{" "}
            {c.metrics.buffer_vs_target >= 0 ? "+" : ""}
            {c.metrics.buffer_vs_target.toFixed(1)} · A+ Floor{" "}
            {c.metrics.final_floor_a_plus.projected_needed.toFixed(1)}/{c.metrics.final_weight}
          </Text>
        </View>
      ))}

      <Text style={[styles.heading, { color: "#FCD34D", marginTop: 12 }]}>
        Recovery Lane ({recovery.length})
      </Text>
      {recovery.map((c) => (
        <View key={c.id} style={[styles.card, { borderColor: "#78350F" }]}>
          <Text style={[styles.code, { color: "#FBBF24" }]}>{c.code}</Text>
          <Text style={styles.title}>{c.title}</Text>
          <Text style={styles.meta}>{c.is_cleared ? "Cleared ✓" : "Pending Clearance"}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090D16" },
  content: { padding: 16, gap: 10 },
  heading: { color: "#CBD5E1", fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  card: { backgroundColor: "#111827", borderColor: "#1E293B", borderWidth: 1, borderRadius: 14, padding: 14 },
  code: { color: "#818CF8", fontSize: 11, fontWeight: "700" },
  title: { color: "#FFF", fontSize: 15, fontWeight: "700", marginTop: 3 },
  meta: { color: "#94A3B8", fontSize: 12, marginTop: 6 },
});
