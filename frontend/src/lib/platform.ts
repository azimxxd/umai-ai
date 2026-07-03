/** Capacitor native-platform helpers: device detection and camera capture. */
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

export async function takePhoto(): Promise<File | null> {
  try {
    const photo = await Camera.getPhoto({
      resultType: CameraResultType.Base64,
      source: CameraSource.Camera,
      quality: 90,
    });

    if (!photo.base64String) return null;

    const byteChars = atob(photo.base64String);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    const bytes = new Uint8Array(byteNumbers);

    return new File([bytes], "photo.jpeg", { type: "image/jpeg" });
  } catch {
    // User cancelled the camera or permission was denied.
    return null;
  }
}
