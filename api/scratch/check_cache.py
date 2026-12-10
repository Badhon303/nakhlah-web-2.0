import json
from graphify.cache import check_semantic_cache
from pathlib import Path

try:
    with open('graphify-out/.graphify_detect.json', 'r') as f:
        detect = json.load(f)
    
    all_files = [f for files in detect['files'].values() for f in files]
    cached_nodes, cached_edges, cached_hyperedges, uncached = check_semantic_cache(all_files)

    res = {
        'nodes': cached_nodes,
        'edges': cached_edges,
        'hyperedges': cached_hyperedges
    }
    with open('graphify-out/.graphify_cached.json', 'w') as f:
        json.dump(res, f)
    
    with open('graphify-out/.graphify_uncached.txt', 'w') as f:
        f.write('\n'.join(uncached))
    
    print(f'Cache: {len(all_files)-len(uncached)} files hit, {len(uncached)} files need extraction')
except Exception as e:
    print(f"Error: {e}")
