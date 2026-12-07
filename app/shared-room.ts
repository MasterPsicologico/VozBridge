"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

export type SharedTranslation = {
  id: string;
  senderId: string;
  original: string;
  translated: string;
  source: string;
  target: string;
  final: boolean;
  sentAt: number;
};

type Presence = { peerId: string; label: string; role: "host" | "guest" };
type TurnState = { senderId: string; active: boolean; sentAt: number };

function makeCode() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => String(b % 10)).join("");
}

export function useSharedRoom(onTranslation: (message: SharedTranslation) => void, onTurnState: (active: boolean) => void) {
  const [code, setCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [status, setStatus] = useState<"off" | "connecting" | "connected" | "error">("off");
  const [peerCount, setPeerCount] = useState(0);
  const [roomError, setRoomError] = useState("");
  const [remoteSpeaking, setRemoteSpeaking] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const clientRef = useRef<SupabaseClient | null>(null);
  const peerId = useRef("");
  const onTranslationRef = useRef(onTranslation);
  const onTurnStateRef = useRef(onTurnState);
  const remoteLeaseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => { onTranslationRef.current = onTranslation; }, [onTranslation]);
  useEffect(() => { onTurnStateRef.current = onTurnState; }, [onTurnState]);

  const leave = useCallback(async () => {
    const channel = channelRef.current;
    channelRef.current = null;
    if (remoteLeaseRef.current) clearTimeout(remoteLeaseRef.current);
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    remoteLeaseRef.current = null;
    heartbeatRef.current = null;
    if (channel && clientRef.current) await clientRef.current.removeChannel(channel);
    setStatus("off");
    setPeerCount(0);
    setRemoteSpeaking(false);
    setCode("");
  }, []);

  const connect = useCallback(async (requestedCode: string, role: "host" | "guest") => {
    const normalized = requestedCode.replace(/\D/g, "").slice(0, 4);
    if (!/^\d{4}$/.test(normalized)) {
      setRoomError("El código debe tener exactamente 4 dígitos.");
      return;
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) {
      setRoomError("Falta configurar Supabase en Vercel. Añade NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
      return;
    }
    setRoomError("");
    setStatus("connecting");
    try {
      if (!peerId.current) peerId.current = crypto.randomUUID();
      const client = clientRef.current ?? createClient(url, key);
      clientRef.current = client;
      if (channelRef.current) await client.removeChannel(channelRef.current);
      const channel = client.channel("vozbridge-" + normalized, {
        config: {
          private: false,
          broadcast: { ack: false, self: false },
          presence: { key: peerId.current },
        },
      });
      channel
        .on("broadcast", { event: "translation" }, ({ payload }) => {
          const message = payload as SharedTranslation;
          if (message && message.senderId !== peerId.current && message.id && message.translated) {
            onTranslationRef.current(message);
          }
        })
        .on("broadcast", { event: "turn" }, ({ payload }) => {
          const turn = payload as TurnState;
          if (!turn || turn.senderId === peerId.current) return;
          // Stable peer-ID ordering resolves simultaneous starts; a short lease
          // recovers automatically if a device disconnects without sending "inactive".
          const hasPriority = turn.senderId.localeCompare(peerId.current) < 0;
          if (hasPriority) {
            if (remoteLeaseRef.current) clearTimeout(remoteLeaseRef.current);
            setRemoteSpeaking(turn.active);
            onTurnStateRef.current(turn.active);
            if (turn.active) {
              remoteLeaseRef.current = setTimeout(() => {
                setRemoteSpeaking(false);
                onTurnStateRef.current(false);
                remoteLeaseRef.current = null;
              }, 10000);
            } else {
              remoteLeaseRef.current = null;
            }
          }
        })
        .on("presence", { event: "sync" }, () => {
          setPeerCount(Object.keys(channel.presenceState()).length);
        });
      channelRef.current = channel;
      await new Promise<void>((resolve, reject) => {
        channel.subscribe((state, err) => {
          if (state === "SUBSCRIBED") resolve();
          if (state === "CHANNEL_ERROR" || state === "TIMED_OUT" || state === "CLOSED") {
            reject(err ?? new Error("No se pudo conectar a la sala."));
          }
        });
      });
      const presence: Presence = {
        peerId: peerId.current,
        label: role === "host" ? "Anfitrión" : "Invitado",
        role,
      };
      await channel.track(presence);
      setCode(normalized);
      setJoinCode(normalized);
      setRemoteSpeaking(false);
      setStatus("connected");
    } catch (error) {
      if (channelRef.current && clientRef.current) {
        await clientRef.current.removeChannel(channelRef.current);
        channelRef.current = null;
      }
      setStatus("error");
      setRoomError(error instanceof Error ? error.message : "No se pudo conectar a la sala.");
    }
  }, []);

  const createRoom = useCallback(() => {
    const newCode = makeCode();
    void connect(newCode, "host");
  }, [connect]);

  const joinRoom = useCallback((codeOverride?: string) => {
    void connect(codeOverride ?? joinCode, "guest");
  }, [connect, joinCode]);

  const sendTranslation = useCallback((message: Omit<SharedTranslation, "senderId" | "sentAt">) => {
    const channel = channelRef.current;
    if (!channel || status !== "connected" || !peerId.current) return;
    void channel.send({
      type: "broadcast",
      event: "translation",
      payload: { ...message, senderId: peerId.current, sentAt: Date.now() },
    });
  }, [status]);

  const sendTurnState = useCallback((active: boolean) => {
    const channel = channelRef.current;
    if (!channel || status !== "connected" || !peerId.current) return;
    const publish = () => {
      const current = channelRef.current;
      if (current && peerId.current) {
        void current.send({ type: "broadcast", event: "turn", payload: { senderId: peerId.current, active, sentAt: Date.now() } });
      }
    };
    publish();
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    heartbeatRef.current = null;
    if (active) {
      // Refresh the turn lease while speech recognition is active.
      heartbeatRef.current = setInterval(publish, 3000);
    } else {
      setRemoteSpeaking(false);
    }
  }, [status]);

  useEffect(() => () => {
    const channel = channelRef.current;
    if (remoteLeaseRef.current) clearTimeout(remoteLeaseRef.current);
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    if (channel && clientRef.current) void clientRef.current.removeChannel(channel);
  }, []);

  return { code, joinCode, setJoinCode, status, peerCount, roomError, remoteSpeaking, createRoom, joinRoom, leave, sendTranslation, sendTurnState };
}
