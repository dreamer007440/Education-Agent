function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ -1) >>> 0;
}

function writeUint16(buffer: Uint8Array, offset: number, value: number) {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >>> 8) & 0xff;
}

function writeUint32(buffer: Uint8Array, offset: number, value: number) {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >>> 8) & 0xff;
  buffer[offset + 2] = (value >>> 16) & 0xff;
  buffer[offset + 3] = (value >>> 24) & 0xff;
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function saveTextFile(content: string, filename: string, mimeType = "text/plain;charset=utf-8") {
  saveBlob(new Blob([content], { type: mimeType }), filename);
}

export function buildHtmlDocument(title: string, bodyHtml: string) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <style>
    body { font-family: "Microsoft YaHei", "Segoe UI", sans-serif; margin: 32px; color: #0f172a; }
    h1, h2, h3 { color: #0f172a; }
    .card { border: 1px solid #cbd5e1; border-radius: 16px; padding: 16px; margin: 12px 0; }
    .muted { color: #475569; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export function printHtmlAsPdf(title: string, bodyHtml: string) {
  const nextWindow = window.open("", "_blank", "noopener,noreferrer,width=960,height=720");
  if (!nextWindow) {
    throw new Error("Unable to open print window.");
  }
  nextWindow.document.open();
  nextWindow.document.write(buildHtmlDocument(title, bodyHtml));
  nextWindow.document.close();
  nextWindow.focus();
  window.setTimeout(() => {
    nextWindow.print();
  }, 300);
}

export function parsePptOutline(content: string): Array<{ title: string; points: string[] }> {
  const pages: Array<{ title: string; points: string[] }> = [];

  // 优先按 ## 第X页 分割
  const pageRegex = /##\s*第\s*\d+\s*页[：:]\s*(.+)/g;
  const matches: Array<{ index: number; title: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = pageRegex.exec(content)) !== null) {
    matches.push({ index: match.index, title: match[1].trim() });
  }

  if (matches.length > 0) {
    for (let i = 0; i < matches.length; i += 1) {
      const start = matches[i].index;
      const end = i + 1 < matches.length ? matches[i + 1].index : content.length;
      const section = content.slice(start, end);
      const lines = section.split("\n").slice(1); // 跳过标题行
      const points = lines
        .map((line) => line.replace(/^[-*]\s*/, "").trim())
        .filter((line) => line.length > 0);
      pages.push({ title: matches[i].title, points });
    }
    return pages;
  }

  // 若无匹配，按 --- 分割
  const sections = content.split(/\n---+\n/);
  for (const section of sections) {
    const lines = section.split("\n").filter((line) => line.trim().length > 0);
    if (lines.length === 0) continue;
    const title = lines[0].replace(/^#+\s*/, "").trim();
    const points = lines
      .slice(1)
      .map((line) => line.replace(/^[-*]\s*/, "").trim())
      .filter((line) => line.length > 0);
    pages.push({ title, points });
  }

  return pages;
}

export function exportPptOutlineAsMarkdown(title: string, content: string) {
  const pages = parsePptOutline(content);
  let md = `# ${title}\n\n`;
  pages.forEach((page, index) => {
    md += `## 第${index + 1}页：${page.title}\n\n`;
    page.points.forEach((point) => {
      md += `- ${point}\n`;
    });
    md += "\n";
  });
  saveTextFile(md, `PPT大纲-${title}.md`, "text/markdown;charset=utf-8");
}

export function exportPptOutlineAsPdf(title: string, content: string) {
  const pages = parsePptOutline(content);
  let bodyHtml = `<h1>${title}</h1>`;
  pages.forEach((page, index) => {
    bodyHtml += `
      <div class="card" style="page-break-after: always;">
        <h2>第${index + 1}页：${page.title}</h2>
        <ul>
          ${page.points.map((p) => `<li>${p}</li>`).join("")}
        </ul>
      </div>
    `;
  });
  printHtmlAsPdf(`PPT大纲 - ${title}`, bodyHtml);
}

export function buildZipBlob(files: Array<{ name: string; content: string }>) {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const contentBytes = encoder.encode(file.content);
    const crc = crc32(contentBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    writeUint32(localHeader, 0, 0x04034b50);
    writeUint16(localHeader, 4, 20);
    writeUint16(localHeader, 6, 1 << 11);
    writeUint16(localHeader, 8, 0);
    writeUint16(localHeader, 10, 0);
    writeUint16(localHeader, 12, 0);
    writeUint32(localHeader, 14, crc);
    writeUint32(localHeader, 18, contentBytes.length);
    writeUint32(localHeader, 22, contentBytes.length);
    writeUint16(localHeader, 26, nameBytes.length);
    writeUint16(localHeader, 28, 0);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, contentBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    writeUint32(centralHeader, 0, 0x02014b50);
    writeUint16(centralHeader, 4, 20);
    writeUint16(centralHeader, 6, 20);
    writeUint16(centralHeader, 8, 1 << 11);
    writeUint16(centralHeader, 10, 0);
    writeUint16(centralHeader, 12, 0);
    writeUint16(centralHeader, 14, 0);
    writeUint32(centralHeader, 16, crc);
    writeUint32(centralHeader, 20, contentBytes.length);
    writeUint32(centralHeader, 24, contentBytes.length);
    writeUint16(centralHeader, 28, nameBytes.length);
    writeUint16(centralHeader, 30, 0);
    writeUint16(centralHeader, 32, 0);
    writeUint16(centralHeader, 34, 0);
    writeUint16(centralHeader, 36, 0);
    writeUint32(centralHeader, 38, 0);
    writeUint32(centralHeader, 42, offset);
    centralHeader.set(nameBytes, 46);
    centralChunks.push(centralHeader);

    offset += localHeader.length + contentBytes.length;
  });

  const centralSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const endRecord = new Uint8Array(22);
  writeUint32(endRecord, 0, 0x06054b50);
  writeUint16(endRecord, 4, 0);
  writeUint16(endRecord, 6, 0);
  writeUint16(endRecord, 8, files.length);
  writeUint16(endRecord, 10, files.length);
  writeUint32(endRecord, 12, centralSize);
  writeUint32(endRecord, 16, offset);
  writeUint16(endRecord, 20, 0);

  const toArrayBuffer = (chunk: Uint8Array) =>
    chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer;

  return new Blob(
    [...localChunks, ...centralChunks, endRecord].map((chunk) => toArrayBuffer(chunk)),
    { type: "application/zip" }
  );
}
