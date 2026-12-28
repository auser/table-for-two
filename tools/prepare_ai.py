"""Create the optional same-origin WebLLM bundle. Cache only verified assets."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.ai-cache'
OUT = ROOT / 'public/ai-runtime'
PKG = ROOT / 'node_modules/@mlc-ai/web-llm'
WEIGHTS = 'https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f32_1-MLC/'
WASM = ('https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/'
        'web-llm-models/v0_2_87/base/Qwen2-0.5B-Instruct-q4f32_1_cs1k-webgpu.wasm')


def prepare(line):
    expected, name = line.split()
    cached = CACHE / name
    dst = OUT / name
    cached.parent.mkdir(parents=True, exist_ok=True)
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not cached.is_file() or sha256(cached.read_bytes()).hexdigest() != expected:
        url = WASM if name == 'model.wasm' else WEIGHTS + name
        subprocess.run(['curl', '-fsSL', '--proto', '=https', '--retry', '3',
                        '--max-time', '180', '-o', str(cached), url], check=True)
        if sha256(cached.read_bytes()).hexdigest() != expected:
            raise RuntimeError('Unexpected model file ' + name)
    shutil.copyfile(cached, dst)


if __name__ == '__main__':
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(prepare, (ROOT / 'tools/model.sha256').read_text().splitlines()))
    shutil.copyfile(PKG / 'lib/index.js', OUT / 'webllm-0.2.89.mjs')
    shutil.copyfile(PKG / 'LICENSE', OUT / 'LICENSE.txt')
    (OUT / 'NOTICE.txt').write_text(
        'Qwen2.5-0.5B-Instruct by the Qwen team, quantized by MLC AI.\n'
        'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct\n' + WEIGHTS + '\n'
        'WebLLM and model library by MLC AI. https://github.com/mlc-ai/web-llm\n'
        'Distributed under the Apache License 2.0. See LICENSE.txt.\n')

