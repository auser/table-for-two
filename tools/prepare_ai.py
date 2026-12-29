"""Create the same-origin comparison and WebLLM bundles. Cache only verified assets."""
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


PAIR_MODEL = ('https://huggingface.co/cross-encoder/stsb-TinyBERT-L4/resolve/'
              '1f478482145797a0cac02d6b9ab3c65c9d25fb1e/')
ORT = ROOT / 'node_modules/onnxruntime-web/dist'
SOURCES = {
    'model.wasm': WASM,
    'pairs-v1/LICENSE.txt': 'https://www.apache.org/licenses/LICENSE-2.0.txt',
    'pairs-v1/ort-LICENSE.txt': 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/LICENSE',
}


def prepare(line):
    expected, name = line.split()
    cached = CACHE / name
    dst = OUT / name
    cached.parent.mkdir(parents=True, exist_ok=True)
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not cached.is_file() or sha256(cached.read_bytes()).hexdigest() != expected:
        url = SOURCES.get(name) or (PAIR_MODEL + name.removeprefix('pairs-v1/')
                                    if name.startswith('pairs-v1/') else WEIGHTS + name)
        subprocess.run(['curl', '-fsSL', '--proto', '=https', '--retry', '3',
                        '--max-time', '180', '-o', str(cached), url], check=True)
        if sha256(cached.read_bytes()).hexdigest() != expected:
            raise RuntimeError('Unexpected model file ' + name)
    shutil.copyfile(cached, dst)


if __name__ == '__main__':
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(prepare, (ROOT / 'tools/model.sha256').read_text().splitlines()))
    for file in ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']:
        shutil.copyfile(ORT / file, OUT / 'pairs-v1' / file)
    (OUT / 'pairs-v1/NOTICE.txt').write_text(
        'Sentence Transformers cross-encoder/stsb-TinyBERT-L4. Apache 2.0. See LICENSE.txt.\n'
        + PAIR_MODEL + '\nONNX Runtime Web 1.31.1, Microsoft. MIT. See ort-LICENSE.txt.\n')
    shutil.copyfile(PKG / 'lib/index.js', OUT / 'webllm-0.2.89.mjs')
    shutil.copyfile(PKG / 'LICENSE', OUT / 'LICENSE.txt')
    (OUT / 'NOTICE.txt').write_text(
        'Qwen2.5-0.5B-Instruct by the Qwen team, quantized by MLC AI.\n'
        'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct\n' + WEIGHTS + '\n'
        'WebLLM and model library by MLC AI. https://github.com/mlc-ai/web-llm\n'
        'Distributed under the Apache License 2.0. See LICENSE.txt.\n')

