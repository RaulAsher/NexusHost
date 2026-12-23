import { useCallback, useEffect, useRef, useState } from "react";
import {
  SafeAreaView, View, Text, TextInput, Pressable, FlatList, ScrollView,
  StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform
} from "react-native";
import * as SecureStore from "expo-secure-store";

const BASE = "https://painel.enxadahost.com";
const ACCEPT = "Application/vnd.pterodactyl.v1+json";

type Server = { attributes: { identifier: string; name: string; description?: string; status?: string } };
type FileEntry = { attributes: { name: string; is_file: boolean; is_editable?: boolean; size: number; mimetype?: string } };
type Tab = "overview" | "console" | "files";

export default function Home() {
  const [apiKey, setApiKey] = useState("");
  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Server | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [logs, setLogs] = useState<string[]>([]);
  const [command, setCommand] = useState("");
  const [socketState, setSocketState] = useState("desconectado");
  const socketRef = useRef<WebSocket | null>(null);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [directory, setDirectory] = useState("/");
  const [filesLoading, setFilesLoading] = useState(false);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [savingFile, setSavingFile] = useState(false);
  const [newFolder, setNewFolder] = useState("");
  const [showFolderInput, setShowFolderInput] = useState(false);
  const [status, setStatus] = useState("—");

  const authHeaders = useCallback(() => ({
    Authorization: `Bearer ${apiKey.trim()}`,
    Accept: ACCEPT,
  }), [apiKey]);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${BASE}/api/client${path}`, {
      ...init,
      headers: { ...authHeaders(), ...(init.headers || {}) },
    });
    if (!response.ok) {
      let detail = "";
      try { const body = await response.json(); detail = body?.errors?.[0]?.detail || body?.message || ""; } catch {}
      throw new Error(detail || `Erro HTTP ${response.status}`);
    }
    return response;
  }, [authHeaders]);

  useEffect(() => {
    SecureStore.getItemAsync("enxada_api_key").then(key => { if (key) setApiKey(key); }).catch(() => {});
  }, []);

  const connect = async () => {
    if (!apiKey.trim()) return;
    setLoading(true);
    try {
      // Pterodactyl 2.x usa /api/client/servers.
      // Na versão 1.x, a listagem fica diretamente em /api/client.
      let response: Response;
      try {
        response = await api("/servers");
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!message.includes("404")) throw error;
        response = await api("");
      }
      const data = await response.json();
      if (!Array.isArray(data.data)) {
        throw new Error("Resposta inesperada do painel. Verifique se a Client API está habilitada.");
      }
      await SecureStore.setItemAsync("enxada_api_key", apiKey.trim());
      setServers(data.data || []);
      Alert.alert("Conta conectada", `${(data.data || []).length} servidor(es) encontrado(s).`);
    } catch (e) {
      Alert.alert("Falha na conexão", e instanceof Error ? e.message : "Erro desconhecido");
    } finally { setLoading(false); }
  };

  const addLog = (line: string) => setLogs(current => [...current.slice(-249), line]);

  const refreshStatus = useCallback(async (server: Server) => {
    try {
      const response = await api(`/servers/${server.attributes.identifier}/resources`);
      const data = await response.json();
      setStatus(data.attributes?.current_state || data.attributes?.resources?.state || "—");
    } catch {
      // A falha de consulta de status não deve derrubar o painel.
    }
  }, [api]);

  useEffect(() => {
    if (!selected) return;
    refreshStatus(selected);
    const timer = setInterval(() => refreshStatus(selected), 15000);
    return () => clearInterval(timer);
  }, [selected?.attributes.identifier, refreshStatus]);

  const connectConsole = useCallback(async (server: Server) => {
    try {
      setSocketState("conectando");
      const response = await api(`/servers/${server.attributes.identifier}/websocket`);
      const payload = await response.json();
      const { socket, token } = payload.data;
      const ws = new WebSocket(socket);
      socketRef.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ event: "auth", args: [token] }));
        setSocketState("autenticando");
      };
      ws.onmessage = event => {
        try {
          const message = JSON.parse(String(event.data));
          if (message.event === "auth success") {
            setSocketState("conectado");
            ws.send(JSON.stringify({ event: "send logs", args: [null] }));
            ws.send(JSON.stringify({ event: "send stats", args: [null] }));
            addLog("[NexusHost] Console conectado.");
          } else if (message.event === "console output") {
            addLog(String(message.args?.[0] ?? ""));
          } else if (message.event === "status") {
            setStatus(String(message.args?.[0] ?? "—"));
          } else if (message.event === "stats") {
            try { const stats = JSON.parse(message.args?.[0] || "{}"); setStatus(stats.state || "—"); } catch {}
          } else if (message.event === "token expiring" || message.event === "token expired") {
            api(`/servers/${server.attributes.identifier}/websocket`).then(r => r.json()).then(data => {
              if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event: "auth", args: [data.data.token] }));
            }).catch(err => addLog(`[Erro ao renovar sessão] ${String(err)}`));
          } else if (message.event === "daemon message") {
            addLog(`[Painel] ${String(message.args?.[0] ?? "")}`);
          }
        } catch { addLog(String(event.data)); }
      };
      ws.onerror = () => { setSocketState("erro"); addLog("[NexusHost] Falha na conexão WebSocket."); };
      ws.onclose = () => setSocketState("desconectado");
    } catch (e) {
      setSocketState("indisponível");
      addLog(`[NexusHost] Não foi possível abrir o console: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [api]);

  useEffect(() => {
    if (selected && tab === "console" && apiKey) connectConsole(selected);
    return () => {
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }
    };
  }, [selected?.attributes.identifier, tab, apiKey, connectConsole]);

  const power = async (signal: "start" | "stop" | "restart") => {
    if (!selected) return;
    try {
      await api(`/servers/${selected.attributes.identifier}/power`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ signal })
      });
      Alert.alert("Solicitação enviada", `Ação "${signal}" enviada ao servidor.`);
    } catch (e) { Alert.alert("Erro", e instanceof Error ? e.message : "Falha ao enviar ação"); }
  };

  const sendCommand = () => {
    const text = command.trim();
    if (!text || !selected) return;
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event: "send command", args: [text] }));
      addLog(`> ${text}`);
      setCommand("");
    } else {
      api(`/servers/${selected.attributes.identifier}/command`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: text })
      }).then(() => { addLog(`> ${text} (enviado via API)`); setCommand(""); })
        .catch(e => Alert.alert("Erro no comando", e instanceof Error ? e.message : "Falha"));
    }
  };

  const loadFiles = useCallback(async (path: string) => {
    if (!selected) return;
    setFilesLoading(true);
    try {
      const response = await api(`/servers/${selected.attributes.identifier}/files/list?directory=${encodeURIComponent(path)}`);
      const data = await response.json();
      setFiles(data.data || []);
      setDirectory(path);
    } catch (e) { Alert.alert("Erro ao listar arquivos", e instanceof Error ? e.message : "Falha"); }
    finally { setFilesLoading(false); }
  }, [api, selected]);

  useEffect(() => {
    if (selected && tab === "files" && !editingPath) loadFiles(directory);
  }, [selected?.attributes.identifier, tab, editingPath, loadFiles]);

  const openFile = async (name: string) => {
    if (!selected) return;
    const path = directory === "/" ? `/${name}` : `${directory}/${name}`;
    try {
      const response = await api(`/servers/${selected.attributes.identifier}/files/contents?file=${encodeURIComponent(path)}`);
      setFileContent(await response.text());
      setEditingPath(path);
    } catch (e) { Alert.alert("Não foi possível abrir o arquivo", e instanceof Error ? e.message : "Falha"); }
  };

  const saveFile = async () => {
    if (!selected || !editingPath) return;
    setSavingFile(true);
    try {
      await api(`/servers/${selected.attributes.identifier}/files/write?file=${encodeURIComponent(editingPath)}`, {
        method: "POST", headers: { "Content-Type": "text/plain" }, body: fileContent
      });
      Alert.alert("Arquivo salvo", editingPath);
      setEditingPath(null);
      loadFiles(directory);
    } catch (e) { Alert.alert("Erro ao salvar", e instanceof Error ? e.message : "Falha"); }
    finally { setSavingFile(false); }
  };

  const createFolder = async () => {
    if (!selected || !newFolder.trim()) return;
    try {
      await api(`/servers/${selected.attributes.identifier}/files/create-folder`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ root: directory, name: newFolder.trim() })
      });
      setNewFolder(""); setShowFolderInput(false); loadFiles(directory);
    } catch (e) { Alert.alert("Erro ao criar pasta", e instanceof Error ? e.message : "Falha"); }
  };

  const deleteEntry = (name: string) => {
    if (!selected) return;
    Alert.alert("Excluir item?", `Essa ação é permanente: ${name}`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Excluir", style: "destructive", onPress: async () => {
        try {
          await api(`/servers/${selected.attributes.identifier}/files/delete`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ root: directory, files: [name] })
          });
          loadFiles(directory);
        } catch (e) { Alert.alert("Erro", e instanceof Error ? e.message : "Falha"); }
      }}
    ]);
  };

  const goUp = () => {
    if (directory === "/") return;
    const parent = directory.split("/").filter(Boolean).slice(0, -1).join("/");
    loadFiles(parent ? `/${parent}` : "/");
  };

  const disconnect = async () => {
    socketRef.current?.close();
    socketRef.current = null;
    setSelected(null); setTab("overview"); setEditingPath(null);
  };

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <View><Text style={s.kicker}>SERVER CONTROL CENTER</Text><Text style={s.logo}>NEXUS<Text style={s.accent}>HOST</Text></Text></View>
        <View style={s.dot} />
      </View>
      {!selected ? (
        <FlatList contentContainerStyle={s.content} ListHeaderComponent={<>
          <Text style={s.heading}>Seus servidores</Text>
          <Text style={s.sub}>Conecte sua conta Enxada Host para carregar seus servidores.</Text>
          <View style={s.panel}>
            <Text style={s.label}>CLIENT API KEY</Text>
            <TextInput value={apiKey} onChangeText={setApiKey} placeholder="ptlc_..." placeholderTextColor="#62677D" secureTextEntry style={s.input} autoCapitalize="none" />
            <Pressable style={[s.button, (!apiKey.trim() || loading) && s.disabled]} onPress={connect} disabled={loading || !apiKey.trim()}>
              {loading ? <ActivityIndicator color="#080A12" /> : <Text style={s.buttonText}>CONECTAR CONTA  →</Text>}
            </Pressable>
            <Text style={s.hint}>A chave fica no armazenamento seguro do Android. Não é enviada a servidores intermediários.</Text>
          </View>
          <Text style={s.section}>SERVIDORES DISPONÍVEIS</Text>
        </>} data={servers} keyExtractor={item => item.attributes.identifier}
          ListEmptyComponent={<Text style={s.empty}>Nenhum servidor carregado ainda.</Text>}
          renderItem={({ item }) => <Pressable style={s.server} onPress={() => { setSelected(item); setLogs([]); setDirectory("/"); setTab("overview"); }}>
            <View style={s.serverIcon}><Text style={s.serverIconText}>▣</Text></View>
            <View style={{ flex: 1 }}><Text style={s.serverName}>{item.attributes.name}</Text><Text style={s.serverId}>{item.attributes.identifier}</Text></View>
            <Text style={s.chevron}>›</Text>
          </Pressable>}
        />
      ) : editingPath ? (
        <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={s.editorHeader}>
            <Pressable onPress={() => setEditingPath(null)}><Text style={s.back}>‹ VOLTAR</Text></Pressable>
            <Text style={s.filePath} numberOfLines={1}>{editingPath}</Text>
            <Pressable style={s.saveButton} onPress={saveFile} disabled={savingFile}>
              {savingFile ? <ActivityIndicator color="#090B14" /> : <Text style={s.buttonText}>SALVAR</Text>}
            </Pressable>
          </View>
          <TextInput value={fileContent} onChangeText={setFileContent} multiline autoCapitalize="none" autoCorrect={false}
            spellCheck={false} textAlignVertical="top" style={s.editor} />
          <Text style={s.hint}>Editor de texto simples. Faça backup antes de alterar configurações importantes.</Text>
        </KeyboardAvoidingView>
      ) : (
        <View style={s.flex}>
          <View style={s.serverBar}>
            <Pressable onPress={disconnect}><Text style={s.back}>‹ SERVIDORES</Text></Pressable>
            <Text style={s.serverName} numberOfLines={1}>{selected.attributes.name}</Text>
          </View>
          <View style={s.tabs}>
            {(["overview", "console", "files"] as Tab[]).map(t => <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabActive]}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === "overview" ? "PAINEL" : t === "console" ? "CONSOLE" : "ARQUIVOS"}</Text>
            </Pressable>)}
          </View>
          {tab === "overview" && <ScrollView contentContainerStyle={s.content}>
            <Text style={s.heading}>Visão geral</Text>
            <View style={s.panel}>
              <Text style={s.label}>STATUS DO SERVIDOR</Text>
              <Text style={s.statusValue}>{status.toUpperCase()}</Text>
              <Text style={s.hint}>O status é consultado automaticamente a cada 15 segundos.</Text>
            </View>
            <View style={s.panel}>
              <Text style={s.section}>CONTROLE DE ENERGIA</Text>
              <View style={s.actions}>
                <Pressable style={s.action} onPress={() => power("start")}><Text style={s.actionText}>▶ LIGAR</Text></Pressable>
                <Pressable style={s.action} onPress={() => power("restart")}><Text style={s.actionText}>↻ REINICIAR</Text></Pressable>
                <Pressable style={[s.action, s.stop]} onPress={() => power("stop")}><Text style={s.actionText}>■ PARAR</Text></Pressable>
              </View>
            </View>
            <Pressable style={s.panel} onPress={() => setTab("console")}><Text style={s.serverName}>Abrir console em tempo real  →</Text><Text style={s.hint}>Logs, status e envio de comandos.</Text></Pressable>
            <Pressable style={s.panel} onPress={() => setTab("files")}><Text style={s.serverName}>Gerenciar arquivos  →</Text><Text style={s.hint}>Navegar, editar e salvar configurações.</Text></Pressable>
          </ScrollView>}
          {tab === "console" && <View style={s.flex}>
            <View style={s.consoleTop}><Text style={s.section}>CONSOLE AO VIVO</Text><Text style={s.connection}>● {socketState}</Text></View>
            <ScrollView style={s.console} contentContainerStyle={{ paddingBottom: 14 }}>
              {logs.length === 0 ? <Text style={s.consoleText}>Aguardando saída do servidor...</Text> : logs.map((line, i) => <Text key={i} style={s.consoleText}>{line}</Text>)}
            </ScrollView>
            <View style={s.commandRow}>
              <TextInput value={command} onChangeText={setCommand} onSubmitEditing={sendCommand} placeholder="Digite um comando..." placeholderTextColor="#62677D" style={[s.input, { flex: 1 }]} />
              <Pressable style={s.send} onPress={sendCommand}><Text style={s.buttonText}>ENVIAR</Text></Pressable>
            </View>
          </View>}
          {tab === "files" && <View style={s.flex}>
            <View style={s.fileToolbar}>
              <Pressable onPress={goUp}><Text style={s.back}>↑ SUBIR</Text></Pressable>
              <Text style={s.pathLabel} numberOfLines={1}>{directory}</Text>
              <Pressable onPress={() => setShowFolderInput(v => !v)}><Text style={s.back}>+ PASTA</Text></Pressable>
            </View>
            {showFolderInput && <View style={s.commandRow}>
              <TextInput value={newFolder} onChangeText={setNewFolder} placeholder="Nome da pasta" placeholderTextColor="#62677D" style={[s.input, { flex: 1 }]} />
              <Pressable style={s.send} onPress={createFolder}><Text style={s.buttonText}>CRIAR</Text></Pressable>
            </View>}
            {filesLoading ? <ActivityIndicator color="#A47AFF" style={{ marginTop: 30 }} /> :
              <FlatList data={files} keyExtractor={item => item.attributes.name} contentContainerStyle={s.fileList}
                ListEmptyComponent={<Text style={s.empty}>Esta pasta está vazia.</Text>}
                renderItem={({ item }) => <View style={s.fileRow}>
                  <Pressable style={s.fileMain} onPress={() => item.attributes.is_file ? openFile(item.attributes.name) : loadFiles(directory === "/" ? `/${item.attributes.name}` : `${directory}/${item.attributes.name}`)}>
                    <Text style={s.fileIcon}>{item.attributes.is_file ? "▤" : "▣"}</Text>
                    <View style={{ flex: 1 }}><Text style={s.fileName} numberOfLines={1}>{item.attributes.name}</Text><Text style={s.fileMeta}>{item.attributes.is_file ? `${Math.max(1, Math.round(item.attributes.size / 1024))} KB` : "PASTA"}</Text></View>
                    <Text style={s.chevron}>{item.attributes.is_file ? "✎" : "›"}</Text>
                  </Pressable>
                  <Pressable onPress={() => deleteEntry(item.attributes.name)} style={s.delete}><Text style={s.deleteText}>×</Text></Pressable>
                </View>}
              />
            }
          </View>}
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#090B14" }, flex: { flex: 1 },
  header: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: "#1D2031", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  kicker: { color: "#8186A0", fontSize: 9, letterSpacing: 2, fontWeight: "700" },
  logo: { color: "#F4F5FF", fontSize: 25, fontWeight: "900", letterSpacing: 1 }, accent: { color: "#9B6BFF" },
  dot: { width: 9, height: 9, borderRadius: 8, backgroundColor: "#8D62FF" },
  content: { padding: 20, paddingBottom: 42 }, heading: { color: "#F4F5FF", fontSize: 25, fontWeight: "800", marginTop: 8 },
  sub: { color: "#858AA3", fontSize: 13, marginTop: 7, marginBottom: 20 },
  panel: { backgroundColor: "#121524", borderWidth: 1, borderColor: "#252A40", borderRadius: 16, padding: 16, marginBottom: 14 },
  label: { color: "#9B9FB4", fontSize: 10, fontWeight: "800", letterSpacing: 1.5, marginBottom: 9 },
  input: { backgroundColor: "#0B0E19", borderColor: "#292E45", borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 12, color: "#F4F5FF", fontSize: 13 },
  button: { backgroundColor: "#A47AFF", padding: 14, borderRadius: 10, alignItems: "center", marginTop: 12 },
  disabled: { opacity: 0.45 }, buttonText: { color: "#090B14", fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  hint: { color: "#6F748C", fontSize: 10, lineHeight: 15, marginTop: 12 },
  section: { color: "#9297B0", fontSize: 10, fontWeight: "900", letterSpacing: 1.5, marginBottom: 12 },
  empty: { color: "#6F748C", fontSize: 12, paddingVertical: 16 },
  server: { backgroundColor: "#121524", borderColor: "#252A40", borderWidth: 1, borderRadius: 13, padding: 14, flexDirection: "row", alignItems: "center", marginBottom: 10 },
  serverIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: "#282044", alignItems: "center", justifyContent: "center", marginRight: 12 },
  serverIconText: { color: "#B99BFF", fontSize: 20 }, serverName: { color: "#F4F5FF", fontWeight: "800", fontSize: 14 },
  serverId: { color: "#777D96", fontSize: 10, marginTop: 4 }, chevron: { color: "#9B6BFF", fontSize: 22 },
  back: { color: "#AD8BFF", fontSize: 10, fontWeight: "900" }, statusValue: { color: "#B99BFF", fontSize: 25, fontWeight: "900" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 }, action: { backgroundColor: "#282044", padding: 12, borderRadius: 9 },
  stop: { backgroundColor: "#422333" }, actionText: { color: "#D9C9FF", fontSize: 10, fontWeight: "900" },
  serverBar: { paddingHorizontal: 20, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  tabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#252A40" }, tab: { flex: 1, padding: 14, alignItems: "center" },
  tabActive: { borderBottomWidth: 2, borderBottomColor: "#A47AFF" }, tabText: { color: "#70758D", fontSize: 10, fontWeight: "900" },
  tabTextActive: { color: "#CBB5FF" }, consoleTop: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 15 },
  connection: { color: "#A5E5BD", fontSize: 10, marginBottom: 10 }, console: { flex: 1, backgroundColor: "#05070D", marginHorizontal: 14, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: "#24283A" },
  consoleText: { color: "#A5E5BD", fontSize: 10, lineHeight: 16, fontFamily: "monospace" },
  commandRow: { flexDirection: "row", gap: 8, alignItems: "center", padding: 14 }, send: { backgroundColor: "#A47AFF", padding: 14, borderRadius: 10 },
  fileToolbar: { padding: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  pathLabel: { color: "#858AA3", fontSize: 10, flex: 1, textAlign: "center" }, fileList: { paddingHorizontal: 14, paddingBottom: 30 },
  fileRow: { flexDirection: "row", alignItems: "center", backgroundColor: "#121524", borderWidth: 1, borderColor: "#252A40", borderRadius: 10, marginBottom: 8 },
  fileMain: { flex: 1, flexDirection: "row", alignItems: "center", padding: 12, gap: 11 },
  fileIcon: { color: "#B99BFF", fontSize: 19 }, fileName: { color: "#F4F5FF", fontSize: 12, fontWeight: "700" },
  fileMeta: { color: "#70758D", fontSize: 9, marginTop: 3 }, delete: { paddingHorizontal: 14, paddingVertical: 10 },
  deleteText: { color: "#F28A9A", fontSize: 21 }, editorHeader: { flexDirection: "row", alignItems: "center", padding: 12, gap: 12 },
  filePath: { color: "#AEB2C6", fontSize: 10, flex: 1 }, saveButton: { backgroundColor: "#A47AFF", padding: 11, borderRadius: 8 },
  editor: { flex: 1, margin: 12, padding: 14, backgroundColor: "#05070D", color: "#D8DCEE", borderColor: "#252A40", borderWidth: 1, borderRadius: 10, fontFamily: "monospace", fontSize: 12, lineHeight: 19 }
});
