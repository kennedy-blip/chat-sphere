import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { joinRoom, selfId } from "trystero";
import { cn } from "./utils/cn";

type ThemeKey = "aurora" | "midnight" | "sunset" | "forest";
type WallpaperKey = "nebula" | "grid" | "stars" | "bloom";
type StatusKey = "Online" | "Busy" | "Chilling" | "Away";
type AttachmentMode = "normal" | "view-once";
type MessageKind = "text" | "media" | "gift" | "system";

type ReactionMap = Record<string, string[]>;
type RoomInstance = ReturnType<typeof joinRoom>;
type ActionSender = (data: unknown, targetPeers?: string | string[] | null, ...rest: unknown[]) => Promise<unknown>;

interface Presence {
  userId: string;
  name: string;
  status: StatusKey;
  color: string;
  lastSeen: number;
  joinedAt: number;
}

interface MediaAttachment {
  id: string;
  kind: "image" | "video";
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  mode: AttachmentMode;
}

interface GiftPayload {
  emoji: string;
  label: string;
}

interface ChatMessage {
  id: string;
  roomCode: string;
  roomName: string;
  kind: MessageKind;
  senderId: string;
  senderName: string;
  senderColor: string;
  timestamp: number;
  updatedAt: number;
  text?: string;
  attachment?: MediaAttachment;
  gift?: GiftPayload;
  reactions: ReactionMap;
}

interface ReactionPayload {
  messageId: string;
  reactions: ReactionMap;
  updatedAt: number;
}

interface SyncRequestPayload {
  requesterId: string;
}

interface SyncResponsePayload {
  requesterId: string;
  roomName: string;
  participants: Presence[];
  messages: ChatMessage[];
}

interface ThemeDefinition {
  label: string;
  page: string;
  panel: string;
  panelAlt: string;
  chip: string;
  accent: string;
  primary: string;
  secondary: string;
  tertiary: string;
}

interface FloatingEffect {
  id: string;
  emoji: string;
  left: number;
  size: number;
}

const TRYSTERO_CONFIG = {
  appId: "roomripple-live-p2p-2026",
};

const MAX_CAPACITY = 12;
const MAX_FILE_BYTES = 12 * 1024 * 1024;
const HEARTBEAT_MS = 3000;
const STALE_MEMBER_MS = 14000;
const SYNC_MESSAGE_LIMIT = 36;

const STATUS_OPTIONS: StatusKey[] = ["Online", "Busy", "Chilling", "Away"];
const EMOJI_PICKER = ["😀", "😂", "😍", "🥳", "😭", "🔥", "✨", "🎬", "🖼️", "🎁", "💬", "🌈"];
const REACTION_OPTIONS = ["❤️", "🔥", "😂", "😮", "👏", "🎉"];
const COLOR_POOL = [
  "#38bdf8",
  "#22d3ee",
  "#a78bfa",
  "#f472b6",
  "#fb7185",
  "#f59e0b",
  "#34d399",
  "#60a5fa",
  "#f97316",
  "#e879f9",
];

const GIFT_OPTIONS: GiftPayload[] = [
  { emoji: "🌹", label: "Rose" },
  { emoji: "💎", label: "Diamond" },
  { emoji: "🧸", label: "Bear" },
  { emoji: "🎂", label: "Cake" },
  { emoji: "⭐", label: "Star" },
  { emoji: "🍫", label: "Chocolate" },
];

const WALLPAPERS: Record<WallpaperKey, { label: string; emoji: string }> = {
  nebula: { label: "Nebula", emoji: "🌌" },
  grid: { label: "Neon Grid", emoji: "🟦" },
  stars: { label: "Starfield", emoji: "✨" },
  bloom: { label: "Bloom", emoji: "🌸" },
};

const THEMES: Record<ThemeKey, ThemeDefinition> = {
  aurora: {
    label: "Aurora",
    page: "from-slate-950 via-sky-950 to-indigo-950",
    panel: "border-white/15 bg-white/10 shadow-2xl shadow-sky-950/30",
    panelAlt: "border-white/10 bg-slate-950/40",
    chip: "border-cyan-300/20 bg-cyan-400/10 text-cyan-100",
    accent: "from-cyan-400 via-sky-400 to-violet-500",
    primary: "#22d3ee",
    secondary: "#60a5fa",
    tertiary: "#8b5cf6",
  },
  midnight: {
    label: "Midnight",
    page: "from-[#050816] via-[#090d25] to-[#120b2e]",
    panel: "border-white/15 bg-white/8 shadow-2xl shadow-indigo-950/35",
    panelAlt: "border-white/10 bg-[#060816]/70",
    chip: "border-indigo-300/20 bg-indigo-400/10 text-indigo-100",
    accent: "from-indigo-400 via-fuchsia-500 to-sky-400",
    primary: "#818cf8",
    secondary: "#e879f9",
    tertiary: "#38bdf8",
  },
  sunset: {
    label: "Sunset",
    page: "from-[#1a1023] via-[#41111f] to-[#120d26]",
    panel: "border-white/15 bg-white/10 shadow-2xl shadow-rose-950/25",
    panelAlt: "border-white/10 bg-[#140d1f]/70",
    chip: "border-orange-300/20 bg-orange-400/10 text-orange-50",
    accent: "from-amber-300 via-rose-400 to-fuchsia-500",
    primary: "#fb923c",
    secondary: "#f472b6",
    tertiary: "#facc15",
  },
  forest: {
    label: "Forest",
    page: "from-[#07140f] via-[#0b231d] to-[#102216]",
    panel: "border-white/15 bg-white/10 shadow-2xl shadow-emerald-950/25",
    panelAlt: "border-white/10 bg-[#07140f]/70",
    chip: "border-emerald-300/20 bg-emerald-400/10 text-emerald-50",
    accent: "from-emerald-300 via-teal-400 to-lime-300",
    primary: "#34d399",
    secondary: "#14b8a6",
    tertiary: "#a3e635",
  },
};

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

function createRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function formatTime(value: number) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const units = ["KB", "MB", "GB"];
  let size = bytes / 1024;
  let index = 0;

  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }

  const digits = size >= 10 ? 0 : 1;
  return `${size.toFixed(digits)} ${units[index]}`;
}

function sanitizeFileName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "room-export";
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string") {
        resolve(result);
        return;
      }
      reject(new Error("Could not read this file."));
    };

    reader.onerror = () => reject(new Error("Could not read this file."));
    reader.readAsDataURL(file);
  });
}

function mergeReactionMaps(current: ReactionMap, incoming: ReactionMap) {
  const merged: ReactionMap = { ...current };

  for (const [emoji, users] of Object.entries(incoming)) {
    merged[emoji] = Array.from(new Set(users));
  }

  return merged;
}

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const registry = new Map(current.map((message) => [message.id, message]));

  for (const next of incoming) {
    const existing = registry.get(next.id);

    if (!existing) {
      registry.set(next.id, next);
      continue;
    }

    if (next.updatedAt > existing.updatedAt) {
      registry.set(next.id, {
        ...existing,
        ...next,
        reactions: mergeReactionMaps(existing.reactions, next.reactions),
      });
      continue;
    }

    if (next.updatedAt === existing.updatedAt) {
      registry.set(next.id, {
        ...existing,
        ...next,
        reactions: mergeReactionMaps(existing.reactions, next.reactions),
      });
    }
  }

  return Array.from(registry.values()).sort((left, right) => left.timestamp - right.timestamp);
}

function mergeParticipants(current: Record<string, Presence>, incoming: Presence[]) {
  const next = { ...current };

  for (const member of incoming) {
    const existing = next[member.userId];

    if (!existing) {
      next[member.userId] = member;
      continue;
    }

    next[member.userId] = {
      ...existing,
      ...member,
      lastSeen: Math.max(existing.lastSeen, member.lastSeen),
      joinedAt: Math.min(existing.joinedAt, member.joinedAt),
    };
  }

  return next;
}

function createSystemMessage(id: string, text: string, roomCode: string, roomName: string, timestamp: number): ChatMessage {
  return {
    id,
    roomCode,
    roomName,
    kind: "system",
    senderId: "system",
    senderName: "System",
    senderColor: "#94a3b8",
    timestamp,
    updatedAt: timestamp,
    text,
    reactions: {},
  };
}

function downloadBlob(fileName: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadDataUrl(fileName: string, dataUrl: string) {
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function Avatar({ name, color, size = "md" }: { name: string; color: string; size?: "sm" | "md" }) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-2xl border border-white/10 font-semibold text-white shadow-lg shadow-black/30",
        size === "sm" ? "h-10 w-10 text-xs" : "h-12 w-12 text-sm",
      )}
      style={{
        background: `linear-gradient(135deg, ${color}, rgba(255,255,255,0.12))`,
      }}
    >
      {initials(name)}
    </div>
  );
}

function Backdrop({ wallpaper, theme }: { wallpaper: WallpaperKey; theme: ThemeDefinition }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className={cn("absolute inset-0 bg-gradient-to-br", theme.page)} />
      <div
        className="absolute inset-0 opacity-75"
        style={{
          background: `radial-gradient(circle at 10% 20%, ${theme.primary}44, transparent 25%), radial-gradient(circle at 85% 15%, ${theme.secondary}40, transparent 24%), radial-gradient(circle at 50% 85%, ${theme.tertiary}30, transparent 28%)`,
        }}
      />
      <div
        className="animate-drift-slow absolute -left-16 top-0 h-80 w-80 rounded-full blur-3xl"
        style={{ backgroundColor: `${theme.primary}30` }}
      />
      <div
        className="animate-drift-reverse absolute right-[-5rem] top-[15%] h-96 w-96 rounded-full blur-3xl"
        style={{ backgroundColor: `${theme.secondary}24` }}
      />
      <div
        className="animate-drift-slow absolute bottom-[-6rem] left-[25%] h-72 w-72 rounded-full blur-3xl"
        style={{ backgroundColor: `${theme.tertiary}26` }}
      />

      {wallpaper === "grid" && <div className="wallpaper-grid absolute inset-0 opacity-35" />}
      {wallpaper === "stars" && <div className="wallpaper-stars absolute inset-0 opacity-80" />}
      {wallpaper === "nebula" && <div className="wallpaper-nebula absolute inset-0 opacity-70" />}
      {wallpaper === "bloom" && (
        <>
          <div
            className="animate-pulse-soft absolute left-[12%] top-[26%] h-60 w-60 rounded-full blur-3xl"
            style={{ backgroundColor: `${theme.secondary}2e` }}
          />
          <div
            className="animate-pulse-soft absolute right-[12%] top-[20%] h-72 w-72 rounded-full blur-3xl"
            style={{ backgroundColor: `${theme.primary}25` }}
          />
          <div
            className="animate-pulse-soft absolute bottom-[8%] left-[40%] h-56 w-56 rounded-full blur-3xl"
            style={{ backgroundColor: `${theme.tertiary}20` }}
          />
        </>
      )}

      <div className="absolute inset-0 bg-black/25" />
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState<ThemeKey>("aurora");
  const [wallpaper, setWallpaper] = useState<WallpaperKey>("nebula");
  const [displayName, setDisplayName] = useState("");
  const [status, setStatus] = useState<StatusKey>("Online");
  const [roomNameInput, setRoomNameInput] = useState("");
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [roomName, setRoomName] = useState("");
  const [inRoom, setInRoom] = useState(false);
  const [participants, setParticipants] = useState<Record<string, Presence>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [composer, setComposer] = useState("");
  const [pendingAttachment, setPendingAttachment] = useState<MediaAttachment | null>(null);
  const [isPreparingMedia, setIsPreparingMedia] = useState(false);
  const [openedViewOnce, setOpenedViewOnce] = useState<Record<string, boolean>>({});
  const [activeMediaMessage, setActiveMediaMessage] = useState<ChatMessage | null>(null);
  const [effects, setEffects] = useState<FloatingEffect[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [meshStatus, setMeshStatus] = useState<"idle" | "connecting" | "live">("idle");

  const sessionId = useMemo(() => selfId || createId(), []);
  const selfColor = useMemo(() => COLOR_POOL[Math.floor(Math.random() * COLOR_POOL.length)], []);
  const activeTheme = THEMES[theme];

  const roomRef = useRef<RoomInstance | null>(null);
  const sendPresenceRef = useRef<ActionSender | null>(null);
  const sendChatRef = useRef<ActionSender | null>(null);
  const sendReactionRef = useRef<ActionSender | null>(null);
  const sendSyncRequestRef = useRef<ActionSender | null>(null);
  const sendSyncResponseRef = useRef<ActionSender | null>(null);
  const heartbeatRef = useRef<number | null>(null);
  const sweepRef = useRef<number | null>(null);
  const joinedAtRef = useRef<number>(0);
  const pendingJoinRef = useRef<Set<string>>(new Set());
  const messagesRef = useRef<ChatMessage[]>([]);
  const participantsRef = useRef<Record<string, Presence>>({});
  const roomNameRef = useRef("");
  const roomCodeRef = useRef("");
  const nameRef = useRef("Guest");
  const statusRef = useRef<StatusKey>("Online");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    roomNameRef.current = roomName;
  }, [roomName]);

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  useEffect(() => {
    nameRef.current = displayName.trim() || "Guest";
  }, [displayName]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  useEffect(() => {
    if (!activeMediaMessage) {
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [activeMediaMessage]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      roomRef.current?.leave();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  const participantList = useMemo(() => {
    return Object.values(participants).sort((left, right) => {
      if (left.userId === sessionId) {
        return -1;
      }
      if (right.userId === sessionId) {
        return 1;
      }
      if (left.joinedAt !== right.joinedAt) {
        return left.joinedAt - right.joinedAt;
      }
      return left.name.localeCompare(right.name);
    });
  }, [participants, sessionId]);

  const remotePeerCount = Math.max(0, participantList.length - 1);

  const spawnEffect = (emoji: string) => {
    const next: FloatingEffect = {
      id: createId(),
      emoji,
      left: Math.max(6, Math.min(88, 12 + Math.random() * 72)),
      size: 26 + Math.random() * 22,
    };

    setEffects((current) => [...current.slice(-10), next]);
    window.setTimeout(() => {
      setEffects((current) => current.filter((entry) => entry.id !== next.id));
    }, 2200);
  };

  const buildSelfPresence = (joinedAt: number): Presence => ({
    userId: sessionId,
    name: nameRef.current,
    status: statusRef.current,
    color: selfColor,
    lastSeen: Date.now(),
    joinedAt,
  });

  const disconnectRoom = () => {
    if (heartbeatRef.current) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }

    if (sweepRef.current) {
      window.clearInterval(sweepRef.current);
      sweepRef.current = null;
    }

    pendingJoinRef.current.clear();
    sendPresenceRef.current = null;
    sendChatRef.current = null;
    sendReactionRef.current = null;
    sendSyncRequestRef.current = null;
    sendSyncResponseRef.current = null;

    if (roomRef.current) {
      roomRef.current.leave();
      roomRef.current = null;
    }

    setMeshStatus("idle");
  };

  const leaveRoom = (reason?: string) => {
    disconnectRoom();
    setRoomCodeInput(roomCodeRef.current);
    setRoomNameInput(roomNameRef.current);
    setInRoom(false);
    setRoomCode("");
    setRoomName("");
    setParticipants({});
    setMessages([]);
    setComposer("");
    setPendingAttachment(null);
    setOpenedViewOnce({});
    setActiveMediaMessage(null);
    joinedAtRef.current = 0;

    if (reason) {
      setToast(reason);
    }
  };

  const announcePresence = (targetPeers: string | string[] | null = null) => {
    if (!sendPresenceRef.current || !roomCodeRef.current) {
      return;
    }

    const presence = buildSelfPresence(joinedAtRef.current || Date.now());
    setParticipants((current) => ({
      ...current,
      [sessionId]: presence,
    }));

    void sendPresenceRef.current(presence, targetPeers);
  };

  const broadcastSyncRequest = () => {
    if (!sendSyncRequestRef.current) {
      return;
    }

    void sendSyncRequestRef.current({ requesterId: sessionId }, null);
  };

  const sendSyncToPeer = (peerId: string) => {
    if (!sendSyncResponseRef.current) {
      return;
    }

    const participantsToShare = Object.values(participantsRef.current).filter(
      (member) => Date.now() - member.lastSeen < STALE_MEMBER_MS * 2,
    );

    void sendSyncResponseRef.current(
      {
        requesterId: peerId,
        roomName: roomNameRef.current,
        participants: participantsToShare,
        messages: messagesRef.current.slice(-SYNC_MESSAGE_LIMIT),
      },
      peerId,
    );
  };

  useEffect(() => {
    if (!inRoom || !roomCode) {
      return undefined;
    }

    const roomId = roomCode.toLowerCase();
    const room = joinRoom(TRYSTERO_CONFIG, roomId);
    roomRef.current = room;

    const [sendPresence, getPresence] = room.makeAction("presence");
    const [sendChat, getChat] = room.makeAction("chat");
    const [sendReaction, getReaction] = room.makeAction("reaction");
    const [sendSyncRequest, getSyncRequest] = room.makeAction("sync-request");
    const [sendSyncResponse, getSyncResponse] = room.makeAction("sync-response");

    sendPresenceRef.current = sendPresence as ActionSender;
    sendChatRef.current = sendChat as ActionSender;
    sendReactionRef.current = sendReaction as ActionSender;
    sendSyncRequestRef.current = sendSyncRequest as ActionSender;
    sendSyncResponseRef.current = sendSyncResponse as ActionSender;

    const joinedAt = Date.now();
    joinedAtRef.current = joinedAt;
    setMeshStatus("connecting");

    const selfPresence = buildSelfPresence(joinedAt);
    setParticipants({ [sessionId]: selfPresence });
    setMessages((previous) =>
      mergeMessages(previous, [
        createSystemMessage(
          `self-join:${sessionId}:${joinedAt}`,
          `${selfPresence.name} entered ${roomNameRef.current || `Room ${roomCodeRef.current}`}. This room is live peer-to-peer and disappears after everyone leaves.`,
          roomCodeRef.current,
          roomNameRef.current || `Room ${roomCodeRef.current}`,
          joinedAt,
        ),
      ]),
    );

    room.onPeerJoin((peerId) => {
      pendingJoinRef.current.add(peerId);
      setMeshStatus("live");
      announcePresence(peerId);
      window.setTimeout(() => sendSyncToPeer(peerId), 200);
    });

    room.onPeerLeave((peerId) => {
      const member = participantsRef.current[peerId];
      const timestamp = Date.now();

      setParticipants((current) => {
        if (!current[peerId]) {
          return current;
        }

        const next = { ...current };
        delete next[peerId];
        return next;
      });

      if (member) {
        setMessages((previous) =>
          mergeMessages(previous, [
            createSystemMessage(
              `leave:${peerId}:${timestamp}`,
              `${member.name} left the room. When everyone exits, the room memory is gone.`,
              roomCodeRef.current,
              roomNameRef.current,
              timestamp,
            ),
          ]),
        );
      }

      const activePeers = Object.keys(room.getPeers()).length;
      setMeshStatus(activePeers > 0 ? "live" : "connecting");
    });

    getPresence((incoming, peerId) => {
      if (!incoming || peerId === sessionId || typeof incoming !== "object" || Array.isArray(incoming)) {
        return;
      }

      const payload = incoming as unknown as Presence;
      const normalized: Presence = {
        ...payload,
        userId: peerId,
        lastSeen: Date.now(),
      };

      const shouldAnnounceJoin = pendingJoinRef.current.has(peerId) && !participantsRef.current[peerId];
      if (shouldAnnounceJoin) {
        pendingJoinRef.current.delete(peerId);
      }

      setParticipants((current) => mergeParticipants(current, [normalized]));
      setMeshStatus("live");

      if (shouldAnnounceJoin) {
        setMessages((previous) =>
          mergeMessages(previous, [
            createSystemMessage(
              `join:${peerId}:${normalized.joinedAt}`,
              `${normalized.name} joined the room.`,
              roomCodeRef.current,
              roomNameRef.current,
              normalized.joinedAt,
            ),
          ]),
        );
      }
    });

    getChat((incoming) => {
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        return;
      }

      const message = incoming as unknown as ChatMessage;
      setMessages((previous) => mergeMessages(previous, [message]));
      setMeshStatus("live");

      if (message.kind === "gift" && message.gift) {
        spawnEffect(message.gift.emoji);
      }
    });

    getReaction((incoming) => {
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        return;
      }

      const payload = incoming as unknown as ReactionPayload;
      setMessages((previous) =>
        previous.map((message) => {
          if (message.id !== payload.messageId || payload.updatedAt < message.updatedAt) {
            return message;
          }

          return {
            ...message,
            reactions: payload.reactions,
            updatedAt: payload.updatedAt,
          };
        }),
      );
    });

    getSyncRequest((incoming, peerId) => {
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        return;
      }

      const payload = incoming as unknown as SyncRequestPayload;
      if (payload.requesterId === sessionId) {
        return;
      }

      sendSyncToPeer(payload.requesterId || peerId);
    });

    getSyncResponse((incoming) => {
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        return;
      }

      const payload = incoming as unknown as SyncResponsePayload;
      if (payload.requesterId !== sessionId) {
        return;
      }

      if (payload.roomName) {
        setRoomName(payload.roomName);
      }

      const now = Date.now();
      const remoteParticipants = payload.participants
        .filter((member: Presence) => member.userId !== sessionId)
        .map((member: Presence) => ({
          ...member,
          lastSeen: now,
        }));

      if (remoteParticipants.length > 0) {
        setParticipants((current) => mergeParticipants(current, remoteParticipants));
        setMeshStatus("live");
      }

      if (payload.messages.length > 0) {
        setMessages((previous) => mergeMessages(previous, payload.messages));
      }
    });

    announcePresence(null);
    broadcastSyncRequest();

    heartbeatRef.current = window.setInterval(() => {
      announcePresence(null);
      const activePeers = Object.keys(room.getPeers()).length;
      setMeshStatus(activePeers > 0 ? "live" : "connecting");
    }, HEARTBEAT_MS);

    sweepRef.current = window.setInterval(() => {
      const now = Date.now();
      setParticipants((current) => {
        const expired = Object.values(current).filter(
          (member) => member.userId !== sessionId && now - member.lastSeen > STALE_MEMBER_MS,
        );

        if (!expired.length) {
          return current;
        }

        const next = { ...current };
        expired.forEach((member) => {
          delete next[member.userId];
        });

        setMessages((previous) =>
          mergeMessages(
            previous,
            expired.map((member) =>
              createSystemMessage(
                `stale:${member.userId}:${now}`,
                `${member.name} went offline.`,
                roomCodeRef.current,
                roomNameRef.current,
                now,
              ),
            ),
          ),
        );

        return next;
      });
    }, 4000);

    return () => {
      disconnectRoom();
    };
  }, [inRoom, roomCode, sessionId]);

  useEffect(() => {
    if (!inRoom || !roomCode) {
      return;
    }

    announcePresence(null);
  }, [displayName, status, inRoom, roomCode]);

  useEffect(() => {
    if (!inRoom) {
      return;
    }

    const ordered = Object.values(participants).sort((left, right) => {
      if (left.joinedAt !== right.joinedAt) {
        return left.joinedAt - right.joinedAt;
      }
      return left.userId.localeCompare(right.userId);
    });

    const selfIndex = ordered.findIndex((member) => member.userId === sessionId);
    if (selfIndex >= MAX_CAPACITY) {
      leaveRoom("That room is full. The member limit is 12.");
    }
  }, [participants, inRoom, sessionId]);

  const enterRoom = (nextCode: string, nextName: string) => {
    const normalizedCode = nextCode.replace(/[^a-z0-9]/gi, "").toUpperCase();

    if (normalizedCode.length < 4) {
      setToast("Use a valid room code with at least 4 characters.");
      return;
    }

    setRoomCode(normalizedCode);
    setRoomName(nextName.trim() || `Room ${normalizedCode}`);
    setRoomCodeInput(normalizedCode);
    setMessages([]);
    setParticipants({});
    setComposer("");
    setPendingAttachment(null);
    setOpenedViewOnce({});
    setActiveMediaMessage(null);
    setMeshStatus("connecting");
    setInRoom(true);
  };

  const handleCreateRoom = () => {
    const freshCode = createRoomCode();
    enterRoom(freshCode, roomNameInput || "Private Room");
    setToast(`Created live room ${freshCode}. Share the code so others can join.`);
  };

  const handleJoinRoom = () => {
    enterRoom(roomCodeInput, roomNameInput || `Room ${roomCodeInput.trim().toUpperCase()}`);
  };

  const sendMessage = () => {
    if (!inRoom || !roomCode) {
      return;
    }

    const text = composer.trim();
    if (!text && !pendingAttachment) {
      return;
    }

    const timestamp = Date.now();
    const message: ChatMessage = {
      id: createId(),
      roomCode,
      roomName,
      kind: pendingAttachment ? "media" : "text",
      senderId: sessionId,
      senderName: nameRef.current,
      senderColor: selfColor,
      timestamp,
      updatedAt: timestamp,
      text: text || undefined,
      attachment: pendingAttachment ? { ...pendingAttachment } : undefined,
      reactions: {},
    };

    setMessages((previous) => mergeMessages(previous, [message]));
    void sendChatRef.current?.(message, null);

    if (pendingAttachment) {
      spawnEffect(pendingAttachment.kind === "image" ? "🖼️" : "🎬");
    }

    setComposer("");
    setPendingAttachment(null);
  };

  const sendGift = (gift: GiftPayload) => {
    if (!inRoom || !roomCode) {
      return;
    }

    const note = composer.trim();
    const timestamp = Date.now();
    const message: ChatMessage = {
      id: createId(),
      roomCode,
      roomName,
      kind: "gift",
      senderId: sessionId,
      senderName: nameRef.current,
      senderColor: selfColor,
      timestamp,
      updatedAt: timestamp,
      text: note || undefined,
      gift,
      reactions: {},
    };

    setMessages((previous) => mergeMessages(previous, [message]));
    void sendChatRef.current?.(message, null);
    spawnEffect(gift.emoji);
    setComposer("");
  };

  const handleReaction = (messageId: string, emoji: string) => {
    const target = messagesRef.current.find((message) => message.id === messageId);
    if (!target || target.kind === "system") {
      return;
    }

    const currentUsers = target.reactions[emoji] ?? [];
    const hasReacted = currentUsers.includes(sessionId);
    const nextUsers = hasReacted
      ? currentUsers.filter((userId) => userId !== sessionId)
      : [...currentUsers, sessionId];

    const nextReactions: ReactionMap = {
      ...target.reactions,
      [emoji]: nextUsers,
    };

    if (!nextUsers.length) {
      delete nextReactions[emoji];
    }

    const updatedAt = Date.now();

    setMessages((previous) =>
      previous.map((message) =>
        message.id === messageId
          ? {
              ...message,
              reactions: nextReactions,
              updatedAt,
            }
          : message,
      ),
    );

    void sendReactionRef.current?.(
      {
        messageId,
        reactions: nextReactions,
        updatedAt,
      },
      null,
    );

    spawnEffect(emoji);
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  };

  const handleMediaChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
      setToast("Only images and videos can be shared in the room.");
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setToast("For smooth live transfer, keep media under 12 MB.");
      return;
    }

    setIsPreparingMedia(true);

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setPendingAttachment({
        id: createId(),
        kind: file.type.startsWith("image/") ? "image" : "video",
        name: file.name,
        mimeType: file.type,
        size: file.size,
        dataUrl,
        mode: pendingAttachment?.mode ?? "normal",
      });
      setToast(`${file.name} is ready to send live.`);
    } catch {
      setToast("Could not prepare that file. Try another image or video.");
    } finally {
      setIsPreparingMedia(false);
    }
  };

  const togglePendingViewOnce = () => {
    setPendingAttachment((current) => {
      if (!current) {
        setToast("Choose an image or video first, then toggle view-once.");
        return current;
      }

      return {
        ...current,
        mode: current.mode === "normal" ? "view-once" : "normal",
      };
    });
  };

  const openMediaViewer = (message: ChatMessage) => {
    if (!message.attachment) {
      return;
    }

    if (message.attachment.mode === "view-once" && message.senderId !== sessionId) {
      setOpenedViewOnce((current) => ({ ...current, [message.id]: true }));
    }

    setActiveMediaMessage(message);
  };

  const copyRoomCode = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(roomCode);
        setToast("Room code copied.");
        return;
      }
    } catch {
      // fall through
    }

    setToast("Copy is unavailable here. You can still share the visible room code.");
  };

  const exportConversation = () => {
    if (!messages.length) {
      setToast("There is nothing to export yet.");
      return;
    }

    const payload = {
      app: "RoomRipple Live",
      exportedAt: new Date().toISOString(),
      room: {
        code: roomCode,
        name: roomName,
        maxCapacity: MAX_CAPACITY,
        ephemeral: true,
        transport: "peer-to-peer via Trystero/WebRTC",
      },
      participants: participantList.map((member) => ({
        name: member.name,
        status: member.status,
        joinedAt: new Date(member.joinedAt).toISOString(),
      })),
      messages: messages.map((message) => ({
        ...message,
        timestampIso: new Date(message.timestamp).toISOString(),
        updatedAtIso: new Date(message.updatedAt).toISOString(),
      })),
    };

    downloadBlob(
      `${sanitizeFileName(roomName || roomCode)}-conversation.json`,
      JSON.stringify(payload, null, 2),
      "application/json",
    );
    setToast("Conversation downloaded as JSON.");
  };

  const featureCards = [
    {
      title: "Actually live after deploy",
      body: "Users on different browsers and devices can join the same code and chat in realtime through peer-to-peer networking.",
    },
    {
      title: "Ephemeral by design",
      body: "No database, no account wall, and no room history after the last member leaves.",
    },
    {
      title: "Rich sharing",
      body: "Send text, images, videos, gifts, reactions, and optional view-once moments with export when wanted.",
    },
  ];

  return (
    <div className="relative min-h-screen overflow-hidden text-white">
      <Backdrop wallpaper={wallpaper} theme={activeTheme} />

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {effects.map((effect) => (
          <span
            key={effect.id}
            className="floating-effect absolute bottom-6"
            style={{
              left: `${effect.left}%`,
              fontSize: `${effect.size}px`,
            }}
          >
            {effect.emoji}
          </span>
        ))}
      </div>

      <div className="relative z-10 mx-auto min-h-screen max-w-7xl p-4 sm:p-6 lg:p-8">
        {!inRoom ? (
          <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr] xl:items-start">
            <section className={cn("rounded-[2rem] border p-6 backdrop-blur-2xl sm:p-8", activeTheme.panel)}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-2xl shadow-lg shadow-black/30 ring-1 ring-white/10">
                  💬
                </div>
                <div>
                  <p className="text-sm uppercase tracking-[0.3em] text-white/60">live ephemeral room messenger</p>
                  <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">RoomRipple Live</h1>
                </div>
              </div>

              <div className="mt-6 max-w-2xl space-y-4 text-white/82">
                <p className="text-lg leading-8 text-white/80 sm:text-xl">
                  A stylish room-based messenger that works across deployed browsers: create unique room codes,
                  invite others instantly, see live presence, send reactions, share image and video moments, and keep
                  everything memory-only.
                </p>
                <div className={cn("inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm", activeTheme.chip)}>
                  <span className="text-base">🔒</span>
                  Peer-to-peer room data stays transient and disappears after users leave.
                </div>
              </div>

              <div className="mt-8 grid gap-4 md:grid-cols-3">
                {featureCards.map((card) => (
                  <article
                    key={card.title}
                    className={cn(
                      "rounded-3xl border p-5 backdrop-blur-xl transition duration-300 hover:-translate-y-1",
                      activeTheme.panelAlt,
                    )}
                  >
                    <h2 className="text-lg font-semibold text-white">{card.title}</h2>
                    <p className="mt-2 text-sm leading-6 text-white/65">{card.body}</p>
                  </article>
                ))}
              </div>

              <div className="mt-8 grid gap-4 lg:grid-cols-2">
                <div className={cn("rounded-3xl border p-5", activeTheme.panelAlt)}>
                  <h3 className="text-sm font-semibold uppercase tracking-[0.25em] text-white/60">themes</h3>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(Object.entries(THEMES) as [ThemeKey, ThemeDefinition][]).map(([key, value]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setTheme(key)}
                        className={cn(
                          "rounded-2xl border px-4 py-2 text-sm transition hover:scale-[1.02]",
                          theme === key
                            ? "border-white/30 bg-white/16 text-white"
                            : "border-white/10 bg-white/6 text-white/70 hover:bg-white/10",
                        )}
                      >
                        {value.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={cn("rounded-3xl border p-5", activeTheme.panelAlt)}>
                  <h3 className="text-sm font-semibold uppercase tracking-[0.25em] text-white/60">live wallpapers</h3>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(Object.entries(WALLPAPERS) as [WallpaperKey, { label: string; emoji: string }][]).map(
                      ([key, value]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setWallpaper(key)}
                          className={cn(
                            "rounded-2xl border px-4 py-2 text-sm transition hover:scale-[1.02]",
                            wallpaper === key
                              ? "border-white/30 bg-white/16 text-white"
                              : "border-white/10 bg-white/6 text-white/70 hover:bg-white/10",
                          )}
                        >
                          <span className="mr-2">{value.emoji}</span>
                          {value.label}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              </div>
            </section>

            <section className={cn("rounded-[2rem] border p-6 backdrop-blur-2xl sm:p-8", activeTheme.panel)}>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm uppercase tracking-[0.25em] text-white/60">launch a live room</p>
                  <h2 className="mt-1 text-2xl font-semibold">Create or join instantly</h2>
                </div>
                <div className={cn("rounded-2xl border px-4 py-2 text-sm", activeTheme.chip)}>Max {MAX_CAPACITY}</div>
              </div>

              <div className="mt-6 space-y-5">
                <div>
                  <label className="mb-2 block text-sm text-white/70">Display name</label>
                  <input
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="Nova, Maya, Alex..."
                    className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-white/25 focus:bg-black/30"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm text-white/70">Status</label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {STATUS_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setStatus(option)}
                        className={cn(
                          "rounded-2xl border px-3 py-3 text-sm transition",
                          status === option
                            ? "border-white/30 bg-white/16 text-white"
                            : "border-white/10 bg-white/6 text-white/70 hover:bg-white/10",
                        )}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm text-white/70">Room name</label>
                  <input
                    value={roomNameInput}
                    onChange={(event) => setRoomNameInput(event.target.value)}
                    placeholder="Weekend Lounge, Team Sync, Movie Night..."
                    className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none transition placeholder:text-white/35 focus:border-white/25 focus:bg-black/30"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleCreateRoom}
                    className={cn(
                      "rounded-2xl bg-gradient-to-r px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg transition hover:scale-[1.01]",
                      activeTheme.accent,
                    )}
                  >
                    Create room code
                  </button>

                  <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white/70">
                    Codes are shareable instantly after deploy.
                  </div>
                </div>

                <div className="relative py-1 text-center text-xs uppercase tracking-[0.35em] text-white/35">
                  <span className="bg-transparent px-4">or join with a code</span>
                </div>

                <div>
                  <label className="mb-2 block text-sm text-white/70">Room code</label>
                  <input
                    value={roomCodeInput}
                    onChange={(event) => setRoomCodeInput(event.target.value.toUpperCase())}
                    placeholder="AB12CD"
                    className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-center text-lg uppercase tracking-[0.35em] text-white outline-none transition placeholder:text-white/35 focus:border-white/25 focus:bg-black/30"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleJoinRoom}
                  className="w-full rounded-2xl border border-white/15 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                >
                  Join room
                </button>
              </div>

              <div className="mt-6 rounded-3xl border border-emerald-300/15 bg-emerald-400/8 p-4 text-sm leading-6 text-emerald-50/90">
                <p className="font-semibold">This version is functional for real users</p>
                <p className="mt-1 text-emerald-50/75">
                  After deployment, different users can join the same room code for live peer-to-peer chat, presence,
                  reactions, gifts, image/video sharing, view-once media, exports, animated wallpapers, and theme
                  changes.
                </p>
              </div>
            </section>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
            <aside className="space-y-4">
              <section className={cn("rounded-[2rem] border p-5 backdrop-blur-2xl", activeTheme.panel)}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm uppercase tracking-[0.25em] text-white/55">current room</p>
                    <h1 className="mt-1 text-2xl font-semibold tracking-tight">{roomName}</h1>
                    <p className="mt-2 text-sm text-white/60">Code: {roomCode}</p>
                  </div>
                  <div className={cn("rounded-2xl border px-3 py-2 text-sm", activeTheme.chip)}>
                    {participantList.length}/{MAX_CAPACITY}
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                  <div className={cn("rounded-2xl border p-4", activeTheme.panelAlt)}>
                    <p className="text-white/55">Room status</p>
                    <p className="mt-2 text-lg font-semibold text-white">
                      {participantList.length >= MAX_CAPACITY ? "Full" : "Open"}
                    </p>
                  </div>
                  <div className={cn("rounded-2xl border p-4", activeTheme.panelAlt)}>
                    <p className="text-white/55">Mesh status</p>
                    <p className="mt-2 flex items-center gap-2 text-lg font-semibold text-white">
                      <span className={cn("h-2.5 w-2.5 rounded-full", meshStatus === "live" ? "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" : "bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.7)]")} />
                      {meshStatus === "live" ? "Live" : meshStatus === "connecting" ? "Connecting" : "Idle"}
                    </p>
                  </div>
                </div>

                <div className="mt-5 rounded-2xl border border-white/10 bg-black/15 p-4 text-sm text-white/70">
                  <p>
                    <span className="font-semibold text-white/90">P2P mesh:</span> {remotePeerCount} remote
                    {remotePeerCount === 1 ? " user" : " users"} connected.
                  </p>
                  <p className="mt-2 text-white/55">Messages are exchanged directly between room members and are not stored by this app.</p>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={copyRoomCode}
                    className="rounded-2xl border border-white/10 bg-white/8 px-4 py-2 text-sm text-white/75 transition hover:bg-white/12"
                  >
                    Copy code
                  </button>
                  <button
                    type="button"
                    onClick={exportConversation}
                    className="rounded-2xl border border-white/10 bg-white/8 px-4 py-2 text-sm text-white/75 transition hover:bg-white/12"
                  >
                    Export chat
                  </button>
                  <button
                    type="button"
                    onClick={() => leaveRoom("You left the room. Local room state was cleared.")}
                    className="rounded-2xl border border-rose-300/15 bg-rose-400/10 px-4 py-2 text-sm text-rose-50 transition hover:bg-rose-400/15"
                  >
                    Leave room
                  </button>
                </div>
              </section>

              <section className={cn("rounded-[2rem] border p-5 backdrop-blur-2xl", activeTheme.panel)}>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm uppercase tracking-[0.25em] text-white/55">members</p>
                    <h2 className="mt-1 text-xl font-semibold">Live presence</h2>
                  </div>
                  <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-medium text-emerald-100">
                    {participantList.length} active
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {participantList.map((member) => (
                    <div
                      key={member.userId}
                      className={cn("flex items-center gap-3 rounded-2xl border p-3", activeTheme.panelAlt)}
                    >
                      <Avatar name={member.name} color={member.color} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-medium text-white">
                            {member.userId === sessionId ? `${member.name} (you)` : member.name}
                          </p>
                          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
                        </div>
                        <p className="text-sm text-white/55">{member.status}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className={cn("rounded-[2rem] border p-5 backdrop-blur-2xl", activeTheme.panel)}>
                <h2 className="text-sm font-semibold uppercase tracking-[0.25em] text-white/55">appearance</h2>
                <div className="mt-4 space-y-4">
                  <div>
                    <p className="mb-2 text-sm text-white/70">Theme</p>
                    <div className="flex flex-wrap gap-2">
                      {(Object.entries(THEMES) as [ThemeKey, ThemeDefinition][]).map(([key, value]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setTheme(key)}
                          className={cn(
                            "rounded-2xl border px-3 py-2 text-sm transition",
                            theme === key
                              ? "border-white/30 bg-white/16 text-white"
                              : "border-white/10 bg-white/6 text-white/70 hover:bg-white/10",
                          )}
                        >
                          {value.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-sm text-white/70">Wallpaper</p>
                    <div className="flex flex-wrap gap-2">
                      {(Object.entries(WALLPAPERS) as [WallpaperKey, { label: string; emoji: string }][]).map(
                        ([key, value]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setWallpaper(key)}
                            className={cn(
                              "rounded-2xl border px-3 py-2 text-sm transition",
                              wallpaper === key
                                ? "border-white/30 bg-white/16 text-white"
                                : "border-white/10 bg-white/6 text-white/70 hover:bg-white/10",
                            )}
                          >
                            <span className="mr-2">{value.emoji}</span>
                            {value.label}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </aside>

            <section className={cn("flex min-h-[78vh] flex-col rounded-[2rem] border backdrop-blur-2xl", activeTheme.panel)}>
              <div className="border-b border-white/10 px-4 py-4 sm:px-6">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-sm uppercase tracking-[0.25em] text-white/55">ephemeral conversation</p>
                    <h2 className="mt-1 text-2xl font-semibold">Realtime room feed</h2>
                  </div>
                  <div className="flex flex-wrap gap-2 text-sm text-white/65">
                    <div className={cn("rounded-full border px-3 py-1.5", activeTheme.chip)}>P2P live</div>
                    <div className="rounded-full border border-white/10 bg-white/8 px-3 py-1.5">Images + videos + gifts</div>
                    <div className="rounded-full border border-white/10 bg-white/8 px-3 py-1.5">View-once ready</div>
                  </div>
                </div>
              </div>

              <div className="hide-scrollbar flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                {messages.length === 0 ? (
                  <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-[2rem] border border-dashed border-white/10 bg-black/10 p-8 text-center">
                    <div className="text-5xl">💫</div>
                    <h3 className="mt-4 text-2xl font-semibold">The room is live</h3>
                    <p className="mt-3 max-w-xl text-sm leading-7 text-white/60 sm:text-base">
                      Send your first message, drop a photo or video, try a gift, react with emojis, or share a
                      one-time view clip. Everything here stays in-memory only while peers are connected.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {messages.map((message) => {
                      if (message.kind === "system") {
                        return (
                          <div key={message.id} className="flex justify-center">
                            <div className="rounded-full border border-white/10 bg-white/8 px-4 py-2 text-center text-xs text-white/55 backdrop-blur-xl">
                              {message.text}
                            </div>
                          </div>
                        );
                      }

                      const mine = message.senderId === sessionId;
                      const hasAttachment = Boolean(message.attachment);
                      const hasGift = Boolean(message.gift);
                      const blockedViewOnce =
                        message.attachment?.mode === "view-once" &&
                        message.senderId !== sessionId &&
                        openedViewOnce[message.id];

                      return (
                        <div key={message.id} className={cn("flex gap-3", mine ? "justify-end" : "justify-start")}>
                          {!mine && <Avatar name={message.senderName} color={message.senderColor} />}

                          <div className="group max-w-[min(100%,46rem)]">
                            <div
                              className={cn(
                                "message-card rounded-[1.75rem] border px-4 py-3 shadow-2xl shadow-black/25",
                                mine
                                  ? "border-white/15 bg-white/14 text-white"
                                  : "border-white/10 bg-slate-950/42 text-white/95",
                              )}
                            >
                              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/55">
                                <span className="font-semibold text-white/85">{mine ? "You" : message.senderName}</span>
                                <span>{formatTime(message.timestamp)}</span>
                                {message.attachment?.mode === "view-once" && (
                                  <span className="rounded-full border border-amber-300/20 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-100">
                                    view once
                                  </span>
                                )}
                              </div>

                              {message.text && <p className="whitespace-pre-wrap leading-7 text-white/90">{message.text}</p>}

                              {hasGift && message.gift && (
                                <div className="mt-3 rounded-[1.5rem] border border-white/10 bg-black/15 p-4 text-center">
                                  <div className="text-5xl leading-none">{message.gift.emoji}</div>
                                  <div className="mt-3 text-lg font-semibold">{message.gift.label} gift</div>
                                  <p className="mt-1 text-sm text-white/60">A playful room gift with live animation.</p>
                                </div>
                              )}

                              {hasAttachment && message.attachment && (
                                <div className="mt-3 overflow-hidden rounded-[1.5rem] border border-white/10 bg-black/20">
                                  {blockedViewOnce ? (
                                    <div className="flex min-h-44 flex-col items-center justify-center px-5 py-8 text-center">
                                      <div className="text-4xl">👁️</div>
                                      <p className="mt-3 font-medium">This view-once media has already been opened.</p>
                                      <p className="mt-1 text-sm text-white/55">It stays hidden for you after the first view.</p>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openMediaViewer(message)}
                                      className="block w-full text-left"
                                    >
                                      {message.attachment.kind === "image" ? (
                                        <img
                                          src={message.attachment.dataUrl}
                                          alt={message.attachment.name}
                                          className="max-h-[26rem] w-full object-cover"
                                        />
                                      ) : (
                                        <video
                                          src={message.attachment.dataUrl}
                                          className="max-h-[26rem] w-full object-cover"
                                          muted
                                          playsInline
                                          preload="metadata"
                                        />
                                      )}
                                    </button>
                                  )}

                                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-white/60">
                                    <div>
                                      <p className="font-medium text-white/80">{message.attachment.name}</p>
                                      <p>
                                        {message.attachment.kind === "image" ? "Image" : "Video"} • {formatBytes(message.attachment.size)}
                                      </p>
                                    </div>
                                    {message.attachment.mode === "normal" && (
                                      <button
                                        type="button"
                                        onClick={() => downloadDataUrl(message.attachment!.name, message.attachment!.dataUrl)}
                                        className="rounded-full border border-white/10 bg-white/8 px-3 py-1.5 text-xs text-white/70 transition hover:bg-white/12"
                                      >
                                        Download media
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}

                              {Object.keys(message.reactions).length > 0 && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                  {Object.entries(message.reactions).map(([emoji, users]) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => handleReaction(message.id, emoji)}
                                      className={cn(
                                        "rounded-full border px-2.5 py-1 text-xs transition",
                                        users.includes(sessionId)
                                          ? "border-white/20 bg-white/15 text-white"
                                          : "border-white/10 bg-white/6 text-white/70 hover:bg-white/10",
                                      )}
                                    >
                                      {emoji} {users.length}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="mt-2 flex flex-wrap gap-1 opacity-80 transition group-hover:opacity-100">
                              {REACTION_OPTIONS.map((emoji) => (
                                <button
                                  key={`${message.id}-${emoji}`}
                                  type="button"
                                  onClick={() => handleReaction(message.id, emoji)}
                                  className="rounded-full border border-white/8 bg-white/6 px-2.5 py-1 text-xs text-white/70 transition hover:border-white/15 hover:bg-white/10"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          </div>

                          {mine && <Avatar name={message.senderName} color={message.senderColor} />}
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              <div className="border-t border-white/10 px-4 py-4 sm:px-6">
                <div className="mb-4 flex flex-wrap gap-2">
                  {EMOJI_PICKER.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setComposer((current) => `${current}${emoji}`)}
                      className="rounded-2xl border border-white/10 bg-white/8 px-3 py-2 text-sm transition hover:bg-white/12"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                <div className="mb-4 flex flex-wrap gap-2">
                  {GIFT_OPTIONS.map((gift) => (
                    <button
                      key={gift.label}
                      type="button"
                      onClick={() => sendGift(gift)}
                      className="rounded-2xl border border-white/10 bg-white/8 px-3 py-2 text-sm text-white/80 transition hover:bg-white/12"
                    >
                      <span className="mr-2">{gift.emoji}</span>
                      {gift.label}
                    </button>
                  ))}
                </div>

                {pendingAttachment && (
                  <div className="mb-4 rounded-[1.5rem] border border-white/10 bg-black/20 p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">{pendingAttachment.name}</p>
                        <p className="mt-1 text-sm text-white/55">
                          {pendingAttachment.kind === "image" ? "Image" : "Video"} • {formatBytes(pendingAttachment.size)}
                          {pendingAttachment.mode === "view-once" ? " • view once" : " • reusable"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={togglePendingViewOnce}
                          className={cn(
                            "rounded-2xl border px-3 py-2 text-sm transition",
                            pendingAttachment.mode === "view-once"
                              ? "border-amber-300/20 bg-amber-400/10 text-amber-100"
                              : "border-white/10 bg-white/8 text-white/75 hover:bg-white/12",
                          )}
                        >
                          {pendingAttachment.mode === "view-once" ? "Disable view-once" : "Enable view-once"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingAttachment(null)}
                          className="rounded-2xl border border-white/10 bg-white/8 px-3 py-2 text-sm text-white/75 transition hover:bg-white/12"
                        >
                          Remove media
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
                  <div className="rounded-[1.75rem] border border-white/10 bg-black/20 p-3">
                    <textarea
                      value={composer}
                      onChange={(event) => setComposer(event.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      placeholder="Type a live message, add emojis, or pair text with media..."
                      rows={4}
                      className="hide-scrollbar w-full resize-none bg-transparent px-2 py-2 text-white outline-none placeholder:text-white/35"
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-sm text-white/60">
                      <label className="cursor-pointer rounded-2xl border border-white/10 bg-white/8 px-3 py-2 transition hover:bg-white/12">
                        {isPreparingMedia ? "Preparing..." : "Add image/video"}
                        <input
                          type="file"
                          accept="image/*,video/*"
                          onChange={handleMediaChange}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={togglePendingViewOnce}
                        className="rounded-2xl border border-white/10 bg-white/8 px-3 py-2 transition hover:bg-white/12"
                      >
                        View-once
                      </button>
                      <span className="text-xs text-white/45">Up to 12 MB per file • downloads available for normal media</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={sendMessage}
                    className={cn(
                      "rounded-[1.75rem] bg-gradient-to-r px-6 py-4 text-sm font-semibold text-slate-950 shadow-lg transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50",
                      activeTheme.accent,
                    )}
                    disabled={!composer.trim() && !pendingAttachment}
                  >
                    Send message
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>

      {activeMediaMessage?.attachment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xl">
          <div className="relative w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/10 bg-black/55 shadow-2xl shadow-black/40">
            <button
              type="button"
              onClick={() => setActiveMediaMessage(null)}
              className="absolute right-4 top-4 z-10 rounded-full border border-white/10 bg-black/40 px-3 py-2 text-sm text-white/80 transition hover:bg-black/60"
            >
              Close
            </button>

            <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="flex min-h-[320px] items-center justify-center bg-black/45 p-4">
                {activeMediaMessage.attachment.kind === "image" ? (
                  <img
                    src={activeMediaMessage.attachment.dataUrl}
                    alt={activeMediaMessage.attachment.name}
                    className="max-h-[78vh] w-auto rounded-[1.5rem] object-contain"
                  />
                ) : (
                  <video
                    src={activeMediaMessage.attachment.dataUrl}
                    className="max-h-[78vh] w-full rounded-[1.5rem] bg-black object-contain"
                    controls
                    autoPlay
                    playsInline
                  />
                )}
              </div>

              <div className="border-l border-white/10 p-6">
                <p className="text-sm uppercase tracking-[0.25em] text-white/45">media viewer</p>
                <h3 className="mt-2 text-xl font-semibold">{activeMediaMessage.attachment.name}</h3>
                <p className="mt-3 text-sm leading-6 text-white/60">
                  Shared by {activeMediaMessage.senderName} • {formatBytes(activeMediaMessage.attachment.size)}
                </p>
                {activeMediaMessage.text && (
                  <div className="mt-5 rounded-3xl border border-white/10 bg-white/6 p-4 text-sm leading-7 text-white/80">
                    {activeMediaMessage.text}
                  </div>
                )}
                <div className="mt-5 space-y-3">
                  {activeMediaMessage.attachment.mode === "normal" ? (
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(activeMediaMessage.attachment!.name, activeMediaMessage.attachment!.dataUrl)
                      }
                      className="w-full rounded-2xl border border-white/10 bg-white/8 px-4 py-3 text-sm text-white/80 transition hover:bg-white/12"
                    >
                      Download media
                    </button>
                  ) : (
                    <div className="rounded-2xl border border-amber-300/15 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                      View-once media is intentionally not downloadable here.
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveMediaMessage(null)}
                    className="w-full rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-white/70 transition hover:bg-black/40"
                  >
                    Back to chat
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 px-4">
          <div className="rounded-full border border-white/10 bg-slate-950/85 px-4 py-2 text-sm text-white/85 shadow-2xl shadow-black/35 backdrop-blur-xl">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}
