#!/usr/bin/env bash
set -e

VORTEX_DIR="/storage/emulated/0/Vortex"
mkdir -p "$VORTEX_DIR/model/wakeword"
mkdir -p "$VORTEX_DIR/model/stt"
mkdir -p "$VORTEX_DIR/model/tts"
mkdir -p "$VORTEX_DIR/model/embeddings"
mkdir -p "$VORTEX_DIR/model/vision"
mkdir -p "$VORTEX_DIR/assets/fonts"
mkdir -p "$VORTEX_DIR/projects"

echo "[VORTEX] Downloading Qwen2.5-Coder-1.5B GGUF..."
curl -L -o "$VORTEX_DIR/model/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf" \
  "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf" || true

echo "[VORTEX] Downloading Wakeword Model..."
curl -L -o "$VORTEX_DIR/model/wakeword/model.tar.bz2" \
  "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01.tar.bz2" || true
tar -xjf "$VORTEX_DIR/model/wakeword/model.tar.bz2" -C "$VORTEX_DIR/model/wakeword/" --strip-components=1 || true

echo "[VORTEX] Downloading STT Model..."
curl -L -o "$VORTEX_DIR/model/stt/model.tar.bz2" \
  "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2" || true
tar -xjf "$VORTEX_DIR/model/stt/model.tar.bz2" -C "$VORTEX_DIR/model/stt/" --strip-components=1 || true

echo "[VORTEX] Downloading TTS Model..."
curl -L -o "$VORTEX_DIR/model/tts/model.tar.bz2" \
  "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-lessac-medium.tar.bz2" || true
tar -xjf "$VORTEX_DIR/model/tts/model.tar.bz2" -C "$VORTEX_DIR/model/tts/" --strip-components=1 || true

echo "[VORTEX] Downloading Embedding Model..."
curl -L -o "$VORTEX_DIR/model/embeddings/model_quantized.onnx" \
  "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/onnx/model_quantized.onnx" || true
curl -L -o "$VORTEX_DIR/model/embeddings/tokenizer.json" \
  "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/tokenizer.json" || true

echo "[VORTEX] Downloading Vision Model..."
curl -L -o "$VORTEX_DIR/model/vision/modnet_quantized.onnx" \
  "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model_quantized.onnx" || true

echo "[VORTEX] Downloading Studio Fonts..."
FONTS=(
  "JetBrainsMono.ttf|https://github.com/google/fonts/raw/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf"
  "SpaceGrotesk.ttf|https://github.com/google/fonts/raw/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf"
  "Inter.ttf|https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf"
  "FiraCode.ttf|https://github.com/google/fonts/raw/main/ofl/firacode/FiraCode%5Bwght%5D.ttf"
  "Orbitron.ttf|https://github.com/google/fonts/raw/main/ofl/orbitron/Orbitron%5Bwght%5D.ttf"
  "Cinzel.ttf|https://github.com/google/fonts/raw/main/ofl/cinzel/Cinzel%5Bwght%5D.ttf"
  "PlayfairDisplay.ttf|https://github.com/google/fonts/raw/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf"
  "BebasNeue.ttf|https://github.com/google/fonts/raw/main/ofl/bebasneue/BebasNeue-Regular.ttf"
  "Syne.ttf|https://github.com/google/fonts/raw/main/ofl/syne/Syne%5Bwght%5D.ttf"
  "Rajdhani.ttf|https://github.com/google/fonts/raw/main/ofl/rajdhani/Rajdhani-SemiBold.ttf"
)

for entry in "${FONTS[@]}"; do
  IFS="|" read -r name url <<< "$entry"
  curl -L -o "$VORTEX_DIR/assets/fonts/$name" "$url" || true
done

echo "[VORTEX] Asset Provisioning Complete."
