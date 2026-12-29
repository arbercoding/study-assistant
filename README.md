# StudyFlow AI — AI-Powered Study Assistant

StudyFlow AI is a full-stack study assistant web application built with **React**, **TypeScript**, **Tailwind CSS**, **Python FastAPI**, and **SQLite**.

It helps students turn lecture PDFs, Word documents, and PowerPoint decks into structured summaries, cited AI tutor conversations, practice quizzes, spaced-repetition flashcards, and actionable exam plans.

---

## Key Features

- **Modern Responsive Dashboard & Dark Mode**: Sleek dark-first interface with a warm-paper light mode toggle persisted in `localStorage`, mobile drawer navigation, and live weekly progress metrics.
- **Document Upload & Parsing (`.pdf`, `.docx`, `.pptx`)**: Drag-and-drop uploader with real text extraction across PDF pages (`pypdf`), Word paragraphs/tables (`python-docx`), and PowerPoint slides/speaker notes (`python-pptx`).
- **Automatic Summarization**: Generates an executive summary, numbered key takeaways, and extracted topic tags on upload — with one-click re-summarization.
- **Grounded AI Tutor Chat**: Multi-session chat scoped to all or selected documents. Uses BM25 + bigram retrieval to ground answers in your materials with inline `[Source N]` citations and expandable source excerpts.
- **AI-Generated Quizzes**: Create easy, medium, or hard multiple-choice quizzes from any document, take them with a live timer, and review instant grading with explanations and attempt history.
- **Flashcards with SM-2 Spaced Repetition**: Auto-generate flashcard decks from uploaded documents or add cards manually. Study with a 3D flipping card interface (`Space` to flip), optional hints, and SM-2 ratings (*Again / Hard / Good / Easy*).
- **Study Planner, Exam Calendar & Focus Timer**: Task management with priority/due dates, interactive monthly exam calendar with readiness sliders, one-click auto-generated revision plans, and a Pomodoro focus timer that logs minutes straight to your analytics.
- **Progress Tracking & Quiz Statistics**: Interactive Recharts visualizations for weekly study time, quiz score trends, subject breakdown, streaks, and editable weekly study goals.
- **User Authentication & Isolation**: JWT authentication with `bcrypt` password hashing. Every document, chat, quiz, flashcard deck, task, exam, and stat is strictly scoped to the signed-in user.

---

## Project Structure

```text
study-assistant/
├── .env.example              # Environment variable template (never commit .env!)
├── .gitignore
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py           # FastAPI entry point & CORS
│   │   ├── config.py         # Environment-based configuration
│   │   ├── database.py       # SQLite SQLAlchemy setup (WAL + FK enabled)
│   │   ├── models.py         # ORM models
│   │   ├── schemas.py        # Pydantic v2 schemas
│   │   ├── auth.py           # JWT + bcrypt auth helpers
│   │   ├── services/
│   │   │   ├── parser.py     # PDF / DOCX / PPTX text extraction & chunking
│   │   │   ├── rag.py        # BM25 + bigram retrieval engine
│   │   │   ├── ai_engine.py  # Gemini / OpenAI / Local RAG fallback engine
│   │   │   └── sample_data.py# Optional Sample Study Kit seeder
│   │   └── routers/          # auth, documents, chat, quizzes, flashcards, planner, analytics
│   └── tests/
│       └── test_api.py       # End-to-end pytest API test suite
└── frontend/
    ├── package.json
    ├── vite.config.ts        # React + Tailwind v4 + /api proxy to FastAPI
    └── src/
        ├── App.tsx
        ├── index.css         # Design system tokens (dark/light themes)
        ├── types/
        ├── lib/              # Typed API client & helpers
        ├── context/          # AuthContext & ThemeContext
        ├── components/       # Layout, Modal, Toast, MarkdownView, EmptyState
        └── pages/            # Auth, Dashboard, Documents, Chat, Quizzes, Flashcards, Planner, Analytics
```

---

## Quick Start (Local Development)

### Prerequisites
- **Python 3.11+**
- **Node.js 20+** and **npm**

### 1. Configure Environment Variables

Copy `.env.example` to `.env` in the project root (or `backend/.env`):

```bash
cp .env.example .env
```

Generate a secure random `SECRET_KEY` and add it to `.env`:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

#### Optional: Connect an External LLM API Key
By default (`AI_PROVIDER=auto`), StudyFlow AI works **immediately out of the box** using its built-in **Local RAG / NLP engine** (extractive summarization, BM25 cited Q&A, quiz & flashcard generation).

To upgrade AI generation with a cloud LLM, set **either** key in your `.env` (never hardcode keys in source code):

```env
# Option A: Google Gemini
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.0-flash

# Option B: OpenAI
OPENAI_API_KEY=your_openai_api_key
OPENAI_MODEL=gpt-4o-mini
```

### 2. Set Up & Run the Backend (FastAPI + SQLite)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate      # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- API base URL: `http://localhost:8000`
- Interactive OpenAPI docs: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/health`

### 3. Set Up & Run the Frontend (React + Vite + Tailwind)

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

- Web app URL: `http://localhost:5173`
- Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000`.

---

## Running Tests & Production Build

### Backend Tests (`pytest`)
```bash
cd backend
source .venv/bin/activate
pytest -v tests/test_api.py
```

The test suite creates an isolated temporary SQLite database and verifies:
- Auth registration, duplicate email protection, wrong password rejection, JWT guard
- Real `.pdf`, `.docx`, and `.pptx` file generation, upload, parsing, and summarization
- Grounded RAG chat with inline citations
- Quiz generation, answer hiding before submission, grading, and attempt history
- Flashcard generation, manual cards, and SM-2 spaced repetition updates
- Study tasks, exam calendar, auto-generated revision plans, focus timer logging
- Analytics overview & strict multi-user data isolation

### Frontend Type-check & Build
```bash
cd frontend
npm run build
```

---

## Security Notes
- No API keys or credentials are hardcoded anywhere in the codebase.
- `.env`, `.dev_secret_key`, SQLite database files (`*.db`, `*.db-wal`, `*.db-shm`), and uploaded files are excluded via `.gitignore`.
- Passwords are hashed with `bcrypt` (12 rounds) and never returned by API endpoints.
- Uploaded files are renamed with random UUIDs, validated by extension and size, and protected against path traversal.
- Every resource query is scoped to the authenticated user's `user_id`.
