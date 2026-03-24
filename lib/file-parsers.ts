import mammoth from "mammoth";

type ExtractTextInput = {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
};

function normalizeText(value: string) {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function mapPdfParseError(error: unknown) {
  if (!(error instanceof Error)) {
    return new Error("PDF 解析失败，请更换文件后重试。");
  }

  if (error.name === "PasswordException") {
    return new Error("PDF 已加密，暂不支持解析带密码的文件。");
  }

  if (error.name === "InvalidPDFException" || error.name === "FormatError") {
    return new Error("PDF 文件结构异常或已损坏，无法解析。");
  }

  return new Error(`PDF 解析失败：${error.message}`);
}

function isPdf(fileName: string, mimeType: string) {
  return mimeType === "application/pdf" || fileName.toLowerCase().endsWith(".pdf");
}

function isDocx(fileName: string, mimeType: string) {
  return (
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    fileName.toLowerCase().endsWith(".docx")
  );
}

export function assertSupportedResume(fileName: string, mimeType: string) {
  if (!isPdf(fileName, mimeType) && !isDocx(fileName, mimeType)) {
    throw new Error("仅支持 PDF 或 DOCX 简历文件。");
  }
}

export async function extractTextFromResume({
  fileName,
  mimeType,
  buffer,
}: ExtractTextInput) {
  assertSupportedResume(fileName, mimeType);

  if (isDocx(fileName, mimeType)) {
    const result = await mammoth.extractRawText({ buffer });
    return normalizeText(result.value);
  }

  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });

  try {
    const result = await parser.getText({
      pageJoiner: "",
    });
    const text = normalizeText(result.text);

    if (!text) {
      throw new Error("当前仅支持文字型 PDF，扫描件或图片型 PDF 暂时无法解析。");
    }

    return text;
  } catch (error) {
    throw mapPdfParseError(error);
  } finally {
    await parser.destroy();
  }
}
