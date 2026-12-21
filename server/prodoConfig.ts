export function prodoOrigin() {
  if ((process.env.PRODO_BRIDGE_KEY?.length ?? 0) < 32) return;
  try {
    const url = new URL(process.env.PRODO_URL || "");
    if (
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["127.0.0.1", "localhost"].includes(url.hostname))
    )
      return url.origin;
  } catch {
    return;
  }
}
