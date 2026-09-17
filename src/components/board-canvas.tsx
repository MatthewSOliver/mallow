"use client";

import { useSync } from "@tldraw/sync";
import { ArrowShapeUtil, DefaultColorStyle, DefaultFillStyle, DefaultStylePanel, DefaultStylePanelContent, DrawShapeUtil, GeoShapeUtil, LineShapeUtil, NoteShapeUtil, TextShapeUtil, Tldraw, type Editor, type TLAssetStore, type TLUiStylePanelProps } from "tldraw";
import { useValue } from "@tldraw/state-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import "tldraw/tldraw.css";

const HEX = /^#[0-9a-f]{6}$/i;

function hslToHex(hue: number, saturation: number, lightness: number) {
  const a = saturation * Math.min(lightness, 1 - lightness); const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    return lightness - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
  };
  return `#${[f(0), f(8), f(4)].map((value) => Math.round(255 * value).toString(16).padStart(2, "0")).join("")}`;
}

function customColor(shape: { meta: Record<string, unknown> }, name: "mallowTextColor" | "mallowObjectColor") {
  const value = shape.meta[name]; return typeof value === "string" && HEX.test(value) ? value : undefined;
}

// Custom colors are metadata, not tldraw style keys. That makes incoming board records valid
// before a collaborator mounts a theme and keeps arbitrary hex values portable between devices.
const mallowShapeUtils = [
  TextShapeUtil.configure({ getCustomDisplayValues: (_editor, shape) => { const color = customColor(shape, "mallowTextColor"); return color ? { color } : {}; } }),
  NoteShapeUtil.configure({ getCustomDisplayValues: (_editor, shape) => { const object = customColor(shape, "mallowObjectColor"); const text = customColor(shape, "mallowTextColor"); return { ...(object ? { noteBackgroundColor: object } : {}), ...(text ? { labelColor: text } : {}) }; } }),
  GeoShapeUtil.configure({ getCustomDisplayValues: (_editor, shape) => { const object = customColor(shape, "mallowObjectColor"); const text = customColor(shape, "mallowTextColor"); return { ...(object ? { strokeColor: object, fillColor: object, patternFillFallbackColor: object } : {}), ...(text ? { labelColor: text } : {}) }; } }),
  ArrowShapeUtil.configure({ getCustomDisplayValues: (_editor, shape) => { const object = customColor(shape, "mallowObjectColor"); const text = customColor(shape, "mallowTextColor"); return { ...(object ? { strokeColor: object } : {}), ...(text ? { labelColor: text } : {}) }; } }),
  DrawShapeUtil.configure({ getCustomDisplayValues: (_editor, shape) => { const object = customColor(shape, "mallowObjectColor"); return object ? { strokeColor: object } : {}; } }),
  LineShapeUtil.configure({ getCustomDisplayValues: (_editor, shape) => { const object = customColor(shape, "mallowObjectColor"); return object ? { strokeColor: object } : {}; } }),
] as const;

export type ActiveParticipant = { id: string; name: string; color: string };

function ActiveParticipants({ editor, onChange }: { editor: Editor; onChange?: (participants: ActiveParticipant[]) => void }) {
  const collaborators = useValue("mallow-visible-collaborators", () => editor.getVisibleCollaborators(), [editor]);
  useEffect(() => { onChange?.(collaborators.map((person) => ({ id: person.userId, name: person.userName, color: person.color }))); }, [collaborators, onChange]);
  return null;
}

function SelectionColorControl({ editor }: { editor: Editor }) {
  const selected = useValue("mallow-selected-shapes", () => editor.getSelectedShapes(), [editor]);
  if (!selected.length) return null;
  const textOnly = selected.every((shape) => shape.type === "text");
  const hasText = selected.some((shape) => "richText" in shape.props && shape.type !== "text");
  return <ColorPicker key={selected.map((shape) => shape.id).join("")} editor={editor} selected={selected} textOnly={textOnly} hasText={hasText} />;
}

function ColorPicker({ editor, selected, textOnly, hasText }: { editor: Editor; selected: ReturnType<Editor["getSelectedShapes"]>; textOnly: boolean; hasText: boolean }) {
  const [hex, setHex] = useState("#5d43d6"); const [target, setTarget] = useState<"text" | "objects">(textOnly ? "text" : "objects"); const [opacity, setOpacity] = useState(Math.round((selected[0]?.opacity ?? 1) * 100)); const [isOpen, setIsOpen] = useState(false);
  function apply(value: string) {
    if (!HEX.test(value)) return;
    const targets = selected.filter((shape) => target === "text" ? shape.type === "text" || "richText" in shape.props : shape.type !== "text");
    editor.updateShapes(targets.map((shape) => ({
      ...shape,
      meta: { ...shape.meta, [target === "text" ? "mallowTextColor" : "mallowObjectColor"]: value.toLowerCase() },
      // Use only registered built-in colors in records; metadata controls actual rendering.
      props: { ...shape.props, color: "black", ...(target === "text" && "labelColor" in shape.props ? { labelColor: "black" } : {}), ...(target === "objects" && "fill" in shape.props ? { fill: "solid" } : {}) },
    })) as never);
    if (target === "objects") editor.setStyleForNextShapes(DefaultFillStyle, "solid");
    editor.setStyleForNextShapes(DefaultColorStyle, "black");
    setHex(value.toLowerCase());
  }
  function applyOpacity(value: number) { setOpacity(value); const selected = editor.getSelectedShapes(); if (selected.length) editor.updateShapes(selected.map((shape) => ({ ...shape, opacity: value / 100 })) as never); }
  function pick(event: React.PointerEvent<HTMLDivElement>) { const rect = event.currentTarget.getBoundingClientRect(); const hue = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * 360; const lightness = 0.85 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) * 0.65; apply(hslToHex(hue, 0.9, lightness)); }
  return <section className="text-colour-control" onPointerDown={(event) => event.stopPropagation()}><button className="custom-colour-trigger" type="button" aria-expanded={isOpen} onClick={() => setIsOpen((open) => !open)}><span aria-hidden="true" style={{ background: hex }} /><span>Custom colour<small>RGB spectrum and hex</small></span><b aria-hidden="true">{isOpen ? "−" : "+"}</b></button>{isOpen && <div className="custom-colour-popover">{!textOnly && hasText && <fieldset className="colour-target"><legend>Apply colour to</legend><label><input type="radio" checked={target === "objects"} onChange={() => setTarget("objects")} /> Object</label><label><input type="radio" checked={target === "text"} onChange={() => setTarget("text")} /> Text</label></fieldset>}<label>{target === "text" ? "Text colour" : "Object colour"}<div className="spectrum" aria-label="Continuous colour palette" role="button" tabIndex={0} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pick(event); }} onPointerMove={(event) => { if (event.buttons) pick(event); }} /></label><div className="hex-entry"><span aria-hidden="true" style={{ background: hex }} /><input aria-label="Hex colour code" value={hex} onChange={(event) => setHex(event.target.value)} onBlur={() => apply(hex)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); apply(hex); } }} placeholder="#5d43d6" maxLength={7} /><button type="button" onClick={() => apply(hex)} disabled={!HEX.test(hex)}>Apply</button></div>{!textOnly && <label className="opacity-control">Object opacity <output>{opacity}%</output><input aria-label="Object opacity" type="range" min="10" max="100" value={opacity} onChange={(event) => applyOpacity(Number(event.target.value))} /><small>100% is fully opaque; lower values make selected objects transparent.</small></label>}</div>}</section>;
}

function collaborationHttpBase() {
  return (process.env.NEXT_PUBLIC_COLLABORATION_URL ?? "ws://127.0.0.1:8787").replace(/^ws/, "http").replace(/\/$/, "");
}

function SyncedBoardCanvas({ boardId, canEdit, onCollaboratorsChange, onConnectionUnavailable }: { boardId: string; canEdit: boolean; onCollaboratorsChange?: (participants: ActiveParticipant[]) => void; onConnectionUnavailable: (message: string) => void }) {
  const [editor, setEditor] = useState<Editor | null>(null); const [slowConnection, setSlowConnection] = useState(false);
  const components = useMemo(() => ({ StylePanel: (props: TLUiStylePanelProps) => <DefaultStylePanel {...props}>{props.children ?? <DefaultStylePanelContent />}{editor && canEdit && <SelectionColorControl editor={editor} />}</DefaultStylePanel> }), [canEdit, editor]);
  const assets = useMemo<TLAssetStore>(() => ({
    async upload(asset, file) {
      const response = await fetch(`/api/boards/${boardId}/collaboration-token`, { method: "POST" });
      if (!response.ok) throw new Error("Unable to authorize asset upload.");
      const { token } = await response.json() as { token: string };
      const base = collaborationHttpBase();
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
    const timer = window.setTimeout(() => { setSlowConnection(true); onConnectionUnavailable("The collaboration service did not finish connecting. Check that the local worker is running, then retry."); }, 8_000);
    return () => window.clearTimeout(timer);
  }, [onConnectionUnavailable, store.status]);
  useEffect(() => { if (store.status === "error") onConnectionUnavailable(store.error.message); }, [onConnectionUnavailable, store]);
  if (store.status === "loading") return <div className="canvas-loading"><div><strong>{slowConnection ? "Collaboration service is taking longer than expected." : "Connecting to the board…"}</strong>{slowConnection && <p>Check that the collaboration worker is running, then refresh this board.</p>}</div></div>;
  if (store.status === "error") return <div className="canvas-loading canvas-error"><div><strong>Couldn’t connect to this board.</strong><p>{store.error.message}</p></div></div>;
  return <><Tldraw store={store.store} shapeUtils={mallowShapeUtils} components={components} onMount={setEditor} />{editor && <ActiveParticipants editor={editor} onChange={onCollaboratorsChange} />}</>;
}

export function BoardCanvas({ boardId, canEdit = true, onCollaboratorsChange }: { boardId: string; canEdit?: boolean; onCollaboratorsChange?: (participants: ActiveParticipant[]) => void }) {
  const [connection, setConnection] = useState<{ status: "checking" | "ready" | "unavailable"; message?: string }>({ status: "checking" }); const [attempt, setAttempt] = useState(0);
  const checkCollaborationService = useCallback(async () => {
    setConnection({ status: "checking" });
    const controller = new AbortController(); const timeout = window.setTimeout(() => controller.abort(), 3_000);
    try {
      const response = await fetch(`${collaborationHttpBase()}/health`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(`The collaboration worker returned ${response.status}.`);
      setConnection({ status: "ready" });
    } catch {
      setConnection({ status: "unavailable", message: "The collaboration worker is unavailable. Start it with npm run dev (or npm run worker:dev) and retry." });
    } finally { window.clearTimeout(timeout); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void checkCollaborationService(); }, 0); return () => window.clearTimeout(timer); }, [attempt, checkCollaborationService]);
  if (connection.status === "checking") return <div className="canvas-loading"><div><strong>Checking collaboration service…</strong></div></div>;
  if (connection.status === "unavailable") return <div className="canvas-loading canvas-error"><div><strong>Couldn’t connect to this board.</strong><p>{connection.message}</p><button className="button" onClick={() => setAttempt((value) => value + 1)}>Retry connection</button></div></div>;
  return <SyncedBoardCanvas key={attempt} boardId={boardId} canEdit={canEdit} onCollaboratorsChange={onCollaboratorsChange} onConnectionUnavailable={(message) => setConnection({ status: "unavailable", message })} />;
}
