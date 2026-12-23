import { useState } from "react";
import { SafeAreaView, View, Text, TextInput, Pressable, FlatList, StyleSheet, ActivityIndicator, Alert } from "react-native";
import * as SecureStore from "expo-secure-store";

const BASE = "https://painel.enxadahost.com";

type Server = { attributes: { identifier: string; name: string; description?: string; status?: string } };

export default function Home() {
  const [apiKey, setApiKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Server | null>(null);
  const [consoleText, setConsoleText] = useState("");
  const [command, setCommand] = useState("");

  async function loadKey() {
    const key = await SecureStore.getItemAsync("enxada_api_key");
    if (key) { setApiKey(key); setSaved(true); }
  }

  async function connect() {
    setLoading(true);
    try {
      const response = await fetch(`${BASE}/api/client`, {
        headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: "Application/vnd.pterodactyl.v1+json" }
      });
      if (!response.ok) throw new Error(`A API respondeu HTTP ${response.status}. Confira a chave e o acesso à API.`);
      const data = await response.json();
      await SecureStore.setItemAsync("enxada_api_key", apiKey.trim());
      setSaved(true);
      setServers(data.data || []);
    } catch (e) {
      Alert.alert("Não foi possível conectar", e instanceof Error ? e.message : "Erro desconhecido");
    } finally { setLoading(false); }
  }

  async function power(signal: "start" | "stop" | "restart") {
    if (!selected) return;
    try {
      const r = await fetch(`${BASE}/api/client/servers/${selected.attributes.identifier}/power`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: "Application/vnd.pterodactyl.v1+json", "Content-Type": "application/json" },
        body: JSON.stringify({ signal })
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      Alert.alert("Comando enviado", `Ação "${signal}" enviada ao servidor.`);
    } catch (e) { Alert.alert("Erro", e instanceof Error ? e.message : "Falha ao enviar ação"); }
  }

  async function sendCommand() {
    if (!selected || !command.trim()) return;
    try {
      const r = await fetch(`${BASE}/api/client/servers/${selected.attributes.identifier}/command`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: "Application/vnd.pterodactyl.v1+json", "Content-Type": "application/json" },
        body: JSON.stringify({ command: command.trim() })
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setConsoleText(v => v + `\n> ${command.trim()}\nComando enviado.`);
      setCommand("");
    } catch (e) { Alert.alert("Erro no console", e instanceof Error ? e.message : "Falha"); }
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <View><Text style={s.kicker}>SERVER CONTROL CENTER</Text><Text style={s.logo}>NEXUS<Text style={s.accent}>HOST</Text></Text></View>
        <View style={s.dot} />
      </View>
      {!selected ? (
        <FlatList
          contentContainerStyle={s.content}
          ListHeaderComponent={<>
            <Text style={s.heading}>Seus servidores</Text>
            <Text style={s.sub}>Conecte sua conta Enxada Host para carregar seus servidores.</Text>
            <View style={s.panel}>
              <Text style={s.label}>CLIENT API KEY</Text>
              <TextInput value={apiKey} onChangeText={setApiKey} placeholder="ptlc_..." placeholderTextColor="#62677D" secureTextEntry style={s.input} autoCapitalize="none" />
              <Pressable style={s.button} onPress={connect} disabled={loading || !apiKey.trim()}>
                {loading ? <ActivityIndicator color="#080A12" /> : <Text style={s.buttonText}>CONECTAR CONTA  →</Text>}
              </Pressable>
              <Text style={s.hint}>A chave é armazenada no cofre seguro do Android e não é enviada a nenhum servidor intermediário.</Text>
            </View>
            <Text style={s.section}>SERVIDORES DISPONÍVEIS</Text>
          </>}
          data={servers}
          keyExtractor={item => item.attributes.identifier}
          ListEmptyComponent={<Text style={s.empty}>Nenhum servidor carregado ainda.</Text>}
          renderItem={({ item }) => <Pressable style={s.server} onPress={() => setSelected(item)}>
            <View style={s.serverIcon}><Text style={s.serverIconText}>▣</Text></View>
            <View style={{ flex: 1 }}><Text style={s.serverName}>{item.attributes.name}</Text><Text style={s.serverId}>{item.attributes.identifier}</Text></View>
            <Text style={s.chevron}>›</Text>
          </Pressable>}
        />
      ) : (
        <View style={s.content}>
          <Pressable onPress={() => setSelected(null)}><Text style={s.back}>‹  TODOS OS SERVIDORES</Text></Pressable>
          <Text style={s.heading}>{selected.attributes.name}</Text>
          <Text style={s.sub}>ID: {selected.attributes.identifier}</Text>
          <View style={s.panel}>
            <Text style={s.section}>CONTROLE DE ENERGIA</Text>
            <View style={s.actions}>
              <Pressable style={s.action} onPress={() => power("start")}><Text style={s.actionText}>▶  LIGAR</Text></Pressable>
              <Pressable style={s.action} onPress={() => power("restart")}><Text style={s.actionText}>↻  REINICIAR</Text></Pressable>
              <Pressable style={[s.action, s.stop]} onPress={() => power("stop")}><Text style={s.actionText}>■  PARAR</Text></Pressable>
            </View>
          </View>
          <Text style={s.section}>CONSOLE — ENVIAR COMANDOS</Text>
          <View style={s.console}><Text style={s.consoleText}>{consoleText || "Console pronto. Envie um comando abaixo."}</Text></View>
          <View style={s.commandRow}><TextInput value={command} onChangeText={setCommand} placeholder="Digite um comando..." placeholderTextColor="#62677D" style={[s.input, { flex: 1 }]} /><Pressable style={s.send} onPress={sendCommand}><Text style={s.buttonText}>ENVIAR</Text></Pressable></View>
          <Text style={s.hint}>A saída em tempo real via WebSocket e o gerenciador SFTP serão adicionados nas próximas etapas.</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#090B14" },
  header: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: "#1D2031", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  kicker: { color: "#8186A0", fontSize: 9, letterSpacing: 2, fontWeight: "700" },
  logo: { color: "#F4F5FF", fontSize: 25, fontWeight: "900", letterSpacing: 1 },
  accent: { color: "#9B6BFF" },
  dot: { width: 9, height: 9, borderRadius: 8, backgroundColor: "#8D62FF" },
  content: { padding: 22, paddingBottom: 50 },
  heading: { color: "#F4F5FF", fontSize: 25, fontWeight: "800", marginTop: 8 },
  sub: { color: "#858AA3", fontSize: 13, marginTop: 7, marginBottom: 20 },
  panel: { backgroundColor: "#121524", borderWidth: 1, borderColor: "#252A40", borderRadius: 16, padding: 16, marginBottom: 24 },
  label: { color: "#9B9FB4", fontSize: 10, fontWeight: "800", letterSpacing: 1.5, marginBottom: 9 },
  input: { backgroundColor: "#0B0E19", borderColor: "#292E45", borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 12, color: "#F4F5FF", fontSize: 13 },
  button: { backgroundColor: "#A47AFF", padding: 14, borderRadius: 10, alignItems: "center", marginTop: 12 },
  buttonText: { color: "#090B14", fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  hint: { color: "#6F748C", fontSize: 10, lineHeight: 15, marginTop: 12 },
  section: { color: "#9297B0", fontSize: 10, fontWeight: "900", letterSpacing: 1.5, marginBottom: 12 },
  empty: { color: "#6F748C", fontSize: 12, paddingVertical: 16 },
  server: { backgroundColor: "#121524", borderColor: "#252A40", borderWidth: 1, borderRadius: 13, padding: 14, flexDirection: "row", alignItems: "center", marginBottom: 10 },
  serverIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: "#282044", alignItems: "center", justifyContent: "center", marginRight: 12 },
  serverIconText: { color: "#B99BFF", fontSize: 20 },
  serverName: { color: "#F4F5FF", fontWeight: "800", fontSize: 14 },
  serverId: { color: "#777D96", fontSize: 10, marginTop: 4 },
  chevron: { color: "#9B6BFF", fontSize: 25 },
  back: { color: "#AD8BFF", fontSize: 11, fontWeight: "800", marginBottom: 14 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { backgroundColor: "#282044", padding: 12, borderRadius: 9 },
  stop: { backgroundColor: "#422333" },
  actionText: { color: "#D9C9FF", fontSize: 10, fontWeight: "900" },
  console: { minHeight: 140, maxHeight: 240, backgroundColor: "#05070D", borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: "#24283A" },
  consoleText: { color: "#A5E5BD", fontSize: 11, lineHeight: 18, fontFamily: "monospace" },
  commandRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  send: { backgroundColor: "#A47AFF", padding: 14, borderRadius: 10 }
});
