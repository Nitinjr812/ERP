import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Images, X } from "lucide-react";
import { readImage } from "../lib/files";
import { useToast } from "./ui/toast";
import { btnG, btnP } from "./ui/kit";

/** Camera inside the app: opening the phone's camera app lets Android kill this page in the background, which loses the photo. */
function LiveCamera({ onShot, onFail, onClose }: { onShot: (f: File) => void; onFail: () => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let stream: MediaStream | undefined, closed = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then((s) => { stream = s; if (closed) return stop(); if (video.current) video.current.srcObject = s; })
      .catch(() => { if (!closed) onFail(); });
    return () => { closed = true; stop(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shoot = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    setReady(false); // one photo per opening, even on a double tap
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    c.toBlob((b) => { if (b) onShot(new File([b], "camera.jpg", { type: "image/jpeg" })); else onFail(); }, "image/jpeg", 0.9);
  };
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Camera">
      <video ref={video} autoPlay playsInline muted onLoadedMetadata={() => setReady(true)} className="min-h-0 w-full flex-1 object-contain" />
      <div className="flex items-center justify-center gap-4 p-4" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <button type="button" className={`${btnG} text-white`} onClick={onClose}><X size={16} />Cancel</button>
        <button type="button" className={btnP} disabled={!ready} onClick={shoot}><Camera size={16} />Capture</button>
      </div>
    </div>,
    document.body,
  );
}

/** Two buttons: open the camera, or choose from the phone. The photo shows at once and uploads in the background. */
export default function PhotoPicker({ onPick }: { onPick: (data: string) => void }) {
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [live, setLive] = useState(false);
  const use = async (f: File) => {
    try { onPick(await readImage(f)); } catch (err) { toast(err instanceof Error ? err.message : "Upload failed.", "bad"); }
  };
  const change = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (f) void use(f);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btnG} onClick={() => (navigator.mediaDevices ? setLive(true) : cam.current?.click())}><Camera size={16} />Camera</button>
      <button type="button" className={btnG} onClick={() => gal.current?.click()}><Images size={16} />Gallery</button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={change} />
      <input ref={gal} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={change} />
      {live && <LiveCamera onClose={() => setLive(false)} onShot={(f) => { setLive(false); void use(f); }}
        onFail={() => { setLive(false); toast("Camera did not open. Allow camera permission, or use Gallery.", "bad"); }} />}
    </div>
  );
}
