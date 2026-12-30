import React, { useEffect } from "react";
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { formatCountdown, type DashboardPayload } from "@unitracker/shared";
import { api } from "@/lib/api";
import { mobileTokenStorage } from "@/storage/secure";
import { syncLocalExactAlarms } from "@/notifications/alarmSync";

export default function CommandCenterScreen() {
  useEffect(() => {
    mobileTokenStorage.getAccessToken().then((tok) => {
      if (!tok) router.replace("/(auth)/login");
    });
  }, []);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      const payload = await api.get<DashboardPayload>("/dashboard");
      syncLocalExactAlarms(48).catch(() => {});
      return payload;
    },
  });

  const hero = data?.hero_class;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refetch} tintColor="#818CF8" />}
    >
      {/* Hero Live / Next Class */}
      <View
        style={[
          styles.heroCard,
          hero?.is_live ? styles.heroLive : hero?.is_urgent ? styles.heroUrgent : null,
        ]}
      >
        {hero ? (
          <>
            <View style={styles.badgeRow}>
              <Text style={styles.liveBadge}>
                {hero.is_live ? "LIVE NOW" : formatCountdown(hero.minutes_until_start)}
              </Text>
              <Text style={styles.modeBadge}>{hero.badge}</Text>
            </View>
            <Text style={styles.heroTitle}>
              {hero.course_code} · {hero.course_title}
            </Text>
            <Text style={styles.heroMeta}>
              {hero.class_date} · {hero.start_time}–{hero.end_time}
              {hero.instructor_name ? ` · ${hero.instructor_name}` : ""}
            </Text>
            <View style={styles.heroActions}>
              {hero.meet_url && (
                <Pressable style={styles.joinBtn} onPress={() => Linking.openURL(hero.meet_url!)}>
                  <Text style={styles.joinBtnText}>Join Meet</Text>
                </Pressable>
              )}
              {hero.backup_url && (
                <Pressable style={styles.backupBtn} onPress={() => Linking.openURL(hero.backup_url!)}>
                  <Text style={styles.backupBtnText}>Backup</Text>
                </Pressable>
              )}
            </View>
          </>
        ) : (
          <Text style={styles.muted}>No upcoming classes scheduled yet.</Text>
        )}
      </View>

      {/* Pending Attendance Gate */}
      {(data?.pending_attendance_count ?? 0) > 0 && (
        <Pressable style={styles.gateBanner} onPress={() => router.push("/(tabs)/routine")}>
          <Text style={styles.gateText}>
            {data!.pending_attendance_count} ended class(es) need Attended / Missed log →
          </Text>
        </Pressable>
      )}

      {/* Action Queue Summary */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Action Queue</Text>
        <Text style={styles.meta}>
          Overdue: {data?.action_queue.overdue.length ?? 0} · Next 48h:{" "}
          {data?.action_queue.due_48h.length ?? 0} · Unverified Notices:{" "}
          {data?.action_queue.unverified_notices.length ?? 0}
        </Text>
        {data?.action_queue.overdue.map((item) => (
          <View key={item.id} style={styles.overdueRow}>
            <Text style={styles.overdueText}>
              OVERDUE · {item.course_code}: {item.title}
            </Text>
          </View>
        ))}
        {data?.action_queue.due_48h.map((item) => (
          <View key={item.id} style={styles.dueRow}>
            <Text style={styles.dueText}>
              &lt;48h · {item.course_code}: {item.title}
            </Text>
          </View>
        ))}
      </View>

      {/* 40/60 Command Grid */}
      <Text style={[styles.sectionTitle, { marginTop: 8 }]}>40/60 Command Grid</Text>
      {data?.command_grid.map((c) => (
        <View key={c.course_id} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.courseCode}>
              {c.code} · {c.type.toUpperCase()}
            </Text>
            <Text
              style={[
                styles.lightBadge,
                c.traffic_light === "danger"
                  ? styles.dangerText
                  : c.traffic_light === "watch"
                  ? styles.watchText
                  : styles.safeText,
              ]}
            >
              {c.traffic_light.toUpperCase()}
            </Text>
          </View>
          <Text style={styles.courseTitle}>{c.title}</Text>
          <View style={styles.metricRow}>
            <Text style={styles.metricText}>
              CA: {c.earned_ca.toFixed(1)}/{c.ca_weight}
            </Text>
            <Text style={styles.metricText}>
              A+ Floor: {c.final_floor_a_plus.projected_needed.toFixed(1)}/{c.final_weight}
            </Text>
            <Text style={styles.metricText}>Skips: {c.attendance.safe_skips_remaining}</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090D16" },
  content: { padding: 16, gap: 12 },
  heroCard: { backgroundColor: "#111827", borderColor: "#312E81", borderWidth: 1, borderRadius: 16, padding: 18 },
  heroLive: { borderColor: "#F43F5E", backgroundColor: "#2C0A15" },
  heroUrgent: { borderColor: "#F59E0B", backgroundColor: "#2A1A06" },
  badgeRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  liveBadge: { backgroundColor: "#6366F1", color: "#FFF", fontSize: 11, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  modeBadge: { backgroundColor: "#1E293B", color: "#BAE6FD", fontSize: 11, fontWeight: "600", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  heroTitle: { color: "#FFF", fontSize: 19, fontWeight: "800" },
  heroMeta: { color: "#CBD5E1", fontSize: 12, marginTop: 4 },
  heroActions: { flexDirection: "row", gap: 10, marginTop: 14 },
  joinBtn: { backgroundColor: "#6366F1", paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  joinBtnText: { color: "#FFF", fontWeight: "800", fontSize: 14 },
  backupBtn: { backgroundColor: "#1E293B", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
  backupBtnText: { color: "#E2E8F0", fontWeight: "600", fontSize: 14 },
  gateBanner: { backgroundColor: "#451A03", borderColor: "#F59E0B", borderWidth: 1, borderRadius: 12, padding: 12 },
  gateText: { color: "#FDE68A", fontSize: 12, fontWeight: "600" },
  card: { backgroundColor: "#111827", borderColor: "#1E293B", borderWidth: 1, borderRadius: 14, padding: 14 },
  sectionTitle: { color: "#CBD5E1", fontSize: 12, fontWeight: "700", textTransform: "uppercase", marginBottom: 6 },
  meta: { color: "#94A3B8", fontSize: 12 },
  muted: { color: "#94A3B8", fontSize: 13 },
  overdueRow: { backgroundColor: "#3F0A17", borderRadius: 8, padding: 8, marginTop: 8 },
  overdueText: { color: "#FDA4AF", fontSize: 12, fontWeight: "600" },
  dueRow: { backgroundColor: "#2A1A06", borderRadius: 8, padding: 8, marginTop: 8 },
  dueText: { color: "#FCD34D", fontSize: 12, fontWeight: "600" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  courseCode: { color: "#818CF8", fontSize: 11, fontWeight: "700" },
  courseTitle: { color: "#FFF", fontSize: 15, fontWeight: "700", marginTop: 4 },
  metricRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },
  metricText: { color: "#E2E8F0", fontSize: 12, fontWeight: "600" },
  lightBadge: { fontSize: 11, fontWeight: "800" },
  dangerText: { color: "#FB7185" },
  watchText: { color: "#FBBF24" },
  safeText: { color: "#34D399" },
});
