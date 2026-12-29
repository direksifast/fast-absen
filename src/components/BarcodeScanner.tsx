import { useState, useEffect, useRef, useCallback } from "react";
import * as faceapi from "face-api.js";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  AlertTriangle,
  QrCode,
  Scan,
  ScanFace,
  Upload,
  MapPin,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { Employee, LocationData, AppSettings } from "../types";

// ─── Module-level Face AI Singleton Cache (Loaded ONCE per session) ──────────
const FACE_MODEL_URL =
  "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights";

let faceModelsPromise: Promise<void> | null = null;
let faceModelsLoaded = false;

function detectIsIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

/**
 * Loads face-api.js models once, caches them in memory, and performs a tiny
 * shader warm-up pass so iOS Safari WebGL & Android WebView do not stall on frame 1.
 */
async function ensureFaceModelsLoaded(
  onProgress?: (label: string) => void
): Promise<void> {
  if (faceModelsLoaded) return;
  if (faceModelsPromise) return faceModelsPromise;

  faceModelsPromise = (async () => {
    try {
      onProgress?.("Memuat detektor wajah...");
      await faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODEL_URL);

      onProgress?.("Memuat pengenalan biometrik...");
      await Promise.all([
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACE_MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODEL_URL),
      ]);

      // Warm up WebGL shaders on a tiny dummy canvas so first real frame is fast
      onProgress?.("Menyiapkan akselerasi kamera...");
      try {
        const warmCanvas = document.createElement("canvas");
        warmCanvas.width = 160;
        warmCanvas.height = 160;
        const wCtx = warmCanvas.getContext("2d");
        if (wCtx) {
          wCtx.fillStyle = "#808080";
          wCtx.fillRect(0, 0, 160, 160);
          await faceapi.detectSingleFace(
            warmCanvas,
            new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.9 })
          );
        }
      } catch {
        // Warm-up failure is non-fatal
      }

      faceModelsLoaded = true;
    } catch (err) {
      faceModelsPromise = null;
      throw err;
    }
  })();

  return faceModelsPromise;
}

/**
 * Maps a bounding box from source canvas coordinates into displayed video box coordinates,
 * accurately accounting for CSS `object-cover` cropping and horizontal mirroring.
 */
function mapBoxToObjectCover(
  box: { x: number; y: number; width: number; height: number },
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mirror: boolean
) {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;

  let scale: number;
  let offsetX = 0;
  let offsetY = 0;

  if (srcRatio > dstRatio) {
    scale = dstH / srcH;
    offsetX = (srcW * scale - dstW) / 2;
  } else {
    scale = dstW / srcW;
    offsetY = (srcH * scale - dstH) / 2;
  }

  const width = box.width * scale;
  const height = box.height * scale;
  const rawX = box.x * scale - offsetX;
  const y = box.y * scale - offsetY;
  const x = mirror ? dstW - rawX - width : rawX;

  return { x, y, width, height };
}

function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 4500): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("playing", onReady);
      clearTimeout(timer);
      resolve();
    };
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) done();
    };
    const timer = setTimeout(done, timeoutMs);
    video.addEventListener("loadedmetadata", onReady);
    video.addEventListener("playing", onReady);
  });
}

// ─── Resilient GPS Acquisition (High Accuracy -> Network/Wi-Fi Fallback) ─────
function getPositionPromise(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

async function acquireLocation(timeoutMs = 10000): Promise<LocationData> {
  if (!navigator.geolocation) {
    throw new Error("Perangkat/browser tidak mendukung GPS.");
  }

  // Step 1: Try high accuracy GPS with watchPosition (accepts <= 300m immediately)
  try {
    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      let bestPos: GeolocationPosition | null = null;
      let watchId: number | undefined;
      let finished = false;

      const cleanup = () => {
        if (watchId !== undefined) {
          navigator.geolocation.clearWatch(watchId);
          watchId = undefined;
        }
        clearTimeout(timer);
      };

      const timer = setTimeout(() => {
        if (finished) return;
        finished = true;
        cleanup();
        if (bestPos) resolve(bestPos);
        else reject(new Error("HIGH_ACCURACY_TIMEOUT"));
      }, timeoutMs);

      try {
        watchId = navigator.geolocation.watchPosition(
          (position) => {
            if (finished) return;
            if (!bestPos || position.coords.accuracy < bestPos.coords.accuracy) {
              bestPos = position;
            }
            if (position.coords.accuracy <= 300) {
              finished = true;
              cleanup();
              resolve(position);
            }
          },
          (error) => {
            if (finished) return;
            if (error.code === error.PERMISSION_DENIED) {
              finished = true;
              cleanup();
              reject(error);
            } else if (!bestPos) {
              finished = true;
              cleanup();
              reject(error);
            }
          },
          {
            enableHighAccuracy: true,
            timeout: timeoutMs,
            maximumAge: 60000,
          }
        );
      } catch (e) {
        finished = true;
        cleanup();
        reject(e);
      }
    });

    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch (err: any) {
    // If permission was explicitly denied, do not retry silently
    if (err?.code === 1) {
      throw new Error(
        "Izin lokasi GPS ditolak. Aktifkan izin Lokasi untuk FAST ABSEN di Pengaturan HP."
      );
    }

    // Step 2: Indoor fallback using network/Wi-Fi/cell location (fast on Android!)
    try {
      const fallbackPos = await getPositionPromise({
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 180000,
      });
      return { lat: fallbackPos.coords.latitude, lng: fallbackPos.coords.longitude };
    } catch (fbErr: any) {
      if (fbErr?.code === 1) {
        throw new Error(
          "Izin lokasi GPS ditolak. Aktifkan izin Lokasi untuk FAST ABSEN di Pengaturan HP."
        );
      }
      throw new Error(
        "Gagal mengunci lokasi GPS. Pastikan GPS/Lokasi HP aktif & beri izin lokasi akurat."
      );
    }
  }
}

export function BarcodeScanner({
  onScan,
  onRegisterFace,
  disabled,
  employees,
  targetEmployeeId,
  forceMode,
  title,
  appSettings = { allowQrScan: true, allowFaceScan: true },
}: {
  onScan: (employeeId: string, photoData?: string, location?: LocationData) => void;
  onRegisterFace?: (employeeId: string, descriptor: number[], photoData?: string) => Promise<void>;
  disabled?: boolean;
  employees: Employee[];
  targetEmployeeId?: string;
  forceMode?: "qr" | "face";
  title?: string;
  appSettings?: AppSettings;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectingRef = useRef(false);
  const sessionIdRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const locationPromiseRef = useRef<Promise<LocationData> | null>(null);
  const locationValueRef = useRef<LocationData | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isIOSRef = useRef(detectIsIOS());

  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const initialMode =
    forceMode || (!appSettings.allowQrScan && appSettings.allowFaceScan ? "face" : "qr");
  const [scanMode, setScanMode] = useState<"qr" | "face">(initialMode);

  const [modelReady, setModelReady] = useState(faceModelsLoaded);
  const [modelLoadingText, setModelLoadingText] = useState<string | null>(null);

  const [faceStatus, setFaceStatus] = useState<"idle" | "matching" | "green" | "red">("idle");
  const [faceStatusText, setFaceStatusText] = useState<string>("Mencari wajah...");
  const [faceBox, setFaceBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [matchProgress, setMatchProgress] = useState<{ current: number; total: number } | null>(
    null
  );

  const [gpsStatus, setGpsStatus] = useState<"idle" | "searching" | "ready" | "error">("idle");
  const [uploadScanData, setUploadScanData] = useState<{ imageSrc: string } | null>(null);

  useEffect(() => {
    if (!forceMode) {
      if (!appSettings.allowQrScan && appSettings.allowFaceScan && scanMode !== "face") {
        setScanMode("face");
      } else if (appSettings.allowQrScan && !appSettings.allowFaceScan && scanMode !== "qr") {
        setScanMode("qr");
      }
    }
  }, [appSettings.allowQrScan, appSettings.allowFaceScan, forceMode, scanMode]);

  // Preload face AI models silently when face scan mode is selected
  useEffect(() => {
    if (scanMode !== "face" || !appSettings.allowFaceScan || faceModelsLoaded) return;
    let cancelled = false;
    setModelLoadingText("Menyiapkan AI wajah...");
    ensureFaceModelsLoaded((msg) => {
      if (!cancelled) setModelLoadingText(msg);
    })
      .then(() => {
        if (!cancelled) {
          setModelReady(true);
          setModelLoadingText(null);
        }
      })
      .catch((err) => {
        console.warn("[BarcodeScanner] Background model preload failed:", err);
        if (!cancelled) setModelLoadingText(null);
      });
    return () => {
      cancelled = true;
    };
  }, [scanMode, appSettings.allowFaceScan]);

  const stopCamera = useCallback(() => {
    sessionIdRef.current += 1;
    detectingRef.current = false;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setActive(false);
    setStarting(false);
    setScanning(false);
    setFaceStatus("idle");
    setFaceStatusText("Mencari wajah...");
    setFaceBox(null);
    setMatchProgress(null);
  }, []);

  const capturePhoto = useCallback((): string | undefined => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return undefined;
    try {
      const maxDim = 640;
      let w = video.videoWidth;
      let h = video.videoHeight;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h / w) * maxDim);
          w = maxDim;
        } else {
          w = Math.round((w / h) * maxDim);
          h = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return undefined;

      if (scanMode === "face") {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, w, h);
      return canvas.toDataURL("image/jpeg", 0.65);
    } catch {
      return undefined;
    }
  }, [scanMode]);

  const ensureOffscreenCanvas = (width: number, height: number) => {
    if (!offscreenCanvasRef.current) {
      offscreenCanvasRef.current = document.createElement("canvas");
    }
    const c = offscreenCanvasRef.current;
    if (c.width !== width) c.width = width;
    if (c.height !== height) c.height = height;
    return c;
  };

  // Start or restart GPS fetch cleanly (never keeps a dead rejected promise!)
  const startGpsFetch = useCallback((mySession: number) => {
    setGpsStatus("searching");
    const locPromise = acquireLocation(10000);
    locationPromiseRef.current = locPromise;
    locPromise
      .then((loc) => {
        if (sessionIdRef.current === mySession) {
          locationValueRef.current = loc;
          setGpsStatus("ready");
        }
      })
      .catch(() => {
        // Clear dead promise so next attempt retries fresh!
        if (locationPromiseRef.current === locPromise) {
          locationPromiseRef.current = null;
        }
        if (sessionIdRef.current === mySession) {
          setGpsStatus("error");
        }
      });
    return locPromise;
  }, []);

  const resolveGpsForScan = useCallback(async (): Promise<LocationData | null> => {
    if (locationValueRef.current) return locationValueRef.current;

    if (locationPromiseRef.current) {
      try {
        const loc = await locationPromiseRef.current;
        locationValueRef.current = loc;
        setGpsStatus("ready");
        return loc;
      } catch {
        // Clear rejected promise and fall through to a fresh retry
        locationPromiseRef.current = null;
      }
    }

    setGpsStatus("searching");
    try {
      const loc = await acquireLocation(10000);
      locationValueRef.current = loc;
      locationPromiseRef.current = null;
      setGpsStatus("ready");
      return loc;
    } catch (err: any) {
      locationPromiseRef.current = null;
      setGpsStatus("error");
      setError(
        err?.message || "Gagal mendapatkan lokasi GPS. Pastikan izin lokasi diaktifkan."
      );
      return null;
    }
  }, []);

  const handleRetryGps = useCallback(() => {
    setError(null);
    locationValueRef.current = null;
    locationPromiseRef.current = null;
    startGpsFetch(sessionIdRef.current);
  }, [startGpsFetch]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    const reader = new FileReader();
    reader.onload = async (e) => {
      const img = new Image();
      img.onload = async () => {
        const maxDim = 900;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height / width) * maxDim);
            width = maxDim;
          } else {
            width = Math.round((width / height) * maxDim);
            height = maxDim;
          }
        }
        const canvas = ensureOffscreenCanvas(width, height);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: "dontInvert",
        });

        if (!code) {
          setError("Gagal membaca QR Code dari gambar. Pastikan gambar jelas dan tidak blur.");
          return;
        }
        const val = code.data;
        if (!employees.find((emp) => emp.id === val)) {
          setError("QR Code tidak valid atau karyawan tidak ditemukan.");
          return;
        }
        if (targetEmployeeId && val !== targetEmployeeId) {
          setError(`QR Code tidak cocok! Scan QR Code milik Anda sendiri (${targetEmployeeId}).`);
          return;
        }

        const locData = await resolveGpsForScan();
        if (!locData) return;

        const photo = e.target?.result as string;
        setUploadScanData({ imageSrc: photo });
        setTimeout(() => {
          setUploadScanData(null);
          onScan(val, photo, locData);
        }, 1200);
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const startCamera = useCallback(async () => {
    const mySession = ++sessionIdRef.current;
    const isIOS = isIOSRef.current;
    setError(null);
    setStarting(true);
    setFaceBox(null);
    setMatchProgress(null);
    setFaceStatus("idle");
    setFaceStatusText("Mencari wajah...");
    locationValueRef.current = null;
    locationPromiseRef.current = null;

    // 1. Open camera FIRST inside user gesture handler!
    // Crucial on BOTH iOS Safari (gesture requirement) AND Capacitor Android
    // (prevents Camera + GPS permission popups from overwriting BridgeWebChromeClient's single listener!).
    let stream: MediaStream;
    try {
      const idealConstraints: MediaStreamConstraints =
        scanMode === "face"
          ? {
              audio: false,
              video: {
                facingMode: { ideal: "user" },
                width: { ideal: isIOS ? 480 : 640, max: 720 },
                height: { ideal: isIOS ? 640 : 480, max: 960 },
                frameRate: { ideal: 24, max: 30 },
              },
            }
          : {
              audio: false,
              video: {
                facingMode: { ideal: "environment" },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
            };

      try {
        stream = await navigator.mediaDevices.getUserMedia(idealConstraints);
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: scanMode === "qr" ? "environment" : "user" },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        }
      }
    } catch (camErr: any) {
      if (sessionIdRef.current !== mySession) return;
      setStarting(false);
      if (camErr?.name === "NotAllowedError") {
        setError("Akses kamera ditolak. Izinkan kamera di pengaturan aplikasi/HP Anda.");
      } else if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError("Kamera diblokir. Pastikan URL diawali 'https://'.");
      } else {
        setError(camErr?.message || "Gagal membuka kamera perangkat.");
      }
      return;
    }

    if (sessionIdRef.current !== mySession) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    streamRef.current = stream;
    const video = videoRef.current;
    if (video) {
      video.setAttribute("playsinline", "true");
      video.setAttribute("webkit-playsinline", "true");
      video.muted = true;
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // retry automatically once metadata arrives
      }
      await waitForVideoReady(video, 4500);
    }

    if (sessionIdRef.current !== mySession) return;

    setActive(true);
    setStarting(false);
    detectingRef.current = true;
    setScanning(true);

    // 2. NOW trigger GPS acquisition cleanly in the background (zero permission collision!)
    startGpsFetch(mySession);

    // ─── MODE 1: QR CODE SCANNER ──────────────────────────────────────────────
    if (scanMode === "qr") {
      const qrLoop = async () => {
        if (!detectingRef.current || sessionIdRef.current !== mySession || !videoRef.current)
          return;
        try {
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const cropSize = Math.min(v.videoWidth, v.videoHeight) * 0.65;
            const cropX = (v.videoWidth - cropSize) / 2;
            const cropY = (v.videoHeight - cropSize) / 2;
            const targetSize = Math.min(420, Math.round(cropSize));

            const canvas = ensureOffscreenCanvas(targetSize, targetSize);
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, cropX, cropY, cropSize, cropSize, 0, 0, targetSize, targetSize);
              const imageData = ctx.getImageData(0, 0, targetSize, targetSize);
              const code = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: "dontInvert",
              });

              if (code) {
                const val = code.data;
                if (employees.find((e) => e.id === val)) {
                  if (targetEmployeeId && val !== targetEmployeeId) {
                    setError(
                      `QR Code tidak cocok! Scan QR Code milik Anda sendiri (${targetEmployeeId}).`
                    );
                  } else {
                    detectingRef.current = false;
                    setScanning(false);
                    setError(null);
                    const photo = capturePhoto();
                    const locData = await resolveGpsForScan();
                    if (sessionIdRef.current !== mySession) return;
                    if (!locData) {
                      detectingRef.current = true;
                      setScanning(true);
                    } else {
                      stopCamera();
                      onScan(val, photo, locData);
                      return;
                    }
                  }
                }
              }
            }
          }
        } catch {
          // continue loop
        }
        if (detectingRef.current && sessionIdRef.current === mySession) {
          timerRef.current = setTimeout(qrLoop, 90);
        }
      };
      qrLoop();
      return;
    }

    // ─── MODE 2: FACE SCAN (STEADY & FAST ON ANDROID APK + iOS SAFARI) ────────
    try {
      if (!faceModelsLoaded) {
        setModelLoadingText("Memuat modul AI wajah...");
        await ensureFaceModelsLoaded((msg) => {
          if (sessionIdRef.current === mySession) setModelLoadingText(msg);
        });
      }
      if (sessionIdRef.current !== mySession) return;
      setModelReady(true);
      setModelLoadingText(null);
    } catch (err) {
      console.error("Failed to load face recognition models:", err);
      if (sessionIdRef.current === mySession) {
        setModelLoadingText(null);
        setError(
          "Gagal memuat model biometrik wajah. Pastikan koneksi internet aktif lalu coba lagi."
        );
      }
      return;
    }

    const targetEmp = employees.find((e) => e.id === targetEmployeeId);
    const hasRegisteredFace = !!(targetEmp?.faceDescriptor && targetEmp.faceDescriptor.length > 0);
    const savedTargetDescriptor =
      hasRegisteredFace && targetEmp?.faceDescriptor
        ? new Float32Array(targetEmp.faceDescriptor)
        : null;
    const otherEmpDescriptors = employees
      .filter(
        (emp) => emp.id !== targetEmployeeId && emp.faceDescriptor && emp.faceDescriptor.length > 0
      )
      .map((emp) => ({
        name: emp.name,
        descriptor: new Float32Array(emp.faceDescriptor!),
      }));

    const REQUIRED_MATCH_FRAMES = 2;
    const REQUIRED_ENROLL_FRAMES = 3;
    const STRICT_THRESHOLD = 0.55;
    const DET_MAX_DIM = isIOS ? 320 : 416;
    const detectorOpts = new faceapi.TinyFaceDetectorOptions({
      inputSize: isIOS ? 160 : 224,
      scoreThreshold: 0.4,
    });

    let consistentFrames = 0;
    let missedFrames = 0;
    let isScanned = false;

    const faceLoop = async () => {
      if (!detectingRef.current || sessionIdRef.current !== mySession || isScanned) return;
      const v = videoRef.current;
      if (!v || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) {
        timerRef.current = setTimeout(faceLoop, 120);
        return;
      }

      let nextDelay = isIOS ? 100 : 60;

      try {
        const srcW = v.videoWidth;
        const srcH = v.videoHeight;
        const ratio = Math.min(DET_MAX_DIM / srcW, DET_MAX_DIM / srcH, 1);
        const detW = Math.max(160, Math.round(srcW * ratio));
        const detH = Math.max(160, Math.round(srcH * ratio));

        const detCanvas = ensureOffscreenCanvas(detW, detH);
        const ctx = detCanvas.getContext("2d");
        if (!ctx) {
          timerRef.current = setTimeout(faceLoop, 120);
          return;
        }
        ctx.drawImage(v, 0, 0, detW, detH);

        // Single clean detection pass with landmarks & descriptor
        // (avoids mismatch/flicker between separate quickDet and fullDet calls!)
        const fullDetection = await faceapi
          .detectSingleFace(detCanvas, detectorOpts)
          .withFaceLandmarks(true)
          .withFaceDescriptor();

        if (!detectingRef.current || sessionIdRef.current !== mySession || isScanned) return;

        if (!fullDetection) {
          missedFrames += 1;
          // 2-frame grace window so UI does not violently flicker on tiny motion/blur
          if (missedFrames >= 3) {
            consistentFrames = 0;
            setFaceBox(null);
            setMatchProgress(null);
            setFaceStatus("idle");
            setFaceStatusText("Mencari wajah...");
          }
          nextDelay = isIOS ? 110 : 80;
        } else {
          missedFrames = 0;
          const displayW = v.clientWidth;
          const displayH = v.clientHeight;
          const mappedBox = mapBoxToObjectCover(
            fullDetection.detection.box,
            detW,
            detH,
            displayW,
            displayH,
            true
          );
          setFaceBox(mappedBox);

          const faceSizeRatio = fullDetection.detection.box.width / detW;
          if (faceSizeRatio < 0.14) {
            consistentFrames = 0;
            setMatchProgress(null);
            setFaceStatus("idle");
            setFaceStatusText("Dekatkan wajah ke kamera");
            nextDelay = 120;
          } else if (!targetEmployeeId || !targetEmp) {
            setError("Wajib pilih nama karyawan terlebih dahulu sebelum Face Scan!");
            setFaceStatus("red");
            setFaceStatusText("Pilih karyawan terlebih dahulu");
            nextDelay = 250;
          } else {
            // Cross-check against other employees (anti-titip absen)
            let closestOtherEmp: { name: string; distance: number } | null = null;
            for (let i = 0; i < otherEmpDescriptors.length; i++) {
              const other = otherEmpDescriptors[i];
              const dist = faceapi.euclideanDistance(fullDetection.descriptor, other.descriptor);
              if (!closestOtherEmp || dist < closestOtherEmp.distance) {
                closestOtherEmp = { name: other.name, distance: dist };
              }
            }

            if (savedTargetDescriptor) {
              const targetDistance = faceapi.euclideanDistance(
                fullDetection.descriptor,
                savedTargetDescriptor
              );

              if (
                closestOtherEmp &&
                closestOtherEmp.distance <= STRICT_THRESHOLD &&
                closestOtherEmp.distance < targetDistance
              ) {
                consistentFrames = 0;
                setMatchProgress(null);
                setFaceStatus("red");
                setFaceStatusText(`Terdeteksi: ${closestOtherEmp.name}`);
                setError(
                  `Wajah ini terdeteksi sebagai ${closestOtherEmp.name}, bukan ${targetEmp.name}. Titip absen ditolak!`
                );
                nextDelay = 260;
              } else if (targetDistance <= STRICT_THRESHOLD) {
                setError(null);
                consistentFrames += 1;
                setFaceStatus("green");
                setMatchProgress({ current: consistentFrames, total: REQUIRED_MATCH_FRAMES });
                setFaceStatusText(`Wajah Cocok (${consistentFrames}/${REQUIRED_MATCH_FRAMES})`);

                if (consistentFrames >= REQUIRED_MATCH_FRAMES) {
                  isScanned = true;
                  detectingRef.current = false;
                  const photo = capturePhoto();
                  setFaceStatusText("Mengunci lokasi GPS...");
                  const locData = await resolveGpsForScan();
                  if (sessionIdRef.current !== mySession) return;
                  if (!locData) {
                    // Stop loop briefly instead of hammering GPS in an infinite flicker loop
                    setFaceStatus("red");
                    setFaceStatusText("GPS belum terkunci");
                    isScanned = false;
                    consistentFrames = 0;
                    setMatchProgress(null);
                    detectingRef.current = true;
                    nextDelay = 1800;
                  } else {
                    setFaceStatusText(`Terverifikasi: ${targetEmp.name}`);
                    setScanning(false);
                    setTimeout(() => {
                      stopCamera();
                      onScan(targetEmployeeId, photo, locData);
                    }, 260);
                    return;
                  }
                }
              } else {
                consistentFrames = 0;
                setMatchProgress(null);
                setFaceStatus("red");
                const similarity = Math.max(0, Math.round((1 - targetDistance) * 100));
                setFaceStatusText(`Tidak cocok (${similarity}%)`);
                setError(
                  `Wajah tidak cocok dengan profil ${targetEmp.name} (Kemiripan: ${similarity}%). Pastikan pencahayaan cukup.`
                );
                nextDelay = 220;
              }
            } else {
              // First-time auto-enrollment
              if (closestOtherEmp && closestOtherEmp.distance <= STRICT_THRESHOLD) {
                consistentFrames = 0;
                setMatchProgress(null);
                setFaceStatus("red");
                setFaceStatusText(`Terdaftar: ${closestOtherEmp.name}`);
                setError(
                  `Wajah ini sudah terdaftar atas nama ${closestOtherEmp.name}. Tidak dapat didaftarkan untuk ${targetEmp.name}!`
                );
                nextDelay = 260;
              } else {
                setError(null);
                consistentFrames += 1;
                setFaceStatus("green");
                setMatchProgress({ current: consistentFrames, total: REQUIRED_ENROLL_FRAMES });
                setFaceStatusText(`Merekam wajah (${consistentFrames}/${REQUIRED_ENROLL_FRAMES})`);

                if (consistentFrames >= REQUIRED_ENROLL_FRAMES) {
                  isScanned = true;
                  detectingRef.current = false;
                  setFaceStatusText("Mengunci lokasi GPS...");
                  const photo = capturePhoto();
                  const descriptorArr = Array.from(fullDetection.descriptor);
                  const locData = await resolveGpsForScan();
                  if (sessionIdRef.current !== mySession) return;
                  if (!locData) {
                    setFaceStatus("red");
                    setFaceStatusText("GPS belum terkunci");
                    isScanned = false;
                    consistentFrames = 0;
                    setMatchProgress(null);
                    detectingRef.current = true;
                    nextDelay = 1800;
                  } else {
                    setScanning(false);
                    setFaceStatusText("Menyimpan biometrik...");
                    if (onRegisterFace) {
                      try {
                        await onRegisterFace(targetEmployeeId, descriptorArr, photo);
                      } catch (regErr) {
                        console.error("Face registration error:", regErr);
                      }
                    }
                    stopCamera();
                    onScan(targetEmployeeId, photo, locData);
                    return;
                  }
                }
              }
            }
          }
        }
      } catch (loopErr) {
        console.warn("Face detection loop warning:", loopErr);
        nextDelay = 200;
      }

      if (detectingRef.current && sessionIdRef.current === mySession && !isScanned) {
        timerRef.current = setTimeout(faceLoop, nextDelay);
      }
    };

    faceLoop();
  }, [
    scanMode,
    employees,
    targetEmployeeId,
    capturePhoto,
    startGpsFetch,
    resolveGpsForScan,
    stopCamera,
    onScan,
    onRegisterFace,
  ]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  useEffect(() => {
    if (active || starting) {
      stopCamera();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanMode]);

  if (forceMode === "face" && !appSettings.allowFaceScan) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-center">
        <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto mb-2" />
        <p className="text-sm font-bold text-amber-900">Scan Wajah Sedang Dinonaktifkan</p>
        <p className="text-xs text-amber-700 mt-1">Fitur scan wajah sedang dimatikan sementara oleh Admin.</p>
      </div>
    );
  }

  if (forceMode === "qr" && !appSettings.allowQrScan) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-center">
        <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto mb-2" />
        <p className="text-sm font-bold text-amber-900">Scan QR Code Sedang Dinonaktifkan</p>
        <p className="text-xs text-amber-700 mt-1">Fitur scan QR Code sedang dimatikan sementara oleh Admin.</p>
      </div>
    );
  }

  if (!appSettings.allowQrScan && !appSettings.allowFaceScan) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-3">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h4 className="font-bold text-amber-900 text-sm">Metode Absen Sedang Pemeliharaan</h4>
        <p className="text-xs text-amber-700 mt-1 leading-relaxed">
          Fitur Absen QR Code &amp; Scan Wajah sedang dinonaktifkan sementara oleh Admin.
        </p>
      </div>
    );
  }

  const boxColorClasses =
    faceStatus === "green"
      ? "border-emerald-400"
      : faceStatus === "red"
      ? "border-rose-500"
      : faceStatus === "matching"
      ? "border-sky-400"
      : "border-teal-400";

  const statusPillClasses =
    faceStatus === "green"
      ? "bg-emerald-600 text-white shadow-emerald-600/40"
      : faceStatus === "red"
      ? "bg-rose-600 text-white shadow-rose-600/40"
      : faceStatus === "matching"
      ? "bg-slate-900/85 text-sky-300 border border-sky-400/40"
      : "bg-slate-900/85 text-teal-300 border border-teal-400/40";

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-border flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            {scanMode === "face" ? (
              <ScanFace className="w-4 h-4" />
            ) : (
              <Scan className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-bold text-sm text-foreground leading-tight">
              {title || (scanMode === "face" ? "Scan Wajah Biometrik" : "Scan QR Code")}
            </p>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              {scanning && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Aktif
                </span>
              )}
              {scanMode === "face" && (
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    modelReady ? "text-teal-600" : "text-slate-500"
                  }`}
                >
                  {modelReady ? (
                    <>
                      <Sparkles className="w-3 h-3" /> AI Siap
                    </>
                  ) : modelLoadingText ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" /> {modelLoadingText}
                    </>
                  ) : (
                    "AI Mode Cepat"
                  )}
                </span>
              )}
              {gpsStatus !== "idle" && (
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    gpsStatus === "ready"
                      ? "text-emerald-600"
                      : gpsStatus === "error"
                      ? "text-rose-600"
                      : "text-amber-600"
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  {gpsStatus === "ready"
                    ? "GPS Siap"
                    : gpsStatus === "error"
                    ? "GPS Gagal"
                    : "Mencari GPS…"}
                </span>
              )}
            </div>
          </div>
        </div>

        {!forceMode && (
          <div className="flex bg-muted p-1 rounded-xl shrink-0">
            <button
              type="button"
              disabled={!appSettings.allowQrScan}
              onClick={() => appSettings.allowQrScan && setScanMode("qr")}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                scanMode === "qr"
                  ? "bg-card text-primary shadow-sm"
                  : !appSettings.allowQrScan
                  ? "opacity-40 cursor-not-allowed text-muted-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <QrCode className="w-3.5 h-3.5" /> QR Code
            </button>
            <button
              type="button"
              disabled={!appSettings.allowFaceScan}
              onClick={() => appSettings.allowFaceScan && setScanMode("face")}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                scanMode === "face"
                  ? "bg-card text-primary shadow-sm"
                  : !appSettings.allowFaceScan
                  ? "opacity-40 cursor-not-allowed text-muted-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ScanFace className="w-3.5 h-3.5" /> Wajah
            </button>
          </div>
        )}
      </div>

      {/* Camera Viewport & Controls */}
      <div className="p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="relative aspect-[3/4] sm:aspect-[4/3] max-h-[58vh] w-full bg-slate-900 rounded-2xl overflow-hidden shadow-inner">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              active ? "opacity-100" : "opacity-0"
            } ${scanMode === "face" ? "-scale-x-100" : ""}`}
          />

          {!active && !starting && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-gradient-to-b from-slate-800 to-slate-900">
              <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/15">
                {scanMode === "face" ? (
                  <ScanFace className="w-8 h-8 text-teal-300" />
                ) : (
                  <CameraOff className="w-8 h-8 text-slate-300" />
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  {scanMode === "face" ? "Siap Scan Wajah" : "Kamera Belum Aktif"}
                </p>
                <p className="text-xs text-slate-300/80 mt-1 max-w-[240px]">
                  {scanMode === "face"
                    ? "Tekan tombol Buka Kamera lalu arahkan wajah di tempat yang cukup cahaya."
                    : "Tekan tombol Buka Kamera lalu arahkan ke QR Code karyawan Anda."}
                </p>
              </div>
            </div>
          )}

          {starting && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900/90 text-white">
              <Loader2 className="w-8 h-8 text-teal-400 animate-spin" />
              <p className="text-sm font-semibold">Membuka kamera…</p>
            </div>
          )}

          {active && scanMode === "face" && modelLoadingText && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-slate-900/85 backdrop-blur-md border border-white/15 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shadow-lg">
              <Loader2 className="w-3.5 h-3.5 text-teal-400 animate-spin" />
              {modelLoadingText}
            </div>
          )}

          {active && (
            <div
              className={`absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full text-[11px] font-semibold backdrop-blur-md flex items-center gap-1 shadow-md ${
                gpsStatus === "ready"
                  ? "bg-emerald-600/90 text-white"
                  : gpsStatus === "error"
                  ? "bg-rose-600/90 text-white"
                  : "bg-slate-900/75 text-amber-300 border border-amber-400/30"
              }`}
            >
              <MapPin className="w-3 h-3" />
              {gpsStatus === "ready" ? "GPS OK" : gpsStatus === "error" ? "GPS!" : "GPS…"}
            </div>
          )}

          {scanning && scanMode === "qr" && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative w-52 h-52 sm:w-56 sm:h-56">
                <div className="absolute top-0 left-0 w-9 h-9 border-t-4 border-l-4 border-teal-400 rounded-tl-2xl" />
                <div className="absolute top-0 right-0 w-9 h-9 border-t-4 border-r-4 border-teal-400 rounded-tr-2xl" />
                <div className="absolute bottom-0 left-0 w-9 h-9 border-b-4 border-l-4 border-teal-400 rounded-bl-2xl" />
                <div className="absolute bottom-0 right-0 w-9 h-9 border-b-4 border-r-4 border-teal-400 rounded-br-2xl" />
                <div className="absolute left-3 right-3 h-0.5 bg-teal-400 shadow-[0_0_12px_rgba(45,212,191,0.9)] animate-[scan-qr_2s_ease-in-out_infinite]" />
              </div>
            </div>
          )}

          {scanning && scanMode === "face" && !faceBox && !modelLoadingText && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-[58%] max-w-[230px] aspect-[3/4] rounded-[999px] border-2 border-dashed border-teal-400/60 shadow-[0_0_0_9999px_rgba(15,23,42,0.32)] flex flex-col items-center justify-end pb-6">
                <span className="px-3 py-1 rounded-full bg-slate-900/75 text-teal-200 text-[11px] font-semibold backdrop-blur-sm">
                  Posisikan wajah di dalam bingkai
                </span>
              </div>
            </div>
          )}

          {scanning && scanMode === "face" && faceBox && (
            <div
              className="absolute pointer-events-none transition-all duration-150 ease-out flex flex-col items-center"
              style={{
                left: faceBox.x,
                top: faceBox.y,
                width: faceBox.width,
                height: faceBox.height,
              }}
            >
              <div className={`absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 rounded-tl-xl ${boxColorClasses}`} />
              <div className={`absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 rounded-tr-xl ${boxColorClasses}`} />
              <div className={`absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 rounded-bl-xl ${boxColorClasses}`} />
              <div className={`absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 rounded-br-xl ${boxColorClasses}`} />

              {matchProgress && faceStatus === "green" && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-20 h-1.5 bg-slate-900/60 rounded-full overflow-hidden backdrop-blur-sm">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-200 rounded-full"
                    style={{
                      width: `${Math.min(100, (matchProgress.current / matchProgress.total) * 100)}%`,
                    }}
                  />
                </div>
              )}

              <div
                className={`absolute -bottom-11 px-3.5 py-1.5 rounded-full text-xs font-bold shadow-lg whitespace-nowrap flex items-center gap-1.5 backdrop-blur-md ${statusPillClasses}`}
              >
                {faceStatus === "green" ? (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                ) : faceStatus === "red" ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                )}
                {faceStatusText}
              </div>
            </div>
          )}

          {uploadScanData && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-6">
              <div className="relative w-56 h-56 rounded-2xl overflow-hidden border-2 border-teal-400 shadow-2xl">
                <img
                  src={uploadScanData.imageSrc}
                  alt="Uploaded QR"
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-slate-900/40">
                  <div className="px-4 py-2 rounded-full bg-teal-600 text-white text-xs font-bold flex items-center gap-2 shadow-lg">
                    <CheckCircle2 className="w-4 h-4" /> QR Terbaca!
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <style>{`
          @keyframes scan-qr {
            0%, 100% { top: 8%; }
            50% { top: 90%; }
          }
        `}</style>

        {error && (
          <div className="flex items-start gap-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-xs sm:text-sm leading-relaxed">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
            <span className="flex-1">{error}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          {!active && !starting ? (
            <>
              <button
                type="button"
                onClick={startCamera}
                disabled={disabled}
                className="flex-1 min-h-[46px] flex items-center justify-center gap-2 bg-primary text-primary-foreground px-4 py-3 rounded-xl text-sm font-bold hover:bg-primary/90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm shadow-primary/20"
              >
                <Camera className="w-4 h-4" />
                {scanMode === "face" ? "Buka Kamera Wajah" : "Buka Kamera QR"}
              </button>

              {scanMode === "qr" && (
                <>
                  <input
                    type="file"
                    accept="image/*"
                    ref={fileInputRef}
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={disabled}
                    className="flex-1 sm:flex-none min-h-[46px] flex items-center justify-center gap-2 bg-secondary text-secondary-foreground px-4 py-3 rounded-xl text-sm font-semibold hover:bg-secondary/80 active:scale-[0.98] disabled:opacity-50 transition-all border border-border"
                  >
                    <Upload className="w-4 h-4" /> Upload QR
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              {gpsStatus === "error" && (
                <button
                  type="button"
                  onClick={handleRetryGps}
                  className="flex-1 min-h-[46px] flex items-center justify-center gap-2 bg-amber-50 text-amber-800 border border-amber-200 px-4 py-3 rounded-xl text-sm font-bold hover:bg-amber-100 active:scale-[0.98] transition-all"
                >
                  <RefreshCw className="w-4 h-4" /> Kunci Ulang GPS
                </button>
              )}
              <button
                type="button"
                onClick={stopCamera}
                className="flex-1 min-h-[46px] flex items-center justify-center gap-2 bg-rose-50 text-rose-700 border border-rose-200 px-4 py-3 rounded-xl text-sm font-bold hover:bg-rose-100 active:scale-[0.98] transition-all"
              >
                <CameraOff className="w-4 h-4" /> Matikan Kamera
              </button>
            </>
          )}
        </div>

        <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
          {scanMode === "qr"
            ? "Arahkan QR Code karyawan ke dalam bingkai. Scanner mendeteksi otomatis."
            : "Pastikan pencahayaan terang & lepas masker/kacamata gelap. AI otomatis memverifikasi wajah Anda."}
        </p>
      </div>
    </div>
  );
}
