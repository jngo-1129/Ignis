# Learned spread model: tried, not shipped

Result and reasoning are in [FINDINGS.md](../FINDINGS.md). Nothing in the app
imports this folder. scikit-learn is needed here and is deliberately not in
`requirements.txt`.

From the repo root, with `PYTHONPATH` covering the repo, this folder and a
scikit-learn install, and `DIR` any empty folder with 1 GB free:

    cp backend/fire/experiments/fires.json DIR/list.json
    python backend/fire/experiments/fetch.py DIR    # ~1 h, throttled to protect the FIRMS key
    python backend/fire/experiments/feat.py DIR
    python backend/fire/experiments/train.py DIR    # cross-validation, 2018-2023 only
    python backend/fire/experiments/score.py DIR    # 2024-2026
    python backend/fire/experiments/rivals.py DIR   # the other models, same fires

2024-2026 has now been scored. To retune, find new fires for the final test.
