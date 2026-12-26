import type { CanvasDocument } from "./canvasExchange";
import { snapshotReceipts } from "./formats";

export type Format = "svg" | "canvas" | "png" | "html" | "pdf" | "xmind";

function download(blob: Blob, format: Format) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.download = "evosim." + format;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function raster(svg: Blob) {
  const image = new Image();
  image.src = URL.createObjectURL(svg);
  try {
    await image.decode();
    const scale = Math.min(2, 4096 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(image.width * scale));
    canvas.height = Math.max(1, Math.ceil(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("画布不可用");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("编码失败")), "image/png"));
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export async function exportGraph(format: Format, doc: CanvasDocument, svg: string) {
  if (format === "canvas") return download(new Blob([JSON.stringify(doc)], {type:"application/json"}), format);
  if (format === "html") {
    const { html } = snapshotReceipts(doc.nodes.map(n => ({ id: n.id, title: n.text, summary: "" })));
    return download(new Blob([html.replace("</body>", () => svg + "</body>")], {type:"text/html"}), format);
  }
  if (format === "xmind") {
    const { zipSync, strToU8 } = await import("fflate");
    const sheet = { id: crypto.randomUUID(), class: "sheet", title: "EvoSim",
      rootTopic: { id: crypto.randomUUID(), class: "topic", title: "EvoSim",
        children: { attached: doc.nodes.map(n => ({ id: n.id, class: "topic", title: n.text })) } },
      relationships: doc.edges.map(e => ({ id: e.id, class: "relationship", title: e.label ?? "",
        end1Id: e.fromNode, end2Id: e.toNode })) };
    const zip = zipSync({
      "content.json": strToU8(JSON.stringify([sheet])),
      "metadata.json": strToU8(JSON.stringify({creator:{name:"EvoSim"},activeSheetId:sheet.id})),
      "manifest.json": strToU8(JSON.stringify({"file-entries":{"content.json":{},"metadata.json":{}}})),
    });
    return download(new Blob([new Uint8Array(zip)], { type: "application/zip" }), format);
  }
  const vector = new Blob([svg], {type: "image/svg+xml"});
  if (format === "svg") return download(vector, format);
  const png = await raster(vector);
  if (format === "png") return download(png, format);
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const img = await pdf.embedPng(await png.arrayBuffer());
  const page = pdf.addPage([img.width, img.height]);
  page.drawImage(img);
  download(new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" }), format);
}
