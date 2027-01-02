import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_SIDE, QUALITY } from "../lib/files";
import { preUpload } from "../api";

// The camera runs inside the app. Opening the phone's own camera app can make the phone close ours to free memory,
// which reloads the page and loses the photo and everything typed in the form.
export default function CameraView({ onShot, onClose, onUnavailable }: { onShot: (data: string) => void; onClose: () => void; onUnavailable: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let stream: MediaStream | undefined, gone = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } }, audio: false })
      .then((s) => {
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch(() => { if (!gone) onUnavailable(); });
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shoot = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", QUALITY);
    preUpload(data);
    onShot(data);
  };
  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-black" role="dialog" aria-label="Camera">
      <video ref={video} autoPlay playsInline muted onLoadedMetadata={() => setReady(true)} className="min-h-0 flex-1 object-contain" />
      <div className="flex items-center justify-between px-6 py-4" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <button type="button" className="w-20 text-left text-sm text-white" onClick={onClose}>Cancel</button>
        <button type="button" aria-label="Take photo" disabled={!ready} onClick={shoot} className="h-16 w-16 rounded-full border-4 border-white/50 bg-white disabled:opacity-40" />
        <span className="w-20" />
      </div>
    </div>,
    document.body,
  );
}
