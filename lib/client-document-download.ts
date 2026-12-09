export function documentFileName(name: string, mime?: string | null) {
  const extension = ({ "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "text/plain": "txt", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx" } as Record<string, string>)[mime || ""];
  return extension && !new RegExp(`\\.${extension === "jpg" ? "jpe?g" : extension}$`, "i").test(name) ? `${name}.${extension}` : name;
}

/** Direct provider exports only; never proxy arbitrary external URLs with server credentials. */
export function documentDownload(clientId: string, doc: { id: string; url?: string | null }) {
  if (!doc.url) return { href: `/api/clients/${encodeURIComponent(clientId)}/documents?file=${encodeURIComponent(doc.id)}`, download: true };
  try {
    const url = new URL(doc.url);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    if (url.protocol === "https:" && url.hostname === "drive.google.com") {
      const id = url.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1] || (url.pathname === "/open" ? url.searchParams.get("id") : null);
      if (id && /^[A-Za-z0-9_-]+$/.test(id)) {
        const output = new URL("https://drive.google.com/uc"); output.searchParams.set("export", "download"); output.searchParams.set("id", id);
        if (url.searchParams.has("resourcekey")) output.searchParams.set("resourcekey", url.searchParams.get("resourcekey")!);
        return { href: output.href, download: true };
      }
    }
    if (url.protocol === "https:" && url.hostname === "docs.google.com") {
      const match = url.pathname.match(/^\/(document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]+)(?:\/|$)/);
      if (match) return { href: `https://docs.google.com/${match[1]}/d/${match[2]}/export?format=${({ document: "pdf", spreadsheets: "xlsx", presentation: "pptx" } as Record<string, string>)[match[1]]}`, download: true };
    }
    return { href: url.href, download: false };
  } catch { return null; }
}
