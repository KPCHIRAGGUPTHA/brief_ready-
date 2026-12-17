import { ImageResponse } from "next/og";

export const alt = "BriefReady: an honest brief from a vague project request";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The link preview (Reddit, WhatsApp, LinkedIn): black and orange, like the intro. */
export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "#0a0a0a",
          color: "#ffffff",
        }}
      >
        <div style={{ display: "flex", fontSize: 96, fontWeight: 700 }}>
          <span>Brief</span>
          <span style={{ color: "#ff4d2e" }}>Ready</span>
        </div>
        <div style={{ display: "flex", marginTop: 28, fontSize: 40, color: "#d4d4d4", maxWidth: 950 }}>
          Paste a vague client request. See what is confirmed, unclear and missing, with the client&apos;s exact words.
        </div>
        <div style={{ display: "flex", marginTop: 48, fontSize: 30, color: "#ff4d2e" }}>
          Confirmed · Unclear · Missing → brief, questions, scope check
        </div>
      </div>
    ),
    size,
  );
}
