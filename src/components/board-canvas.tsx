"use client";

import { useSync } from "@tldraw/sync";
import { DEFAULT_THEME, DefaultColorStyle, Tldraw, type Editor, type TLAssetStore } from "tldraw";
import { useCallback, useMemo, useState } from "react";
import "tldraw/tldraw.css";

const HEX = /^#[0-9a-f]{6}$/i;

function contrast(hex: string) {
  const [r, g, b] = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((value) => Number.parseInt(value, 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111111" : "#ffffff";
}

function hslToHex(hue: number, saturation: number, lightness: number) {
  const a = saturation * Math.min(lightness, 1 - lightness); const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    return lightness - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
  };
  return `#${[f(0), f(8), f(4)].map((value) => Math.round(255 * value).toString(16).padStart(2, "0")).join("")}`;
}

function addCustomColor(editor: Editor, hex: string) {
  const color = hex.toLowerCase(); const key = `mallow-${color.slice(1)}`;
  const current = editor.getTheme("default") ?? DEFAULT_THEME;
  if (!(key in current.colors.light)) {
    const custom = { solid: color, fill: color, linedFill: color, frameHeadingStroke: color, frameHeadingFill: color, frameStroke: color, frameFill: color, frameText: contrast(color), noteFill: color, noteText: contrast(color), semi: `${color}33`, pattern: color, highlightSrgb: color, highlightP3: color };
    editor.updateTheme({ ...current, colors: { light: { ...current.colors.light, [key]: custom }, dark: { ...current.colors.dark, [key]: custom } } } as typeof current);
  }
  return key;
}

function TextColorControl({ editor }: { editor: Editor }) {
  const [hex, setHex] = useState("#5d43d6");
  function apply(value: string) {
    if (!HEX.test(value)) return;
    const colorKey = addCustomColor(editor, value);
    // This changes selected text immediately and becomes the color for newly created text.
    editor.setStyleForSelectedShapes(DefaultColorStyle, colorKey as never);
    editor.setStyleForNextShapes(DefaultColorStyle, colorKey as never);
    setHex(value.toLowerCase());
  }
  function pick(event: React.PointerEvent<HTMLDivElement>) { const rect = event.currentTarget.getBoundingClientRect(); const hue = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * 360; const lightness = 0.85 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) * 0.65; apply(hslToHex(hue, 0.9, lightness)); }
  return <div className="text-colour-control" onPointerDown={(event) => event.stopPropagation()}><label>Text colour<div className="spectrum" aria-label="Continuous text colour palette" role="button" tabIndex={0} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pick(event); }} onPointerMove={(event) => { if (event.buttons) pick(event); }} /></label><div className="hex-entry"><span aria-hidden="true" style={{ background: hex }} /><input aria-label="Text colour hex code" value={hex} onChange={(event) => setHex(event.target.value)} onBlur={() => apply(hex)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); apply(hex); } }} placeholder="#5d43d6" maxLength={7} /><button type="button" onClick={() => apply(hex)} disabled={!HEX.test(hex)}>Apply</button></div></div>;
}

export function BoardCanvas({ boardId, canEdit = true }: { boardId: string; canEdit?: boolean }) {
  const [editor, setEditor] = useState<Editor | null>(null);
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
  return <><Tldraw store={store} onMount={setEditor} />{editor && canEdit && <TextColorControl editor={editor} />}</>;
}
