"use client";

import { useSync } from "@tldraw/sync";
import { Tldraw, type TLAssetStore } from "tldraw";
import { useCallback, useMemo } from "react";
import "tldraw/tldraw.css";

export function BoardCanvas({ boardId }: { boardId: string }) {
  const assets = useMemo<TLAssetStore>(() => ({
    async upload(asset, file) {
      const response = await fetch(`/api/boards/${boardId}/collaboration-token`, { method: "POST" });
      if (!response.ok) throw new Error("Unable to authorize asset upload.");
      const { token } = await response.json() as { token: string };
      const base = (process.env.NEXT_PUBLIC_COLLABORATION_URL ?? "ws://127.0.0.1:8787").replace(/^ws/, "http");
      const url = `${base}/assets/${boardId}/${asset.id}?token=${encodeURIComponent(token)}`;
      const uploaded = await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
      if (!uploaded.ok) throw new Error("Asset upload failed.");
      return { src: url };
    },
    resolve(asset) { return "src" in asset.props ? asset.props.src : null; },
  }), [boardId]);
  const uri = useCallback(async () => {
    const response = await fetch(`/api/boards/${boardId}/collaboration-token`, { method: "POST" });
    if (!response.ok) throw new Error("Unable to join this board.");
    const { token } = await response.json() as { token: string };
    const base = process.env.NEXT_PUBLIC_COLLABORATION_URL ?? "ws://127.0.0.1:8787";
    return `${base}/rooms/${boardId}?token=${encodeURIComponent(token)}`;
  }, [boardId]);
  const store = useSync({
    uri,
    assets,
  });
  return <Tldraw store={store} />;
}
