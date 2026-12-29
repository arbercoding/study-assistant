from datetime import datetime, timedelta, timezone
import json
from sqlalchemy.orm import Session

from ..models import (
    Document,
    DocumentChunk,
    ExamEvent,
    Flashcard,
    FlashcardDeck,
    Quiz,
    QuizAttempt,
    QuizQuestion,
    StudyLog,
    StudyTask,
    User,
)
from .ai_engine import generate_flashcards, generate_quiz_questions, summarize_document


SAMPLE_DOC_TEXT = """[Page 1]
Neural Networks and Backpropagation Fundamentals.
A neural network is a computational model composed of interconnected layers of artificial neurons that learn patterns directly from data. Each neuron computes a weighted sum of its inputs, adds a bias term, and applies a nonlinear activation function to produce an output.

Activation functions introduce nonlinearity so deep networks can approximate complex functions. ReLU (Rectified Linear Unit) is defined as f(x) = max(0, x) and helps prevent vanishing gradients in deep architectures. Sigmoid maps values between 0 and 1, making it useful for binary probability outputs. Softmax converts a vector of logits into a valid probability distribution across multiple classes.

[Page 2]
Loss Functions and Gradient Descent.
A loss function measures the discrepancy between a model's predicted output and the true target label. Mean Squared Error (MSE) is widely used for regression tasks because it penalizes larger prediction errors quadratically. Cross-Entropy Loss is preferred for classification problems because it measures divergence between predicted probabilities and ground-truth class labels.

Gradient descent is an iterative optimization algorithm that updates model weights in the opposite direction of the gradient of the loss function. The learning rate controls the step size of each update. If the learning rate is too high, training can diverge; if too low, convergence becomes painfully slow.

[Page 3]
Backpropagation and Regularization.
Backpropagation is the algorithm used to efficiently compute gradients of the loss with respect to every weight in the network by applying the chain rule of calculus from the output layer back to the input layer. These gradients enable optimizers such as SGD with Momentum and Adam to minimize training loss.

Overfitting occurs when a model memorizes noise in the training set rather than generalizing to unseen data. Dropout is a regularization technique that randomly disables a fraction of neurons during each training step to reduce co-adaptation. L2 regularization (weight decay) adds a penalty proportional to the squared magnitude of weights, encouraging simpler decision boundaries. Early stopping halts training once validation loss stops improving.

[Page 4]
Transformer Attention Mechanisms.
Self-attention allows every token in a sequence to weigh the relevance of every other token in parallel, overcoming the sequential bottleneck of recurrent neural networks. Scaled Dot-Product Attention computes Query, Key, and Value projections and scales dot products by the square root of the key dimension to keep gradients stable. Multi-head attention runs several attention heads in parallel so the model can attend to syntactic, semantic, and positional relationships simultaneously.
"""


def seed_sample_study_kit(db: Session, user: User) -> dict:
    """Create a realistic sample study kit for a user who clicks Load Sample Study Kit."""
    now = datetime.now(timezone.utc)
    today = now.date()

    # Check if already seeded
    existing = (
        db.query(Document)
        .filter(Document.user_id == user.id, Document.title == "Neural Networks & Deep Learning Notes")
        .first()
    )
    if existing:
        return {"message": "Sample study kit is already loaded.", "already_loaded": True}

    summary_data = summarize_document("Neural Networks & Deep Learning Notes", SAMPLE_DOC_TEXT)
    doc = Document(
        user_id=user.id,
        title="Neural Networks & Deep Learning Notes",
        original_filename="neural_networks_notes.pdf",
        stored_filename="sample_neural_networks.txt",
        file_type="pdf",
        file_size=48210,
        subject="Machine Learning",
        page_count=4,
        word_count=len(SAMPLE_DOC_TEXT.split()),
        raw_text=SAMPLE_DOC_TEXT,
        summary=summary_data["summary"],
        key_takeaways_json=json.dumps(summary_data["key_takeaways"]),
        topics_json=json.dumps(summary_data["topics"]),
        status="ready",
    )
    db.add(doc)
    db.flush()

    sections = SAMPLE_DOC_TEXT.strip().split("\n\n[Page ")
    for i, sec in enumerate(sections, start=1):
        clean_sec = sec if sec.startswith("[Page ") else f"[Page {sec}"
        header_end = clean_sec.find("]\n")
        content = clean_sec[header_end + 2:].strip() if header_end != -1 else clean_sec
        db.add(
            DocumentChunk(
                document_id=doc.id,
                chunk_index=i - 1,
                page_label=f"Page {i}",
                content=content,
            )
        )

    # Sample Quiz
    qs, _ = generate_quiz_questions(doc.title, SAMPLE_DOC_TEXT, num_questions=5, difficulty="medium")
    quiz = Quiz(
        user_id=user.id,
        document_id=doc.id,
        title="Neural Networks Foundations Quiz",
        subject="Machine Learning",
        difficulty="medium",
    )
    db.add(quiz)
    db.flush()
    created_qs = []
    for idx, q in enumerate(qs):
        qq = QuizQuestion(
            quiz_id=quiz.id,
            order_index=idx,
            question_text=q["question_text"],
            options_json=json.dumps(q["options"]),
            correct_index=q["correct_index"],
            explanation=q["explanation"],
            source_label=q.get("source_label", ""),
        )
        db.add(qq)
        created_qs.append(qq)
    db.flush()

    # Historical quiz attempt so charts come alive
    if created_qs:
        answers = {str(q.id): (q.correct_index if i != 1 else (q.correct_index + 1) % 4) for i, q in enumerate(created_qs)}
        score = max(len(created_qs) - 1, 1)
        db.add(
            QuizAttempt(
                quiz_id=quiz.id,
                user_id=user.id,
                score=score,
                total_questions=len(created_qs),
                percentage=round((score / len(created_qs)) * 100, 1),
                answers_json=json.dumps(answers),
                duration_seconds=184,
                created_at=now - timedelta(days=1),
            )
        )

    # Sample Flashcard Deck
    cards_data, _ = generate_flashcards(doc.title, SAMPLE_DOC_TEXT, num_cards=6)
    deck = FlashcardDeck(
        user_id=user.id,
        document_id=doc.id,
        title="Deep Learning Core Terms",
        description="Key definitions from backpropagation, loss functions, and attention.",
        subject="Machine Learning",
    )
    db.add(deck)
    db.flush()
    for i, c in enumerate(cards_data):
        db.add(
            Flashcard(
                deck_id=deck.id,
                front=c["front"],
                back=c["back"],
                hint=c.get("hint", ""),
                mastery_level=3 if i == 0 else (1 if i == 1 else 0),
                repetitions=2 if i == 0 else 0,
                interval_days=6 if i == 0 else 0,
                due_at=(now + timedelta(days=4)) if i == 0 else now,
            )
        )

    # Sample Study Tasks
    tasks = [
        ("Review backpropagation chain rule derivation", "Work through a 2-layer example by hand.", "Machine Learning", today, 45, "high", False),
        ("Practice 15 spaced-repetition flashcards", "Focus on regularization and loss functions.", "Machine Learning", today, 20, "medium", True),
        ("Summarize Chapter 4: Self-Attention", "Highlight differences between RNNs and Transformers.", "Machine Learning", today + timedelta(days=2), 60, "medium", False),
        ("Complete Algorithms problem set #3", "Dynamic programming and graph shortest paths.", "Algorithms", today + timedelta(days=3), 90, "high", False),
    ]
    for title, desc, subj, due, mins, prio, comp in tasks:
        db.add(
            StudyTask(
                user_id=user.id,
                title=title,
                description=desc,
                subject=subj,
                due_date=due.isoformat(),
                duration_minutes=mins,
                priority=prio,
                completed=comp,
                completed_at=now - timedelta(hours=3) if comp else None,
            )
        )

    # Sample Exam Events
    exams = [
        ("Machine Learning Midterm", "Machine Learning", today + timedelta(days=6), "10:00", "Hall B-204", "Covers neural nets, optimization, regularization.", "amber", 68),
        ("Algorithms Practical Exam", "Algorithms", today + timedelta(days=14), "14:00", "CS Lab 3", "Focus on greedy algorithms and DP.", "emerald", 45),
        ("Linear Algebra Quiz", "Mathematics", today + timedelta(days=3), "09:30", "Room 112", "Eigenvalues, SVD, and vector spaces.", "sky", 82),
    ]
    for title, subj, edate, etime, loc, notes, color, readiness in exams:
        db.add(
            ExamEvent(
                user_id=user.id,
                title=title,
                subject=subj,
                exam_date=edate.isoformat(),
                exam_time=etime,
                location=loc,
                notes=notes,
                color=color,
                readiness=readiness,
            )
        )

    # Sample Study Logs for last 7 days
    log_entries = [
        (5, "focus", "Machine Learning", 45, "Reviewed activation functions"),
        (4, "chat", "Algorithms", 25, "Discussed Dijkstra complexity"),
        (3, "flashcard", "Machine Learning", 30, "Reviewed Deep Learning deck"),
        (2, "focus", "Mathematics", 55, "SVD practice problems"),
        (1, "quiz", "Machine Learning", 20, "Completed Neural Networks quiz"),
        (0, "task", "Machine Learning", 35, "Completed flashcard drill"),
    ]
    for days_ago, act, subj, mins, det in log_entries:
        db.add(
            StudyLog(
                user_id=user.id,
                activity_type=act,
                subject=subj,
                minutes=mins,
                details=det,
                created_at=now - timedelta(days=days_ago),
            )
        )

    db.commit()
    return {"message": "Sample study kit loaded successfully!", "already_loaded": False}
