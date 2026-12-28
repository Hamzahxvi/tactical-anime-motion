#!/usr/bin/env python3
"""
Voiceover synthesis + post-processing + word-level timing generator.

Pipeline:
1. Loads .env and assets/glossary.json (Arknights/FGO phonetic overrides).
2. Synthesizes each beat to WAV via kokoro (default), chirp3, gemini-lite, or gemini.
3. Normalizes loudness to -14 LUFS and trims silences > 0.35s via FFmpeg.
4. Measures exact post-processed durations and writes project/media/timings.json
   AFTER audio processing so captions never desync.
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import wave
from pathlib import Path

ROOT = Path.cwd()
BRIEF_PATH = ROOT / "project" / "brief.json"
GLOSSARY_PATH = ROOT / "assets" / "glossary.json"
MEDIA_DIR = ROOT / "project" / "media"
OUT_WAV = MEDIA_DIR / "voice.wav"
OUT_TIMINGS = MEDIA_DIR / "timings.json"


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


def apply_glossary(text: str, glossary: dict[str, str]) -> str:
    result = text
    for term in sorted(glossary.keys(), key=len, reverse=True):
        phonetic = glossary[term]
        pattern = re.compile(rf"(?<!\w){re.escape(term)}(?!\w)", re.IGNORECASE)
        result = pattern.sub(phonetic, result)
    return result


def synth_kokoro(text: str, out_wav: Path) -> None:
    voice = os.environ.get("KOKORO_VOICE", "af_heart")
    # Strategy 1: Python kokoro + soundfile
    try:
        from kokoro import KPipeline  # type: ignore
        import numpy as np  # type: ignore
        import soundfile as sf  # type: ignore

        lang_code = voice[0] if voice else "a"
        pipeline = KPipeline(lang_code=lang_code)
        chunks = [audio for _gs, _ps, audio in pipeline(text, voice=voice, speed=1.02)]
        if not chunks:
            raise RuntimeError("Kokoro returned empty audio.")
        audio = np.concatenate(chunks)
        sf.write(str(out_wav), audio, 24000)
        return
    except ImportError:
        pass

    # Strategy 2: Local HyperFrames Kokoro-82M CLI fallback (cross-platform, space-safe)
    hf_bin = ROOT / "node_modules" / "hyperframes" / "bin" / "hyperframes.mjs"
    txt_file = out_wav.with_suffix(".txt")
    txt_file.write_text(text, encoding="utf-8")
    if hf_bin.exists():
        cmd = ["node", str(hf_bin), "tts", "--text-file", str(txt_file), "--voice", voice, "--output", str(out_wav)]
        res = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True)
    else:
        npx_bin = "npx.cmd" if os.name == "nt" else "npx"
        res = subprocess.run(
            [npx_bin, "-y", "hyperframes", "tts", "--text-file", str(txt_file), "--voice", voice, "--output", str(out_wav)],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            shell=(os.name == "nt"),
        )
    if res.returncode == 0 and out_wav.exists() and out_wav.stat().st_size > 44:
        return

    err_tail = (res.stderr or res.stdout or "").strip().splitlines()
    detail = f" ({err_tail[-1]})" if err_tail else ""
    print(
        f"Error: Kokoro TTS failed{detail}. Run `pip install kokoro soundfile` or ensure `hyperframes` is installed.",
        file=sys.stderr,
    )
    sys.exit(1)


def synth_chirp3(text: str, out_wav: Path) -> None:
    creds = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
    if not creds:
        print(
            "Error: TTS_PROVIDER=chirp3 requires GOOGLE_APPLICATION_CREDENTIALS in .env.",
            file=sys.stderr,
        )
        sys.exit(1)
    if not Path(creds).exists():
        print(
            f"Error: GOOGLE_APPLICATION_CREDENTIALS file not found: {creds}",
            file=sys.stderr,
        )
        sys.exit(1)

    try:
        from google.cloud import texttospeech  # type: ignore
    except ImportError:
        print(
            "Error: Missing google-cloud-texttospeech package. Run `pip install google-cloud-texttospeech`.",
            file=sys.stderr,
        )
        sys.exit(1)

    voice_name = os.environ.get("CHIRP3_VOICE", "en-US-Chirp3-HD-Charon")
    client = texttospeech.TextToSpeechClient()
    synthesis_input = texttospeech.SynthesisInput(text=text)
    voice = texttospeech.VoiceSelectionParams(
        language_code="-".join(voice_name.split("-")[:2]),
        name=voice_name,
    )
    audio_config = texttospeech.AudioConfig(
        audio_encoding=texttospeech.AudioEncoding.LINEAR16,
        sample_rate_hertz=24000,
    )
    response = client.synthesize_speech(input=synthesis_input, voice=voice, audio_config=audio_config)
    out_wav.write_bytes(response.audio_content)


def synth_gemini(text: str, out_wav: Path, model_name: str) -> None:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print(
            f"Error: TTS_PROVIDER requires GEMINI_API_KEY in .env for model `{model_name}`.",
            file=sys.stderr,
        )
        sys.exit(1)

    voice_name = os.environ.get("GEMINI_TTS_VOICE", "Kore")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice_name},
                }
            },
        },
    }

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        print(f"Error: Gemini TTS API returned HTTP {exc.code} for `{model_name}`.", file=sys.stderr)
        sys.exit(1)
    except Exception as exc:
        print(f"Error: Gemini TTS request failed: {exc}", file=sys.stderr)
        sys.exit(1)

    try:
        part = data["candidates"][0]["content"]["parts"][0]["inlineData"]
        pcm_bytes = base64.b64decode(part["data"])
        mime = part.get("mimeType", "audio/L16;rate=24000")
    except (KeyError, IndexError):
        print(f"Error: Gemini TTS response contained no audio payload for `{model_name}`.", file=sys.stderr)
        sys.exit(1)

    if "wav" in mime.lower():
        out_wav.write_bytes(pcm_bytes)
    else:
        rate_match = re.search(r"rate=(\d+)", mime)
        sample_rate = int(rate_match.group(1)) if rate_match else 24000
        with wave.open(str(out_wav), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(pcm_bytes)


def process_audio_ffmpeg(in_wav: Path, out_wav: Path) -> None:
    """Loudness normalize to -14 LUFS and trim internal/edge silences to <= 0.35s (24 kHz mono WAV)."""
    af_chain = (
        "silenceremove=start_periods=1:start_duration=0.05:start_threshold=-42dB:"
        "stop_periods=-1:stop_duration=0.35:stop_threshold=-42dB,"
        "loudnorm=I=-14:TP=-1.5:LRA=11"
    )
    res = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(in_wav),
            "-af",
            af_chain,
            "-ar",
            "24000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(out_wav),
        ],
        capture_output=True,
        text=True,
    )
    if res.returncode != 0:
        print(f"Error: FFmpeg audio processing failed: {res.stderr.strip().splitlines()[-1]}", file=sys.stderr)
        sys.exit(1)


def get_wav_duration(wav_path: Path) -> float:
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        return frames / float(max(1, rate))


def build_word_timings(display_text: str, start_sec: float, duration_sec: float) -> list[dict]:
    tokens = [tok for tok in display_text.strip().split() if tok]
    if not tokens:
        return []
    weights = [max(2, len(re.sub(r"[^A-Za-z0-9]", "", tok))) + (2 if tok[-1] in ".!?;:," else 0) for tok in tokens]
    total_w = float(sum(weights))
    cursor = start_sec
    out = []
    for tok, w in zip(tokens, weights):
        seg = duration_sec * (w / total_w)
        out.append({
            "word": tok,
            "start": round(cursor, 3),
            "end": round(cursor + seg, 3),
        })
        cursor += seg
    return out


def main() -> None:
    load_dotenv(ROOT / ".env")
    if not BRIEF_PATH.exists():
        print(f"Error: {BRIEF_PATH} not found. Run `npm run demo` or create project/brief.json.", file=sys.stderr)
        sys.exit(1)

    brief = json.loads(BRIEF_PATH.read_text(encoding="utf-8"))
    glossary = json.loads(GLOSSARY_PATH.read_text(encoding="utf-8")) if GLOSSARY_PATH.exists() else {}
    provider = brief.get("tts_provider") or os.environ.get("TTS_PROVIDER", "kokoro")
    beats = brief.get("beats", [])

    if not beats:
        print("Error: project/brief.json contains no beats.", file=sys.stderr)
        sys.exit(1)

    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    lead_in_sec = 0.16
    gap_sec = 0.20

    with tempfile.TemporaryDirectory(prefix="tam-voice-") as tmp_dir:
        tmp = Path(tmp_dir)
        processed_files: list[Path] = []
        beat_timings: list[dict] = []
        all_words: list[dict] = []
        cursor = 0.0

        # Pre-generate clean lead-in and beat-gap silence spacers at 24 kHz mono PCM16
        lead_wav = tmp / "lead.wav"
        subprocess.run(
            [
                "ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
                "-t", str(lead_in_sec), "-c:a", "pcm_s16le", str(lead_wav),
            ],
            capture_output=True,
            check=True,
        )
        processed_files.append(lead_wav)
        cursor += lead_in_sec

        gap_wav = tmp / "gap.wav"
        subprocess.run(
            [
                "ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
                "-t", str(gap_sec), "-c:a", "pcm_s16le", str(gap_wav),
            ],
            capture_output=True,
            check=True,
        )

        for idx, beat in enumerate(beats):
            raw_text = beat["spoken_text"]
            spoken_phonetic = apply_glossary(raw_text, glossary)
            raw_wav = tmp / f"beat_{idx}_raw.wav"
            clean_wav = tmp / f"beat_{idx}_clean.wav"

            print(f"[voice] Synthesizing beat {idx + 1}/{len(beats)} ({beat['id']}) via {provider}...")
            if provider == "kokoro":
                synth_kokoro(spoken_phonetic, raw_wav)
            elif provider == "chirp3":
                synth_chirp3(spoken_phonetic, raw_wav)
            elif provider == "gemini-lite":
                synth_gemini(spoken_phonetic, raw_wav, "gemini-3.8-flash-lite-tts")
            elif provider == "gemini":
                synth_gemini(spoken_phonetic, raw_wav, "gemini-2.5-flash-preview-tts")
            else:
                print(f"Error: Unsupported tts_provider `{provider}`.", file=sys.stderr)
                sys.exit(1)

            process_audio_ffmpeg(raw_wav, clean_wav)
            dur = get_wav_duration(clean_wav)

            beat_timings.append({
                "id": beat["id"],
                "start": round(cursor, 3),
                "end": round(cursor + dur, 3),
                "duration": round(dur, 3),
            })
            all_words.extend(build_word_timings(raw_text, cursor, dur))

            processed_files.append(clean_wav)
            cursor += dur
            if idx < len(beats) - 1:
                processed_files.append(gap_wav)
                cursor += gap_sec

        concat_list = tmp / "concat.txt"
        concat_list.write_text(
            "\n".join(f"file '{p.as_posix()}'" for p in processed_files) + "\n",
            encoding="utf-8",
        )
        res = subprocess.run(
            [
                "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_list),
                "-c:a", "pcm_s16le", "-ar", "24000", "-ac", "1", str(OUT_WAV),
            ],
            capture_output=True,
            text=True,
        )
        if res.returncode != 0:
            print(f"Error: FFmpeg concat failed: {res.stderr.strip().splitlines()[-1]}", file=sys.stderr)
            sys.exit(1)

    total_duration = round(get_wav_duration(OUT_WAV), 3)
    timings_payload = {
        "provider": provider,
        "duration": total_duration,
        "lufs_target": -14,
        "max_silence_sec": 0.35,
        "beats": beat_timings,
        "words": all_words,
    }
    OUT_TIMINGS.write_text(json.dumps(timings_payload, indent=2) + "\n", encoding="utf-8")
    print(f"[voice] Wrote {OUT_WAV.relative_to(ROOT)} ({total_duration}s) and {OUT_TIMINGS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
