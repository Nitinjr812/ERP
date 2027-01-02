import { useRef, useState } from "react";
import { Camera, Images } from "lucide-react";
import { readImage } from "../lib/files";
import { useToast } from "./ui/toast";
import { btnG } from "./ui/kit";
import CameraView from "./CameraView";

/** Two buttons: open the camera, or choose from the phone. The photo shows at once and uploads in the background. */
export default function PhotoPicker({ onPick }: { onPick: (data: string) => void }) {
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [live, setLive] = useState(false);
  const openCamera = () => ("mediaDevices" in navigator && "getUserMedia" in navigator.mediaDevices ? setLive(true) : cam.current?.click());
  const change = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    try { onPick(await readImage(f)); } catch (err) { toast(err instanceof Error ? err.message : "Upload failed.", "bad"); }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btnG} onClick={openCamera}><Camera size={16} />Camera</button>
      <button type="button" className={btnG} onClick={() => gal.current?.click()}><Images size={16} />Gallery</button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={change} />
      <input ref={gal} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={change} />
      {live && <CameraView onClose={() => setLive(false)} onShot={(d) => { setLive(false); onPick(d); }}
        onUnavailable={() => { setLive(false); toast("Camera permission is off. Allow it in the browser settings, or use Gallery.", "bad"); }} />}
    </div>
  );
}
