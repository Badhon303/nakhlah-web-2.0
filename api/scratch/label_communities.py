import sys, json
from graphify.build import build_from_json
from graphify.cluster import score_all
from graphify.analyze import god_nodes, surprising_connections, suggest_questions
from graphify.report import generate
from pathlib import Path

try:
    extraction = json.loads(Path('graphify-out/.graphify_extract.json').read_text())
    detection  = json.loads(Path('graphify-out/.graphify_detect.json').read_text())
    analysis   = json.loads(Path('graphify-out/.graphify_analysis.json').read_text(encoding='utf-8'))

    G = build_from_json(extraction)
    communities = {int(k): v for k, v in analysis['communities'].items()}
    cohesion = {int(k): v for k, v in analysis['cohesion'].items()}
    tokens = {'input': extraction.get('input_tokens', 0), 'output': extraction.get('output_tokens', 0)}

    labels = {
        0: "Learning Path Handlers",
        1: "Progress & Daily Challenges",
        2: "Core API & Routing",
        3: "Access Control & Hooks",
        4: "User Profile Management",
        5: "Bulk Upload Engine",
        6: "Bulk Upload Template",
        7: "Question & Answer Logic",
        8: "Gamification & Badges",
        9: "Gift Box Mechanisms",
        10: "UI Assets & Graphics",
        11: "System Concepts",
        12: "Feedback System",
        13: "Lesson Info Utils",
        14: "Media Check Scratch",
        15: "Navigation Logic",
        16: "Row Normalization",
        17: "Order Field Utils",
        18: "Email Generation",
        19: "User Access Control"
    }
    # Add defaults for the rest
    for cid in communities:
        if cid not in labels:
            labels[cid] = f"Community {cid}"

    questions = suggest_questions(G, communities, labels)

    report = generate(G, communities, cohesion, labels, analysis['gods'], analysis['surprises'], detection, tokens, '.', suggested_questions=questions)
    Path('graphify-out/GRAPH_REPORT.md').write_text(report, encoding='utf-8')
    Path('graphify-out/.graphify_labels.json').write_text(json.dumps({str(k): v for k, v in labels.items()}), encoding='utf-8')
    print('Report updated with community labels')
except Exception as e:
    print(f"Error: {e}")
