import json
from graphify.detect import detect
from pathlib import Path
import os

try:
    result = detect(Path('.'))
    with open('graphify-out/.graphify_detect.json', 'w') as f:
        json.dump(result, f)
    print("Success")
except Exception as e:
    print(f"Error: {e}")
