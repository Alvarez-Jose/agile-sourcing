# Benchmark Diagnostic Summary: benchmark_results

- Questions analyzed: **60**
- Type: **heuristic diagnostics only; not accuracy measurement**
- Existing manual grades and reviewer notes are preserved when the question and response are unchanged.

## LLM-judged accuracy (December 5, 2026)

Fresh 60-question run. Answerer: qwen3:8b, thinking off, RERANK_TOP_K=8, public
all-MiniLM-L6-v2 embedder, ms-marco-MiniLM-L-6-v2 cross-encoder reranker.
Corpus: `uc_policies` index, 34 documents, 3,216 chunks (including FAR Part 12).
Corrected answer key (`benchmark_questions_corrected.json`).

| Judge model | Correct | Partial | Wrong | Accuracy |
|-------------|---------|---------|-------|----------|
| **qwen3:32b** (primary) | **47** | **12** | **1** | **78.3%** |
| qwen3:8b (secondary) | 54 | 5 | 1 | 90.0% |

Changed grades (8B→32B): Q13, Q16, Q26, Q29, Q35, Q45, Q47 (all correct→partial).
Q46 is wrong on both judges. These are LLM-judged scores against an LLM-generated,
partly hand-corrected answer key, not expert-validated procurement accuracy.

## Questions by difficulty

- edge_case: 20
- scenario: 20
- simple: 20

## Flags worth reviewing

- thinking_marker_present: 50/60
- no_numbered_citation: 9/60
- long_answer_over_2000_chars: 6/60
- placeholder_citation_present: 5/60
- possible_reasoning_leakage: 3/60
- repeated_placeholder_citations: 1/60

## Review notes

A numbered citation marker does not prove a correct citation. Lack of a numbered marker does not always mean no source is present. Verify correctness, groundedness, and policy currency manually or using a separately validated evaluator.
Reasoning-leakage and placeholder-citation flags are pattern-based and require manual review.
Fill `manual_grade` (correct / partial / incorrect) and `reviewer_notes` in the CSV after checking examples.
