"""Private Lingala transcription for short Studio clips."""
from __future__ import annotations
import modal

app = modal.App("congolingo-speech")
# Do not set XDG_CACHE_HOME in the image. Build and startup tooling can
# populate that directory before Modal has a chance to mount the volume.
WEIGHTS = "/mnt/congolingo-model-store"
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("libsndfile1", "build-essential", "cmake", "libboost-all-dev",
                 "liblzma-dev", "libbz2-dev", "zlib1g-dev", "libgomp1")
    .pip_install("torch==2.8.0", "torchaudio==2.8.0", "fairseq2[arrow]==0.6.0",
                 "omnilingual-asr==0.2.0", "fastapi[standard]")
    # fairseq2 0.6 needs NumPy 1.x. Newer Arrow wheels can require NumPy 2
    # at import time. Reuse the cached PyTorch layer, then test on CPU.
    .pip_install("numpy==1.26.4", "pyarrow==20.0.0")
    .run_commands(
        "python -c 'import numpy, pyarrow; "
        "from omnilingual_asr.models.inference.pipeline import ASRInferencePipeline; "
        "print(numpy.__version__, pyarrow.__version__, ASRInferencePipeline.__name__)'"
    )
)
cache = modal.Volume.from_name("congolingo-asr-weights", create_if_missing=True)

with image.imports():
    from fastapi import Request, HTTPException


@app.cls(image=image, gpu="L4", max_containers=1, min_containers=0,
         scaledown_window=30, timeout=180, startup_timeout=1200,
         volumes={WEIGHTS: cache})
class Lingala:
    @modal.enter()
    def load(self):
        import os
        # At this point the volume is mounted. Scope the cache to fairseq2.
        os.environ["FAIRSEQ2_CACHE_DIR"] = WEIGHTS + "/fairseq2"
        from omnilingual_asr.models.inference.pipeline import ASRInferencePipeline
        self.model = ASRInferencePipeline(model_card="omniASR_LLM_7B_v2", device="cuda")
        cache.commit()

    @modal.fastapi_endpoint(method="POST", requires_proxy_auth=True)
    async def transcribe(self, request: Request):
        import tempfile
        import wave
        pcm = await request.body()
        if not 3200 <= len(pcm) <= 640000 or len(pcm) % 2:
            raise HTTPException(400, "Invalid audio")
        with tempfile.NamedTemporaryFile(suffix=".wav") as clip:
            with wave.open(clip.name, "wb") as audio:
                audio.setparams((1, 2, 16000, 0, "NONE", ""))
                audio.writeframes(pcm)
            text = self.model.transcribe([clip.name], lang=["lin_Latn"], batch_size=1)[0]
        return {"text": text}
