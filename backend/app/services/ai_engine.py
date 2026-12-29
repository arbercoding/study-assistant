import json
import math
import random
import re
from collections import Counter
from typing import Any

import httpx

from ..config import settings
from .rag import STOPWORDS, tokenize


# ---------------------------------------------------------------------------
# External LLM Helpers (env-configured Gemini / OpenAI, never hardcoded keys)
# ---------------------------------------------------------------------------
def _call_gemini(prompt: str, system_prompt: str = "", json_mode: bool = False) -> str | None:
    if not settings.GEMINI_API_KEY:
        return None
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
    )
    body: dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.3, "maxOutputTokens": 2048},
    }
    if system_prompt:
        body["systemInstruction"] = {"parts": [{"text": system_prompt}]}
    if json_mode:
        body["generationConfig"]["responseMimeType"] = "application/json"
    try:
        with httpx.Client(timeout=45.0) as client:
            resp = client.post(url, json=body)
            resp.raise_for_status()
            data = resp.json()
            candidates = data.get("candidates", [])
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                if parts:
                    return parts[0].get("text", "").strip()
    except Exception:
        return None
    return None


def _call_openai(prompt: str, system_prompt: str = "", json_mode: bool = False) -> str | None:
    if not settings.OPENAI_API_KEY:
        return None
    url = "https://api.openai.com/v1/chat/completions"
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})
    body: dict[str, Any] = {
        "model": settings.OPENAI_MODEL,
        "messages": messages,
        "temperature": 0.3,
    }
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    try:
        with httpx.Client(timeout=45.0) as client:
            resp = client.post(
                url,
                headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                json=body,
            )
            resp.raise_for_status()
            data = resp.json()
            choices = data.get("choices", [])
            if choices:
                return choices[0]["message"]["content"].strip()
    except Exception:
        return None
    return None


def _call_llm(prompt: str, system_prompt: str = "", json_mode: bool = False) -> tuple[str | None, str]:
    provider = settings.active_ai_provider
    if provider == "gemini":
        result = _call_gemini(prompt, system_prompt, json_mode=json_mode)
        if result:
            return result, "gemini"
    elif provider == "openai":
        result = _call_openai(prompt, system_prompt, json_mode=json_mode)
        if result:
            return result, "openai"
    return None, "local"


def _extract_json(text: str) -> Any:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    return json.loads(cleaned)


# ---------------------------------------------------------------------------
# Local NLP Helpers (always works offline with zero API key!)
# ---------------------------------------------------------------------------
def _split_sentences(text: str) -> list[str]:
    text = re.sub(r"\[(Page|Slide|Section)\s+\d+\]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    raw = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(\-])", text)
    sentences: list[str] = []
    for s in raw:
        s = s.strip(" \t\r\n•-*")
        if 35 <= len(s) <= 420 and len(s.split()) >= 6:
            sentences.append(s)
    return sentences


def _extract_key_topics(text: str, limit: int = 8) -> list[str]:
    cleaned = re.sub(r"\[(Page|Slide|Section)\s+\d+\]", " ", text)
    tokens = [t for t in tokenize(cleaned, remove_stops=True) if len(t) >= 4 and not t.isdigit()]
    if not tokens:
        return []
    freq = Counter(tokens)
    # Also boost capitalized multi-word noun phrases / acronyms
    bigrams = Counter()
    for i in range(len(tokens) - 1):
        if tokens[i] != tokens[i + 1]:
            bigrams[f"{tokens[i]} {tokens[i + 1]}"] += 1

    candidates: list[tuple[str, float]] = []
    seen_words: set[str] = set()
    for bg, count in bigrams.most_common(12):
        if count >= 2:
            candidates.append((bg.title(), count * 2.1))
    for word, count in freq.most_common(25):
        if count >= 2 or len(candidates) < limit:
            candidates.append((word.title(), float(count)))

    candidates.sort(key=lambda x: x[1], reverse=True)
    topics: list[str] = []
    for term, _ in candidates:
        low = term.lower()
        if any(low == existing.lower() for existing in topics):
            continue
        words = set(low.split())
        if len(words) == 1 and low in seen_words:
            continue
        topics.append(term)
        seen_words.update(words)
        if len(topics) >= limit:
            break
    return topics


def _score_sentences(sentences: list[str]) -> list[tuple[int, str, float]]:
    if not sentences:
        return []
    all_tokens: list[list[str]] = [tokenize(s, remove_stops=True) for s in sentences]
    tf_global = Counter(tok for toks in all_tokens for tok in toks)
    max_tf = max(tf_global.values(), default=1)
    weights = {tok: (0.4 + 0.6 * (cnt / max_tf)) for tok, cnt in tf_global.items()}

    scored: list[tuple[int, str, float]] = []
    for idx, (sent, toks) in enumerate(zip(sentences, all_tokens)):
        if not toks:
            continue
        keyword_score = sum(weights.get(t, 0.0) for t in set(toks)) / math.sqrt(len(toks) + 1)
        pos_boost = 1.25 if idx < 3 else (1.1 if idx > len(sentences) - 3 else 1.0)
        cue_boost = 1.22 if re.search(
            r"\b(is defined as|refers to|means that|key|important|fundamental|essential|consists of|primary|therefore|result|principle|because)\b",
            sent.lower(),
        ) else 1.0
        scored.append((idx, sent, keyword_score * pos_boost * cue_boost))
    return scored


def _pick_diverse_sentences(scored: list[tuple[int, str, float]], k: int) -> list[tuple[int, str]]:
    ranked = sorted(scored, key=lambda x: x[2], reverse=True)
    selected: list[tuple[int, str, set[str]]] = []
    for idx, sent, _ in ranked:
        toks = set(tokenize(sent, remove_stops=True))
        if not toks:
            continue
        too_similar = False
        for _, _, prev_toks in selected:
            overlap = len(toks & prev_toks) / max(len(toks | prev_toks), 1)
            if overlap > 0.55:
                too_similar = True
                break
        if not too_similar:
            selected.append((idx, sent, toks))
        if len(selected) >= k:
            break
    selected.sort(key=lambda x: x[0])
    return [(idx, sent) for idx, sent, _ in selected]


# ---------------------------------------------------------------------------
# 1. Document Summarization
# ---------------------------------------------------------------------------
def summarize_document(title: str, raw_text: str) -> dict[str, Any]:
    """Generate executive summary, key takeaways, and topics for a document."""
    excerpt = raw_text[:14000]
    if not excerpt.strip():
        return {
            "summary": "This document contains very little extractable text.",
            "key_takeaways": [],
            "topics": [],
            "provider": "local",
        }

    system_prompt = (
        "You are an expert academic study assistant. Summarize the provided study material accurately "
        "using ONLY facts from the text. Return strict JSON with keys: "
        '"summary" (string, 2-4 crisp paragraphs or 4-6 sentences), '
        '"key_takeaways" (array of 5-7 concise bullet strings), '
        '"topics" (array of 5-8 short topic labels).'
    )
    user_prompt = f"Document title: {title}\n\nContent:\n{excerpt}"
    llm_resp, provider = _call_llm(user_prompt, system_prompt, json_mode=True)
    if llm_resp:
        try:
            parsed = _extract_json(llm_resp)
            if isinstance(parsed.get("summary"), str) and parsed["summary"].strip():
                return {
                    "summary": parsed["summary"].strip(),
                    "key_takeaways": [str(x).strip() for x in parsed.get("key_takeaways", []) if str(x).strip()][:8],
                    "topics": [str(x).strip() for x in parsed.get("topics", []) if str(x).strip()][:10],
                    "provider": provider,
                }
        except Exception:
            pass

    # Local extractive fallback
    sentences = _split_sentences(raw_text)
    topics = _extract_key_topics(raw_text, limit=7)
    if not sentences:
        snippet = re.sub(r"\s+", " ", raw_text).strip()[:450]
        return {
            "summary": snippet,
            "key_takeaways": [snippet[:160]] if snippet else [],
            "topics": topics,
            "provider": "local",
        }

    scored = _score_sentences(sentences)
    summary_sents = _pick_diverse_sentences(scored, k=4)
    takeaway_sents = _pick_diverse_sentences(scored, k=6)
    summary_text = " ".join(s for _, s in summary_sents)
    takeaways = [s for _, s in takeaway_sents]

    return {
        "summary": summary_text,
        "key_takeaways": takeaways,
        "topics": topics,
        "provider": "local",
    }


# ---------------------------------------------------------------------------
# 2. Grounded RAG AI Chat
# ---------------------------------------------------------------------------
def answer_question(
    question: str,
    retrieved_chunks: list[dict],
    history: list[dict] | None = None,
) -> dict[str, Any]:
    """Answer a user question grounded in retrieved document chunks."""
    if not retrieved_chunks:
        return {
            "answer": (
                "I couldn't find relevant passages in your uploaded documents yet. "
                "Upload a PDF, DOCX, or PowerPoint file on the **Documents** page, "
                "or broaden your document selection filter above."
            ),
            "citations": [],
            "provider": "local",
        }

    citations = [
        {
            "document_id": c["document_id"],
            "document_title": c["document_title"],
            "page_label": c["page_label"],
            "excerpt": c["content"][:220].replace("\n", " ").strip() + ("..." if len(c["content"]) > 220 else ""),
            "score": c["score"],
        }
        for c in retrieved_chunks[:4]
    ]

    context_block = "\n\n".join(
        f"[Source {i + 1}: {c['document_title']} — {c['page_label']}]\n{c['content']}"
        for i, c in enumerate(retrieved_chunks[:5])
    )
    history_text = ""
    if history:
        recent = history[-6:]
        history_text = "\n".join(f"{m['role'].capitalize()}: {m['content'][:400]}" for m in recent)

    system_prompt = (
        "You are StudyFlow AI, a clear, encouraging, and accurate study tutor. "
        "Answer the student's question based strictly on the provided source excerpts. "
        "Cite sources inline like [Source 1] or [Source 2]. "
        "Use clean markdown formatting with short paragraphs and bullet points when helpful. "
        "If the excerpts don't fully answer the question, state what is covered and what is missing."
    )
    prompt = (
        f"Conversation history:\n{history_text or '(new conversation)'}\n\n"
        f"Retrieved document excerpts:\n{context_block}\n\n"
        f"Student question: {question}"
    )

    llm_resp, provider = _call_llm(prompt, system_prompt, json_mode=False)
    if llm_resp:
        return {"answer": llm_resp, "citations": citations, "provider": provider}

    # Local grounded synthesis fallback
    q_tokens = set(tokenize(question, remove_stops=True))
    candidate_sents: list[tuple[float, str, int]] = []
    for src_idx, chunk in enumerate(retrieved_chunks[:4], start=1):
        sents = _split_sentences(chunk["content"])
        if not sents:
            cleaned = chunk["content"].replace("\n", " ").strip()[:280]
            if cleaned:
                candidate_sents.append((chunk["score"] * 0.5, cleaned, src_idx))
            continue
        for sent in sents:
            stoks = set(tokenize(sent, remove_stops=True))
            overlap = len(q_tokens & stoks)
            prefix_overlap = sum(
                0.5 for qt in q_tokens if len(qt) >= 4 and any(st.startswith(qt[:4]) for st in stoks)
            )
            score = overlap * 1.4 + prefix_overlap + chunk["score"] * 0.8
            if re.search(r"\b(is defined as|refers to|consists of|because|therefore|key|means)\b", sent.lower()):
                score += 0.35
            candidate_sents.append((score, sent, src_idx))

    candidate_sents.sort(key=lambda x: x[0], reverse=True)
    picked: list[tuple[str, int]] = []
    seen_sigs: list[set[str]] = []
    for _, sent, src_idx in candidate_sents:
        sig = set(tokenize(sent, remove_stops=True))
        if any(len(sig & p) / max(len(sig | p), 1) > 0.6 for p in seen_sigs):
            continue
        picked.append((sent, src_idx))
        seen_sigs.append(sig)
        if len(picked) >= 5:
            break

    is_summary_req = any(w in question.lower() for w in ["summarize", "summary", "overview", "key points", "takeaways"])
    lead_doc = retrieved_chunks[0]["document_title"]
    if is_summary_req:
        lines = [f"Here is a concise overview from **{lead_doc}** and your selected sources:\n"]
    else:
        lines = [f"Based on your uploaded study materials (primarily **{lead_doc}**):\n"]

    for idx, (sent, src_idx) in enumerate(picked):
        if idx == 0 and not is_summary_req:
            lines.append(f"{sent} [Source {src_idx}]\n")
            if len(picked) > 1:
                lines.append("**Key supporting details:**")
        else:
            lines.append(f"- {sent} [Source {src_idx}]")

    lines.append(
        "\n*Tip: Check the cited sources below to review the full context in the original document.*"
    )
    return {
        "answer": "\n".join(lines),
        "citations": citations,
        "provider": "local",
    }


# ---------------------------------------------------------------------------
# 3. AI Quiz Generator
# ---------------------------------------------------------------------------
WEAK_QUIZ_WORDS = {
    "functions", "function", "adds", "make", "makes", "using", "used", "shows", "takes",
    "gives", "becomes", "helps", "allows", "keeps", "runs", "occurs", "controls", "produces",
    "computes", "converts", "measures", "updates", "applies", "called", "known", "based",
    "across", "every", "several", "within", "rather", "towards", "widely", "preferred",
    "making", "useful", "valid", "large", "larger", "small", "smaller", "higher", "lower",
    "other", "different", "common", "important", "primary", "simple", "simpler", "complex",
}


def _dedupe_case_insensitive(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        clean = item.strip()
        key = clean.lower()
        if clean and key not in seen:
            seen.add(key)
            out.append(clean)
    return out


def _extract_term_def_pairs(text: str) -> list[tuple[str, str, str]]:
    """Extract (term, definition, source_sentence) pairs from academic prose."""
    pairs: list[tuple[str, str, str]] = []
    seen_terms: set[str] = set()
    current_label = "Document"
    for line in text.split("\n"):
        lbl_match = re.match(r"^\[(Page|Slide|Section)\s+(\d+)\]$", line.strip())
        if lbl_match:
            current_label = f"{lbl_match.group(1)} {lbl_match.group(2)}"
            continue
        for sent in _split_sentences(line):
            patterns = [
                r"^(?:A|An|The)\s+([A-Za-z][A-Za-z0-9\s\-/()]{2,42}?)\s+(?:is defined as|refers to|means|is a|is an|is the|are the|are)\s+(.{20,200})$",
                r"^([A-Z][A-Za-z0-9\s\-/()]{2,42}?)\s+(?:is defined as|refers to|means|is a|is an|is the|are the|are)\s+(.{20,200})$",
                r"^([A-Z][A-Za-z0-9\s\-/()]{2,38}?)\s*:\s+(.{20,200})$",
            ]
            for pat in patterns:
                m = re.match(pat, sent)
                if m:
                    term = re.sub(r"^(?:a|an|the)\s+", "", m.group(1).strip(" •-*:"), flags=re.IGNORECASE).strip()
                    if not term:
                        continue
                    # Capitalize display term politely if it starts lowercase
                    if term[0].islower() and "(" not in term[:3]:
                        term = term[0].upper() + term[1:]
                    definition = m.group(2).strip().rstrip(".")
                    if 1 <= len(term.split()) <= 5 and term.lower() not in STOPWORDS and term.lower() not in seen_terms:
                        if not re.match(r"^(it|this|that|these|those|there|they|which|however|moreover)\b", term.lower()):
                            pairs.append((term, definition, current_label))
                            seen_terms.add(term.lower())
                            break
    return pairs


def generate_quiz_questions(
    title: str,
    raw_text: str,
    num_questions: int = 6,
    difficulty: str = "medium",
) -> tuple[list[dict], str]:
    """Generate multiple-choice quiz questions grounded in document content."""
    excerpt = raw_text[:15000]
    system_prompt = (
        "You are an expert university exam writer. Create challenging, unambiguous multiple-choice "
        "questions grounded ONLY in the provided study document. Return strict JSON object with key "
        '"questions", an array of objects each containing: '
        '"question_text" (string), "options" (array of 4 distinct concise strings), '
        '"correct_index" (integer 0-3), "explanation" (string citing why), "source_label" (string e.g. Page 2).'
    )
    prompt = (
        f"Document: {title}\nDifficulty: {difficulty}\nNumber of questions: {num_questions}\n\n"
        f"Content:\n{excerpt}"
    )
    llm_resp, provider = _call_llm(prompt, system_prompt, json_mode=True)
    if llm_resp:
        try:
            data = _extract_json(llm_resp)
            raw_qs = data.get("questions", []) if isinstance(data, dict) else data
            validated = []
            for q in raw_qs[:num_questions]:
                opts = _dedupe_case_insensitive([str(o).strip() for o in q.get("options", []) if str(o).strip()])
                cidx = int(q.get("correct_index", 0))
                if len(opts) == 4 and 0 <= cidx < 4 and q.get("question_text"):
                    validated.append(
                        {
                            "question_text": str(q["question_text"]).strip(),
                            "options": opts,
                            "correct_index": cidx,
                            "explanation": str(q.get("explanation", "")).strip(),
                            "source_label": str(q.get("source_label", "")).strip(),
                        }
                    )
            if len(validated) >= min(3, num_questions):
                return validated, provider
        except Exception:
            pass

    # Local smart quiz generator
    rng = random.Random(hash(title) + len(raw_text) + num_questions)
    pairs = _extract_term_def_pairs(raw_text)
    all_terms = _dedupe_case_insensitive([t for t, _, _ in pairs])
    topics = _dedupe_case_insensitive(_extract_key_topics(raw_text, limit=20))
    distractor_pool = _dedupe_case_insensitive(
        [d for d in (all_terms + topics) if d.lower() not in WEAK_QUIZ_WORDS]
    )

    questions: list[dict] = []
    used_prompts: set[str] = set()

    # Strategy A: Definition-matching questions
    for term, definition, label in pairs:
        if len(questions) >= num_questions:
            break
        q_text = f"According to the notes, which concept is best described as: \"{definition[:160]}{'...' if len(definition) > 160 else ''}\"?"
        if q_text in used_prompts:
            continue
        distractors = [
            t for t in distractor_pool
            if t.lower() != term.lower() and term.lower() not in t.lower() and t.lower() not in term.lower()
        ]
        if len(distractors) < 3:
            continue
        chosen_distractors = rng.sample(distractors, 3)
        options = chosen_distractors + [term]
        rng.shuffle(options)
        questions.append(
            {
                "question_text": q_text,
                "options": options,
                "correct_index": options.index(term),
                "explanation": f"**{term}**: {definition}.",
                "source_label": label,
            }
        )
        used_prompts.add(q_text)

    # Strategy B: Cloze / fill-in-the-blank from high-scoring sentences
    if len(questions) < num_questions:
        sent_items: list[tuple[str, str]] = []
        current_label = "Document"
        for line in raw_text.split("\n"):
            lbl_match = re.match(r"^\[(Page|Slide|Section)\s+(\d+)\]$", line.strip())
            if lbl_match:
                current_label = f"{lbl_match.group(1)} {lbl_match.group(2)}"
                continue
            for sent in _split_sentences(line):
                sent_items.append((sent, current_label))

        scored_sents = _score_sentences([s for s, _ in sent_items])
        ranked = sorted(scored_sents, key=lambda x: x[2], reverse=True)
        freq = Counter(
            t for t in tokenize(raw_text, remove_stops=True)
            if len(t) >= 6 and not t.isdigit() and t not in WEAK_QUIZ_WORDS
        )
        vocab_pool = _dedupe_case_insensitive([w.title() for w, _ in freq.most_common(45)])

        for idx, sent, _ in ranked:
            if len(questions) >= num_questions:
                break
            _, label = sent_items[idx]
            words = [
                w for w in tokenize(sent, remove_stops=True)
                if len(w) >= 6 and not w.isdigit() and w not in WEAK_QUIZ_WORDS
            ]
            answer_word = None
            for w in sorted(set(words), key=lambda x: (freq.get(x, 0), len(x)), reverse=True):
                if re.search(rf"\b{re.escape(w)}\b", sent, flags=re.IGNORECASE):
                    answer_word = w
                    break
            if not answer_word:
                continue
            blanked = re.sub(
                rf"\b{re.escape(answer_word)}\b",
                "________",
                sent,
                count=1,
                flags=re.IGNORECASE,
            )
            q_text = f"Complete the statement from the material: \"{blanked}\""
            if q_text in used_prompts or "________" not in blanked:
                continue
            cands = _dedupe_case_insensitive([
                v for v in vocab_pool
                if v.lower() != answer_word.lower() and answer_word.lower()[:5] not in v.lower()
            ])
            if len(cands) < 3:
                cands = [t for t in distractor_pool if t.lower() != answer_word.lower()]
            fallback_terms = ["Equilibrium", "Synthesis", "Variance", "Iteration", "Protocol"]
            for ft in fallback_terms:
                if len(cands) >= 3:
                    break
                if ft.lower() != answer_word.lower() and ft.lower() not in {c.lower() for c in cands}:
                    cands.append(ft)
            correct_display = answer_word.title()
            options = rng.sample(cands, 3) + [correct_display]
            rng.shuffle(options)
            questions.append(
                {
                    "question_text": q_text,
                    "options": options,
                    "correct_index": options.index(correct_display),
                    "explanation": f"Original statement: \"{sent}\"",
                    "source_label": label,
                }
            )
            used_prompts.add(q_text)

    # Fallback minimum questions if document is very short
    if not questions:
        topic_list = topics or ["Core Concepts", "Methodology", "Analysis", "Synthesis"]
        while len(topic_list) < 4:
            topic_list.append(["Context", "Structure", "Application", "Evidence"][len(topic_list)])
        questions.append(
            {
                "question_text": f"Which of the following is a primary topic covered in \"{title}\"?",
                "options": [topic_list[0], "Quantum Cryptography", "Renaissance Sculpture", "Plate Tectonics"],
                "correct_index": 0,
                "explanation": f"The document focuses on {topic_list[0]}.",
                "source_label": "Overview",
            }
        )

    return questions[:num_questions], "local"


# ---------------------------------------------------------------------------
# 4. AI Flashcard Generator
# ---------------------------------------------------------------------------
def _format_card_answer(text: str) -> str:
    clean = text.strip()
    if not clean:
        return clean
    # Preserve math notation like f(x) = max(0, x) instead of turning it into F(x)
    if re.match(r"^[a-z]\s*\(", clean) or re.match(r"^[a-z]\s*=", clean):
        return clean if clean.endswith(".") else f"{clean}."
    formatted = clean[0].upper() + clean[1:]
    return formatted if formatted.endswith(".") else f"{formatted}."


def generate_flashcards(
    title: str,
    raw_text: str,
    num_cards: int = 8,
) -> tuple[list[dict], str]:
    """Generate study flashcards (front, back, hint) from document content."""
    excerpt = raw_text[:15000]
    system_prompt = (
        "You are an expert spaced-repetition flashcard creator. Generate clear, concise active-recall "
        "flashcards grounded ONLY in the provided document. Return strict JSON object with key "
        '"cards", an array of objects with keys: "front" (question or term), "back" (concise answer), "hint" (short optional clue).'
    )
    prompt = f"Document: {title}\nNumber of flashcards: {num_cards}\n\nContent:\n{excerpt}"
    llm_resp, provider = _call_llm(prompt, system_prompt, json_mode=True)
    if llm_resp:
        try:
            data = _extract_json(llm_resp)
            raw_cards = data.get("cards", []) if isinstance(data, dict) else data
            cards = []
            for c in raw_cards[:num_cards]:
                front = str(c.get("front", "")).strip()
                back = str(c.get("back", "")).strip()
                if front and back:
                    cards.append({"front": front, "back": back, "hint": str(c.get("hint", "")).strip()})
            if len(cards) >= min(3, num_cards):
                return cards, provider
        except Exception:
            pass

    # Local flashcard generator
    cards: list[dict] = []
    seen_fronts: set[str] = set()
    pairs = _extract_term_def_pairs(raw_text)
    for term, definition, label in pairs:
        if len(cards) >= num_cards:
            break
        front = f"What is {term}?"
        if front.lower() in seen_fronts:
            continue
        cards.append(
            {
                "front": front,
                "back": _format_card_answer(definition),
                "hint": f"Found in {label} — starts with '{definition.split()[0]}...'",
            }
        )
        seen_fronts.add(front.lower())

    if len(cards) < num_cards:
        sentences = _split_sentences(raw_text)
        scored = _score_sentences(sentences)
        picked = _pick_diverse_sentences(scored, k=num_cards * 2)
        for _, sent in picked:
            if len(cards) >= num_cards:
                break
            toks = [t for t in tokenize(sent, remove_stops=True) if len(t) >= 5 and t not in WEAK_QUIZ_WORDS]
            if not toks:
                continue
            key_term = toks[0].title()
            front = f"Explain the significance of \"{key_term}\" in {title}."
            if front.lower() in seen_fronts:
                continue
            cards.append(
                {
                    "front": front,
                    "back": _format_card_answer(sent),
                    "hint": f"Think about how {key_term.lower()} relates to {toks[-1]}.",
                }
            )
            seen_fronts.add(front.lower())

    return cards[:num_cards], "local"
