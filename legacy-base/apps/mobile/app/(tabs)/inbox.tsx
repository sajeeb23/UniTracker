import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ManualNoticeItem } from "@unitracker/shared";
import { api } from "@/lib/api";

export default function InboxScreen() {
  const qc = useQueryClient();
  const [rawText, setRawText] = useState("");
  const { data: notices = [] } = useQuery({
    queryKey: ["notices"],
    queryFn: () => api.get<ManualNoticeItem[]>("/notices"),
  });

  const parseNotice = useMutation({
    mutationFn: () => api.post("/notices/parse", { raw_text: rawText, source_type: "whatsapp" }),
    onSuccess: () => {
      setRawText("");
      qc.invalidateQueries({ queryKey: ["notices"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.heading}>Paste WhatsApp / Messenger Notice</Text>
        <TextInput
          style={styles.input}
          multiline
          placeholder="CSE-3101 CT-2 tomorrow at 8:30pm, 15 marks..."
          placeholderTextColor="#64748B"
          value={rawText}
          onChangeText={setRawText}
        />
        <Pressable
          style={styles.btn}
          disabled={rawText.trim().length < 4}
          onPress={() => parseNotice.mutate()}
        >
          <Text style={styles.btnText}>Parse to Review Inbox</Text>
        </Pressable>
      </View>

      <Text style={styles.heading}>Needs Confirmation ({notices.length})</Text>
      {notices.map((n) => (
        <View key={n.id} style={styles.card}>
          <Text style={styles.raw}>{n.raw_text}</Text>
          <Text style={styles.meta}>
            {n.parsed_json.course || "No course"} · {n.parsed_json.type || "task"} ·{" "}
            {n.parsed_json.date || "No date"} {n.parsed_json.time || ""}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090D16" },
  content: { padding: 16, gap: 12 },
  card: { backgroundColor: "#111827", borderColor: "#1E293B", borderWidth: 1, borderRadius: 14, padding: 14 },
  heading: { color: "#CBD5E1", fontSize: 12, fontWeight: "700", textTransform: "uppercase", marginBottom: 8 },
  input: {
    backgroundColor: "#090D16",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 10,
    color: "#FFF",
    minHeight: 90,
    padding: 12,
    textAlignVertical: "top",
  },
  btn: { backgroundColor: "#6366F1", borderRadius: 10, paddingVertical: 12, alignItems: "center", marginTop: 10 },
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 13 },
  raw: { color: "#E2E8F0", fontSize: 13 },
  meta: { color: "#38BDF8", fontSize: 11, marginTop: 6, fontWeight: "600" },
});
