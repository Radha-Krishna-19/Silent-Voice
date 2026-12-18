"""Camera framing check for live signing. Plain Python, no MediaPipe import, unit-tested
(test_framing.py)."""
from __future__ import annotations

from typing import Optional


def framing_hint(pose) -> Optional[str]:
    """One plain instruction when the camera framing will hurt recognition, else None.

    Every window is moved and scaled to the INCLUDE signer position using the
    shoulders (preprocess.canonicalize_pose), so the shoulders must be in view and
    the signer must not be so close that the hands leave the frame.
    `pose` is MediaPipe's pose landmark list (normalised 0-1 image coordinates).
    """
    if pose is None:
        return "Step into view so your head and shoulders show"
    pts = pose.landmark
    left, right = pts[11], pts[12]              # MediaPipe pose: 11 = left shoulder, 12 = right shoulder
    if min(getattr(left, "visibility", 1.0), getattr(right, "visibility", 1.0)) < 0.5 or max(left.y, right.y) > 0.97:
        return "Move back a little so both shoulders are in the frame"
    width = abs(left.x - right.x)
    if width > 0.5:
        return "You are too close: move back so your hands stay in the frame"
    if width < 0.12:
        return "Come a little closer to the camera"
    return None
