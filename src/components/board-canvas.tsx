"use client";

import { useSync } from "@tldraw/sync";
import { DEFAULT_THEME, DefaultColorStyle, DefaultFillStyle, Tldraw, type Editor, type TLAssetStore } from "tldraw";
import { useValue } from "@tldraw/state-react";
import { useCallback, useEffect, useMemo, useState } from "react";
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

export type ActiveParticipant = { name: string; color: string };

function ActiveParticipants({ editor, onChange }: { editor: Editor; onChange?: (participants: ActiveParticipant[]) => void }) {
  const collaborators = useValue("mallow-visible-collaborators", () => editor.getVisibleCollaborators(), [editor]);
  useEffect(() => { onChange?.(collaborators.map((person) => ({ name: person.userName, color: person.color }))); }, [collaborators, onChange]);
  return null;
}

function TextColorControl({ editor }: { editor: Editor }) {
  const [hex, setHex] = useState("#5d43d6"); const [target, setTarget] = useState<"text" | "objects">("text"); const [opacity, setOpacity] = useState(100);
  function apply(value: string) {
    if (!HEX.test(value)) return;
    const colorKey = addCustomColor(editor, value);
    const selected = editor.getSelectedShapes().filter((shape) => target === "text" ? shape.type === "text" : shape.type !== "text");
    if (selected.length) editor.updateShapes(selected.map((shape) => ({ ...shape, meta: { ...shape.meta, mallowHexColor: value.toLowerCase() }, props: { ...shape.props, color: colorKey, ...(target === "objects" && "fill" in shape.props ? { fill: "solid" } : {}) } })) as never);
    else if (target === "objects") editor.setStyleForNextShapes(DefaultFillStyle, "solid");
    // With no selection, this is the color used by the next text/object that is created.
    editor.setStyleForNextShapes(DefaultColorStyle, colorKey as never);
    setHex(value.toLowerCase());
  }
  function applyOpacity(value: number) { setOpacity(value); const selected = editor.getSelectedShapes(); if (selected.length) editor.updateShapes(selected.map((shape) => ({ ...shape, opacity: value / 100 })) as never); }
  function pick(event: React.PointerEvent<HTMLDivElement>) { const rect = event.currentTarget.getBoundingClientRect(); const hue = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * 360; const lightness = 0.85 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) * 0.65; apply(hslToHex(hue, 0.9, lightness)); }
  return <div className="text-colour-control" onPointerDown={(event) => event.stopPropagation()}><fieldset className="colour-target"><legend>Apply colour to</legend><label><input type="radio" checked={target === "text"} onChange={() => setTarget("text")} /> Text</label><label><input type="radio" checked={target === "objects"} onChange={() => setTarget("objects")} /> Objects</label></fieldset><label>{target === "text" ? "Text colour" : "Object colour"}<div className="spectrum" aria-label="Continuous colour palette" role="button" tabIndex={0} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pick(event); }} onPointerMove={(event) => { if (event.buttons) pick(event); }} /></label><div className="hex-entry"><span aria-hidden="true" style={{ background: hex }} /><input aria-label="Hex colour code" value={hex} onChange={(event) => setHex(event.target.value)} onBlur={() => apply(hex)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); apply(hex); } }} placeholder="#5d43d6" maxLength={7} /><button type="button" onClick={() => apply(hex)} disabled={!HEX.test(hex)}>Apply</button></div><label className="opacity-control">Selected object opacity <output>{opacity}%</output><input aria-label="Selected object opacity" type="range" min="10" max="100" value={opacity} onChange={(event) => applyOpacity(Number(event.target.value))} /><small>100% is fully opaque; lower values make selected objects transparent.</small></label></div>;
}

export function BoardCanvas({ boardId, canEdit = true, onCollaboratorsChange }: { boardId: string; canEdit?: boolean; onCollaboratorsChange?: (participants: ActiveParticipant[]) => void }) {
  const [editor, setEditor] = useState<Editor | null>(null); const [slowConnection, setSlowConnection] = useState(false);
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
  useEffect(() => {
    if (store.status !== "loading") return;
    const timer = window.setTimeout(() => setSlowConnection(true), 8_000);
    return () => window.clearTimeout(timer);
  }, [store.status]);
  if (store.status === "loading") return <div className="canvas-loading"><div><strong>{slowConnection ? "Collaboration service is taking longer than expected." : "Connecting to the board…"}</strong>{slowConnection && <p>Check that the collaboration worker is running, then refresh this board.</p>}</div></div>;
  if (store.status === "error") return <div className="canvas-loading canvas-error"><div><strong>Couldn’t connect to this board.</strong><p>{store.error.message}</p><button className="button" onClick={() => window.location.reload()}>Retry connection</button></div></div>;
  return <><Tldraw store={store.store} onMount={setEditor} />{editor && <ActiveParticipants editor={editor} onChange={onCollaboratorsChange} />}{editor && canEdit && <TextColorControl editor={editor} />}</>;
}
