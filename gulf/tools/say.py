# text -> WAV with Kokoro (Apache-2.0). Portable copy of G:\dev-tools\kokoro-models\say.py for GitHub
# (.github/workflows/shorts-daily.yml). Model files from KOKORO_MODEL / KOKORO_VOICES.
#   python say.py "<text>" out.wav [voice] [speed] [lang]
import os, sys, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro(os.environ.get("KOKORO_MODEL", "kokoro-v1.0.int8.onnx"), os.environ.get("KOKORO_VOICES", "voices-v1.0.bin"))
voice = sys.argv[3] if len(sys.argv) > 3 else "am_adam"
speed = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
lang = sys.argv[5] if len(sys.argv) > 5 else "en-us"
samples, rate = k.create(sys.argv[1], voice=voice, speed=speed, lang=lang)
sf.write(sys.argv[2], samples, rate)
print(round(len(samples) / rate, 2))
