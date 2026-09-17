import { PDFDocument } from "pdf-lib";
import PptxGenJS from "pptxgenjs";
import sharp from "sharp";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const appUrl = required("MALLOW_APP_URL");
const appSecret = required("EXPORT_WORKER_SECRET");
const collaborationUrl = required("COLLABORATION_WORKER_URL");
const collaborationSecret = required("COLLABORATION_WORKER_SECRET");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function required(name) { if (!process.env[name]) throw new Error(`${name} is required`); return process.env[name]; }
function authHeaders() { return { "Content-Type": "application/json", "x-mallow-export-worker": appSecret }; }
function escape(value) { return String(value ?? "").replace(/[&<>\"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]); }

function recordsFrom(snapshot) {
  const store = snapshot?.document?.store ?? snapshot?.store ?? snapshot?.document ?? {};
  return Object.values(store).filter((value) => value && typeof value === "object");
}
function pagesAndShapes(snapshot) {
  const records = recordsFrom(snapshot);
  const pages = records.filter((record) => record.typeName === "page");
  const shapes = records.filter((record) => record.typeName === "shape");
  const byId = new Map(records.map((record) => [record.id, record]));
  const pageFor = (shape) => { let parent = shape.parentId; while (parent) { const record = byId.get(parent); if (!record) break; if (record.typeName === "page") return record.id; parent = record.parentId; } return pages[0]?.id ?? "page:default"; };
  return (pages.length ? pages : [{ id: "page:default", name: "Board" }]).map((page) => ({ page, shapes: shapes.filter((shape) => pageFor(shape) === page.id) }));
}
function bounds(shapes) {
  if (!shapes.length) return { x: 0, y: 0, w: 1200, h: 675 };
  const left = Math.min(...shapes.map((shape) => Number(shape.x) || 0)); const top = Math.min(...shapes.map((shape) => Number(shape.y) || 0));
  const right = Math.max(...shapes.map((shape) => (Number(shape.x) || 0) + (Number(shape.props?.w) || 180))); const bottom = Math.max(...shapes.map((shape) => (Number(shape.y) || 0) + (Number(shape.props?.h) || 100)));
  return { x: left - 48, y: top - 48, w: Math.max(300, right - left + 96), h: Math.max(180, bottom - top + 96) };
}
function textOf(shape) { const value = shape.props?.richText ?? shape.props?.text ?? shape.props?.plainText ?? ""; return Array.isArray(value) ? value.map((item) => item.text ?? "").join("") : typeof value === "string" ? value : ""; }
function color(shape, fallback = "#1f2937") { const value = shape.meta?.mallowObjectColor ?? shape.meta?.mallowHexColor ?? shape.props?.color ?? shape.props?.fill; const palette = { black: "#1f2937", grey: "#6b7280", blue: "#3b82f6", green: "#10b981", orange: "#f59e0b", red: "#ef4444", violet: "#8b5cf6", yellow: "#facc15" }; if (typeof value === "string" && /^mallow-[0-9a-f]{6}$/i.test(value)) return `#${value.slice("mallow-".length)}`; return palette[value] ?? (typeof value === "string" && value.startsWith("#") ? value : fallback); }
function textColor(shape, fallback) { const value = shape.meta?.mallowTextColor; return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : color(shape, fallback); }
function shapeSvg(shape) {
  const x = Number(shape.x) || 0; const y = Number(shape.y) || 0; const w = Number(shape.props?.w) || 180; const h = Number(shape.props?.h) || 100; const stroke = color(shape); const label = textColor(shape); const fill = shape.type === "note" ? stroke : (shape.props?.fill === "none" ? "none" : "#ffffff"); const text = escape(textOf(shape));
  if (shape.type === "arrow" || shape.type === "line") return `<path d="M${x} ${y} L${x + w} ${y + h}" stroke="${stroke}" stroke-width="3" fill="none" marker-end="url(#arrow)"/>`;
  if (shape.type === "text") return `<text x="${x}" y="${y + 24}" fill="${label}" font-family="Arial" font-size="22">${text}</text>`;
  if (shape.type === "geo" && shape.props?.geo === "ellipse") return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="3"/><text x="${x + 12}" y="${y + 30}" fill="${label}" font-family="Arial" font-size="18">${text}</text>`;
  if (shape.type === "geo" && shape.props?.geo === "diamond") return `<path d="M${x + w / 2} ${y} L${x + w} ${y + h / 2} L${x + w / 2} ${y + h} L${x} ${y + h / 2}Z" fill="${fill}" stroke="${stroke}" stroke-width="3"/><text x="${x + 12}" y="${y + h / 2}" fill="${label}" font-family="Arial" font-size="18">${text}</text>`;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="3"/><text x="${x + 12}" y="${y + 30}" fill="${label}" font-family="Arial" font-size="18">${text}</text>`;
}
function pageSvg(shapes) { const box = bounds(shapes); return { box, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${box.w}" height="${box.h}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}"><defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="7" refY="3" orient="auto"><path d="M0,0 L0,6 L8,3 z" fill="#1f2937"/></marker></defs><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="white"/>${shapes.map(shapeSvg).join("")}</svg>` }; }
async function pagePng(shapes) { const rendered = pageSvg(shapes); return { ...rendered, png: await sharp(Buffer.from(rendered.svg)).png().toBuffer() }; }

async function renderPdf(snapshot) {
  const pdf = await PDFDocument.create();
  for (const { shapes } of pagesAndShapes(snapshot)) { const { png } = await pagePng(shapes); const page = pdf.addPage([792, 612]); const image = await pdf.embedPng(png); const scale = Math.min(792 / image.width, 612 / image.height); page.drawImage(image, { x: (792 - image.width * scale) / 2, y: (612 - image.height * scale) / 2, width: image.width * scale, height: image.height * scale }); }
  return Buffer.from(await pdf.save());
}
async function renderPptx(snapshot, editable) {
  const deck = new PptxGenJS(); deck.layout = "LAYOUT_WIDE"; deck.author = "Mallow"; deck.subject = "Whiteboard export"; deck.title = "Mallow whiteboard";
  for (const { shapes } of pagesAndShapes(snapshot)) { const slide = deck.addSlide(); const { png, box } = await pagePng(shapes); if (!editable) slide.addImage({ data: `data:image/png;base64,${png.toString("base64")}`, x: 0, y: 0, w: 13.333, h: 7.5 }); else {
      for (const shape of shapes) { const x = ((Number(shape.x) || 0) - box.x) / box.w * 13.333; const y = ((Number(shape.y) || 0) - box.y) / box.h * 7.5; const w = (Number(shape.props?.w) || 180) / box.w * 13.333; const h = (Number(shape.props?.h) || 100) / box.h * 7.5; const text = textOf(shape); if (["text", "note", "geo"].includes(shape.type)) { slide.addShape(shape.type === "text" ? deck.ShapeType.rect : shape.props?.geo === "ellipse" ? deck.ShapeType.ellipse : deck.ShapeType.rect, { x, y, w, h, fill: { color: shape.type === "note" ? "FEF08A" : "FFFFFF", transparency: shape.type === "text" ? 100 : 0 }, line: { color: color(shape).slice(1) } }); if (text) slide.addText(text, { x: x + .05, y: y + .05, w: Math.max(.1, w - .1), h: Math.max(.1, h - .1), fontFace: "Arial", fontSize: 14, color: color(shape).slice(1), margin: 0.04 }); } else { const item = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(1, shape.props?.w || 180)}" height="${Math.max(1, shape.props?.h || 100)}" viewBox="${shape.x || 0} ${shape.y || 0} ${shape.props?.w || 180} ${shape.props?.h || 100}">${shapeSvg(shape)}</svg>`)).png().toBuffer(); slide.addImage({ data: `data:image/png;base64,${item.toString("base64")}`, x, y, w, h }); } }
    } }
  return Buffer.from(await deck.write({ outputType: "nodebuffer" }));
}
function exec(command, args) { return new Promise((resolve, reject) => { const child = spawn(command, args); let stderr = ""; child.stderr.on("data", (data) => { stderr += data; }); child.on("error", reject); child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(stderr || `${command} exited ${code}`))); }); }
async function renderTimelapse(snapshot, seconds) { const folder = await mkdtemp(join(tmpdir(), "mallow-timelapse-")); try { const { png } = await pagePng(pagesAndShapes(snapshot)[0].shapes); const frame = join(folder, "frame.png"); const output = join(folder, "timelapse.mp4"); await writeFile(frame, png); await exec("ffmpeg", ["-y", "-loop", "1", "-i", frame, "-t", String(seconds), "-r", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output]); return await readFile(output); } finally { await rm(folder, { recursive: true, force: true }); } }
function extension(kind) { return kind === "PDF" ? "pdf" : kind.startsWith("PPTX") ? "pptx" : "mp4"; }
function contentType(kind) { return kind === "PDF" ? "application/pdf" : kind.startsWith("PPTX") ? "application/vnd.openxmlformats-officedocument.presentationml.presentation" : "video/mp4"; }
async function validateArtifact(kind, data) { const folder = await mkdtemp(join(tmpdir(), "mallow-validate-")); try { const input = join(folder, `artifact.${extension(kind)}`); await writeFile(input, data); if (kind === "PDF") { await PDFDocument.load(data); await exec("pdftoppm", ["-f", "1", "-singlefile", "-png", input, join(folder, "preview")]); return; } if (kind.startsWith("PPTX")) { await exec("unzip", ["-t", input]); await exec("unzip", ["-p", input, "[Content_Types].xml"]); await exec("libreoffice", ["--headless", "--convert-to", "pdf", "--outdir", folder, input]); await exec("pdftoppm", ["-f", "1", "-singlefile", "-png", join(folder, "artifact.pdf"), join(folder, "preview")]); return; } await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_name,codec_type", "-of", "json", input]); } finally { await rm(folder, { recursive: true, force: true }); } }
async function processJob(id) { let claimed; try { const response = await fetch(`${appUrl}/api/internal/export-jobs/${id}`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ action: "claim" }) }); if (!response.ok) return; claimed = await response.json(); const job = claimed.job; const data = job.kind === "PDF" ? await renderPdf(claimed.snapshot) : job.kind === "PPTX_FIDELITY" ? await renderPptx(claimed.snapshot, false) : job.kind === "PPTX_EDITABLE" ? await renderPptx(claimed.snapshot, true) : await renderTimelapse(claimed.snapshot, job.timelapseSeconds ?? 30); await validateArtifact(job.kind, data); const resultName = `${job.id}.${extension(job.kind)}`; const upload = await fetch(`${collaborationUrl}/internal/exports/${resultName}`, { method: "PUT", headers: { "x-mallow-internal": collaborationSecret, "content-type": contentType(job.kind) }, body: data }); if (!upload.ok) throw new Error("Artifact upload failed."); await fetch(`${appUrl}/api/internal/export-jobs/${id}`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ action: "complete", resultKey: `exports/${resultName}` }) }); } catch (error) { await fetch(`${appUrl}/api/internal/export-jobs/${id}`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ action: "fail", error: error instanceof Error ? error.message : "Export failed" }) }); } }
async function loop() { for (;;) { try { const response = await fetch(`${appUrl}/api/internal/export-jobs`, { headers: { "x-mallow-export-worker": appSecret } }); const { jobs = [] } = response.ok ? await response.json() : {}; await Promise.all(jobs.map(({ id }) => processJob(id))); } catch (error) { console.error("Export worker poll failed", error); } await delay(1500); } }
loop();
