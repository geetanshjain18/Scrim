// File handling: validation, BOM detection, filename derivation, and local download

export interface FileValidationSuccess {
  ok: true;
  name: string;
  text: string;
  hasBom: boolean;
  isCsv: boolean;
}

export interface FileValidationFailure {
  ok: false;
  error: string;
}

export type FileValidationResult = FileValidationSuccess | FileValidationFailure;

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Validates and decodes an uploaded file buffer and name.
 */
export function validateAndDecodeFile(file: File, buffer: ArrayBuffer): FileValidationResult {
  const name = file.name;
  const lowerName = name.toLowerCase();

  // Extension check
  if (!lowerName.endsWith('.txt') && !lowerName.endsWith('.csv')) {
    return {
      ok: false,
      error: `Can't open "${name}". Use a .txt or .csv file.`,
    };
  }

  // Size check
  if (buffer.byteLength > MAX_BYTES) {
    const mb = (buffer.byteLength / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `"${name}" is ${mb} MB. The limit is 2 MB.`,
    };
  }

  const uint8 = new Uint8Array(buffer);

  // NUL byte check (indicates binary)
  for (let i = 0; i < uint8.length; i++) {
    if (uint8[i] === 0) {
      return {
        ok: false,
        error: `"${name}" doesn't look like text.`,
      };
    }
  }

  // UTF-8 BOM check: EF BB BF
  let hasBom = false;
  let textBytes = uint8;
  if (uint8.length >= 3 && uint8[0] === 0xef && uint8[1] === 0xbb && uint8[2] === 0xbf) {
    hasBom = true;
    textBytes = uint8.subarray(3);
  }

  // UTF-8 Decoding with fatal: true
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const text = decoder.decode(textBytes);
    return {
      ok: true,
      name,
      text,
      hasBom,
      isCsv: lowerName.endsWith('.csv'),
    };
  } catch {
    return {
      ok: false,
      error: `"${name}" isn't UTF-8 text. Re-save it as UTF-8 and try again.`,
    };
  }
}

/**
 * Computes download filename:
 * - <name>.sanitized.<ext> for uploads
 * - sanitized-YYYYMMDD-HHmm.txt for pasted text
 * - ticket-48213.sanitized.txt for the sample
 */
export function deriveOutputFilename(sourceName: string | null): string {
  if (sourceName) {
    const lastDot = sourceName.lastIndexOf('.');
    if (lastDot > 0) {
      const base = sourceName.slice(0, lastDot);
      const ext = sourceName.slice(lastDot + 1);
      return `${base}.sanitized.${ext}`;
    }
    return `${sourceName}.sanitized.txt`;
  }

  // Pasted text: sanitized-YYYYMMDD-HHmm.txt
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `sanitized-${yyyy}${mm}${dd}-${hh}${min}.txt`;
}

/**
 * Builds local Blob and initiates instant download via temporary anchor element.
 */
export function downloadSanitizedFile(
  content: string,
  filename: string,
  hasBom: boolean,
  isCsv: boolean,
): void {
  const parts: BlobPart[] = [];
  if (hasBom) {
    // Add UTF-8 BOM EF BB BF
    parts.push(new Uint8Array([0xef, 0xbb, 0xbf]));
  }
  parts.push(content);

  const mime = isCsv ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8';
  const blob = new Blob(parts, { type: mime });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
