// Turns a chosen picture into a small square JPEG. Drawing it afresh leaves out
// everything else in the file, such as where the photo was taken.
import { safePhoto } from "./profile.js";

const SIZE = 256;
export async function shrinkPhoto(file) {
  let picture;
  try { picture = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("That file couldn’t be read as a photo. Try a JPEG or PNG."); }
  const side = Math.min(picture.width, picture.height), canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext("2d");
  c.fillStyle = "#1e1535";
  c.fillRect(0, 0, SIZE, SIZE);
  c.imageSmoothingQuality = "high";
  c.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  picture.close();
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    const photo = safePhoto(canvas.toDataURL("image/jpeg", quality));
    if (photo) return photo;
  }
  throw new Error("That photo couldn’t be made small enough. Try another.");
}
