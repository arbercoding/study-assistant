import math
import re
from collections import Counter
from typing import Optional
from sqlalchemy.orm import Session

from ..models import Document, DocumentChunk

STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "then", "else", "when", "at", "by", "for",
    "with", "about", "against", "between", "into", "through", "during", "before", "after",
    "above", "below", "to", "from", "up", "down", "in", "out", "on", "off", "over", "under",
    "again", "further", "once", "here", "there", "where", "why", "how", "all", "any", "both",
    "each", "few", "more", "most", "other", "some", "such", "no", "nor", "not", "only", "own",
    "same", "so", "than", "too", "very", "s", "t", "can", "will", "just", "don", "should",
    "now", "is", "am", "are", "was", "were", "be", "been", "being", "have", "has", "had",
    "having", "do", "does", "did", "doing", "what", "which", "who", "whom", "this", "that",
    "these", "those", "of", "as", "it", "its", "they", "them", "their", "we", "our", "you",
    "your", "he", "him", "his", "she", "her", "would", "could", "might", "may", "must",
    "also", "explain", "tell", "give", "describe", "mean", "meaning", "difference", "list",
    "summarize", "summary", "please", "help", "document", "notes", "slide", "page",
}


def tokenize(text: str, remove_stops: bool = True) -> list[str]:
    tokens = re.findall(r"[a-zA-Z0-9][a-zA-Z0-9'-]*", text.lower())
    if remove_stops:
        tokens = [t for t in tokens if t not in STOPWORDS and len(t) > 1]
    return tokens


def retrieve_relevant_chunks(
    db: Session,
    user_id: int,
    query: str,
    document_ids: Optional[list[int]] = None,
    top_k: int = 5,
) -> list[dict]:
    """BM25 + phrase-match retrieval over the user's uploaded document chunks."""
    q = (
        db.query(DocumentChunk, Document)
        .join(Document, DocumentChunk.document_id == Document.id)
        .filter(Document.user_id == user_id, Document.status == "ready")
    )
    if document_ids:
        q = q.filter(Document.id.in_(document_ids))

    rows = q.all()
    if not rows:
        return []

    query_tokens = tokenize(query, remove_stops=True)
    if not query_tokens:
        query_tokens = tokenize(query, remove_stops=False)
    query_lower = query.lower().strip()
    query_bigrams = {
        f"{query_tokens[i]} {query_tokens[i + 1]}" for i in range(len(query_tokens) - 1)
    }

    doc_tokens_list: list[list[str]] = []
    df: Counter[str] = Counter()
    for chunk, doc in rows:
        toks = tokenize(f"{doc.title} {doc.subject} {chunk.content}", remove_stops=True)
        doc_tokens_list.append(toks)
        for unique_tok in set(toks):
            df[unique_tok] += 1

    n_docs = len(rows)
    avgdl = sum(len(t) for t in doc_tokens_list) / max(n_docs, 1)
    k1 = 1.5
    b = 0.75

    scored: list[tuple[float, DocumentChunk, Document]] = []
    for (chunk, doc), toks in zip(rows, doc_tokens_list):
        if not toks:
            continue
        tf = Counter(toks)
        dl = len(toks)
        score = 0.0
        for qt in set(query_tokens):
            # Exact or prefix stem match
            freq = tf.get(qt, 0)
            if freq == 0 and len(qt) >= 4:
                stem = qt[: max(4, len(qt) - 2)]
                freq = sum(v for k, v in tf.items() if k.startswith(stem)) * 0.65
            if freq > 0:
                doc_freq = max(df.get(qt, 1), 1)
                idf = math.log((n_docs - doc_freq + 0.5) / (doc_freq + 0.5) + 1.0)
                denom = freq + k1 * (1 - b + b * (dl / max(avgdl, 1)))
                score += idf * (freq * (k1 + 1)) / max(denom, 1e-6)

        content_lower = chunk.content.lower()
        # Phrase & bigram bonuses
        if len(query_lower) > 6 and query_lower in content_lower:
            score += 2.5
        for bg in query_bigrams:
            if bg in content_lower:
                score += 0.9

        scored.append((score, chunk, doc))

    scored.sort(key=lambda item: item[0], reverse=True)

    # If all scores are 0 (e.g. "summarize everything"), return evenly spaced representative chunks
    if scored and scored[0][0] <= 0.0:
        step = max(1, len(rows) // top_k)
        selected = rows[::step][:top_k]
        return [
            {
                "document_id": doc.id,
                "document_title": doc.title,
                "subject": doc.subject,
                "page_label": chunk.page_label,
                "content": chunk.content,
                "score": 0.25,
            }
            for chunk, doc in selected
        ]

    max_score = scored[0][0] if scored else 1.0
    results: list[dict] = []
    for raw_score, chunk, doc in scored[:top_k]:
        if raw_score <= 0:
            continue
        results.append(
            {
                "document_id": doc.id,
                "document_title": doc.title,
                "subject": doc.subject,
                "page_label": chunk.page_label,
                "content": chunk.content,
                "score": round(min(raw_score / max(max_score, 1e-6), 1.0), 3),
            }
        )
    return results
