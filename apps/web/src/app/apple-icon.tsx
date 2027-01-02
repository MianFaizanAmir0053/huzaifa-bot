import { ImageResponse } from "next/og";
import { Hanger } from "./_hanger";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// On a phone's home screen.
export default function AppleIcon() {
  return new ImageResponse(<div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#000" }}><Hanger width={130} /></div>, size);
}
