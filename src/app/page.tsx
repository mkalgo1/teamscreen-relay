"use client";

import { useEffect, useState, useRef, useCallback } from "react";

interface WorkerLocation {
  latitude: number;
  longitude: number;
  accuracy?: number;
  provider?: string;
  timestamp?: number;
}

interface WorkerInfo {
  workerId: string;
  name: string;
  department: string;
  hostname: string;
  platform?: "windows" | "android" | string;
  deviceType?: "desktop" | "phone" | string;
  status: "online" | "streaming" | "idle";
  screenResolution: string;
  lastPing: number;
  streamRequested?: boolean;
  guidanceMessage?: string;
  guidanceNotepadActive?: boolean;
  ip?: string;
  location?: WorkerLocation;
}

interface FileItem {
  name: string;
  path?: string;
  isDir: boolean;
  size: number;
  modified: number;
  driveTotal?: number;
  driveFree?: number;
  driveUsedPercent?: number;
  isRecycleBinItem?: boolean;
  originalPath?: string;
  isDrive?: boolean;
}

interface CustomerLog {
  id: string;
  workerId: string;
  workerName: string;
  type: "call" | "message";
  customerName: string;
  customerPhone: string;
  direction: "incoming" | "outgoing";
  status: "completed" | "missed" | "followup";
  duration?: string;
  notes?: string;
  timestamp: number;
}

export interface ActiveWindowItem {
  hwnd: number;
  title: string;
  appName: string;
  pid: number;
  memoryMb: number;
  isActive: boolean;
}

type TabView = "stream" | "files" | "apps" | "fleet" | "cs" | "gps";

const PRIMARY_DEFAULT_RELAY = "https://teamscreen-relay-mktradez.vercel.app";

export default function CEOAdminMiniApp() {
  // Navigation & Core State
  const [activeTab, setActiveTab] = useState<TabView>("stream");
  const [relayUrl, setRelayUrl] = useState<string>(PRIMARY_DEFAULT_RELAY);
  const [workers, setWorkers] = useState<WorkerInfo[]>([]);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [isTelegramWebApp, setIsTelegramWebApp] = useState(false);
  const [telegramUser, setTelegramUser] = useState<string | null>(null);

  // Live Screen State
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentFrame, setCurrentFrame] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const [frameDimensions, setFrameDimensions] = useState<{ w: number; h: number } | null>(null);
  const [clickEffect, setClickEffect] = useState<{ x: number; y: number } | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const frameCountRef = useRef(0);
  const lastFpsTimeRef = useRef(0);
  const lastFrameTsRef = useRef(0);
  const lastClickTimeRef = useRef(0);
  const [currentTime, setCurrentTime] = useState<number>(0);

  // Keyboard & Guidance State
  const [remoteKeyText, setRemoteKeyText] = useState("");
  const [guidanceText, setGuidanceText] = useState("");
  const [isNotepadOpen, setIsNotepadOpen] = useState(false);

  // File Manager State
  const [currentPath, setCurrentPath] = useState<string>("THIS_PC");
  const [pathInput, setPathInput] = useState<string>("THIS_PC");
  const [fileItems, setFileItems] = useState<FileItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [fileStatus, setFileStatus] = useState<string>("");
  const [fileLoading, setFileLoading] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  // File View Mode (List vs Grid) & In-App Preview (Without Downloading)
  const [fileViewMode, setFileViewMode] = useState<"list" | "grid">("list");
  const [filePreview, setFilePreview] = useState<{
    open: boolean;
    fileName: string;
    fileType: "image" | "text" | "pdf" | "document" | string;
    fileData?: string;
    textContent?: string;
    mimeType?: string;
    fileSize?: number;
    fullPath: string;
    loading?: boolean;
  } | null>(null);

  // Remote Power Management Confirmation Modal
  const [powerModal, setPowerModal] = useState<{
    open: boolean;
    action: "shutdown" | "restart" | "sleep";
    title: string;
    description: string;
  } | null>(null);

  // Active Applications & Windows State
  const [activeWindows, setActiveWindows] = useState<ActiveWindowItem[]>([]);
  const [windowsLoading, setWindowsLoading] = useState(false);

  // Virtual Joystick & Remote Mouse/Touchpad State
  const [showJoystick, setShowJoystick] = useState(true);
  const [showFullKeyboard, setShowFullKeyboard] = useState(false);
  const [joystickSpeed, setJoystickSpeed] = useState<number>(1.5);
  const [joystickPos, setJoystickPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joystickIntervalRef = useRef<any>(null);
  const joystickActiveRef = useRef(false);
  const joystickDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const guidanceTypingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastFileTsRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Customer Service & GPS State
  const [csLogs, setCsLogs] = useState<CustomerLog[]>([]);
  const [fleetSearch, setFleetSearch] = useState("");

  // Keepalive Ping Status
  const [pingStatus, setPingStatus] = useState<string>("Checking...");
  const [pingLatency, setPingLatency] = useState<number | null>(null);

  // Trigger Telegram Haptic Feedback if running in Telegram
  const triggerHaptic = useCallback(() => {
    if (typeof window !== "undefined" && (window as any).Telegram?.WebApp?.HapticFeedback) {
      try {
        (window as any).Telegram.WebApp.HapticFeedback.impactOccurred("light");
      } catch {}
    }
  }, []);

  // Initialize Telegram WebApp & Origin
  useEffect(() => {
    lastFpsTimeRef.current = Date.now();
    setCurrentTime(Date.now());
    const timer = setInterval(() => setCurrentTime(Date.now()), 1000);

    if (typeof window !== "undefined") {
      const tg = (window as any).Telegram?.WebApp;
      if (tg) {
        setIsTelegramWebApp(true);
        try {
          tg.ready();
          tg.expand();
          if (tg.initDataUnsafe?.user?.first_name) {
            setTelegramUser(tg.initDataUnsafe.user.first_name);
          }
        } catch (e) {
          console.warn("Telegram WebApp init error:", e);
        }
      }
    }
    return () => clearInterval(timer);
  }, []);

  // Check Keepalive Ping
  const checkPing = useCallback(async () => {
    const start = Date.now();
    try {
      const res = await fetch(`${relayUrl}/api/ping`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setPingStatus(data.status || "LIVE 24/7");
        setPingLatency(Date.now() - start);
      } else {
        setPingStatus("Offline");
      }
    } catch {
      setPingStatus("Error");
    }
  }, [relayUrl]);

  useEffect(() => {
    checkPing();
    const interval = setInterval(checkPing, 8000);
    return () => clearInterval(interval);
  }, [checkPing]);

  // Poll Workers Fleet every 2 seconds
  const fetchWorkers = useCallback(async () => {
    try {
      // First try configured relayUrl, fallback to local /api/workers
      let res = await fetch(`${relayUrl}/api/workers`, { cache: "no-store" });
      if (!res.ok && relayUrl !== "") {
        res = await fetch("/api/workers", { cache: "no-store" });
      }
      if (res.ok) {
        const data = await res.json();
        const workerList: WorkerInfo[] = data.workers || [];
        setWorkers(workerList);

        if (workerList.length > 0) {
          setSelectedWorkerId((prev) => {
            if (!prev) return workerList[0].workerId;
            const exists = workerList.some((w) => w.workerId === prev);
            return exists ? prev : workerList[0].workerId;
          });
        } else {
          setSelectedWorkerId(null);
        }
      }
    } catch (err) {
      console.error("Failed to fetch workers:", err);
    }
  }, [relayUrl]);

  useEffect(() => {
    fetchWorkers();
    const interval = setInterval(fetchWorkers, 2000);
    return () => clearInterval(interval);
  }, [fetchWorkers]);

  const selectedWorker = workers.find((w) => w.workerId === selectedWorkerId);

  // Sync stream requested status with server
  const setStreamActive = async (enable: boolean) => {
    triggerHaptic();
    setIsStreaming(enable);
    if (!selectedWorkerId) return;

    try {
      await fetch(`${relayUrl}/api/stream/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          streamRequested: enable,
          guidanceMessage: guidanceText,
          guidanceNotepadActive: isNotepadOpen,
        }),
      });
    } catch (err) {
      console.error("Failed to set stream session:", err);
    }
  };

  // Smooth Low-Latency Adaptive Frame Pulling Loop (Direct, In-Flight Guarded & Monotonic)
  useEffect(() => {
    if (!selectedWorkerId || !isStreaming || activeTab !== "stream") {
      setCurrentFrame(null);
      setFps(0);
      lastFrameTsRef.current = 0;
      return;
    }

    let active = true;
    let inFlight = false;

    const pullFrame = async () => {
      if (!active) return;
      if (inFlight) {
        setTimeout(pullFrame, 25);
        return;
      }
      inFlight = true;

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 2000);

        const res = await fetch(
          `${relayUrl}/api/stream/frame?workerId=${encodeURIComponent(selectedWorkerId)}&t=${Date.now()}`,
          { cache: "no-store", signal: controller.signal }
        );
        clearTimeout(timeout);

        if (res.ok && active) {
          const data = await res.json();
          if (data.ok && data.frame) {
            const frameTs = data.timestamp || Date.now();
            // Strictly advance forward in time: never allow an older frame to overwrite a newer frame
            if (frameTs >= lastFrameTsRef.current) {
              lastFrameTsRef.current = frameTs;
              setCurrentFrame(`data:image/jpeg;base64,${data.frame}`);

              frameCountRef.current += 1;
              const now = Date.now();
              if (now - lastFpsTimeRef.current >= 1000) {
                setFps(frameCountRef.current);
                frameCountRef.current = 0;
                lastFpsTimeRef.current = now;
              }
            }
          }
        }
      } catch (err) {
        // Transient error or abort - continue next loop
      } finally {
        inFlight = false;
        if (active) {
          // Dynamic adaptive pace: 35ms (~28 FPS) smooth without browser stutter
          setTimeout(pullFrame, 35);
        }
      }
    };

    pullFrame();
    return () => {
      active = false;
    };
  }, [selectedWorkerId, isStreaming, activeTab, relayUrl]);

  // Touch / Pointer on Screen canvas to dispatch precision remote click (Debounced single tap)
  const handleCanvasClick = async (e: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
    if (!selectedWorkerId || !imgRef.current) return;

    // Strict 250ms debounce to prevent touchstart + click double-dispatch
    const now = Date.now();
    if (now - lastClickTimeRef.current < 250) {
      return;
    }
    lastClickTimeRef.current = now;
    triggerHaptic();

    const rect = imgRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    if (clickX < 0 || clickX > rect.width || clickY < 0 || clickY > rect.height) {
      return;
    }

    const xRatio = Math.max(0, Math.min(1, clickX / rect.width));
    const yRatio = Math.max(0, Math.min(1, clickY / rect.height));

    // Show visual ripple
    setClickEffect({ x: e.clientX, y: e.clientY });
    setTimeout(() => setClickEffect(null), 400);

    try {
      await fetch(`${relayUrl}/api/stream/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          eventType: "click",
          xRatio,
          yRatio,
        }),
      });
    } catch (err) {
      console.error("Failed to send click:", err);
    }
  };

  // Remote Keyboard Input Dispatch
  const sendRemoteKey = async (key: string) => {
    if (!selectedWorkerId) return;
    triggerHaptic();
    try {
      await fetch(`${relayUrl}/api/stream/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          eventType: "key",
          key,
        }),
      });
    } catch (err) {
      console.error("Failed to send key:", err);
    }
  };

  const sendRemoteText = async () => {
    if (!selectedWorkerId || !remoteKeyText.trim()) return;
    triggerHaptic();
    const textToSend = remoteKeyText;
    setRemoteKeyText("");
    try {
      await fetch(`${relayUrl}/api/stream/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          eventType: "type",
          text: textToSend,
        }),
      });
    } catch (err) {
      console.error("Failed to send text:", err);
    }
  };

  const sendMouseMove = async (dx: number, dy: number, speed: number = 1.0) => {
    if (!selectedWorkerId) return;
    try {
      await fetch(`${relayUrl}/api/stream/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          eventType: "mouse_move",
          dx,
          dy,
          speed,
        }),
      });
    } catch {}
  };

  const sendMouseClick = async (button: "left" | "right" | "double") => {
    if (!selectedWorkerId) return;
    triggerHaptic();
    try {
      await fetch(`${relayUrl}/api/stream/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          eventType: "mouse_click",
          button,
        }),
      });
    } catch {}
  };

  const sendScroll = async (amount: number) => {
    if (!selectedWorkerId) return;
    triggerHaptic();
    try {
      await fetch(`${relayUrl}/api/stream/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          eventType: "scroll",
          amount,
        }),
      });
    } catch {}
  };

  const startJoystick = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    joystickActiveRef.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);

    const updateFromPointer = (clientX: number, clientY: number, target: HTMLElement) => {
      const rect = target.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const rawX = clientX - centerX;
      const rawY = clientY - centerY;
      const maxRadius = rect.width / 2 - 16;
      const dist = Math.hypot(rawX, rawY);
      const angle = Math.atan2(rawY, rawX);
      const clampedDist = Math.min(dist, maxRadius);
      const posX = Math.cos(angle) * clampedDist;
      const posY = Math.sin(angle) * clampedDist;

      setJoystickPos({ x: posX, y: posY });
      joystickDeltaRef.current = {
        dx: (posX / maxRadius) * 22,
        dy: (posY / maxRadius) * 22,
      };
    };

    updateFromPointer(e.clientX, e.clientY, e.currentTarget);

    if (joystickIntervalRef.current) clearInterval(joystickIntervalRef.current);
    joystickIntervalRef.current = setInterval(() => {
      if (joystickActiveRef.current && (joystickDeltaRef.current.dx !== 0 || joystickDeltaRef.current.dy !== 0)) {
        sendMouseMove(joystickDeltaRef.current.dx, joystickDeltaRef.current.dy, joystickSpeed);
      }
    }, 60);
  };

  const moveJoystick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joystickActiveRef.current) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const rawX = e.clientX - centerX;
    const rawY = e.clientY - centerY;
    const maxRadius = rect.width / 2 - 16;
    const dist = Math.hypot(rawX, rawY);
    const angle = Math.atan2(rawY, rawX);
    const clampedDist = Math.min(dist, maxRadius);
    const posX = Math.cos(angle) * clampedDist;
    const posY = Math.sin(angle) * clampedDist;

    setJoystickPos({ x: posX, y: posY });
    joystickDeltaRef.current = {
      dx: (posX / maxRadius) * 22,
      dy: (posY / maxRadius) * 22,
    };
  };

  const stopJoystick = () => {
    joystickActiveRef.current = false;
    joystickDeltaRef.current = { dx: 0, dy: 0 };
    setJoystickPos({ x: 0, y: 0 });
    if (joystickIntervalRef.current) {
      clearInterval(joystickIntervalRef.current);
      joystickIntervalRef.current = null;
    }
  };

  // Active Windows & Process Controls
  const fetchActiveWindows = async () => {
    if (!selectedWorkerId) return;
    triggerHaptic();
    setWindowsLoading(true);
    sendFileCommand("list_windows");
  };

  const closeWorkerWindow = async (pid: number, title: string) => {
    if (!selectedWorkerId) return;
    triggerHaptic();
    setWindowsLoading(true);
    sendFileCommand("close_window", "", { pid, title });
  };

  const focusWorkerWindow = async (pid: number, title: string) => {
    if (!selectedWorkerId) return;
    triggerHaptic();
    setWindowsLoading(true);
    sendFileCommand("focus_window", "", { pid, title });
  };

  // Guidance Notepad Toggle (Dispatches notepad_open / notepad_close once without loops)
  const toggleGuidanceNotepad = async (active: boolean) => {
    setIsNotepadOpen(active);
    if (!selectedWorkerId) return;
    triggerHaptic();

    try {
      await fetch(`${relayUrl}/api/stream/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          streamRequested: isStreaming,
          guidanceMessage: guidanceText,
          guidanceNotepadActive: active,
        }),
      });

      await fetch(`${relayUrl}/api/files/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          action: active ? "notepad_open" : "notepad_close",
          text: guidanceText,
        }),
      });
    } catch (err) {
      console.error("Failed to toggle guidance notepad:", err);
    }
  };

  // Guidance Text Typing (Debounced update only: NEVER creates/destroys windows)
  const handleGuidanceTyping = (text: string) => {
    setGuidanceText(text);
    if (!selectedWorkerId) return;

    if (guidanceTypingTimerRef.current) {
      clearTimeout(guidanceTypingTimerRef.current);
    }

    guidanceTypingTimerRef.current = setTimeout(async () => {
      try {
        await fetch(`${relayUrl}/api/stream/session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workerId: selectedWorkerId,
            streamRequested: isStreaming,
            guidanceMessage: text,
            guidanceNotepadActive: isNotepadOpen,
          }),
        });

        if (isNotepadOpen) {
          await fetch(`${relayUrl}/api/files/command`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              workerId: selectedWorkerId,
              action: "notepad_update",
              text,
            }),
          });
        }
      } catch (err) {
        console.error("Failed to sync guidance text:", err);
      }
    }, 350);
  };

  // Remote Power Management Handler
  const confirmPowerAction = (action: "shutdown" | "restart" | "sleep") => {
    triggerHaptic();
    const targetWorker = workers.find((w) => w.workerId === selectedWorkerId);
    const host = targetWorker ? targetWorker.hostname : "Worker PC";
    const labels = {
      shutdown: {
        title: "Shut Down Worker PC",
        desc: `Are you sure you want to shut down ${host}? It will power off immediately.`,
      },
      restart: {
        title: "Restart Worker PC",
        desc: `Reboot ${host}? It will restart and reconnect to relay once booted.`,
      },
      sleep: {
        title: "Sleep Worker PC",
        desc: `Put ${host} into low-power sleep mode?`,
      },
    };
    setPowerModal({
      open: true,
      action,
      title: labels[action].title,
      description: labels[action].desc,
    });
  };

  const executePowerAction = async () => {
    if (!powerModal || !selectedWorkerId) return;
    triggerHaptic();
    const action = powerModal.action;
    setPowerModal(null);
    setFileStatus(`Executing ${action.toUpperCase()} on worker PC...`);

    try {
      await fetch(`${relayUrl}/api/files/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          action,
        }),
      });
      setFileStatus(`Command dispatched: ${action.toUpperCase()} sent to worker.`);
    } catch {
      setFileStatus(`Failed to dispatch ${action}`);
    }
  };

  // File Preview Modal (Inspect photos and text files without downloading)
  const openFilePreview = (item: FileItem, fullPath: string) => {
    triggerHaptic();
    const ext = item.name.includes(".") ? item.name.split(".").pop()?.toLowerCase() : "";
    const isImage = ["png", "jpg", "jpeg", "webp", "bmp", "gif", "ico"].includes(ext || "");
    const isText = ["txt", "log", "json", "py", "js", "ts", "html", "css", "md", "csv", "xml", "bat", "cmd", "ini"].includes(ext || "");
    const isPdf = ext === "pdf";

    setFilePreview({
      open: true,
      fileName: item.name,
      fileType: isImage ? "image" : isText ? "text" : isPdf ? "pdf" : "document",
      fullPath,
      fileSize: item.size,
      loading: true,
    });

    sendFileCommand("preview", fullPath);
  };

  // Remote File Manager Operations (Instant Single-Tap Dispatch & Verified Result Sync)
  const sendFileCommand = async (action: string, path?: string, extra?: Record<string, any>) => {
    if (!selectedWorkerId) return;
    triggerHaptic();
    setFileLoading(true);
    setFileStatus(`Loading ${path || action}...`);
    const cmdStartTime = Date.now();

    try {
      await fetch(`${relayUrl}/api/files/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: selectedWorkerId,
          action,
          path: path || "",
          ...extra,
        }),
      });

      // Rapid adaptive polling for fresh command result (every 100ms)
      let attempts = 0;
      let finished = false;

      const pollResult = async () => {
        if (finished) return;
        attempts++;
        try {
          const res = await fetch(
            `${relayUrl}/api/files/result?workerId=${encodeURIComponent(selectedWorkerId)}&t=${Date.now()}`,
            { cache: "no-store" }
          );
          if (res.ok) {
            const data = await res.json();
            if (data.ok && data.result) {
              const r = data.result;
              const ts = r.timestamp || 0;

              // Strictly require fresh result matching or newer than command dispatch time
              if (ts >= cmdStartTime - 200) {
                finished = true;
                lastFileTsRef.current = ts;

                // Handle file preview response
                if (r.action === "preview") {
                  setFilePreview((prev) =>
                    prev
                      ? {
                          ...prev,
                          loading: false,
                          fileType: r.fileType || prev.fileType,
                          mimeType: r.mimeType,
                          fileData: r.fileData,
                          textContent: r.textContent,
                          fileSize: r.fileSize || prev.fileSize,
                        }
                      : null
                  );
                  setFileLoading(false);
                  if (r.statusMessage) setFileStatus(r.statusMessage);
                  return;
                }

                // Handle active open windows response
                if (r.action === "list_windows") {
                  if (Array.isArray(r.windows)) {
                    setActiveWindows(r.windows);
                  }
                  setWindowsLoading(false);
                  setFileLoading(false);
                  if (r.statusMessage) setFileStatus(r.statusMessage);
                  return;
                }

                const targetP = r.currentPath || path || "THIS_PC";
                setCurrentPath(targetP);
                setPathInput(targetP);
                if (Array.isArray(r.items)) {
                  setFileItems(r.items);
                }
                if (r.statusMessage) {
                  setFileStatus(r.statusMessage);
                }
                // Handle file download
                if (r.action === "download" && r.fileData && r.fileName) {
                  const link = document.createElement("a");
                  link.href = `data:application/octet-stream;base64,${r.fileData}`;
                  link.download = r.fileName;
                  link.click();
                  setFileStatus(`Downloaded: ${r.fileName}`);
                }
                setFileLoading(false);
                return;
              }
            }
          }
        } catch {}

        if (attempts < 45 && !finished) {
          setTimeout(pollResult, 100);
        } else if (!finished) {
          setFileLoading(false);
          setFileStatus("Ready");
        }
      };

      setTimeout(pollResult, 75);
    } catch (err) {
      console.error("File command error:", err);
      setFileLoading(false);
      setFileStatus("Error dispatching file command");
    }
  };

  // Initial load of files when entering files tab
  useEffect(() => {
    if (activeTab === "files" && selectedWorkerId && fileItems.length === 0) {
      sendFileCommand("list", "THIS_PC");
    }
  }, [activeTab, selectedWorkerId]);

  // Navigate Up Directory Handler
  const handleNavigateUp = () => {
    if (!currentPath || currentPath === "THIS_PC" || currentPath === "RECYCLE_BIN") {
      return;
    }
    // Check if at drive root like "C:\" or "C:"
    const clean = currentPath.replace(/\\+$/, "");
    if (/^[a-zA-Z]:$/.test(clean) || clean.length <= 3) {
      sendFileCommand("list", "THIS_PC");
      return;
    }
    const lastSlash = clean.lastIndexOf("\\");
    if (lastSlash !== -1) {
      const parent = clean.substring(0, lastSlash);
      sendFileCommand("list", parent.endsWith(":") ? `${parent}\\` : parent);
    } else {
      sendFileCommand("list", "THIS_PC");
    }
  };

  // Handle Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedWorkerId) return;

    setFileLoading(true);
    setFileStatus(`Uploading ${file.name}...`);
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = (reader.result as string).split(",")[1];
      sendFileCommand("upload", currentPath, {
        fileName: file.name,
        fileData: b64,
      });
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Poll CS Logs
  const fetchCsLogs = useCallback(async () => {
    try {
      const res = await fetch(`${relayUrl}/api/cs/logs`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCsLogs(data.logs || []);
      }
    } catch {}
  }, [relayUrl]);

  useEffect(() => {
    if (activeTab === "cs") {
      fetchCsLogs();
      const interval = setInterval(fetchCsLogs, 3000);
      return () => clearInterval(interval);
    }
  }, [activeTab, fetchCsLogs]);

  // Clear Inactive Workers
  const handleClearInactive = async () => {
    triggerHaptic();
    try {
      await fetch(`${relayUrl}/api/workers`, { method: "DELETE" });
      fetchWorkers();
    } catch {}
  };

  // Filtered workers
  const filteredWorkers = workers.filter((w) => {
    if (!fleetSearch) return true;
    const q = fleetSearch.toLowerCase();
    return (
      w.name.toLowerCase().includes(q) ||
      w.department.toLowerCase().includes(q) ||
      w.hostname.toLowerCase().includes(q) ||
      w.workerId.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 text-slate-800">
      {/* 👑 EXECUTIVE WHITE PRO MAX HEADER */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 py-2.5 shadow-xs">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          {/* Brand & Telegram Badge */}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-sm shadow-blue-500/20">
              👑
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-sm tracking-tight text-slate-900">
                  CEO COMMAND
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/60">
                  PRO MAX
                </span>
              </div>
              <p className="text-[10px] text-slate-500">
                {telegramUser ? `Hello CEO ${telegramUser}` : "Executive Mobile Center"}
              </p>
            </div>
          </div>

          {/* 24/7 Keepalive & Fleet Counter Badges */}
          <div className="flex items-center gap-1.5">
            {/* 24/7 Live Pulse */}
            <a
              href="/api/ping"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/60 text-[11px] font-semibold hover:bg-emerald-100 transition-colors"
              title="Click to inspect 24/7 keepalive ping"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span>24/7 LIVE</span>
              {pingLatency !== null && <span className="text-[9px] text-emerald-600/80">({pingLatency}ms)</span>}
            </a>

            {/* Online Fleet Badge */}
            <button
              onClick={() => {
                triggerHaptic();
                fetchWorkers();
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-semibold transition-colors"
              title="Click to refresh fleet"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
              <span>{workers.length} Online</span>
            </button>
          </div>
        </div>

        {/* Worker Quick Switcher Dropdown (Visible on all tabs) */}
        <div className="max-w-7xl mx-auto mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <span className="text-slate-400 font-medium whitespace-nowrap">Target:</span>
            {workers.length === 0 ? (
              <div className="flex items-center gap-2 flex-1">
                <span className="text-rose-500 italic font-semibold">No workers online</span>
                <button
                  onClick={fetchWorkers}
                  className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-[10px] font-bold"
                >
                  🔄 Scan
                </button>
              </div>
            ) : (
              <select
                value={selectedWorkerId || ""}
                onChange={(e) => {
                  triggerHaptic();
                  setSelectedWorkerId(e.target.value);
                  setIsStreaming(false);
                }}
                className="bg-slate-50 border border-slate-200 text-slate-800 rounded-md px-2 py-1 font-semibold flex-1 truncate focus:outline-hidden focus:ring-1 focus:ring-blue-500"
              >
                {workers.map((w) => (
                  <option key={w.workerId} value={w.workerId}>
                    {w.platform === "android" ? "📱 " : "💻 "}
                    {w.name} ({w.department}) - {w.hostname}
                  </option>
                ))}
              </select>
            )}
          </div>

          {selectedWorker && (
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Remote Power Management Quick Buttons */}
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => confirmPowerAction("sleep")}
                  className="px-1.5 py-0.5 bg-amber-50 hover:bg-amber-100 active:bg-amber-200 text-amber-700 border border-amber-200/80 rounded text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                  title="Put worker PC to sleep"
                >
                  🌙 Sleep
                </button>
                <button
                  type="button"
                  onClick={() => confirmPowerAction("restart")}
                  className="px-1.5 py-0.5 bg-sky-50 hover:bg-sky-100 active:bg-sky-200 text-sky-700 border border-sky-200/80 rounded text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                  title="Restart worker PC"
                >
                  🔄 Reboot
                </button>
                <button
                  type="button"
                  onClick={() => confirmPowerAction("shutdown")}
                  className="px-1.5 py-0.5 bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 border border-rose-200/80 rounded text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                  title="Shutdown worker PC"
                >
                  🛑 Off
                </button>
              </div>

              <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-600 text-[11px] hidden sm:inline">
                {selectedWorker.screenResolution || "1080p"}
              </span>
              <span
                className={`w-2 h-2 rounded-full ${
                  selectedWorker.status === "streaming" ? "bg-red-500 animate-pulse" : "bg-emerald-500"
                }`}
              />
            </div>
          )}
        </div>
      </header>

      {/* 🧭 NAVIGATION TABS BAR */}
      <nav className="bg-white border-b border-slate-200 px-2 sticky top-[85px] z-40 shadow-2xs">
        <div className="max-w-7xl mx-auto flex items-center justify-between overflow-x-auto no-scrollbar gap-1 py-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setActiveTab("stream");
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95 ${
              activeTab === "stream"
                ? "bg-blue-600 text-white shadow-xs shadow-blue-500/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <span>🖥️</span>
            <span>Live Screen</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setActiveTab("files");
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95 ${
              activeTab === "files"
                ? "bg-blue-600 text-white shadow-xs shadow-blue-500/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <span>📁</span>
            <span>File Explorer</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setActiveTab("apps");
              fetchActiveWindows();
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95 ${
              activeTab === "apps"
                ? "bg-blue-600 text-white shadow-xs shadow-blue-500/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <span>🪟</span>
            <span>Active Apps</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setActiveTab("fleet");
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95 ${
              activeTab === "fleet"
                ? "bg-blue-600 text-white shadow-xs shadow-blue-500/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <span>👥</span>
            <span>Fleet ({workers.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setActiveTab("cs");
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95 ${
              activeTab === "cs"
                ? "bg-blue-600 text-white shadow-xs shadow-blue-500/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <span>📞</span>
            <span>CS Logs</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setActiveTab("gps");
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95 ${
              activeTab === "gps"
                ? "bg-blue-600 text-white shadow-xs shadow-blue-500/20"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <span>📍</span>
            <span>GPS</span>
          </button>
        </div>
      </nav>

      {/* 📱 TAB CONTENT AREA */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-2 sm:p-4">
        {/* ========================================================================= */}
        {/* TAB 1: LIVE SCREEN STREAMING & PRECISION REMOTE CONTROL                  */}
        {/* ========================================================================= */}
        {activeTab === "stream" && (
          <div className="flex flex-col gap-3">
            {/* Stream Control Header Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStreamActive(!isStreaming)}
                  disabled={!selectedWorkerId}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold text-xs text-white shadow-sm transition-transform active:scale-95 cursor-pointer select-none ${
                    isStreaming
                      ? "bg-rose-600 hover:bg-rose-700 shadow-rose-500/20"
                      : "bg-blue-600 hover:bg-blue-700 shadow-blue-500/20"
                  } disabled:opacity-50`}
                >
                  <span>{isStreaming ? "⏹️ Stop Stream" : "🔴 Start Stream"}</span>
                </button>

                {isStreaming && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-mono font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>{fps} FPS</span>
                  </div>
                )}
              </div>

              <div className="text-right">
                <span className="text-[11px] text-slate-500 block">
                  Touch canvas to click worker PC
                </span>
                <span className="text-[10px] text-blue-600 font-medium">
                  {selectedWorker ? selectedWorker.hostname : "No target selected"}
                </span>
              </div>
            </div>

            {/* Video Canvas Container (Unified single onPointerDown with touch-none) */}
            <div
              ref={canvasContainerRef}
              onPointerDown={handleCanvasClick}
              className="relative w-full aspect-video bg-slate-900 rounded-xl overflow-hidden shadow-md flex items-center justify-center border border-slate-800 cursor-crosshair select-none touch-none"
            >
              {currentFrame ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  ref={imgRef}
                  src={currentFrame}
                  alt="Live Worker Screen"
                  className="w-full h-full object-contain pointer-events-none"
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    setFrameDimensions({ w: img.naturalWidth, h: img.naturalHeight });
                  }}
                />
              ) : (
                <div className="text-center p-6 text-slate-400">
                  <div className="text-4xl mb-2">🖥️</div>
                  <p className="font-semibold text-sm text-slate-300">
                    {isStreaming ? "Connecting to worker screen..." : "Screen Stream Idle"}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    {selectedWorkerId
                      ? "Click 'Start Stream' above to begin real-time HD monitoring."
                      : "Select an online worker from the dropdown to start."}
                  </p>
                </div>
              )}

              {/* Click Visual Ripple */}
              {clickEffect && (
                <div
                  className="fixed w-8 h-8 -ml-4 -mt-4 border-2 border-red-500 rounded-full animate-ping pointer-events-none z-50 bg-red-500/20"
                  style={{ left: clickEffect.x, top: clickEffect.y }}
                />
              )}

              {/* Resolution / Status overlay */}
              {currentFrame && (
                <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm text-[10px] font-mono text-emerald-400 font-semibold pointer-events-none">
                  LIVE • {frameDimensions ? `${frameDimensions.w}x${frameDimensions.h}` : "HD"}
                </div>
              )}
            </div>

            {/* 🕹️ VIRTUAL JOYSTICK & REMOTE MOUSE CONTROLLER */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-700 flex items-center gap-1.5">
                  <span>🕹️</span> Virtual Mouse Joystick & Glide Controller
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400">Speed:</span>
                  <div className="flex items-center gap-1">
                    {[1.0, 1.5, 2.5].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setJoystickSpeed(spd)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          joystickSpeed === spd
                            ? "bg-blue-600 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowJoystick(!showJoystick)}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {showJoystick ? "Collapse" : "Expand"}
                  </button>
                </div>
              </div>

              {showJoystick && (
                <div className="flex flex-col sm:flex-row items-center justify-around gap-4 p-2 bg-slate-50/70 rounded-xl border border-slate-100">
                  {/* Circular Joystick */}
                  <div className="flex flex-col items-center gap-1">
                    <div
                      onPointerDown={startJoystick}
                      onPointerMove={moveJoystick}
                      onPointerUp={stopJoystick}
                      onPointerCancel={stopJoystick}
                      className="w-32 h-32 rounded-full bg-slate-900 shadow-inner border-2 border-blue-500/40 relative flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing"
                    >
                      {/* Direction cross guides */}
                      <div className="absolute w-full h-[1px] bg-slate-700/50 pointer-events-none" />
                      <div className="absolute h-full w-[1px] bg-slate-700/50 pointer-events-none" />
                      {/* Thumb stick */}
                      <div
                        style={{
                          transform: `translate(${joystickPos.x}px, ${joystickPos.y}px)`,
                          transition: joystickPos.x === 0 && joystickPos.y === 0 ? "transform 0.15s ease-out" : "none",
                        }}
                        className="w-12 h-12 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 border-2 border-white shadow-md flex items-center justify-center text-white text-[10px] font-bold pointer-events-none"
                      >
                        DRAG
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-500 font-medium">Hold & Drag to glide cursor</span>
                  </div>

                  {/* Mouse Action Click & Scroll Buttons */}
                  <div className="flex flex-col gap-2 w-full sm:w-auto">
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => sendMouseClick("left")}
                        disabled={!selectedWorkerId}
                        className="py-2 px-3 bg-white hover:bg-blue-50 active:bg-blue-600 active:text-white text-slate-800 rounded-lg font-bold text-xs border border-slate-200 shadow-2xs transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        🖱️ Left Click
                      </button>
                      <button
                        type="button"
                        onClick={() => sendMouseClick("double")}
                        disabled={!selectedWorkerId}
                        className="py-2 px-3 bg-white hover:bg-blue-50 active:bg-blue-600 active:text-white text-slate-800 rounded-lg font-bold text-xs border border-slate-200 shadow-2xs transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        ⚡ Double Click
                      </button>
                      <button
                        type="button"
                        onClick={() => sendMouseClick("right")}
                        disabled={!selectedWorkerId}
                        className="py-2 px-3 bg-white hover:bg-blue-50 active:bg-blue-600 active:text-white text-slate-800 rounded-lg font-bold text-xs border border-slate-200 shadow-2xs transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        🖱️ Right Click
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => sendScroll(150)}
                        disabled={!selectedWorkerId}
                        className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 active:bg-blue-100 text-slate-700 rounded-lg font-semibold text-xs border border-slate-200 transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        ⬆️ Scroll Up
                      </button>
                      <button
                        type="button"
                        onClick={() => sendScroll(-150)}
                        disabled={!selectedWorkerId}
                        className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 active:bg-blue-100 text-slate-700 rounded-lg font-semibold text-xs border border-slate-200 transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        ⬇️ Scroll Down
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ⌨️ REMOTE KEYBOARD CONSOLE & FULL KEYBOARD TOGGLE */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-700 flex items-center gap-1">
                  <span>⌨️</span> Remote Keyboard Console
                </span>
                <button
                  type="button"
                  onClick={() => setShowFullKeyboard(!showFullKeyboard)}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  {showFullKeyboard ? "Hide Full Keyboard ▲" : "Show Full Keyboard ▼"}
                </button>
              </div>

              {/* Fast Key Buttons */}
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {[
                  { label: "Enter", key: "enter" },
                  { label: "Esc", key: "esc" },
                  { label: "Tab", key: "tab" },
                  { label: "Win ⊞", key: "win" },
                  { label: "Back ⌫", key: "backspace" },
                  { label: "Space", key: "space" },
                  { label: "Del", key: "delete" },
                  { label: "↑", key: "up" },
                  { label: "↓", key: "down" },
                  { label: "←", key: "left" },
                ].map((item) => (
                  <button
                    type="button"
                    key={item.label}
                    onClick={() => sendRemoteKey(item.key)}
                    disabled={!selectedWorkerId}
                    className="py-1.5 px-2 bg-slate-100 hover:bg-slate-200 active:bg-blue-100 active:text-blue-700 text-slate-700 rounded-md font-mono text-xs font-semibold text-center border border-slate-200 transition-transform active:scale-95 cursor-pointer select-none disabled:opacity-50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Hotkey Shortcuts Row */}
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                {[
                  { label: "Ctrl+C", key: "ctrl+c" },
                  { label: "Ctrl+V", key: "ctrl+v" },
                  { label: "Ctrl+Z", key: "ctrl+z" },
                  { label: "Ctrl+A", key: "ctrl+a" },
                  { label: "Win+D", key: "win+d" },
                  { label: "Alt+Tab", key: "alt+tab" },
                ].map((item) => (
                  <button
                    type="button"
                    key={item.label}
                    onClick={() => sendRemoteKey(item.key)}
                    disabled={!selectedWorkerId}
                    className="py-1 px-2 bg-blue-50 hover:bg-blue-100 active:bg-blue-200 text-blue-700 rounded text-[11px] font-bold border border-blue-200 transition-transform active:scale-95 cursor-pointer select-none disabled:opacity-50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Expandable Full On-Screen QWERTY Keyboard */}
              {showFullKeyboard && (
                <div className="p-2.5 bg-slate-900 rounded-xl flex flex-col gap-1.5 select-none animate-in fade-in">
                  {/* Row 1: Numbers */}
                  <div className="flex justify-between gap-1">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => sendRemoteKey(k)}
                        className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 active:bg-blue-600 text-white font-mono text-xs font-bold rounded"
                      >
                        {k}
                      </button>
                    ))}
                  </div>

                  {/* Row 2: QWERTY */}
                  <div className="flex justify-between gap-1">
                    {["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => sendRemoteKey(k.toLowerCase())}
                        className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 active:bg-blue-600 text-white font-mono text-xs font-bold rounded"
                      >
                        {k}
                      </button>
                    ))}
                  </div>

                  {/* Row 3: ASDFGHJKL */}
                  <div className="flex justify-between gap-1 px-2">
                    {["A", "S", "D", "F", "G", "H", "J", "K", "L"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => sendRemoteKey(k.toLowerCase())}
                        className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 active:bg-blue-600 text-white font-mono text-xs font-bold rounded"
                      >
                        {k}
                      </button>
                    ))}
                  </div>

                  {/* Row 4: ZXCVBNM */}
                  <div className="flex justify-between gap-1 px-4">
                    {["Z", "X", "C", "V", "B", "N", "M"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => sendRemoteKey(k.toLowerCase())}
                        className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 active:bg-blue-600 text-white font-mono text-xs font-bold rounded"
                      >
                        {k}
                      </button>
                    ))}
                  </div>

                  {/* Row 5: Action Bottom */}
                  <div className="flex items-center gap-1.5 mt-1">
                    <button
                      type="button"
                      onClick={() => sendRemoteKey("space")}
                      className="flex-3 py-1.5 bg-slate-700 hover:bg-slate-600 active:bg-blue-600 text-white text-xs font-bold rounded"
                    >
                      SPACE
                    </button>
                    <button
                      type="button"
                      onClick={() => sendRemoteKey("backspace")}
                      className="flex-1 py-1.5 bg-slate-700 hover:bg-slate-600 active:bg-rose-600 text-white text-xs font-bold rounded"
                    >
                      ⌫
                    </button>
                    <button
                      type="button"
                      onClick={() => sendRemoteKey("enter")}
                      className="flex-1 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded"
                    >
                      ENTER ↵
                    </button>
                  </div>
                </div>
              )}

              {/* Text Typing Dispatch */}
              <div className="flex items-center gap-1.5 mt-1">
                <input
                  type="text"
                  placeholder="Type words/phrases to write on worker PC..."
                  value={remoteKeyText}
                  onChange={(e) => setRemoteKeyText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && sendRemoteText()}
                  disabled={!selectedWorkerId}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                />
                <button
                  onClick={sendRemoteText}
                  disabled={!selectedWorkerId || !remoteKeyText.trim()}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs shadow-xs transition-transform active:scale-95 disabled:opacity-50"
                >
                  Send
                </button>
              </div>
            </div>

            {/* CEO Live Guidance Notepad Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-700 flex items-center gap-1">
                  <span>📝</span> Live CEO Guidance Notepad
                </span>
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isNotepadOpen}
                    onChange={(e) => toggleGuidanceNotepad(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="font-semibold text-slate-600 text-[11px]">
                    Pop-up Notepad on Worker PC
                  </span>
                </label>
              </div>

              <textarea
                rows={2}
                placeholder="Type real-time executive instructions or tasks for this worker..."
                value={guidanceText}
                onChange={(e) => handleGuidanceTyping(e.target.value)}
                className="w-full bg-amber-50/50 border border-amber-200 rounded-lg p-2.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
              />
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: REMOTE FILE EXPLORER (Exact CEOAdmin Replica + Grid View & Preview) */}
        {/* ========================================================================= */}
        {activeTab === "files" && (
          <div className="flex flex-col gap-3">
            {/* Quick Shortcuts Bar (This PC, Documents, Downloads, Desktop, Recycle Bin + View Mode) */}
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => sendFileCommand("list", "THIS_PC")}
                  disabled={!selectedWorkerId}
                  className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-blue-50 active:bg-blue-100 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95"
                >
                  <span>💻</span>
                  <span>This PC</span>
                </button>

                <button
                  type="button"
                  onClick={() => sendFileCommand("list", "DOCUMENTS")}
                  disabled={!selectedWorkerId}
                  className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-blue-50 active:bg-blue-100 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95"
                >
                  <span>📄</span>
                  <span>Documents</span>
                </button>

                <button
                  type="button"
                  onClick={() => sendFileCommand("list", "DOWNLOADS")}
                  disabled={!selectedWorkerId}
                  className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-blue-50 active:bg-blue-100 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95"
                >
                  <span>⬇️</span>
                  <span>Downloads</span>
                </button>

                <button
                  type="button"
                  onClick={() => sendFileCommand("list", "DESKTOP")}
                  disabled={!selectedWorkerId}
                  className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-blue-50 active:bg-blue-100 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95"
                >
                  <span>🖥️</span>
                  <span>Desktop</span>
                </button>

                <button
                  type="button"
                  onClick={() => sendFileCommand("list_trash", "RECYCLE_BIN")}
                  disabled={!selectedWorkerId}
                  className="flex items-center gap-1 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none active:scale-95"
                >
                  <span>🗑️</span>
                  <span>Recycle Bin</span>
                </button>

                {/* View Mode Switcher: ☰ List vs ⊞ Grid */}
                <div className="ml-auto flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      setFileViewMode("list");
                    }}
                    className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer select-none ${
                      fileViewMode === "list"
                        ? "bg-white text-blue-700 shadow-2xs font-bold"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                    title="List View"
                  >
                    <span>☰</span>
                    <span className="hidden sm:inline">List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      setFileViewMode("grid");
                    }}
                    className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer select-none ${
                      fileViewMode === "grid"
                        ? "bg-white text-blue-700 shadow-2xs font-bold"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                    title="Grid / Photo Tiles View"
                  >
                    <span>⊞</span>
                    <span>Grid / Photos</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Path & Navigation Controls */}
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs flex items-center gap-2">
              <button
                type="button"
                onClick={handleNavigateUp}
                disabled={!selectedWorkerId || currentPath === "THIS_PC"}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-lg font-bold text-xs border border-slate-200 transition-colors disabled:opacity-50 cursor-pointer select-none active:scale-95"
                title="Go Up One Folder"
              >
                ⬆️ Up
              </button>

              <button
                type="button"
                onClick={() => sendFileCommand(currentPath === "RECYCLE_BIN" ? "list_trash" : "list", currentPath)}
                disabled={!selectedWorkerId}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-lg font-bold text-xs border border-slate-200 transition-colors disabled:opacity-50 cursor-pointer select-none active:scale-95"
                title="Refresh Current Folder"
              >
                🔄
              </button>

              {/* Current Path Bar (Editable with Go button) */}
              <div className="flex-1 flex items-center gap-1 min-w-0">
                <input
                  type="text"
                  value={pathInput}
                  onChange={(e) => setPathInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && pathInput.trim()) {
                      sendFileCommand("list", pathInput.trim());
                    }
                  }}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-800 truncate focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  placeholder="e.g. THIS_PC, C:\, C:\Users..."
                />
                <button
                  type="button"
                  onClick={() => {
                    if (pathInput.trim()) {
                      sendFileCommand("list", pathInput.trim());
                    }
                  }}
                  disabled={!selectedWorkerId}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 font-bold rounded-lg text-xs border border-slate-200 transition-colors cursor-pointer select-none active:scale-95"
                >
                  Go
                </button>
              </div>

              {/* Upload & New Folder Buttons */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={!selectedWorkerId || currentPath === "THIS_PC" || currentPath === "RECYCLE_BIN"}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg font-bold text-xs shadow-xs transition-transform active:scale-95 disabled:opacity-50 flex items-center gap-1 cursor-pointer select-none"
              >
                <span>⬆️</span>
                <span>Upload</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={handleFileUpload}
              />
            </div>

            {/* File Status / Loading Indicator */}
            {fileStatus && (
              <div className="px-3 py-1.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-lg text-xs font-medium flex items-center justify-between">
                <span>{fileStatus}</span>
                {fileLoading && <span className="animate-spin text-sm">⏳</span>}
              </div>
            )}

            {/* Directory Items Grid / Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              {fileItems.length === 0 ? (
                <div className="text-center p-8 text-slate-400">
                  <div className="text-3xl mb-1">📁</div>
                  <p className="text-xs font-semibold text-slate-500">
                    {fileLoading ? "Scanning worker PC file system..." : "Folder is empty or drives loading"}
                  </p>
                  <button
                    onClick={() => sendFileCommand("list", "THIS_PC")}
                    className="mt-2 px-3 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold cursor-pointer select-none"
                  >
                    Load This PC ➔
                  </button>
                </div>
              ) : fileViewMode === "grid" ? (
                /* ⊞ PHOTO / GRID VIEW */
                <div className="p-3 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 max-h-[550px] overflow-y-auto">
                  {fileItems.map((item, idx) => {
                    const isDrive = item.isDrive || (currentPath === "THIS_PC" && !item.name.includes("."));
                    const isSelected = selectedFile?.name === item.name;
                    const ext = item.name.includes(".") ? item.name.split(".").pop()?.toLowerCase() : "";
                    const isImage = ["png", "jpg", "jpeg", "webp", "bmp", "gif", "ico"].includes(ext || "");

                    const getItemFullPath = () => {
                      if (item.path) {
                        return (item.isDir || isDrive)
                          ? (item.path.endsWith("\\") ? item.path : `${item.path}\\`)
                          : item.path;
                      }
                      const driveMatch = item.name.match(/\(([a-zA-Z]):?\)/);
                      if (driveMatch) return `${driveMatch[1].toUpperCase()}:\\`;
                      if (/^[a-zA-Z]:\\?$/.test(item.name)) return item.name.endsWith("\\") ? item.name : `${item.name}\\`;
                      if (currentPath === "THIS_PC" || !currentPath) return item.name;
                      const cleanBase = currentPath.endsWith("\\") ? currentPath : `${currentPath}\\`;
                      return `${cleanBase}${item.name}`;
                    };

                    return (
                      <div
                        key={`grid-${item.name}-${idx}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          triggerHaptic();
                          setSelectedFile(item);
                          if (item.isDir || isDrive) {
                            sendFileCommand("list", getItemFullPath());
                          } else if (isImage) {
                            openFilePreview(item, getItemFullPath());
                          }
                        }}
                        className={`flex flex-col items-center justify-between p-3 rounded-xl border transition-all cursor-pointer select-none text-center relative group ${
                          isSelected
                            ? "bg-blue-50/90 border-blue-400 shadow-sm"
                            : "bg-white hover:bg-slate-50 border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        {/* Icon / Thumbnail Box */}
                        <div className="w-16 h-16 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-3xl mb-2 group-hover:scale-105 transition-transform">
                          {isDrive ? "💽" : item.isDir ? "📁" : isImage ? "🖼️" : item.isRecycleBinItem ? "🗑️" : "📄"}
                        </div>

                        <div className="w-full min-h-[36px]">
                          <span className="font-semibold text-xs text-slate-800 line-clamp-2 break-all leading-tight">
                            {item.name}
                          </span>
                          {!item.isDir && !isDrive && (
                            <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">
                              {item.size > 1048576
                                ? `${(item.size / 1048576).toFixed(1)} MB`
                                : `${(item.size / 1024).toFixed(0)} KB`}
                            </span>
                          )}
                        </div>

                        {/* Card Action Buttons */}
                        <div className="mt-2.5 flex items-center gap-1 w-full justify-center">
                          {item.isDir || isDrive ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic();
                                sendFileCommand("list", getItemFullPath());
                              }}
                              className="w-full py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                            >
                              Open ➔
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openFilePreview(item, getItemFullPath());
                                }}
                                className="flex-1 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                                title="View without downloading"
                              >
                                👁️ View
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic();
                                  sendFileCommand("download", getItemFullPath(), { fileName: item.name });
                                }}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                                title="Download"
                              >
                                ⬇️
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* ☰ CLASSIC LIST VIEW */
                <div className="divide-y divide-slate-100 max-h-[550px] overflow-y-auto">
                  {fileItems.map((item, idx) => {
                    const isDrive = item.isDrive || (currentPath === "THIS_PC" && !item.name.includes("."));
                    const isSelected = selectedFile?.name === item.name;

                    const getItemFullPath = () => {
                      if (item.path) {
                        return (item.isDir || isDrive)
                          ? (item.path.endsWith("\\") ? item.path : `${item.path}\\`)
                          : item.path;
                      }
                      const driveMatch = item.name.match(/\(([a-zA-Z]):?\)/);
                      if (driveMatch) return `${driveMatch[1].toUpperCase()}:\\`;
                      if (/^[a-zA-Z]:\\?$/.test(item.name)) return item.name.endsWith("\\") ? item.name : `${item.name}\\`;
                      if (currentPath === "THIS_PC" || !currentPath) return item.name;
                      const cleanBase = currentPath.endsWith("\\") ? currentPath : `${currentPath}\\`;
                      return `${cleanBase}${item.name}`;
                    };

                    return (
                      <div
                        key={`${item.name}-${idx}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          triggerHaptic();
                          setSelectedFile(item);
                          if (item.isDir || isDrive) {
                            sendFileCommand("list", getItemFullPath());
                          }
                        }}
                        className={`px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 active:bg-blue-50/80 transition-colors cursor-pointer select-none ${
                          isSelected ? "bg-blue-50/70" : ""
                        }`}
                      >
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          {/* File / Drive Icon */}
                          <span className="text-lg shrink-0">
                            {isDrive ? "💽" : item.isDir ? "📁" : item.isRecycleBinItem ? "🗑️" : "📄"}
                          </span>

                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-xs text-slate-800 truncate block">
                              {item.name}
                            </span>
                            {/* Drive capacity bar */}
                            {isDrive && item.driveUsedPercent !== undefined && (
                              <div className="flex items-center gap-2 mt-1">
                                <div className="w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    item.driveUsedPercent > 85 ? "bg-rose-500" : "bg-blue-500"
                                  }`}
                                  style={{ width: `${item.driveUsedPercent}%` }}
                                />
                                </div>
                                <span className="text-[10px] text-slate-500 font-mono">
                                  {item.driveUsedPercent}% used
                                </span>
                              </div>
                            )}
                            {item.isRecycleBinItem && item.originalPath && (
                              <span className="text-[10px] text-slate-400 truncate block">
                                Orig: {item.originalPath}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* File Size / Actions */}
                        <div className="flex items-center gap-1.5 text-right shrink-0">
                          {!item.isDir && !isDrive && (
                            <span className="text-[11px] font-mono text-slate-500 mr-1">
                              {item.size > 1048576
                                ? `${(item.size / 1048576).toFixed(1)} MB`
                                : `${(item.size / 1024).toFixed(0)} KB`}
                            </span>
                          )}

                          {/* Quick Action Buttons */}
                          {item.isDir || isDrive ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic();
                                sendFileCommand("list", getItemFullPath());
                              }}
                              className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 active:bg-blue-200 text-blue-700 border border-blue-200 rounded-md text-xs font-semibold cursor-pointer select-none active:scale-95 transition-transform"
                            >
                              Open ➔
                            </button>
                          ) : item.isRecycleBinItem ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic();
                                  sendFileCommand("restore_trash", "", { fileName: item.name });
                                }}
                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 text-emerald-700 border border-emerald-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                              >
                                Restore
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic();
                                  sendFileCommand("delete_trash_item", "", { fileName: item.name });
                                }}
                                className="px-2 py-1 bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 border border-rose-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                              >
                                Delete
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              {/* 👁️ View / Inspect without downloading */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openFilePreview(item, getItemFullPath());
                                }}
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 active:bg-amber-200 text-amber-700 border border-amber-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                                title="View / Inspect without downloading"
                              >
                                👁️ View
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic();
                                  sendFileCommand("download", getItemFullPath(), { fileName: item.name });
                                }}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-100 active:bg-blue-200 text-blue-700 border border-blue-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                                title="Download File"
                              >
                                ⬇️
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic();
                                  sendFileCommand("launch", getItemFullPath());
                                }}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 border border-slate-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                                title="Launch / Execute on Worker PC"
                              >
                                🚀
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic();
                                  if (confirm(`Delete '${item.name}'?`)) {
                                    sendFileCommand("delete", getItemFullPath());
                                  }
                                }}
                                className="px-2 py-1 bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 border border-rose-200 rounded-md text-[10px] font-bold cursor-pointer select-none active:scale-95 transition-transform"
                                title="Delete"
                              >
                                🗑️
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: FLEET DEVICES LIST                                                */}
        {/* ========================================================================= */}
        {activeTab === "fleet" && (
          <div className="flex flex-col gap-3">
            {/* Fleet Header & Search */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                placeholder="Search fleet by name, dept, host, IP..."
                value={fleetSearch}
                onChange={(e) => setFleetSearch(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 flex-1 min-w-[200px] focus:outline-hidden focus:ring-1 focus:ring-blue-500"
              />

              <button
                onClick={handleClearInactive}
                className="px-3 py-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 rounded-lg text-xs font-semibold border border-slate-200 transition-colors"
              >
                🗑️ Clear Inactive
              </button>
            </div>

            {/* Workers Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredWorkers.map((w) => {
                const isSelected = selectedWorkerId === w.workerId;
                const isOnline = currentTime > 0 ? currentTime - w.lastPing <= 16000 : true;

                return (
                  <div
                    key={w.workerId}
                    className={`bg-white rounded-xl border p-3.5 shadow-xs transition-all ${
                      isSelected
                        ? "border-blue-500 ring-2 ring-blue-500/20"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-xl">
                          {w.platform === "android" ? "📱" : "💻"}
                        </div>
                        <div>
                          <h4 className="font-bold text-sm text-slate-900">{w.name}</h4>
                          <span className="text-[11px] text-slate-500">{w.department || "Staff"}</span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            w.status === "streaming"
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : isOnline
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {w.status === "streaming" ? "🔴 STREAMING" : isOnline ? "🟢 ONLINE" : "⚪ IDLE"}
                        </span>
                        <span className="text-[10px] text-slate-400 mt-1 font-mono">
                          {currentTime > 0 ? `${Math.round((currentTime - w.lastPing) / 1000)}s ago` : "recently"}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs border-t border-slate-100 pt-2 text-slate-600">
                      <div>
                        <span className="text-slate-400 text-[10px] block">HOSTNAME</span>
                        <span className="font-mono font-medium truncate block">{w.hostname}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[10px] block">RESOLUTION</span>
                        <span className="font-mono font-medium">{w.screenResolution}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[10px] block">IP ADDRESS</span>
                        <span className="font-mono text-[11px]">{w.ip || "Direct"}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[10px] block">PLATFORM</span>
                        <span className="capitalize font-medium">{w.platform || "Windows"}</span>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        onClick={() => {
                          triggerHaptic();
                          setSelectedWorkerId(w.workerId);
                          setActiveTab("stream");
                        }}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                          isSelected
                            ? "bg-blue-600 text-white shadow-xs"
                            : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                        }`}
                      >
                        {isSelected ? "Active Target ✓" : "Select Device"}
                      </button>

                      <button
                        onClick={() => {
                          triggerHaptic();
                          setSelectedWorkerId(w.workerId);
                          setActiveTab("files");
                        }}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                      >
                        Browse Files ➔
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: CUSTOMER SERVICE LOGS                                             */}
        {/* ========================================================================= */}
        {activeTab === "cs" && (
          <div className="flex flex-col gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex items-center justify-between">
              <div>
                <h3 className="font-bold text-xs text-slate-800">Fleet Call & Support Logs</h3>
                <p className="text-[10px] text-slate-500">Live sync from worker dialers and CRM</p>
              </div>
              <button
                onClick={fetchCsLogs}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                🔄 Refresh
              </button>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              {csLogs.length === 0 ? (
                <div className="text-center p-8 text-slate-400 text-xs">
                  No customer service logs recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[550px] overflow-y-auto">
                  {csLogs.map((log) => (
                    <div key={log.id} className="p-3 text-xs flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">
                          {log.customerName} ({log.customerPhone})
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-600">
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">
                          {log.workerName}
                        </span>
                        <span>•</span>
                        <span className="capitalize">{log.type}</span>
                        <span>•</span>
                        <span className="capitalize font-semibold text-blue-600">{log.status}</span>
                      </div>
                      {log.notes && <p className="text-slate-500 mt-0.5 italic">{log.notes}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: FLEET GPS MAPS                                                    */}
        {/* ========================================================================= */}
        {activeTab === "gps" && (
          <div className="flex flex-col gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
              <h3 className="font-bold text-xs text-slate-800">Worker Geolocation & Movement</h3>
              <p className="text-[10px] text-slate-500">Real-time coordinates reported from mobile/desktop workers</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {workers.map((w) => (
                <div key={w.workerId} className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900">{w.name} ({w.hostname})</span>
                    <span className="text-[10px] font-mono text-slate-400">{w.ip || "Direct"}</span>
                  </div>

                  {w.location ? (
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 flex flex-col gap-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Latitude:</span>
                        <span className="font-mono font-bold">{w.location.latitude.toFixed(6)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Longitude:</span>
                        <span className="font-mono font-bold">{w.location.longitude.toFixed(6)}</span>
                      </div>
                      <a
                        href={`https://www.google.com/maps?q=${w.location.latitude},${w.location.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 block text-center py-1.5 bg-blue-600 text-white rounded-md font-bold text-xs shadow-xs"
                      >
                        📍 Open in Google Maps ➔
                      </a>
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-50 rounded-lg text-center text-slate-400 text-xs italic">
                      No GPS coordinates broadcasted yet.
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 6: ACTIVE DESKTOP APPLICATIONS & WINDOWS                            */}
        {/* ========================================================================= */}
        {activeTab === "apps" && (
          <div className="flex flex-col gap-3">
            {/* Header Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <span>🪟</span> Active Desktop Applications & Windows
                </h3>
                <p className="text-[11px] text-slate-500">
                  Inspect currently opened browser tabs, documents, and programs running on the worker PC.
                </p>
              </div>

              <button
                type="button"
                onClick={fetchActiveWindows}
                disabled={!selectedWorkerId || windowsLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg font-bold text-xs shadow-xs transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <span>🔄</span>
                <span>{windowsLoading ? "Scanning..." : "Refresh Windows"}</span>
              </button>
            </div>

            {/* Windows List */}
            {activeWindows.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center flex flex-col items-center justify-center shadow-xs">
                <span className="text-4xl mb-2">🪟</span>
                <p className="font-bold text-sm text-slate-800">No active applications scanned yet</p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  {selectedWorkerId
                    ? "Click 'Refresh Windows' above to inspect open programs and tabs on this worker PC."
                    : "Select a worker from the top target selector."}
                </p>
                {selectedWorkerId && (
                  <button
                    type="button"
                    onClick={fetchActiveWindows}
                    className="mt-3 px-4 py-2 bg-blue-600 text-white rounded-lg font-bold text-xs shadow-xs"
                  >
                    Scan Windows Now
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeWindows.map((win, idx) => (
                  <div
                    key={`${win.pid}-${idx}`}
                    className={`bg-white rounded-xl border p-3.5 shadow-xs flex flex-col justify-between gap-2.5 transition-all ${
                      win.isActive
                        ? "border-emerald-400 bg-emerald-50/20 ring-1 ring-emerald-400/50"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="text-2xl shrink-0 mt-0.5">
                          {win.appName.toLowerCase().includes("chrome")
                            ? "🌐"
                            : win.appName.toLowerCase().includes("edge")
                            ? "🧭"
                            : win.appName.toLowerCase().includes("notepad")
                            ? "📝"
                            : win.appName.toLowerCase().includes("code")
                            ? "💻"
                            : win.appName.toLowerCase().includes("excel") || win.appName.toLowerCase().includes("word")
                            ? "📊"
                            : win.appName.toLowerCase().includes("telegram")
                            ? "✈️"
                            : "🪟"}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-xs text-slate-900 truncate">
                              {win.appName}
                            </span>
                            {win.isActive && (
                              <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-extrabold uppercase animate-pulse">
                                Active Focus
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-700 font-medium line-clamp-2 mt-0.5">
                            {win.title}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-[10px] font-mono text-slate-500 block">PID: {win.pid}</span>
                        {win.memoryMb > 0 && (
                          <span className="text-[10px] font-mono font-semibold text-slate-600 block">
                            {win.memoryMb} MB RAM
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Window Actions */}
                    <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => focusWorkerWindow(win.pid, win.title)}
                        className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 active:bg-blue-200 text-blue-700 rounded-md font-bold text-[11px] border border-blue-200 transition-transform active:scale-95 cursor-pointer"
                        title="Bring this window to foreground"
                      >
                        ↗️ Bring to Front
                      </button>
                      <button
                        type="button"
                        onClick={() => closeWorkerWindow(win.pid, win.title)}
                        className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 rounded-md font-bold text-[11px] border border-rose-200 transition-transform active:scale-95 cursor-pointer"
                        title="Force close this application"
                      >
                        ✕ Close App
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 👁️ IN-APP FILE & PHOTO PREVIEW MODAL (View without downloading) */}
        {filePreview?.open && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in">
            <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
              {/* Modal Header */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xl">
                    {filePreview.fileType === "image" ? "🖼️" : filePreview.fileType === "text" ? "📄" : "📑"}
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-slate-800 truncate">
                      {filePreview.fileName}
                    </h3>
                    <p className="text-[10px] text-slate-400 font-mono">
                      Worker File Preview • {filePreview.fileType.toUpperCase()}
                      {filePreview.fileSize ? ` • ${(filePreview.fileSize / 1024).toFixed(0)} KB` : ""}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFilePreview(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 text-lg transition-colors cursor-pointer select-none"
                >
                  ✕
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-4 overflow-y-auto flex-1 flex flex-col items-center justify-center min-h-[240px] bg-slate-50/50">
                {filePreview.loading ? (
                  <div className="flex flex-col items-center gap-2.5 py-10">
                    <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs font-semibold text-slate-600">
                      Loading preview from worker PC...
                    </span>
                  </div>
                ) : filePreview.fileType === "image" && filePreview.fileData ? (
                  <div className="flex flex-col items-center gap-2 w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`data:${filePreview.mimeType || "image/jpeg"};base64,${filePreview.fileData}`}
                      alt={filePreview.fileName}
                      className="max-h-[60vh] max-w-full rounded-xl object-contain shadow-md border border-slate-200"
                    />
                  </div>
                ) : filePreview.fileType === "text" && filePreview.textContent !== undefined ? (
                  <div className="w-full">
                    <pre className="p-3 bg-slate-900 text-emerald-400 rounded-xl text-xs font-mono overflow-auto max-h-[60vh] whitespace-pre-wrap leading-relaxed shadow-inner">
                      {filePreview.textContent}
                    </pre>
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <span className="text-3xl block mb-2">📁</span>
                    <p className="text-xs text-slate-600 font-semibold mb-1">
                      Preview loaded for {filePreview.fileName}
                    </p>
                    <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                      Click below if you wish to download a full local copy to your device.
                    </p>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  {filePreview.fileType === "image" ? "Viewed in-app without downloading" : "Direct inspection"}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      sendFileCommand("download", filePreview.fullPath, {
                        fileName: filePreview.fileName,
                      });
                      setFilePreview(null);
                    }}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer select-none active:scale-95 transition-transform shadow-xs flex items-center gap-1.5"
                  >
                    <span>⬇️</span> Download to Device
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilePreview(null)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer select-none"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ⚡ REMOTE POWER MANAGEMENT CONFIRMATION MODAL */}
        {powerModal?.open && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center gap-3">
                <span className="text-2xl">
                  {powerModal.action === "shutdown"
                    ? "🛑"
                    : powerModal.action === "restart"
                    ? "🔄"
                    : "🌙"}
                </span>
                <div>
                  <h3 className="font-bold text-sm text-slate-800">
                    {powerModal.action === "shutdown"
                      ? "Remote PC Shutdown"
                      : powerModal.action === "restart"
                      ? "Remote PC Reboot / Restart"
                      : "Remote PC Sleep Mode"}
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Worker: {selectedWorker?.name || "Selected Worker"}
                  </p>
                </div>
              </div>
              <div className="p-4 text-xs text-slate-600 space-y-2">
                <p>
                  Are you sure you want to send this power command?
                </p>
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-[11px] leading-relaxed">
                  {powerModal.action === "shutdown" && (
                    <span>⚠️ The worker computer will immediately shut down. The relay session will disconnect.</span>
                  )}
                  {powerModal.action === "restart" && (
                    <span>⚠️ The worker computer will reboot. The worker agent will reconnect upon Windows restart if autostart is enabled.</span>
                  )}
                  {powerModal.action === "sleep" && (
                    <span>🌙 The worker computer will immediately enter sleep/suspend mode to save energy.</span>
                  )}
                </div>
              </div>
              <div className="px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPowerModal(null)}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer select-none"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executePowerAction}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer select-none active:scale-95 transition-transform shadow-xs flex items-center gap-1.5 ${
                    powerModal.action === "shutdown"
                      ? "bg-rose-600 hover:bg-rose-700"
                      : powerModal.action === "restart"
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-indigo-600 hover:bg-indigo-700"
                  }`}
                >
                  <span>
                    {powerModal.action === "shutdown"
                      ? "Yes, Shut Down"
                      : powerModal.action === "restart"
                      ? "Yes, Reboot"
                      : "Yes, Sleep Mode"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* 24/7 Keepalive Footer Bar */}
      <footer className="mt-auto bg-white border-t border-slate-200 px-3 py-2 text-center text-[11px] text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-1">
          <span>TeamScreen Relay • 24/7 Serverless Gateway</span>
          <span className="font-mono text-emerald-600 font-semibold">
            {pingStatus} • bot: @ceoadminappworkersrelaybot
          </span>
        </div>
      </footer>
    </div>
  );
}
