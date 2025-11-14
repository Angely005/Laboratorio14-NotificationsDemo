import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function App() {
  const [permissionStatus, setPermissionStatus] = useState(null);
  const [expoPushToken, setExpoPushToken] = useState("");
  const [nextNotificationTime, setNextNotificationTime] = useState(null);
  const [scheduledId, setScheduledId] = useState(null);
  const [repeatingId, setRepeatingId] = useState(null);
  const [history, setHistory] = useState([]);
  const [sending, setSending] = useState(false);
  const [serverResponse, setServerResponse] = useState(null);
  const [customTitle, setCustomTitle] = useState("Recordatorio");
  const [customBody, setCustomBody] = useState("Esta es una notificación programada.");

  const notificationListener = useRef();
  const responseListener = useRef();

  useEffect(() => {
    (async () => {
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "default",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          sound: "default",
        });
      }
      await checkAndGetPermissions();
      await loadHistory();
    })();

    notificationListener.current = Notifications.addNotificationReceivedListener((notification) => {
      saveNotificationToHistory({
        id: notification.request.identifier,
        title: notification.request.content.title ?? "(sin título)",
        body: notification.request.content.body ?? "",
        date: new Date().toISOString(),
      });
    });

    responseListener.current = Notifications.addNotificationResponseReceivedListener((response) => {
      const content = response.notification.request.content;
      saveNotificationToHistory({
        id: response.notification.request.identifier + "_tap",
        title: content.title ?? "(sin título)",
        body: "(tocada) " + (content.body ?? ""),
        date: new Date().toISOString(),
      });
      Alert.alert("Notificación tocada", `Título: ${content.title ?? ""}`);
    });

    return () => {
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, []);

  async function checkAndGetPermissions() {
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== "granted") {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      setPermissionStatus(finalStatus);

      if (finalStatus !== "granted") {
        Alert.alert(
          "Permiso denegado",
          "La app necesita permisos de notificación. Puedes permitirlo desde los ajustes o reintentar."
        );
        return;
      }

      if (Constants.isDevice) {
        const tokenData = await Notifications.getExpoPushTokenAsync();
        setExpoPushToken(tokenData.data);
      } else {
        setExpoPushToken("Ejecutando en emulador: token no disponible");
      }
    } catch (err) {
      console.error("Error permisos/token:", err);
    }
  }

  async function reRequestPermission() {
    const { status } = await Notifications.requestPermissionsAsync();
    setPermissionStatus(status);
    if (status === "granted") {
      if (Constants.isDevice) {
        const tokenData = await Notifications.getExpoPushTokenAsync();
        setExpoPushToken(tokenData.data);
      }
      Alert.alert("Permiso concedido", "Ya puedes recibir notificaciones.");
    } else {
      Alert.alert("Denegado", "Activa los permisos desde los ajustes del sistema.");
    }
  }

  async function scheduleIn5Seconds() {
    if (permissionStatus !== "granted") {
      Alert.alert("Permiso no concedido", "Solicita permisos antes de programar.");
      return;
    }
    if (scheduledId) {
      await Notifications.cancelScheduledNotificationAsync(scheduledId);
    }

    const id = await Notifications.scheduleNotificationAsync({
      content: { title: customTitle, body: customBody, sound: "default" },
      trigger: { seconds: 5 },
    });

    setScheduledId(id);
    setNextNotificationTime(new Date(Date.now() + 5000).toISOString());
    Alert.alert("Programada", "Notificación en 5 s.");
  }

  async function toggleRepeating10s() {
    if (repeatingId) {
      await Notifications.cancelScheduledNotificationAsync(repeatingId);
      setRepeatingId(null);
      Alert.alert("Repetitiva detenida");
      return;
    }

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: "Notificación repetitiva",
        body: "Esta notificación se repite cada 10 s.",
        sound: "default",
      },
      trigger: { seconds: 10, repeats: true },
    });

    setRepeatingId(id);
    setNextNotificationTime(new Date(Date.now() + 10000).toISOString());
    Alert.alert("Repetitiva iniciada (cada 10 s)");
  }

  async function saveNotificationToHistory(item) {
    const existingRaw = await AsyncStorage.getItem("@noti_history");
    const existing = existingRaw ? JSON.parse(existingRaw) : [];
    const updated = [item, ...existing].slice(0, 100);
    await AsyncStorage.setItem("@noti_history", JSON.stringify(updated));
    setHistory(updated);
  }

  async function loadHistory() {
    const raw = await AsyncStorage.getItem("@noti_history");
    setHistory(raw ? JSON.parse(raw) : []);
  }

  async function clearHistory() {
    await AsyncStorage.removeItem("@noti_history");
    setHistory([]);
    Alert.alert("Historial limpiado");
  }

  async function sendTokenToServer() {
    if (!expoPushToken) {
      Alert.alert("Sin token", "No hay token para enviar.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("https://jsonplaceholder.typicode.com/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: expoPushToken,
          device: Constants.deviceName ?? "unknown",
        }),
      });
      const data = await res.json();
      setServerResponse(data);
      Alert.alert("Token enviado (simulado)");
    } catch {
      Alert.alert("Error", "No se pudo enviar el token.");
    } finally {
      setSending(false);
    }
  }

  const permisoTexto =
    permissionStatus === "granted"
      ? "Permiso concedido"
      : permissionStatus === "denied"
      ? "Permiso denegado"
      : "Permiso no determinado";

  const permisoColor =
    permissionStatus === "granted" ? "#2ecc71" : permissionStatus === "denied" ? "#e74c3c" : "#f39c12";

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      <View style={{ marginTop: 25, marginBottom: 15 }}>
        <Text style={styles.header}>Laboratorio Notificaciones (Expo)</Text>
      </View>

      {/* Estado de permisos */}
      <View style={[styles.card, { borderLeftColor: permisoColor }]}>
        <Text style={styles.cardTitle}>Estado de permisos</Text>
        <Text style={[styles.permissionStatus, { color: permisoColor }]}>{permisoTexto}</Text>
        <TouchableOpacity style={styles.btn} onPress={reRequestPermission}>
          <Text style={styles.btnText}>Solicitar permiso nuevamente</Text>
        </TouchableOpacity>
      </View>

      {/* Token */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Token del dispositivo</Text>
        <Text selectable style={styles.tokenText}>
          {expoPushToken || "No disponible aún"}
        </Text>
        <TouchableOpacity
          style={[styles.btn, { backgroundColor: "#3498db", marginTop: 8 }]}
          onPress={sendTokenToServer}
          disabled={sending}
        >
          <Text style={styles.btnText}>{sending ? "Enviando..." : "Enviar token (simulado)"}</Text>
        </TouchableOpacity>
        {serverResponse && (
          <Text style={styles.smallText}>Respuesta servidor: id {serverResponse.id}</Text>
        )}
      </View>

      {/* Programar notificación */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Programar notificación local</Text>
        <TextInput
          style={styles.input}
          placeholder="Título"
          value={customTitle}
          onChangeText={setCustomTitle}
        />
        <TextInput
          style={styles.input}
          placeholder="Cuerpo"
          value={customBody}
          onChangeText={setCustomBody}
        />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TouchableOpacity style={styles.btn} onPress={scheduleIn5Seconds}>
            <Text style={styles.btnText}>Programar en 5 s</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, repeatingId ? styles.btnDanger : null]}
            onPress={toggleRepeating10s}
          >
            <Text style={styles.btnText}>
              {repeatingId ? "Detener repetitiva" : "Repetir cada 10 s"}
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.smallText}>
          Próxima notificación:{" "}
          {nextNotificationTime ? new Date(nextNotificationTime).toLocaleString() : "—"}
        </Text>
      </View>

      {/* Historial */}
      <View style={[styles.card, { flex: 1 }]}>
        <Text style={styles.cardTitle}>Historial de notificaciones</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={styles.smallText}>Total: {history.length}</Text>
          <TouchableOpacity onPress={clearHistory}>
            <Text style={[styles.smallText, { color: "#e74c3c" }]}>Limpiar historial</Text>
          </TouchableOpacity>
        </View>

        <FlatList
          data={history}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={styles.historyItem}>
              <Text style={styles.historyTitle}>{item.title}</Text>
              <Text style={styles.historyBody}>{item.body}</Text>
              <Text style={styles.historyDate}>{new Date(item.date).toLocaleString()}</Text>
            </View>
          )}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<Text style={styles.smallText}>No hay notificaciones aún.</Text>}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 14, backgroundColor: "#f7f9fc" },
  header: { fontSize: 22, fontWeight: "700", color: "#222", textAlign: "center" },
  card: {
    backgroundColor: "#fff",
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
    borderLeftWidth: 6,
    borderLeftColor: "#3498db",
  },
  cardTitle: { fontSize: 16, fontWeight: "600", marginBottom: 8 },
  permissionStatus: { fontSize: 15, fontWeight: "700", marginBottom: 6 },
  tokenText: { fontSize: 13, color: "#333", backgroundColor: "#f0f6ff", padding: 8, borderRadius: 8 },
  input: { backgroundColor: "#f2f6ff", padding: 8, borderRadius: 8, marginBottom: 8 },
  btn: {
    backgroundColor: "#2d7cff",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginTop: 6,
  },
  btnDanger: { backgroundColor: "#e74c3c" },
  btnText: { color: "#fff", fontWeight: "700", textAlign: "center" },
  smallText: { fontSize: 12, color: "#555", marginTop: 6 },
  historyItem: {
    backgroundColor: "#f9fbff",
    padding: 8,
    borderRadius: 8,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderLeftColor: "#bcdcff",
  },
  historyTitle: { fontWeight: "700" },
  historyBody: { fontSize: 13, color: "#333" },
  historyDate: { fontSize: 11, color: "#888", marginTop: 4 },
});
