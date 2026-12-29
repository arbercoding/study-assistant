import re
from pathlib import Path
from typing import Tuple

from pypdf import PdfReader
from docx import Document as DocxDocument
from pptx import Presentation


ALLOWED_EXTENSIONS = {".pdf", ".docx", ".pptx"}


def _clean_text(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_document_segments(file_path: Path, file_type: str) -> Tuple[list[tuple[str, str]], int]:
    """
    Extract ordered (page_label, text) segments and total page/slide count.
    Supports pdf, docx, and pptx.
    """
    ft = file_type.lower().lstrip(".")
    segments: list[tuple[str, str]] = []

    if ft == "pdf":
        reader = PdfReader(str(file_path))
        page_count = len(reader.pages)
        for idx, page in enumerate(reader.pages, start=1):
            try:
                page_text = _clean_text(page.extract_text() or "")
            except Exception:
                page_text = ""
            if page_text:
                segments.append((f"Page {idx}", page_text))
        return segments, max(page_count, 1)

    if ft == "docx":
        doc = DocxDocument(str(file_path))
        blocks: list[str] = []
        for para in doc.paragraphs:
            t = para.text.strip()
            if t:
                blocks.append(t)
        for table in doc.tables:
            for row in table.rows:
                row_text = " | ".join(cell.text.strip().replace("\n", " ") for cell in row.cells if cell.text.strip())
                if row_text:
                    blocks.append(row_text)

        # Group paragraphs into virtual sections/pages (~350 words each)
        current_blocks: list[str] = []
        current_words = 0
        page_num = 1
        for block in blocks:
            w = len(block.split())
            if current_blocks and current_words + w > 350:
                segments.append((f"Section {page_num}", _clean_text("\n\n".join(current_blocks))))
                page_num += 1
                current_blocks = [block]
                current_words = w
            else:
                current_blocks.append(block)
                current_words += w
        if current_blocks:
            segments.append((f"Section {page_num}", _clean_text("\n\n".join(current_blocks))))
        return segments, max(len(segments), 1)

    if ft == "pptx":
        prs = Presentation(str(file_path))
        slide_count = len(prs.slides)
        for idx, slide in enumerate(prs.slides, start=1):
            parts: list[str] = []
            for shape in slide.shapes:
                if shape.has_text_frame:
                    for paragraph in shape.text_frame.paragraphs:
                        t = paragraph.text.strip()
                        if t:
                            parts.append(t)
                if shape.has_table:
                    for row in shape.table.rows:
                        row_text = " | ".join(
                            cell.text.strip().replace("\n", " ") for cell in row.cells if cell.text.strip()
                        )
                        if row_text:
                            parts.append(row_text)
            if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                notes = slide.notes_slide.notes_text_frame.text.strip()
                if notes:
                    parts.append(f"Speaker notes: {notes}")
            slide_text = _clean_text("\n".join(parts))
            if slide_text:
                segments.append((f"Slide {idx}", slide_text))
        return segments, max(slide_count, 1)

    raise ValueError(f"Unsupported file type: {file_type}")


def chunk_segments(
    segments: list[tuple[str, str]],
    target_chars: int = 850,
    overlap_chars: int = 120,
) -> list[tuple[str, str]]:
    """Split extracted (page_label, text) segments into retrieval chunks."""
    chunks: list[tuple[str, str]] = []
    for label, text in segments:
        if len(text) <= target_chars:
            chunks.append((label, text))
            continue

        start = 0
        while start < len(text):
            end = min(start + target_chars, len(text))
            if end < len(text):
                # Prefer breaking at paragraph or sentence boundary
                boundary = max(
                    text.rfind("\n\n", start + target_chars // 2, end),
                    text.rfind(". ", start + target_chars // 2, end),
                    text.rfind(" ", start + target_chars // 2, end),
                )
                if boundary > start:
                    end = boundary + 1
            chunk_text = text[start:end].strip()
            if chunk_text:
                chunks.append((label, chunk_text))
            if end >= len(text):
                break
            start = max(end - overlap_chars, start + 1)
    return chunks


def parse_uploaded_document(file_path: Path, file_type: str) -> dict:
    """Parse an uploaded file and return raw text, chunks, page count, and word count."""
    segments, page_count = extract_document_segments(file_path, file_type)
    if not segments:
        return {
            "raw_text": "",
            "chunks": [],
            "page_count": page_count,
            "word_count": 0,
        }
    raw_text = "\n\n".join(f"[{label}]\n{txt}" for label, txt in segments)
    chunks = chunk_segments(segments)
    word_count = len(re.findall(r"\b\w+\b", raw_text))
    return {
        "raw_text": raw_text,
        "chunks": chunks,
        "page_count": page_count,
        "word_count": word_count,
    }
