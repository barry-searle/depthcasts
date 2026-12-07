import json
import logging
import os
import subprocess
import sys
import tempfile
import time
from typing import Iterator, Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from faster_whisper import WhisperModel
from pydantic import BaseModel, HttpUrl

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)
logger = logging.getLogger("intellicast-whisper")

MODEL_SIZE = os.environ.get("WHISPER_MODEL_SIZE", "base.en")
BACKEND = os.environ.get("WHISPER_BACKEND", "faster_whisper").lower()  # "faster_whisper" or "mlx"
DEVICE = os.environ.get("WHISPER_DEVICE", "metal" if BACKEND == "mlx" else "cpu")
COMPUTE_TYPE = os.environ.get(
    "WHISPER_COMPUTE_TYPE", "float16" if BACKEND == "mlx" else "int8"
)
CPU_THREADS = int(os.environ.get("WHISPER_CPU_THREADS", "8"))
CPU_COUNT = int(os.environ.get("WHISPER_CPU_COUNT", str(os.cpu_count() or CPU_THREADS)))
MEMORY_GI = float(os.environ.get("WHISPER_MEMORY_GI", "8"))
GPU_TYPE = os.environ.get(
    "WHISPER_GPU_TYPE",
    "apple-m5-max-40core" if BACKEND == "mlx" else ("none" if DEVICE == "cpu" else "nvidia-l4"),
)
CLOUD_RUN_REGION = os.environ.get("CLOUD_RUN_REGION", "us-central1")
MAX_DOWNLOAD_BYTES = int(os.environ.get("MAX_DOWNLOAD_BYTES", str(200 * 1024 * 1024)))

MLX_REPO_MAP = {
    "tiny.en": "mlx-community/whisper-tiny.en-mlx",
    "base.en": "mlx-community/whisper-base.en-mlx",
    "small.en": "mlx-community/whisper-small.en-mlx",
    "medium.en": "mlx-community/whisper-medium.en-mlx",
    "large-v3": "mlx-community/whisper-large-v3-turbo",
}
MLX_MODEL_REPO = os.environ.get(
    "WHISPER_MLX_REPO", MLX_REPO_MAP.get(MODEL_SIZE, "mlx-community/whisper-base.en-mlx")
)

# GCP Cloud Run us-central1 per-second pricing
VCPU_PER_SEC = 0.000024
MEM_GIB_PER_SEC = 0.0000025
L4_GPU_PER_SEC = 0.0001867


def get_instance_config() -> dict:
    accelerator = (
        "gpu" if BACKEND == "mlx" or DEVICE.lower() in ("cuda", "gpu", "metal") else "cpu"
    )
    return {
        "service": os.environ.get("K_SERVICE", "local-whisper"),
        "revision": os.environ.get("K_REVISION", "local-mlx-gpu" if BACKEND == "mlx" else "local"),
        "configuration": os.environ.get("K_CONFIGURATION", "local"),
        "region": CLOUD_RUN_REGION,
        "backend": BACKEND,
        "accelerator": accelerator,
        "device": DEVICE,
        "gpuType": GPU_TYPE if accelerator == "gpu" else "none",
        "modelSize": MODEL_SIZE,
        "computeType": COMPUTE_TYPE,
        "cpuCount": CPU_COUNT,
        "cpuThreads": CPU_THREADS,
        "memoryGi": MEMORY_GI,
    }


def compute_cost_usd(total_sec: float, instance_cfg: dict) -> float:
    if instance_cfg["service"] == "local-whisper":
        return 0.0
    cpu_cost = total_sec * instance_cfg["cpuCount"] * VCPU_PER_SEC
    mem_cost = total_sec * instance_cfg["memoryGi"] * MEM_GIB_PER_SEC
    gpu_cost = (
        total_sec * L4_GPU_PER_SEC if instance_cfg["accelerator"] == "gpu" else 0.0
    )
    return round(cpu_cost + mem_cost + gpu_cost, 6)


def emit_cloud_benchmark_log(
    *,
    audio_url: str,
    audio_duration_sec: float,
    download_sec: float,
    transcribe_sec: float,
    total_sec: float,
    word_count: int,
    segment_count: int,
    language: str,
) -> dict:
    """
    Writes a single-line structured JSON log to stdout.
    Cloud Run automatically ingests stdout JSON into Google Cloud Logging as `jsonPayload`.
    """
    instance_cfg = get_instance_config()
    sec_per_1000_words = (
        round((transcribe_sec / word_count) * 1000.0, 3) if word_count > 0 else 0.0
    )
    total_sec_per_1000_words = (
        round((total_sec / word_count) * 1000.0, 3) if word_count > 0 else 0.0
    )
    words_per_sec = round(word_count / transcribe_sec, 2) if transcribe_sec > 0 else 0.0
    realtime_factor = (
        round(audio_duration_sec / transcribe_sec, 2) if transcribe_sec > 0 else 0.0
    )
    cost_usd = compute_cost_usd(total_sec, instance_cfg)
    cost_per_1000_words_usd = (
        round((cost_usd / word_count) * 1000.0, 6) if word_count > 0 else 0.0
    )

    metrics = {
        "wordCount": word_count,
        "segmentCount": segment_count,
        "audioDurationSec": round(audio_duration_sec, 2),
        "downloadSec": round(download_sec, 2),
        "transcribeSec": round(transcribe_sec, 2),
        "totalSec": round(total_sec, 2),
        "secPer1000Words": sec_per_1000_words,
        "totalSecPer1000Words": total_sec_per_1000_words,
        "wordsPerSec": words_per_sec,
        "realtimeFactor": realtime_factor,
        "estimatedCostUsd": cost_usd,
        "costPer1000WordsUsd": cost_per_1000_words_usd,
    }

    log_entry = {
        "severity": "INFO",
        "event": "whisper_benchmark",
        "message": (
            f"Whisper benchmark ({instance_cfg['accelerator'].upper()} {instance_cfg['modelSize']}): "
            f"{word_count} words in {transcribe_sec:.2f}s "
            f"({sec_per_1000_words:.2f}s / 1000 words, ${cost_per_1000_words_usd:.6f} / 1000 words)"
        ),
        "language": language,
        "audioUrl": audio_url,
        "instanceConfig": instance_cfg,
        "metrics": metrics,
    }

    # Structured single-line JSON to stdout for Google Cloud Logging
    print(json.dumps(log_entry), file=sys.stdout, flush=True)
    return metrics


app = FastAPI(title="Intellicast Whisper Transcription Service", version="1.3.0")

logger.info("Loading Whisper backend=%s config=%s", BACKEND, json.dumps(get_instance_config()))
whisper_model: Optional[WhisperModel] = None
mlx_whisper_mod = None

if BACKEND == "mlx":
    import mlx_whisper as _mlx_whisper

    mlx_whisper_mod = _mlx_whisper
    logger.info("MLX Metal GPU backend ready (repo=%s).", MLX_MODEL_REPO)
else:
    whisper_model = WhisperModel(
        MODEL_SIZE,
        device=DEVICE,
        compute_type=COMPUTE_TYPE,
        cpu_threads=CPU_THREADS,
    )
    logger.info("faster-whisper model loaded successfully.")


def probe_audio_duration_sec(audio_path: str) -> float:
    try:
        proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                audio_path,
            ],
            capture_output=True,
            text=True,
            timeout=15,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return round(float(proc.stdout.strip()), 2)
    except Exception:
        pass
    return 0.0


def run_whisper_transcribe(
    audio_path: str, language: Optional[str]
) -> tuple[Iterator[dict], float, str]:
    """
    Unified transcription generator for both MLX Metal GPU and faster-whisper CPU/CUDA.
    Yields dicts of {start: float, end: float, text: str}.
    """
    if BACKEND == "mlx" and mlx_whisper_mod is not None:
        duration = probe_audio_duration_sec(audio_path)
        result = mlx_whisper_mod.transcribe(
            audio_path,
            path_or_hf_repo=MLX_MODEL_REPO,
            language=language or "en",
            fp16=True,
            verbose=False,
        )
        detected_lang = str(result.get("language") or language or "en")
        raw_list = result.get("segments") or []
        if duration <= 0 and raw_list:
            duration = round(float(raw_list[-1].get("end", 0.0)), 2)

        def mlx_iter() -> Iterator[dict]:
            for s in raw_list:
                yield {
                    "start": float(s.get("start", 0.0)),
                    "end": float(s.get("end", 0.0)),
                    "text": str(s.get("text", "")),
                }

        return mlx_iter(), duration, detected_lang

    assert whisper_model is not None
    raw_segments, info = whisper_model.transcribe(
        audio_path,
        language=language or None,
        beam_size=1,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 500},
    )
    duration = round(float(info.duration or 0.0), 2)
    detected_lang = info.language or language or "en"

    def fw_iter() -> Iterator[dict]:
        for seg in raw_segments:
            yield {
                "start": float(seg.start),
                "end": float(seg.end),
                "text": str(seg.text or ""),
            }

    return fw_iter(), duration, detected_lang


class TranscribeRequest(BaseModel):
    audioUrl: HttpUrl
    language: Optional[str] = "en"
    startOffsetSec: Optional[float] = 0.0


class TranscriptSegment(BaseModel):
    startMs: int
    endMs: int
    text: str


class TranscribeResponse(BaseModel):
    model: str
    language: str
    durationSec: float
    processingSec: float
    wordCount: int
    secPer1000Words: float
    costPer1000WordsUsd: float
    instanceConfig: dict
    segments: list[TranscriptSegment]


def download_audio_to_temp(audio_url: str) -> tuple[str, int]:
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".audio")
    tmp_path = tmp.name
    downloaded = 0
    try:
        logger.info("Downloading audio from %s", audio_url)
        with tmp:
            with httpx.Client(
                follow_redirects=True,
                timeout=httpx.Timeout(connect=15.0, read=120.0, write=15.0, pool=15.0),
                headers={"User-Agent": "Intellicast-Whisper/1.2"},
            ) as client:
                with client.stream("GET", audio_url) as resp:
                    if resp.status_code >= 400:
                        raise HTTPException(
                            status_code=502,
                            detail=f"Failed to download audioUrl (HTTP {resp.status_code}).",
                        )
                    for chunk in resp.iter_bytes(chunk_size=1024 * 256):
                        downloaded += len(chunk)
                        if downloaded > MAX_DOWNLOAD_BYTES:
                            raise HTTPException(
                                status_code=413,
                                detail="Audio file exceeds maximum allowed size (200 MB).",
                            )
                        tmp.write(chunk)
        if downloaded == 0:
            raise HTTPException(status_code=400, detail="Downloaded audio file was empty.")
        logger.info("Downloaded %d bytes to %s", downloaded, tmp_path)
        return tmp_path, downloaded
    except Exception:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
        raise


def slice_audio_from_offset(input_path: str, start_offset_sec: float) -> str:
    """
    Uses ffmpeg fast input seeking (-ss before -i) to extract audio starting at
    start_offset_sec so resumed transcriptions never re-process already completed audio.
    """
    sliced = tempfile.NamedTemporaryFile(delete=False, suffix=".wav")
    sliced_path = sliced.name
    sliced.close()
    cmd = [
        "ffmpeg",
        "-y",
        "-ss",
        f"{start_offset_sec:.3f}",
        "-i",
        input_path,
        "-vn",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        sliced_path,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    if proc.returncode != 0:
        if os.path.exists(sliced_path):
            try:
                os.remove(sliced_path)
            except OSError:
                pass
        raise HTTPException(
            status_code=500,
            detail=f"ffmpeg slice at {start_offset_sec}s failed: {proc.stderr[-250:]}",
        )
    logger.info("Sliced audio from %.2fs to %s", start_offset_sec, sliced_path)
    return sliced_path


@app.get("/health")
def health():
    return {"status": "ok", "instanceConfig": get_instance_config()}


@app.post("/v1/transcribe/stream")
def transcribe_stream(req: TranscribeRequest):
    """
    Streams NDJSON events immediately and emits a structured Google Cloud Logging
    `whisper_benchmark` entry with time & cost per 1,000 words + instance config.
    """

    def event_generator() -> Iterator[bytes]:
        started = time.monotonic()
        tmp_path: Optional[str] = None
        sliced_path: Optional[str] = None
        start_offset_sec = max(0.0, float(req.startOffsetSec or 0.0))
        offset_ms = int(round(start_offset_sec * 1000))

        def emit(payload: dict) -> bytes:
            return (json.dumps(payload) + "\n").encode("utf-8")

        try:
            yield emit({"event": "status", "message": "Downloading episode audio..."})
            dl_start = time.monotonic()
            tmp_path, downloaded = download_audio_to_temp(str(req.audioUrl))
            download_sec = time.monotonic() - dl_start

            mb = round(downloaded / (1024 * 1024), 1)
            audio_for_whisper = tmp_path
            if start_offset_sec > 0.5:
                yield emit(
                    {
                        "event": "status",
                        "message": f"Downloaded {mb} MB. Seeking audio to checkpoint {start_offset_sec:.1f}s...",
                        "bytes": downloaded,
                    }
                )
                sliced_path = slice_audio_from_offset(tmp_path, start_offset_sec)
                audio_for_whisper = sliced_path

            yield emit(
                {
                    "event": "status",
                    "message": (
                        f"Resuming Whisper ({MODEL_SIZE}) from {start_offset_sec:.0f}s..."
                        if start_offset_sec > 0.5
                        else f"Downloaded {mb} MB. Running Whisper ({MODEL_SIZE})..."
                    ),
                    "bytes": downloaded,
                }
            )

            tx_start = time.monotonic()
            seg_iter, remaining_duration_sec, detected_lang = run_whisper_transcribe(
                audio_for_whisper, req.language
            )
            full_duration_sec = round(remaining_duration_sec + start_offset_sec, 2)
            yield emit(
                {
                    "event": "meta",
                    "model": MODEL_SIZE,
                    "language": detected_lang,
                    "durationSec": full_duration_sec,
                    "startOffsetSec": start_offset_sec,
                    "instanceConfig": get_instance_config(),
                }
            )

            count = 0
            word_count = 0
            for seg in seg_iter:
                text = (seg["text"] or "").strip()
                if not text:
                    continue
                seg_start_ms = int(round(seg["start"] * 1000))
                seg_end_ms = int(round(seg["end"] * 1000))
                start_ms = offset_ms + max(0, seg_start_ms)
                end_ms = offset_ms + max(seg_start_ms + 300, seg_end_ms)
                count += 1
                word_count += len(text.split())
                yield emit(
                    {
                        "event": "segment",
                        "segment": {"startMs": start_ms, "endMs": end_ms, "text": text},
                        "durationSec": full_duration_sec,
                    }
                )

            transcribe_sec = time.monotonic() - tx_start
            total_sec = time.monotonic() - started

            metrics = emit_cloud_benchmark_log(
                audio_url=str(req.audioUrl),
                audio_duration_sec=remaining_duration_sec,
                download_sec=download_sec,
                transcribe_sec=transcribe_sec,
                total_sec=total_sec,
                word_count=word_count,
                segment_count=count,
                language=detected_lang,
            )

            yield emit(
                {
                    "event": "done",
                    "model": MODEL_SIZE,
                    "language": detected_lang,
                    "durationSec": full_duration_sec,
                    "startOffsetSec": start_offset_sec,
                    "processingSec": round(total_sec, 2),
                    "transcribeSec": metrics["transcribeSec"],
                    "wordCount": word_count,
                    "secPer1000Words": metrics["secPer1000Words"],
                    "costPer1000WordsUsd": metrics["costPer1000WordsUsd"],
                    "instanceConfig": get_instance_config(),
                    "segmentCount": count,
                }
            )
        except HTTPException as exc:
            logger.error("HTTP error during streaming transcription: %s", exc.detail)
            yield emit({"event": "error", "error": str(exc.detail)})
        except Exception as exc:
            logger.exception("Unhandled error during streaming transcription")
            yield emit({"event": "error", "error": f"Transcription failed: {exc}"})
        finally:
            for p in (sliced_path, tmp_path):
                if p and os.path.exists(p):
                    try:
                        os.remove(p)
                    except OSError:
                        pass

    return StreamingResponse(
        event_generator(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/v1/transcribe", response_model=TranscribeResponse)
def transcribe(req: TranscribeRequest):
    started = time.monotonic()
    tmp_path = None
    try:
        dl_start = time.monotonic()
        tmp_path, _ = download_audio_to_temp(str(req.audioUrl))
        download_sec = time.monotonic() - dl_start

        tx_start = time.monotonic()
        seg_iter, duration_sec, detected_lang = run_whisper_transcribe(
            tmp_path, req.language
        )

        segments: list[TranscriptSegment] = []
        word_count = 0
        for seg in seg_iter:
            text = (seg["text"] or "").strip()
            if not text:
                continue
            start_ms = max(0, int(round(seg["start"] * 1000)))
            end_ms = max(start_ms + 300, int(round(seg["end"] * 1000)))
            word_count += len(text.split())
            segments.append(TranscriptSegment(startMs=start_ms, endMs=end_ms, text=text))

        transcribe_sec = time.monotonic() - tx_start
        total_sec = time.monotonic() - started

        metrics = emit_cloud_benchmark_log(
            audio_url=str(req.audioUrl),
            audio_duration_sec=duration_sec,
            download_sec=download_sec,
            transcribe_sec=transcribe_sec,
            total_sec=total_sec,
            word_count=word_count,
            segment_count=len(segments),
            language=detected_lang,
        )

        return TranscribeResponse(
            model=MODEL_SIZE,
            language=detected_lang,
            durationSec=duration_sec,
            processingSec=round(total_sec, 2),
            wordCount=word_count,
            secPer1000Words=metrics["secPer1000Words"],
            costPer1000WordsUsd=metrics["costPer1000WordsUsd"],
            instanceConfig=get_instance_config(),
            segments=segments,
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Sync transcription failed")
        raise HTTPException(status_code=500, detail=f"Transcription failed: {exc}") from exc
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
