import React from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DAY_LABELS } from "@unitracker/shared";
import { api } from "@/lib/api";

interface SlotItem {
  id: string;
  course_code: string;
  course_title: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_lab: boolean;
  delivery_mode: string;
  meet_url: string | null;
}

interface PendingAtt {
  log_id: string;
  slot_id: string;
  course_code: string;
  class_date: string;
  start_time: string;
  end_time: string;
}

export default function RoutineScreen() {
  const qc = useQueryClient();
  const { data: slots = [] } = useQuery({
    queryKey: ["routine-slots"],
    queryFn: () => api.get<SlotItem[]>("/routine-slots"),
  });
  const { data: pending = [] } = useQuery({
    queryKey: ["attendance-pending"],
    queryFn: () => api.get<PendingAtt[]>("/attendance/pending"),
  });

  const logAtt = useMutation({
    mutationFn: (payload: { slot_id: string; class_date: string; status: string }) =>
      api.post("/attendance/log", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance-pending"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {pending.length > 0 && (
        <View style={styles.gateCard}>
          <Text style={styles.gateTitle}>End-of-Slot Attendance Gate</Text>
          {pending.map((p) => (
            <View key={p.log_id} style={styles.gateRow}>
              <Text style={styles.gateText}>
                {p.course_code} · {p.class_date}
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  style={styles.okBtn}
                  onPress={() =>
                    logAtt.mutate({ slot_id: p.slot_id, class_date: p.class_date, status: "attended" })
                  }
                >
                  <Text style={styles.btnText}>Attended</Text>
                </Pressable>
                <Pressable
                  style={styles.missBtn}
                  onPress={() =>
                    logAtt.mutate({ slot_id: p.slot_id, class_date: p.class_date, status: "missed" })
                  }
                >
                  <Text style={styles.btnText}>Missed</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      {slots.map((s) => (
        <View key={s.id} style={styles.card}>
          <Text style={styles.day}>
            {DAY_LABELS[s.day_of_week]} · {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)} ·{" "}
            {s.is_lab ? "Lab" : "Theory"} ({s.delivery_mode})
          </Text>
          <Text style={styles.title}>
            {s.course_code} · {s.course_title}
          </Text>
          {s.meet_url && (
            <Pressable style={styles.joinBtn} onPress={() => Linking.openURL(s.meet_url!)}>
              <Text style={styles.btnText}>Join Meet</Text>
            </Pressable>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090D16" },
  content: { padding: 16, gap: 12 },
  gateCard: { backgroundColor: "#2A1A06", borderColor: "#F59E0B", borderWidth: 1, borderRadius: 14, padding: 14 },
  gateTitle: { color: "#FCD34D", fontWeight: "700", fontSize: 13, marginBottom: 8 },
  gateRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 },
  gateText: { color: "#FFF", fontSize: 13, fontWeight: "600" },
  card: { backgroundColor: "#111827", borderColor: "#1E293B", borderWidth: 1, borderRadius: 14, padding: 14 },
  day: { color: "#818CF8", fontSize: 11, fontWeight: "700" },
  title: { color: "#FFF", fontSize: 15, fontWeight: "700", marginTop: 4 },
  joinBtn: { backgroundColor: "#6366F1", alignSelf: "flex-start", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, marginTop: 10 },
  okBtn: { backgroundColor: "#10B981", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  missBtn: { backgroundColor: "#EF4444", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 12 },
});
