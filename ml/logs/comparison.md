# Model comparison — 261 ISL classes, 642 held-out test clips

Served checkpoints (backend/models/), both trained on canonical-pose data. Latency: development laptop CPU.

| Model | Test acc | Top-5 acc | Macro F1 | Params | Latency (ms) | Train time |
|---|---|---|---|---|---|---|
| BiLSTM | 91.7% | 98.3% | 0.907 | 2,665,477 | 4.12 | 18.9 min |
| 1D CNN | 96.0% | 98.1% | 0.958 | 736,773 | 0.74 | 11.2 min |

## Weakest classes (macro F1, worst 10)

**BiLSTM**: `extra` 0.00, `light` 0.00, `rich` 0.00, `thursday` 0.00, `ugly` 0.00, `yellow` 0.40, `bathroom` 0.50, `bicycle` 0.50, `hat` 0.50, `he` 0.50

**1D CNN**: `extra` 0.00, `bathroom` 0.50, `kitchen` 0.50, `pencil` 0.50, `bedroom` 0.67, `court` 0.67, `gift` 0.67, `page` 0.67, `soap` 0.67, `soldier` 0.67
