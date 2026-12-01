"""SM-2 inspired spaced repetition scheduler (grades: 0 again, 1 hard, 2 good, 3 easy)."""
from __future__ import annotations

DAY = 86400.0


def schedule(card: dict, grade: int, now: float) -> dict:
    ease, interval, reps, lapses = card["ease"], card["interval_days"], card["reps"], card["lapses"]
    if grade == 0:
        reps, lapses, interval = 0, lapses + 1, 0.0
        ease = max(1.3, ease - 0.2)
        due = now + 10 * 60
    else:
        if grade == 1:
            interval = max(1.0, interval * 1.2) if reps else 1.0
            ease = max(1.3, ease - 0.15)
        elif grade == 2:
            interval = 1.0 if reps == 0 else 3.0 if reps == 1 else interval * ease
        else:
            interval = 3.0 if reps == 0 else max(interval * ease * 1.3, interval + 2)
            ease += 0.15
        reps += 1
        due = now + interval * DAY
    return {"ease": round(ease, 3), "interval_days": round(interval, 2), "reps": reps, "lapses": lapses,
            "due_at": due, "last_reviewed": now}
